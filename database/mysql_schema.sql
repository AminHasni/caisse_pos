-- ============================================================================
-- ARCADA POS TUNISIE — SCHÉMA RELATIONNEL MYSQL 8.0+ (InnoDB / UTF8MB4)
-- Architecture : Node.js + Express.js + mysql2/promise
-- Conformité Fiscale : Dinar Tunisien (TND - DECIMAL(12,3) & Millimes BIGINT)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `pos_db`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `pos_db`;

-- 1. Configuration de l'établissement et du poste de caisse
CREATE TABLE IF NOT EXISTS `pos_store_config` (
  `id` INT PRIMARY KEY DEFAULT 1,
  `app_name` VARCHAR(160) DEFAULT NULL,
  `app_name_ar` VARCHAR(160) DEFAULT NULL,
  `active_store_id` VARCHAR(64) DEFAULT NULL,
  `stores_json` LONGTEXT DEFAULT NULL,
  `name` VARCHAR(160) NOT NULL,
  `name_ar` VARCHAR(160) DEFAULT NULL,
  `siret` VARCHAR(64) NOT NULL COMMENT 'Matricule Fiscal Tunisien',
  `rne_number` VARCHAR(64) DEFAULT NULL COMMENT 'Registre National des Entreprises',
  `vat_number` VARCHAR(64) NOT NULL,
  `address` VARCHAR(255) NOT NULL,
  `city` VARCHAR(100) NOT NULL,
  `postal_code` VARCHAR(20) NOT NULL,
  `phone` VARCHAR(40) NOT NULL,
  `email` VARCHAR(120) NOT NULL,
  `receipt_header` TEXT NOT NULL,
  `receipt_footer` TEXT NOT NULL,
  `currency_symbol` VARCHAR(10) NOT NULL DEFAULT 'TND',
  `country` VARCHAR(64) NOT NULL DEFAULT 'Tunisie',
  `pos_number` INT NOT NULL DEFAULT 1,
  `apply_stamp_duty` TINYINT(1) NOT NULL DEFAULT 1,
  `preset` VARCHAR(32) NOT NULL DEFAULT 'quincaillerie',
  `negative_stock_mode` VARCHAR(32) NOT NULL DEFAULT 'BLOQUER',
  `max_cashier_line_discount_percent` DECIMAL(6,2) NOT NULL DEFAULT 10.00,
  `max_cashier_sale_discount_percent` DECIMAL(6,2) NOT NULL DEFAULT 10.00,
  `max_cashier_sale_discount_amount_tnd` DECIMAL(12,3) NOT NULL DEFAULT 20.000,
  `inactivity_lock_minutes` INT NOT NULL DEFAULT 5,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1b. Rôles RBAC (strictement deux rôles : caissier, admin)
CREATE TABLE IF NOT EXISTS `roles` (
  `id` VARCHAR(64) PRIMARY KEY,
  `name` ENUM('caissier', 'admin') NOT NULL UNIQUE,
  `label_fr` VARCHAR(120) NOT NULL,
  `label_ar` VARCHAR(120) NOT NULL,
  `description` VARCHAR(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1c. Permissions explicites RBAC
CREATE TABLE IF NOT EXISTS `permissions` (
  `id` VARCHAR(64) PRIMARY KEY,
  `name` VARCHAR(96) NOT NULL UNIQUE,
  `category` VARCHAR(64) NOT NULL,
  `description` VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1d. Table de liaison Rôles <-> Permissions
CREATE TABLE IF NOT EXISTS `role_permissions` (
  `role_id` VARCHAR(64) NOT NULL,
  `permission_id` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`role_id`, `permission_id`),
  CONSTRAINT `fk_rp_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`),
  CONSTRAINT `fk_rp_perm` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1e. Autorisations ponctuelles (Protocole PIN Admin sur poste caissier - Section 5.1)
CREATE TABLE IF NOT EXISTS `authorizations` (
  `id` VARCHAR(64) PRIMARY KEY,
  `action` VARCHAR(64) NOT NULL,
  `payload_hash` VARCHAR(128) NOT NULL,
  `payload_json` LONGTEXT DEFAULT NULL,
  `requested_by` VARCHAR(64) NOT NULL,
  `requested_by_name` VARCHAR(120) DEFAULT NULL,
  `terminal_id` VARCHAR(64) NOT NULL,
  `session_id` VARCHAR(64) DEFAULT NULL,
  `authorized_by` VARCHAR(64) DEFAULT NULL,
  `authorized_by_name` VARCHAR(120) DEFAULT NULL,
  `expires_at` VARCHAR(40) DEFAULT NULL,
  `used_at` VARCHAR(40) DEFAULT NULL,
  `status` ENUM('PENDING', 'GRANTED', 'USED', 'EXPIRED', 'DENIED') NOT NULL DEFAULT 'PENDING',
  `created_at` VARCHAR(40) NOT NULL,
  INDEX `idx_auth_status_exp` (`status`, `expires_at`),
  INDEX `idx_auth_requester` (`requested_by`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Utilisateurs / Opérateurs (Compte nominatif unique, Argon2id PIN 4-6 chiffres & Mot de passe, verrouillage)
CREATE TABLE IF NOT EXISTS `pos_users` (
  `id` VARCHAR(64) PRIMARY KEY,
  `name` VARCHAR(120) NOT NULL,
  `name_ar` VARCHAR(120) DEFAULT NULL,
  `username` VARCHAR(80) DEFAULT NULL UNIQUE,
  `email` VARCHAR(160) DEFAULT NULL UNIQUE,
  `role` ENUM('caissier', 'admin') NOT NULL DEFAULT 'caissier',
  `pin` VARCHAR(16) NOT NULL DEFAULT '',
  `pin_hash` VARCHAR(255) NOT NULL DEFAULT '',
  `pin_length` TINYINT NOT NULL DEFAULT 4,
  `password_hash` VARCHAR(255) NOT NULL DEFAULT '',
  `badge_code` VARCHAR(64) DEFAULT NULL UNIQUE,
  `pos_number` INT NOT NULL DEFAULT 1,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `failed_login_attempts` INT NOT NULL DEFAULT 0,
  `account_locked` TINYINT(1) NOT NULL DEFAULT 0,
  `locked_at` VARCHAR(40) DEFAULT NULL,
  `locked_reason` VARCHAR(255) DEFAULT NULL,
  `last_login_at` VARCHAR(40) DEFAULT NULL,
  `deactivated_at` VARCHAR(40) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2b. Jetons de session applicatifs par connexion (révoqués à la déconnexion, verrouillage ou redémarrage)
CREATE TABLE IF NOT EXISTS `pos_sessions` (
  `id` VARCHAR(64) PRIMARY KEY,
  `user_id` VARCHAR(64) NOT NULL,
  `role` ENUM('caissier', 'admin') NOT NULL,
  `terminal_id` VARCHAR(64) DEFAULT NULL,
  `token_hash` VARCHAR(128) NOT NULL UNIQUE,
  `status` ENUM('ACTIVE', 'LOCKED', 'REVOKED', 'EXPIRED') NOT NULL DEFAULT 'ACTIVE',
  `server_boot_id` VARCHAR(64) NOT NULL,
  `issued_at` VARCHAR(40) NOT NULL,
  `last_activity_at` VARCHAR(40) NOT NULL,
  `expires_at` VARCHAR(40) NOT NULL,
  `revoked_at` VARCHAR(40) DEFAULT NULL,
  `revoke_reason` VARCHAR(120) DEFAULT NULL,
  INDEX `idx_pos_sessions_user_status` (`user_id`, `status`),
  INDEX `idx_pos_sessions_boot` (`server_boot_id`, `status`),
  CONSTRAINT `fk_pos_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `pos_users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Catégories / Rayons
CREATE TABLE IF NOT EXISTS `pos_categories` (
  `id` VARCHAR(64) PRIMARY KEY,
  `name` VARCHAR(120) NOT NULL,
  `name_ar` VARCHAR(120) DEFAULT NULL,
  `name_en` VARCHAR(120) DEFAULT NULL,
  `color` VARCHAR(64) NOT NULL DEFAULT 'bg-blue-800',
  `default_vat_rate` INT NOT NULL DEFAULT 19,
  `description` TEXT DEFAULT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Fournisseurs (Matricule Fiscal & Solde Dettes TND)
CREATE TABLE IF NOT EXISTS `pos_suppliers` (
  `id` VARCHAR(64) PRIMARY KEY,
  `name` VARCHAR(160) NOT NULL,
  `matricule_fiscal` VARCHAR(64) DEFAULT NULL,
  `contact_name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(160) DEFAULT NULL,
  `phone` VARCHAR(40) NOT NULL,
  `address` VARCHAR(255) DEFAULT NULL,
  `balance_due_tnd` DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Catalogue Produits (Codes-barres EAN-13, Prix HT/TTC TND, Stock & Lot)
CREATE TABLE IF NOT EXISTS `pos_products` (
  `id` VARCHAR(64) PRIMARY KEY,
  `barcode` VARCHAR(64) NOT NULL,
  `secondary_barcodes_json` JSON DEFAULT NULL,
  `name` VARCHAR(180) NOT NULL,
  `name_ar` VARCHAR(180) DEFAULT NULL,
  `name_en` VARCHAR(180) DEFAULT NULL,
  `brand` VARCHAR(120) DEFAULT NULL,
  `category_id` VARCHAR(64) NOT NULL,
  `price_ht` DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  `vat_rate` INT NOT NULL DEFAULT 19,
  `price_ttc` DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  `cost_price` DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  `cmp_cost_price` DECIMAL(12,3) DEFAULT NULL,
  `stock_quantity` DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  `min_stock_alert` DECIMAL(12,3) NOT NULL DEFAULT 5.000,
  `alert_threshold` DECIMAL(12,3) NOT NULL DEFAULT 5.000,
  `critical_threshold` DECIMAL(12,3) NOT NULL DEFAULT 2.000,
  `target_stock` DECIMAL(12,3) NOT NULL DEFAULT 15.000,
  `allow_negative_stock` TINYINT(1) NOT NULL DEFAULT 0,
  `unit` ENUM('piece', 'kg', 'liter', 'pack', 'meter') NOT NULL DEFAULT 'piece',
  `is_favorite` TINYINT(1) NOT NULL DEFAULT 0,
  `is_weighted` TINYINT(1) NOT NULL DEFAULT 0,
  `is_stock_tracked` TINYINT(1) NOT NULL DEFAULT 1,
  `negative_stock_mode` VARCHAR(32) DEFAULT NULL,
  `pack_quantity` INT DEFAULT NULL,
  `components_json` LONGTEXT DEFAULT NULL,
  `lots_json` LONGTEXT DEFAULT NULL,
  `lot_number` VARCHAR(64) DEFAULT NULL,
  `expiry_date` VARCHAR(32) DEFAULT NULL,
  `supplier_id` VARCHAR(64) DEFAULT NULL,
  `image_url` VARCHAR(512) DEFAULT NULL,
  `description` TEXT DEFAULT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_products_barcode` (`barcode`),
  INDEX `idx_products_category` (`category_id`),
  CONSTRAINT `chk_products_thresholds` CHECK (`critical_threshold` <= `alert_threshold` AND `critical_threshold` >= 0 AND `alert_threshold` >= 0),
  CONSTRAINT `fk_products_category` FOREIGN KEY (`category_id`) REFERENCES `pos_categories` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Clients & Programme de Fidélité / Crédit (Carnet)
CREATE TABLE IF NOT EXISTS `pos_customers` (
  `id` VARCHAR(64) PRIMARY KEY,
  `name` VARCHAR(160) NOT NULL,
  `phone` VARCHAR(40) NOT NULL,
  `email` VARCHAR(160) DEFAULT NULL,
  `address` VARCHAR(255) DEFAULT NULL,
  `customer_type` VARCHAR(32) NOT NULL DEFAULT 'particulier',
  `matricule_fiscal` VARCHAR(64) DEFAULT NULL,
  `loyalty_points` INT NOT NULL DEFAULT 0,
  `tier` ENUM('bronze', 'argent', 'or') NOT NULL DEFAULT 'bronze',
  `credit_balance` DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  `credit_limit` DECIMAL(12,3) NOT NULL DEFAULT 100.000,
  `voucher_balance` DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  `gdpr_consent` TINYINT(1) NOT NULL DEFAULT 1,
  `last_visit` VARCHAR(32) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_customers_phone` (`phone`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Sessions de Caisse (Automate strict : Open -> Processing -> Closed)
CREATE TABLE IF NOT EXISTS `pos_shifts` (
  `id` VARCHAR(64) PRIMARY KEY,
  `terminal_id` VARCHAR(64) DEFAULT NULL,
  `register_code` VARCHAR(32) NOT NULL DEFAULT 'C01',
  `cashier_id` VARCHAR(64) NOT NULL,
  `cashier_name` VARCHAR(120) NOT NULL,
  `state` ENUM('Open', 'Processing', 'Closed') NOT NULL DEFAULT 'Open',
  `opening_float_millimes` BIGINT NOT NULL DEFAULT 0,
  `expected_cash_millimes` BIGINT NOT NULL DEFAULT 0,
  `counted_cash_millimes` BIGINT DEFAULT NULL,
  `discrepancy_millimes` BIGINT DEFAULT NULL,
  `cash_in_millimes` BIGINT NOT NULL DEFAULT 0,
  `cash_out_millimes` BIGINT NOT NULL DEFAULT 0,
  `total_sales_ttc_millimes` BIGINT NOT NULL DEFAULT 0,
  `total_sales_count` INT NOT NULL DEFAULT 0,
  `cash_sales_millimes` BIGINT NOT NULL DEFAULT 0,
  `card_sales_millimes` BIGINT NOT NULL DEFAULT 0,
  `check_sales_millimes` BIGINT NOT NULL DEFAULT 0,
  `other_sales_millimes` BIGINT NOT NULL DEFAULT 0,
  `variance_justification` TEXT DEFAULT NULL,
  `approved_by_manager` VARCHAR(120) DEFAULT NULL,
  `opened_at` VARCHAR(40) NOT NULL,
  `closed_at` VARCHAR(40) DEFAULT NULL,
  `updated_at` VARCHAR(40) NOT NULL,
  INDEX `idx_shifts_register_state` (`register_code`, `state`),
  INDEX `idx_shifts_terminal_state` (`terminal_id`, `state`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Transactions Fiscales (Tickets de Caisse scellés SHA-256 / NF525)
CREATE TABLE IF NOT EXISTS `pos_transactions` (
  `id` VARCHAR(64) PRIMARY KEY,
  `receipt_number` VARCHAR(64) NOT NULL UNIQUE,
  `seq_number` INT NOT NULL DEFAULT 1,
  `pos_number` INT NOT NULL DEFAULT 1,
  `shift_id` VARCHAR(64) DEFAULT NULL,
  `cashier_id` VARCHAR(64) NOT NULL,
  `cashier_name` VARCHAR(120) NOT NULL,
  `customer_id` VARCHAR(64) DEFAULT NULL,
  `customer_name` VARCHAR(160) DEFAULT NULL,
  `subtotal_millimes` BIGINT NOT NULL,
  `vat_millimes` BIGINT NOT NULL,
  `timbre_millimes` BIGINT NOT NULL DEFAULT 100,
  `rounding_millimes` BIGINT NOT NULL DEFAULT 0,
  `total_millimes` BIGINT NOT NULL,
  `payment_method` VARCHAR(64) NOT NULL,
  `status` ENUM('completed', 'refunded', 'partially_refunded', 'cancelled') NOT NULL DEFAULT 'completed',
  `reprint_count` INT NOT NULL DEFAULT 0,
  `items_count` INT NOT NULL DEFAULT 1,
  `payload_json` LONGTEXT NOT NULL,
  `sha256_seal` VARCHAR(128) NOT NULL,
  `created_at` VARCHAR(40) NOT NULL,
  INDEX `idx_tx_created_at` (`created_at`),
  INDEX `idx_tx_shift` (`shift_id`),
  INDEX `idx_tx_status_created` (`status`, `created_at`),
  INDEX `idx_tx_cashier_created` (`cashier_id`, `created_at`),
  INDEX `idx_tx_shift_status` (`shift_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pos_sale_idempotency` (
  `idempotency_key` VARCHAR(64) PRIMARY KEY,
  `cashier_id` VARCHAR(64) NOT NULL,
  `sale_id` VARCHAR(64) DEFAULT NULL,
  `response_json` JSON DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_pos_sale_idempotency_sale` (`sale_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Mouvements de Stock (Traçabilité Vente, Réception BL, Casse, Péremption)
CREATE TABLE IF NOT EXISTS `pos_stock_movements` (
  `id` VARCHAR(64) PRIMARY KEY,
  `product_id` VARCHAR(64) NOT NULL,
  `product_name` VARCHAR(180) NOT NULL,
  `quantity_change` DECIMAL(12,3) NOT NULL,
  `previous_stock` DECIMAL(12,3) NOT NULL,
  `new_stock` DECIMAL(12,3) NOT NULL,
  `type` VARCHAR(40) NOT NULL,
  `source_document` VARCHAR(120) DEFAULT NULL,
  `reason` VARCHAR(255) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `user_name` VARCHAR(120) NOT NULL,
  `pos_number` INT NOT NULL DEFAULT 1,
  `timestamp` VARCHAR(40) NOT NULL,
  INDEX `idx_stock_mov_product` (`product_id`),
  INDEX `idx_stock_mov_time` (`timestamp`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Mouvements d'Espèces Tiroir (Entrées / Sorties de Caisse)
CREATE TABLE IF NOT EXISTS `pos_cash_movements` (
  `id` VARCHAR(64) PRIMARY KEY,
  `shift_id` VARCHAR(64) NOT NULL,
  `type` ENUM('in', 'out') NOT NULL,
  `amount` DECIMAL(12,3) NOT NULL,
  `reason` VARCHAR(255) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `user_name` VARCHAR(120) NOT NULL,
  `timestamp` VARCHAR(40) NOT NULL,
  INDEX `idx_cash_mov_shift` (`shift_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Journal d'Audit Immuable (Chaînage Cryptographique SHA-256 & Défense en Profondeur Section 10)
CREATE TABLE IF NOT EXISTS `pos_audit_logs` (
  `id` VARCHAR(64) PRIMARY KEY,
  `action` VARCHAR(64) NOT NULL,
  `severity` ENUM('info', 'warning', 'critical') NOT NULL DEFAULT 'info',
  `user_id` VARCHAR(64) NOT NULL,
  `user_name` VARCHAR(120) NOT NULL,
  `user_role` VARCHAR(32) NOT NULL DEFAULT 'caissier',
  `authorized_by` VARCHAR(64) DEFAULT NULL,
  `session_id` VARCHAR(64) DEFAULT NULL,
  `terminal_id` VARCHAR(64) DEFAULT NULL,
  `entity` VARCHAR(64) DEFAULT NULL,
  `entity_id` VARCHAR(64) DEFAULT NULL,
  `old_value` JSON DEFAULT NULL,
  `new_value` JSON DEFAULT NULL,
  `correlation_id` VARCHAR(64) DEFAULT NULL,
  `details` TEXT NOT NULL,
  `prev_hash` VARCHAR(128) NOT NULL,
  `entry_hash` VARCHAR(128) NOT NULL,
  `created_at` VARCHAR(40) NOT NULL,
  INDEX `idx_audit_created_at` (`created_at`),
  INDEX `idx_audit_action_created` (`action`, `created_at`),
  INDEX `idx_audit_entity` (`entity`, `entity_id`),
  INDEX `idx_audit_correlation` (`correlation_id`),
  INDEX `idx_audit_session_terminal` (`session_id`, `terminal_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Vue canonique `audit_log` exposant `row_hash` conformément à la spécification Section 10
CREATE OR REPLACE VIEW `audit_log` AS
  SELECT
    `id`,
    `created_at`,
    `user_id`,
    `authorized_by`,
    `session_id`,
    `terminal_id`,
    `action`,
    `entity`,
    `entity_id`,
    `old_value`,
    `new_value`,
    `correlation_id`,
    `severity`,
    `user_name`,
    `user_role`,
    `details`,
    `prev_hash`,
    `entry_hash`,
    `entry_hash` AS `row_hash`
  FROM `pos_audit_logs`;

-- 12. Postes de Caisse & Périphériques Matériels Isolés par Terminal (PC / Mini-PC / Tablette)
CREATE TABLE IF NOT EXISTS `pos_terminals` (
  `id` VARCHAR(64) PRIMARY KEY,
  `code` VARCHAR(32) NOT NULL UNIQUE,
  `pos_number` INT NOT NULL UNIQUE,
  `name` VARCHAR(120) NOT NULL,
  `device_type` ENUM('PC', 'MINI_PC', 'TABLET') NOT NULL DEFAULT 'PC',
  `touchscreen_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `scanner_mode` VARCHAR(32) NOT NULL DEFAULT 'USB_HID_KEYBOARD',
  `scanner_suffix` VARCHAR(16) NOT NULL DEFAULT 'ENTER',
  `scanner_max_inter_key_ms` INT NOT NULL DEFAULT 50,
  `printer_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `printer_model` VARCHAR(120) NOT NULL DEFAULT 'EPSON TM-T20III',
  `printer_transport` ENUM('USB', 'SERIAL', 'NETWORK') NOT NULL DEFAULT 'USB',
  `printer_address` VARCHAR(160) NOT NULL UNIQUE,
  `paper_width` ENUM('58mm', '80mm') NOT NULL DEFAULT '80mm',
  `printer_baud_rate` INT NOT NULL DEFAULT 9600,
  `printer_auto_cut` TINYINT(1) NOT NULL DEFAULT 1,
  `drawer_connection` VARCHAR(32) NOT NULL DEFAULT 'PRINTER_RJ11',
  `drawer_rj11_pin` TINYINT NOT NULL DEFAULT 2,
  `drawer_pulse_on_ms` INT NOT NULL DEFAULT 100,
  `drawer_pulse_off_ms` INT NOT NULL DEFAULT 100,
  `drawer_auto_open_cash` TINYINT(1) NOT NULL DEFAULT 1,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_connection_at` VARCHAR(40) DEFAULT NULL,
  `updated_at` VARCHAR(40) NOT NULL,
  UNIQUE KEY `uq_terminal_printer_binding` (`id`, `printer_address`, `drawer_connection`),
  CONSTRAINT `chk_terminal_scanner_hid` CHECK (`scanner_mode` = 'USB_HID_KEYBOARD' AND `scanner_suffix` = 'ENTER'),
  CONSTRAINT `chk_terminal_drawer_rj11_only` CHECK (`drawer_connection` = 'PRINTER_RJ11' AND `drawer_rj11_pin` IN (2, 5))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Vue SQL canonique `terminals` exposant les colonnes réseau requises
CREATE OR REPLACE VIEW `terminals` AS
  SELECT
    `id`,
    `code`,
    `pos_number`,
    `name`,
    `active`,
    `printer_model`,
    `paper_width`,
    `last_connection_at`,
    `updated_at`
  FROM `pos_terminals`;

-- 13. Journal des Commandes Matérielles ESC/POS & RJ11 (Isolation Stricte Inter-Terminaux)
CREATE TABLE IF NOT EXISTS `pos_terminal_hardware_jobs` (
  `id` VARCHAR(64) PRIMARY KEY,
  `source_terminal_id` VARCHAR(64) NOT NULL,
  `target_terminal_id` VARCHAR(64) NOT NULL,
  `pos_number` INT NOT NULL DEFAULT 1,
  `operator_id` VARCHAR(64) NOT NULL,
  `operator_name` VARCHAR(120) NOT NULL,
  `job_type` ENUM('PRINT_RECEIPT', 'PRINT_DUPLICATE', 'PRINT_TEST', 'PRINT_Z', 'DRAWER_PULSE_SALE', 'DRAWER_PULSE_MANUAL') NOT NULL,
  `via_printer_transport` ENUM('USB', 'SERIAL', 'NETWORK') NOT NULL,
  `via_printer_address` VARCHAR(160) NOT NULL,
  `paper_width` ENUM('58mm', '80mm') NOT NULL DEFAULT '80mm',
  `drawer_connection` VARCHAR(32) NOT NULL DEFAULT 'PRINTER_RJ11',
  `drawer_pulse_included` TINYINT(1) NOT NULL DEFAULT 0,
  `escpos_bytes_count` INT NOT NULL,
  `escpos_sha256` VARCHAR(128) NOT NULL,
  `transaction_id` VARCHAR(64) DEFAULT NULL,
  `reason` VARCHAR(120) DEFAULT NULL,
  `status` ENUM('DISPATCHED', 'QUEUED_OFFLINE', 'REJECTED') NOT NULL DEFAULT 'DISPATCHED',
  `created_at` VARCHAR(40) NOT NULL,
  INDEX `idx_hw_jobs_terminal` (`target_terminal_id`, `created_at`),
  CONSTRAINT `chk_hw_terminal_isolation` CHECK (`source_terminal_id` = `target_terminal_id`),
  CONSTRAINT `chk_hw_drawer_rj11` CHECK (`drawer_connection` = 'PRINTER_RJ11'),
  CONSTRAINT `fk_hw_source_terminal` FOREIGN KEY (`source_terminal_id`) REFERENCES `pos_terminals` (`id`),
  CONSTRAINT `fk_hw_target_printer` FOREIGN KEY (`target_terminal_id`, `via_printer_address`, `drawer_connection`) REFERENCES `pos_terminals` (`id`, `printer_address`, `drawer_connection`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. Triggers MySQL Réseau Multi-Terminaux (Interdiction suppression physique + Horloge serveur + Blocage terminal désactivé)
DROP TRIGGER IF EXISTS `trg_forbid_delete_terminals`;
DROP TRIGGER IF EXISTS `trg_forbid_delete_users`;
DROP TRIGGER IF EXISTS `trg_shifts_block_deactivated_terminal_insert`;
DROP TRIGGER IF EXISTS `trg_shifts_block_deactivated_terminal_update`;

DELIMITER $$

CREATE TRIGGER `trg_forbid_delete_terminals`
BEFORE DELETE ON `pos_terminals`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TERMINAL_PHYSICAL_DELETE_FORBIDDEN';
END $$

CREATE TRIGGER `trg_forbid_delete_users`
BEFORE DELETE ON `pos_users`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'USER_PHYSICAL_DELETE_FORBIDDEN';
END $$

CREATE TRIGGER `trg_shifts_block_deactivated_terminal_insert`
BEFORE INSERT ON `pos_shifts`
FOR EACH ROW
BEGIN
  DECLARE v_active TINYINT(1) DEFAULT NULL;
  IF NEW.opened_at IS NULL OR NEW.opened_at = '' THEN
    SET NEW.opened_at = CONCAT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.'), LPAD(FLOOR(MICROSECOND(UTC_TIMESTAMP(3)) / 1000), 3, '0'), 'Z');
  END IF;
  IF NEW.updated_at IS NULL OR NEW.updated_at = '' THEN
    SET NEW.updated_at = CONCAT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.'), LPAD(FLOOR(MICROSECOND(UTC_TIMESTAMP(3)) / 1000), 3, '0'), 'Z');
  END IF;
  IF NEW.state IN ('Open', 'Processing') THEN
    SELECT t.active INTO v_active
    FROM `pos_terminals` t
    WHERE (NEW.terminal_id IS NOT NULL AND UPPER(t.id) = UPPER(NEW.terminal_id))
       OR UPPER(t.code) = UPPER(NEW.register_code)
    LIMIT 1;
    IF v_active IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TERMINAL_NOT_FOUND_OR_DEACTIVATED';
    END IF;
    IF v_active = 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TERMINAL_DEACTIVATED_SESSION_FORBIDDEN';
    END IF;
  END IF;
END $$

CREATE TRIGGER `trg_shifts_block_deactivated_terminal_update`
BEFORE UPDATE ON `pos_shifts`
FOR EACH ROW
BEGIN
  DECLARE v_active TINYINT(1) DEFAULT NULL;
  IF NEW.updated_at IS NULL OR NEW.updated_at = '' THEN
    SET NEW.updated_at = CONCAT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.'), LPAD(FLOOR(MICROSECOND(UTC_TIMESTAMP(3)) / 1000), 3, '0'), 'Z');
  END IF;
  IF NEW.state = 'Open' THEN
    SELECT t.active INTO v_active
    FROM `pos_terminals` t
    WHERE (NEW.terminal_id IS NOT NULL AND UPPER(t.id) = UPPER(NEW.terminal_id))
       OR UPPER(t.code) = UPPER(NEW.register_code)
    LIMIT 1;
    IF v_active IS NULL OR v_active = 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TERMINAL_DEACTIVATED_SESSION_FORBIDDEN';
    END IF;
  END IF;
END $$

DELIMITER ;

-- ============================================================================
-- SECTION 9 : STOCK (MOUVEMENTS, SEUILS, NOTIFICATIONS & COMPTAGE)
-- ============================================================================

-- 21. Journal Immuable des Mouvements de Stock (Section 9.1 & 9.2)
CREATE TABLE IF NOT EXISTS `stock_movements` (
  `id` VARCHAR(64) PRIMARY KEY,
  `product_id` VARCHAR(64) NOT NULL,
  `type` ENUM('SALE', 'CUSTOMER_RETURN', 'SALE_CANCELLATION', 'RECEIPT', 'DAMAGE_LOSS', 'INVENTORY', 'CORRECTION') NOT NULL,
  `quantity` DECIMAL(12,3) NOT NULL COMMENT 'Signé : positif pour entrées, négatif pour sorties',
  `stock_before` DECIMAL(12,3) NOT NULL,
  `stock_after` DECIMAL(12,3) NOT NULL,
  `reason` VARCHAR(255) DEFAULT NULL,
  `reference` VARCHAR(120) DEFAULT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `authorized_by` VARCHAR(64) DEFAULT NULL,
  `session_id` VARCHAR(64) DEFAULT NULL,
  `terminal_id` VARCHAR(64) DEFAULT NULL,
  `created_at` VARCHAR(40) NOT NULL,
  INDEX `idx_sm_product_id` (`product_id`),
  INDEX `idx_sm_created_at` (`created_at`),
  INDEX `idx_sm_type` (`type`),
  CONSTRAINT `chk_sm_stock_after_math` CHECK (ROUND(`stock_after`, 3) = ROUND(`stock_before` + `quantity`, 3)),
  CONSTRAINT `chk_sm_reason_required` CHECK (`type` = 'SALE' OR (`reason` IS NOT NULL AND LENGTH(TRIM(`reason`)) > 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 22. Comptages et Ajustements d'Inventaire Physique (Section 9.2)
CREATE TABLE IF NOT EXISTS `inventory_counts` (
  `id` VARCHAR(64) PRIMARY KEY,
  `product_id` VARCHAR(64) NOT NULL,
  `counted_quantity` DECIMAL(12,3) NOT NULL,
  `theoretical_quantity` DECIMAL(12,3) NOT NULL,
  `difference` DECIMAL(12,3) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `session_id` VARCHAR(64) DEFAULT NULL,
  `reason` VARCHAR(255) NOT NULL,
  `created_at` VARCHAR(40) NOT NULL,
  INDEX `idx_inv_counts_product` (`product_id`),
  INDEX `idx_inv_counts_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 23. Notifications Système & Seuils de Stock (Section 9.4)
CREATE TABLE IF NOT EXISTS `notifications` (
  `id` VARCHAR(64) PRIMARY KEY,
  `type` ENUM('LOW_STOCK', 'CRITICAL_STOCK', 'OUT_OF_STOCK', 'CASH_DIFFERENCE', 'INACTIVE_SESSION', 'STOCK_INTEGRITY', 'PRINTER_ERROR', 'OTHER') NOT NULL,
  `product_id` VARCHAR(64) DEFAULT NULL,
  `session_id` VARCHAR(64) DEFAULT NULL,
  `terminal_id` VARCHAR(64) DEFAULT NULL,
  `message` TEXT NOT NULL,
  `level` ENUM('INFO', 'WARNING', 'CRITICAL') NOT NULL DEFAULT 'WARNING',
  `created_at` VARCHAR(40) NOT NULL,
  `read_by` VARCHAR(64) DEFAULT NULL,
  `read_at` VARCHAR(40) DEFAULT NULL,
  `handled_by` VARCHAR(64) DEFAULT NULL,
  `handled_at` VARCHAR(40) DEFAULT NULL,
  `status` ENUM('NEW', 'READ', 'HANDLED') NOT NULL DEFAULT 'NEW',
  `cashier_id` VARCHAR(64) DEFAULT NULL,
  `cashier_name` VARCHAR(120) DEFAULT NULL,
  `active_key` VARCHAR(64) GENERATED ALWAYS AS (
    IF(`status` IN ('NEW','READ') AND `product_id` IS NOT NULL,
       CONCAT(`type`, ':', `product_id`), NULL)) STORED,
  UNIQUE KEY `uq_one_active_notification` (`active_key`),
  INDEX `idx_notifications_status` (`status`),
  INDEX `idx_notifications_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 24. Triggers d'Immuabilité Absolue des Mouvements de Stock (Section 9.2)
DROP TRIGGER IF EXISTS `trg_stock_movements_no_update`;
DROP TRIGGER IF EXISTS `trg_stock_movements_no_delete`;

DELIMITER $$

CREATE TRIGGER `trg_stock_movements_no_update`
BEFORE UPDATE ON `stock_movements`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'STOCK_MOVEMENT_IMMUTABLE_NO_UPDATE';
END $$

CREATE TRIGGER `trg_stock_movements_no_delete`
BEFORE DELETE ON `stock_movements`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'STOCK_MOVEMENT_IMMUTABLE_NO_DELETE';
END $$

DELIMITER ;


-- 17. Compteurs de Tickets et Documents Séquentiels sans trou (Section 8.1)
CREATE TABLE IF NOT EXISTS `ticket_counters` (
  `terminal_id` VARCHAR(64) NOT NULL,
  `counter_date` VARCHAR(8) NOT NULL,
  `doc_type` ENUM('SALE', 'RETURN', 'CANCEL') NOT NULL DEFAULT 'SALE',
  `last_number` INT NOT NULL DEFAULT 0,
  `updated_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`terminal_id`, `counter_date`, `doc_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 18. Taux de TVA Légalement Enregistrés (Section 8.2)
CREATE TABLE IF NOT EXISTS `vat_rates` (
  `id` VARCHAR(64) PRIMARY KEY,
  `code` VARCHAR(32) NOT NULL UNIQUE,
  `name` VARCHAR(120) NOT NULL,
  `rate` INT NOT NULL,
  `is_default` TINYINT(1) NOT NULL DEFAULT 0,
  `active` TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `vat_rates` (`id`, `code`, `name`, `rate`, `is_default`, `active`) VALUES
  ('vat_19', 'TVA_19', 'Taux normal (19%)', 19, 1, 1),
  ('vat_13', 'TVA_13', 'Taux intermédiaire (13%)', 13, 0, 1),
  ('vat_7', 'TVA_7', 'Taux réduit (7%)', 7, 0, 1),
  ('vat_0', 'TVA_0', 'Exonéré (0%)', 0, 0, 1);

-- 19. Lignes de Vente Figées / Snapshots Immuables (Section 8.2)
CREATE TABLE IF NOT EXISTS `sale_lines` (
  `id` VARCHAR(64) PRIMARY KEY,
  `sale_id` VARCHAR(64) NOT NULL,
  `product_id` VARCHAR(64) NOT NULL,
  `product_name` VARCHAR(255) NOT NULL,
  `barcode` VARCHAR(64) NOT NULL,
  `quantity` DECIMAL(12,3) NOT NULL,
  `unit_price_millimes` BIGINT NOT NULL,
  `vat_rate` INT NOT NULL,
  `vat_millimes` BIGINT NOT NULL,
  `line_net_millimes` BIGINT NOT NULL,
  `line_total_millimes` BIGINT NOT NULL,
  `discount_millimes` BIGINT NOT NULL DEFAULT 0,
  `returned_quantity` DECIMAL(12,3) NOT NULL DEFAULT 0,
  `created_at` VARCHAR(40) NOT NULL,
  INDEX `idx_sale_lines_sale` (`sale_id`),
  INDEX `idx_sale_lines_product` (`product_id`),
  INDEX `idx_sale_lines_created_product` (`created_at`, `product_id`),
  INDEX `idx_sale_lines_created_vat` (`created_at`, `vat_rate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 20. Triggers de Transitions de Statut & Immuabilité des Ventes (Section 8.4)
DROP TRIGGER IF EXISTS `trg_pos_transactions_status_transition`;

DELIMITER $$

CREATE TRIGGER `trg_pos_transactions_status_transition`
BEFORE UPDATE ON `pos_transactions`
FOR EACH ROW
BEGIN
  IF OLD.status = 'cancelled' AND NEW.status <> 'cancelled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CANCELLED_TRANSACTION_IS_IMMUTABLE';
  END IF;

  IF OLD.status = 'refunded' AND NEW.status <> 'refunded' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'REFUNDED_TRANSACTION_IS_IMMUTABLE';
  END IF;

  IF OLD.status = 'completed' AND NEW.status NOT IN ('completed', 'cancelled', 'partially_refunded', 'refunded') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_TRANSACTION_STATUS_TRANSITION';
  END IF;

  IF OLD.status = 'partially_refunded' AND NEW.status NOT IN ('partially_refunded', 'refunded') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_TRANSACTION_STATUS_TRANSITION';
  END IF;
END $$

DELIMITER ;


-- 15. Sessions de Caisse Multi-Terminaux (Section 7)
CREATE TABLE IF NOT EXISTS `register_sessions` (
  `id` VARCHAR(64) PRIMARY KEY,
  `user_id` VARCHAR(64) NOT NULL,
  `terminal_id` VARCHAR(64) NOT NULL,
  `opened_at` VARCHAR(40) NOT NULL,
  `closed_at` VARCHAR(40) DEFAULT NULL,
  `opening_float` DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  `counted_cash_at_close` DECIMAL(12,3) DEFAULT NULL,
  `expected_cash_at_close` DECIMAL(12,3) DEFAULT NULL,
  `difference` DECIMAL(12,3) DEFAULT NULL,
  `status` ENUM('OPEN', 'CLOSED', 'FORCE_CLOSED') NOT NULL DEFAULT 'OPEN',
  `closed_by` VARCHAR(64) DEFAULT NULL,
  `close_reason` VARCHAR(255) DEFAULT NULL,
  `open_user_id` VARCHAR(64) GENERATED ALWAYS AS (IF(`status` = 'OPEN', `user_id`, NULL)) STORED,
  `open_terminal_id` VARCHAR(64) GENERATED ALWAYS AS (IF(`status` = 'OPEN', `terminal_id`, NULL)) STORED,
  UNIQUE KEY `uq_one_session_per_cashier` (`open_user_id`),
  UNIQUE KEY `uq_one_session_per_terminal` (`open_terminal_id`),
  INDEX `idx_reg_sessions_user` (`user_id`),
  INDEX `idx_reg_sessions_terminal` (`terminal_id`),
  INDEX `idx_reg_sessions_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 16. Événements de Tiroir-Caisse (Section 7.1)
CREATE TABLE IF NOT EXISTS `drawer_events` (
  `id` VARCHAR(64) PRIMARY KEY,
  `session_id` VARCHAR(64) NOT NULL,
  `terminal_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `type` ENUM('SALE_CASH', 'MANUAL_OPEN', 'FLOAT_OPEN', 'CLOSING_COUNT') NOT NULL,
  `sale_id` VARCHAR(64) DEFAULT NULL,
  `authorized_by` VARCHAR(64) DEFAULT NULL,
  `reason` VARCHAR(255) DEFAULT NULL,
  `created_at` VARCHAR(40) NOT NULL,
  INDEX `idx_drawer_events_session` (`session_id`),
  INDEX `idx_drawer_events_terminal` (`terminal_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TRIGGER IF EXISTS `trg_register_sessions_immutable_close`;
DROP TRIGGER IF EXISTS `trg_audit_log_no_update`;
DROP TRIGGER IF EXISTS `trg_audit_log_no_delete`;
DROP TRIGGER IF EXISTS `trg_drawer_events_no_update`;
DROP TRIGGER IF EXISTS `trg_drawer_events_no_delete`;

DELIMITER $$

CREATE TRIGGER `trg_register_sessions_immutable_close`
BEFORE UPDATE ON `register_sessions`
FOR EACH ROW
BEGIN
  IF OLD.status <> 'OPEN' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'REGISTER_SESSION_CLOSED_IMMUTABLE';
  END IF;
END $$

CREATE TRIGGER `trg_audit_log_no_update`
BEFORE UPDATE ON `pos_audit_logs`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_log is append-only';
END $$

CREATE TRIGGER `trg_audit_log_no_delete`
BEFORE DELETE ON `pos_audit_logs`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_log is append-only';
END $$

CREATE TRIGGER `trg_drawer_events_no_update`
BEFORE UPDATE ON `drawer_events`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'drawer_events is append-only';
END $$

CREATE TRIGGER `trg_drawer_events_no_delete`
BEFORE DELETE ON `drawer_events`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'drawer_events is append-only';
END $$

DELIMITER ;



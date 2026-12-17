CREATE TABLE IF NOT EXISTS `pos_sale_idempotency` (
  `idempotency_key` VARCHAR(64) PRIMARY KEY,
  `cashier_id` VARCHAR(64) NOT NULL,
  `sale_id` VARCHAR(64) DEFAULT NULL,
  `response_json` JSON DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_pos_sale_idempotency_sale` (`sale_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

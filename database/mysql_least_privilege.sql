-- ============================================================================
-- ARCADA POS TUNISIE — PRINCIPE DE MOINDRE PRIVILÈGE MYSQL (SECTION 10)
-- Défense en profondeur - Couche 1 :
--   L'utilisateur applicatif MySQL n'a STRICTEMENT que SELECT et INSERT
--   sur les journaux immuables (pos_audit_logs, stock_movements,
--   pos_stock_movements, drawer_events) — aucun droit UPDATE, DELETE,
--   DROP, ALTER ou TRIGGER.
--
-- Remplacer '${APP_DB_PASSWORD}' avant exécution en production.
-- ============================================================================

CREATE USER IF NOT EXISTS 'arcada_pos_app'@'%'
  IDENTIFIED BY '${APP_DB_PASSWORD}';

-- Révoquer tout privilège préalable par sécurité
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'arcada_pos_app'@'%';

-- Authentication/bootstrap and the restricted catalog API.
GRANT SELECT, INSERT, UPDATE ON `pos_db`.`pos_users` TO 'arcada_pos_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `pos_db`.`api_refresh_sessions` TO 'arcada_pos_app'@'%';
GRANT SELECT, UPDATE ON `pos_db`.`api_bootstrap_state` TO 'arcada_pos_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `pos_db`.`pos_categories` TO 'arcada_pos_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `pos_db`.`pos_products` TO 'arcada_pos_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `pos_db`.`pos_customers` TO 'arcada_pos_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `pos_db`.`pos_suppliers` TO 'arcada_pos_app'@'%';

FLUSH PRIVILEGES;

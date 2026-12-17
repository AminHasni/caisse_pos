CREATE TABLE IF NOT EXISTS `api_refresh_sessions` (
  `id` CHAR(36) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `rotated_at` DATETIME DEFAULT NULL,
  `revoked_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_api_refresh_token_hash` (`token_hash`),
  KEY `idx_api_refresh_user_expiry` (`user_id`, `expires_at`),
  CONSTRAINT `fk_api_refresh_user`
    FOREIGN KEY (`user_id`) REFERENCES `pos_users` (`id`)
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

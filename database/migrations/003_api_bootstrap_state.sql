CREATE TABLE IF NOT EXISTS `api_bootstrap_state` (
  `id` TINYINT UNSIGNED NOT NULL,
  `completed` TINYINT(1) NOT NULL DEFAULT 0,
  `completed_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `chk_api_bootstrap_singleton` CHECK (`id` = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `api_bootstrap_state` (`id`, `completed`) VALUES (1, 0);

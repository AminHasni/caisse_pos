-- Apply once to an existing pos_db after the base schema.
ALTER TABLE `pos_customers`
  ADD COLUMN `active` TINYINT(1) NOT NULL DEFAULT 1;

ALTER TABLE `pos_suppliers`
  ADD COLUMN `active` TINYINT(1) NOT NULL DEFAULT 1;

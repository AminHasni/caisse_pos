# ADR-001: Global Pricing Model (VAT-Inclusive vs VAT-Exclusive) and Smallest Currency Unit (Millimes)

## Status
Accepted

## Date
2026-12-10

## Context
Under Section 8.2 of the Arcada POS Tunisie architecture specification:
1. All monetary amounts must be stored as integers in the smallest currency unit (Millimes for Tunisian Dinar, 1 TND = 1,000 millimes) in `BIGINT` database columns, avoiding floating-point or double representations.
2. Prices must be stored VAT-inclusive (TTC) or VAT-exclusive (HT) according to a single, consistent global setting documented in an Architecture Decision Record (ADR) and applied uniformly across the platform.
3. VAT rates are stored per product with reference to a `vat_rates` table. On each sale line, a snapshot of unit price, VAT rate, product name, and barcode must be preserved so historic tickets never alter when catalog products change.
4. Line-item VAT must be rounded half-up to the smallest unit (1 millime), then summed per rate for the receipt fiscal breakdown. Total must equal the sum of rounded line totals.

## Decision
1. **Pricing Policy Choice: VAT-Inclusive (TTC / All Taxes Included) as Default**:
   - In Tunisian retail commerce (supermarkets, convenience stores, retail boutiques), Tunisian consumer protection and fiscal laws mandate that all prices presented on shelf labels and touchscreens to consumers must be expressed TTC (Toutes Taxes Comprises / VAT-inclusive).
   - Therefore, the system stores product catalog prices as **VAT-inclusive (TTC)** by default.
   - For B2B wholesale environments or specific enterprise configurations, the system supports a global configuration flag `PRICES_INCLUDE_VAT` in `pos_store_config` (boolean). When `PRICES_INCLUDE_VAT = true` (default), catalog prices are treated as TTC, and net HT amounts are derived via the canonical formula:
     $$\text{netHT} = \text{roundHalfUp}\left(\frac{\text{totalTTC}}{1 + \frac{\text{vatRate}}{100}}\right)$$
     $$\text{vat} = \text{totalTTC} - \text{netHT}$$
   - When `PRICES_INCLUDE_VAT = false`, catalog prices are treated as HT, and VAT is derived via:
     $$\text{vat} = \text{roundHalfUp}\left(\text{netHT} \times \frac{\text{vatRate}}{100}\right)$$
     $$\text{totalTTC} = \text{netHT} + \text{vat}$$

2. **Money Value Object**:
   - In application code, no arithmetic is ever performed on raw floating-point numbers.
   - All amounts are encapsulated within the immutable `Money` class, representing integer millimes (`bigint` or integer millimes `number`).
   - Rounding operations (including line VAT calculations and optional cash denomination rounding to 5 millimes) use a single, centralized `Money.roundHalfUp()` function.

3. **Sale Line Snapshots**:
   - Every completed checkout transaction persists immutable snapshots in `sale_lines` preserving `unit_price_millimes`, `vat_rate`, `product_name`, `barcode`, `vat_millimes`, and `line_total_millimes`.

## Consequences
- **Positive**: Strict fiscal accuracy, zero floating-point drift, full compliance with Tunisian tax regulations, immutable historical receipts, and predictable rounding across tickets, Z reports, and period accounting.
- **Trade-offs**: All components interacting with currency must construct or consume `Money` instances rather than performing raw JavaScript mathematical calculations.

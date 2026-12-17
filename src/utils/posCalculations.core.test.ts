import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CartItem } from '../types/pos';
import {
  calculateCartTotals,
  calculatePaymentBalance,
  FISCAL_STAMP_TND,
  formatCurrency,
  generateFiscalSignature,
  generateTicketNumber,
  requiresManagerApproval,
} from './posCalculations';

describe('POS fiscal calculations', () => {
  it('requires manager approval for sensitive cashier actions', () => {
    assert.equal(requiresManagerApproval('caissier', 'discount', 10), false);
    assert.equal(requiresManagerApproval('caissier', 'discount', 15), true);
    assert.equal(requiresManagerApproval('caissier', 'refund'), true);
    assert.equal(requiresManagerApproval('admin', 'refund'), false);
  });

  it('computes Tunisian multi-rate VAT at millime precision', () => {
    const cart: CartItem[] = [
      {
        id: 'c1', productId: 'p1', productName: 'Produit TVA 7%', barcode: '619001',
        unitPriceTTC: 10.7, appliedPriceTTC: 10.7, quantity: 2, unit: 'piece', vatRate: 7,
      },
      {
        id: 'c2', productId: 'p2', productName: 'Produit TVA 19%', barcode: '619002',
        unitPriceTTC: 11.9, appliedPriceTTC: 11.9, quantity: 1, unit: 'piece', vatRate: 19,
      },
    ];

    const totals = calculateCartTotals(cart, undefined, true);
    assert.equal(totals.subtotalHT, 30);
    assert.equal(totals.totalVAT, 3.3);
    assert.equal(totals.stampDuty, FISCAL_STAMP_TND);
    assert.equal(totals.totalTTC, 33.3);
  });

  it('calculates split-payment balance and change', () => {
    const partial = calculatePaymentBalance(25.5, [{ method: 'cash', amount: 10 }]);
    assert.equal(partial.isComplete, false);
    assert.equal(partial.remainingDue, 15.5);

    const overpaid = calculatePaymentBalance(25.5, [
      { method: 'card', amount: 15.5 }, { method: 'cash', amount: 20 },
    ]);
    assert.equal(overpaid.isComplete, true);
    assert.equal(overpaid.changeGiven, 10);
  });

  it('generates sequential ticket numbers and tamper-evident signatures', () => {
    const ticket = generateTicketNumber(1, 42, 2026);
    assert.equal(ticket, 'TKT-2026-C01-000042');
    assert.equal(
      generateFiscalSignature(ticket, 33.4, '2026-11-01T10:00:00.000Z', 'GENESIS'),
      generateFiscalSignature(ticket, 33.4, '2026-11-01T10:00:00.000Z', 'GENESIS')
    );
    assert.notEqual(
      generateFiscalSignature(ticket, 33.4, '2026-11-01T10:00:00.000Z', 'GENESIS'),
      generateFiscalSignature(ticket, 30.4, '2026-11-01T10:00:00.000Z', 'GENESIS')
    );
    assert.equal(formatCurrency(12.5, 'TND', 'fr'), '12.500 TND');
  });
});

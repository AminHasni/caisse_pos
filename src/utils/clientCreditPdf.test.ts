import test from 'node:test';
import assert from 'node:assert/strict';
import { AuditLogEntry, Customer, Transaction } from '../types/pos';
import { buildClientCreditHistory, formatDateTimeWithMin } from './clientCreditPdf';

test('formatDateTimeWithMin formate la date, l’heure et les minutes (JJ/MM/AAAA à HH:MM)', () => {
  const sample = new Date(2026, 11, 4, 9, 7, 45).toISOString();
  const formatted = formatDateTimeWithMin(sample);
  assert.equal(formatted.dateStr, '04/12/2026');
  assert.equal(formatted.timeStr, '09:07');
  assert.equal(formatted.dateTimeDisplay, '04/12/2026 à 09:07');
});

test('buildClientCreditHistory agrège crédits, paiements mixtes et règlements avec date/heure/min', () => {
  const customer: Customer = {
    id: 'cust_btp_1',
    name: 'Entreprise Trabelsi BTP',
    phone: '+216 98 111 222',
    customerType: 'entreprise',
    creditBalance: 130,
    creditLimit: 1000,
    voucherBalance: 25,
    gdprConsent: true,
    lastVisit: '2026-12-04',
  };

  const t1 = new Date(2026, 11, 4, 8, 15, 0).toISOString();
  const t2 = new Date(2026, 11, 4, 14, 42, 0).toISOString();

  const transactions: Transaction[] = [
    {
      id: 'TX-001',
      seqNumber: 1,
      posNumber: 1,
      timestamp: t1,
      cashierId: 'usr_01',
      cashierName: 'Amira Ben Salah',
      customerId: 'cust_btp_1',
      customerName: 'Entreprise Trabelsi BTP',
      items: [
        {
          id: 'ci_1',
          productId: 'p_1',
          productName: 'Perceuse Pro 18V',
          barcode: '6190001',
          quantity: 1,
          unit: 'piece',
          unitPriceTTC: 250,
          appliedPriceTTC: 250,
          vatRate: 19,
          discountPercent: 0,
        },
      ],
      subtotalHT: 210.084,
      totalVAT: 39.916,
      vatBreakdown: { 19: { ht: 210.084, vat: 39.916, ttc: 250 } },
      discountTotal: 0,
      stampDuty: 0,
      totalTTC: 250,
      payments: [
        { method: 'cash', amount: 50 },
        { method: 'credit', amount: 200 },
      ],
      amountTendered: 50,
      changeGiven: 0,
      status: 'completed',
      nf525Hash: 'h1',
      previousHash: 'h0',
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud_1',
      timestamp: t2,
      userId: 'usr_03',
      userName: 'Mehdi Gharbi',
      userRole: 'admin',
      action: 'CREDIT_SETTLED',
      details:
        '[cust_btp_1] Règlement crédit Entreprise Trabelsi BTP : 70.000 TND (Chèque — Chèque #4598) · Nouveau solde : 130.000 TND',
      severity: 'info',
    },
  ];

  const { entries, summary } = buildClientCreditHistory({
    customer,
    transactions,
    auditLogs,
  });

  assert.equal(entries.length, 2);
  // Trié du plus récent au plus ancien
  assert.equal(entries[0].kind, 'REGLEMENT_CREDIT');
  assert.equal(entries[0].dateStr, '04/12/2026');
  assert.equal(entries[0].timeStr, '14:42');
  assert.equal(entries[0].settlementAmount, 70);
  assert.equal(entries[0].resultingBalanceHint, 130);

  assert.equal(entries[1].kind, 'ACHAT_MIXTE');
  assert.equal(entries[1].dateStr, '04/12/2026');
  assert.equal(entries[1].timeStr, '08:15');
  assert.equal(entries[1].paidAmount, 50);
  assert.equal(entries[1].creditAddedAmount, 200);
  assert.match(entries[1].details, /Perceuse Pro 18V/);

  assert.equal(summary.totalPurchasesTTC, 250);
  assert.equal(summary.totalCreditTaken, 200);
  assert.equal(summary.totalImmediatePaid, 50);
  assert.equal(summary.totalCreditSettled, 70);
  assert.equal(summary.totalPaymentsReceived, 120);
  assert.equal(summary.currentCreditBalance, 130);
});

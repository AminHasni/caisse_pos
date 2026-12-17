import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStoreControlReport, createInitialTimeFilter } from './reportsEngine';
import { buildPeriodReportPdfDoc, buildZReportPdfDoc } from './reportsExport';
import { StoreConfig, Transaction, ZReport } from '../types/pos';

const SAMPLE_STORE: StoreConfig = {
  name: 'Quincaillerie El Amal',
  address: '12 Avenue Habib Bourguiba',
  city: 'Tunis',
  postalCode: '1000',
  phone: '71 000 000',
  email: 'contact@elamal.tn',
  siret: '1234567/A/M/000',
  vatNumber: 'TN1234567',
  currencySymbol: 'TND',
  country: 'Tunisie',
  posNumber: 1,
  applyStampDuty: true,
  preset: 'quincaillerie',
  receiptHeader: 'Quincaillerie El Amal',
  receiptFooter: 'Merci',
};

test('buildPeriodReportPdfDoc generates executive PDF with charts, cashier breakdown, and ticket journal', () => {
  const ref = new Date(2026, 11, 4, 16, 0);
  const filter = createInitialTimeFilter(ref);
  const txs: Transaction[] = [
    {
      id: 'TKT-2026-C01-000101',
      seqNumber: 101,
      posNumber: 1,
      timestamp: new Date(2026, 11, 4, 10, 15).toISOString(),
      cashierId: 'usr_01',
      cashierName: 'Amira Ben Salah',
      customerName: 'Entreprise BTP',
      items: [
        {
          id: 'i1',
          productId: 'p1',
          productName: 'Perceuse Sans Fil 20V Brushless',
          barcode: '619001',
          unitPriceTTC: 238,
          appliedPriceTTC: 238,
          quantity: 1,
          unit: 'piece',
          vatRate: 19,
        },
        {
          id: 'i2',
          productId: 'p2',
          productName: 'Coffret Mèches Béton',
          barcode: '619002',
          unitPriceTTC: 35.7,
          appliedPriceTTC: 35.7,
          quantity: 2,
          unit: 'pack',
          vatRate: 19,
        },
      ],
      subtotalHT: 260,
      totalVAT: 49.4,
      vatBreakdown: { 19: { ht: 260, vat: 49.4, ttc: 309.4 } },
      discountTotal: 0,
      stampDuty: 0,
      totalTTC: 309.4,
      payments: [
        { method: 'cash', amount: 200 },
        { method: 'card', amount: 109.4 },
      ],
      amountTendered: 200,
      changeGiven: 0,
      status: 'completed',
      nf525Hash: 'HASH_101',
      previousHash: 'GENESIS',
    },
  ];

  const report = computeStoreControlReport({
    transactions: txs,
    products: [
      {
        id: 'p1',
        barcode: '619001',
        name: 'Perceuse Sans Fil 20V Brushless',
        categoryId: 'cat1',
        priceHT: 200,
        vatRate: 19,
        priceTTC: 238,
        costPrice: 140,
        cmpCostPrice: 140,
        stockQuantity: 1,
        minStockAlert: 3,
        unit: 'piece',
        active: true,
        isStockTracked: true,
      },
    ],
    categories: [{ id: 'cat1', name: 'Électroportatif', active: true }],
    customers: [],
    suppliers: [],
    cashMovements: [],
    zReports: [],
    auditLogs: [],
    stockMovements: [],
    filter,
  });

  const { doc, filename } = buildPeriodReportPdfDoc({
    report,
    filter,
    storeConfig: SAMPLE_STORE,
    generatedBy: 'Admin Test',
    includeTicketJournal: true,
    activeFilterLabels: ['Caissier: Amira Ben Salah', 'Caisse: C01'],
  });

  assert.match(filename, /^rapport_controle_quincaillerie_el_amal_/);
  assert.ok(doc.getNumberOfPages() >= 1);
  const out = doc.output('arraybuffer');
  assert.ok(out.byteLength > 2500);
});

test('buildZReportPdfDoc generates executive Z closure PDF', () => {
  const zRep: ZReport = {
    id: 'Z-2026-C01-0008',
    timestamp: new Date(2026, 11, 4, 20, 30).toISOString(),
    shiftId: 'sh_08',
    posNumber: 1,
    cashierName: 'Amira Ben Salah',
    openingFloat: 150,
    cashInTotal: 0,
    cashOutTotal: 20,
    closingCashCounted: 430,
    expectedCash: 430,
    discrepancy: 0,
    totalRevenueHT: 420.168,
    totalVAT: 79.832,
    totalStampDuty: 1,
    totalRevenueTTC: 501,
    transactionCount: 6,
    returnsCount: 0,
    returnsTotalTTC: 0,
    paymentBreakdown: { cash: 300, card: 201, check: 0, other: 0 },
    vatBreakdown: { 19: { ht: 420.168, vat: 79.832, ttc: 500 } },
    nf525Hash: '9F86D081884C7D659A2FEAA0C55AD015A3BF4F1B2B0B822CD15D6C15B0F00A08',
  };

  const { doc, filename } = buildZReportPdfDoc({
    zReport: zRep,
    storeConfig: SAMPLE_STORE,
    generatedBy: 'Admin Test',
  });

  assert.equal(filename, 'Z-2026-C01-0008.pdf');
  assert.equal(doc.getNumberOfPages(), 1);
  const out = doc.output('arraybuffer');
  assert.ok(out.byteLength > 2000);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTwoColumnLine,
  formatReceiptItemLines,
  compileTransactionToEscPos,
} from './escposEngine';
import { Transaction, StoreConfig } from '../types/pos';

const mockStore: StoreConfig = {
  name: 'ARCADA MARKET TUNISIE',
  nameAr: 'فضاء أركادا التجاري',
  address: '42 Avenue Habib Bourguiba',
  city: 'Tunis',
  postalCode: '1001',
  country: 'Tunisie',
  phone: '+216 71 340 800',
  email: 'contact@arcada.tn',
  siret: '1489201/A/M/000',
  rneNumber: 'B0114892020',
  vatNumber: 'TN-1489201A',
  currencySymbol: 'TND',
  posNumber: 1,
  applyStampDuty: true,
  preset: 'alimentaire',
  receiptHeader: 'Bienvenue chez Arcada Market',
  receiptFooter: 'Merci de votre visite !',
};

const mockTx: Transaction = {
  id: 'TKT-2026-C01-000149',
  seqNumber: 149,
  posNumber: 1,
  timestamp: '2026-10-28T14:35:12.000Z',
  cashierId: 'u1',
  cashierName: 'Ines Ben Ali',
  items: [
    {
      id: 'ci1',
      productId: 'p1',
      productName: 'Huile Olive Vierge Extra Zaytuna 500ml',
      barcode: '619123456001',
      quantity: 1,
      vatRate: 7,
      unitPriceTTC: 18.5,
      appliedPriceTTC: 18.5,
      discountPercent: 0,
      unit: 'piece',
    },
  ],
  subtotalHT: 17.29,
  totalVAT: 1.21,
  vatBreakdown: {
    7: { ht: 17.29, vat: 1.21, ttc: 18.5 },
  },
  discountTotal: 0,
  stampDuty: 0.1,
  totalTTC: 18.6,
  payments: [{ method: 'cash', amount: 20.0 }],
  amountTendered: 20.0,
  changeGiven: 1.4,
  nf525Hash: 'TN-FISC-9F8A2D4C1E7B',
  previousHash: 'TN-FISC-000000000000',
  status: 'completed',
  reprintCount: 0,
};

test('formatTwoColumnLine enforces exact 48-col (80mm) and 32-col (58mm) widths', () => {
  const line48 = formatTwoColumnLine('NET TTC :', '39.400 TND', 48);
  assert.equal(line48.length, 48);
  assert.ok(line48.startsWith('NET TTC :'));
  assert.ok(line48.endsWith('39.400 TND'));

  const line32 = formatTwoColumnLine('NET TTC :', '39.400 TND', 32);
  assert.equal(line32.length, 32);
});

test('formatReceiptItemLines wraps long product names on 58mm (32 col) without truncating TND price', () => {
  const lines = formatReceiptItemLines(
    'Huile Olive Vierge Extra Zaytuna 500ml',
    '1',
    '18.500',
    '18.500',
    32,
    10
  );
  assert.ok(lines.length >= 2);
  assert.ok(lines.some((l) => l.includes('18.500')));
  assert.ok(lines.some((l) => l.includes('Remise ligne -10%')));
});

test('compileTransactionToEscPos includes ESC @ init, RJ11 drawer pulse for cash, and GS V partial cut', () => {
  const compiled = compileTransactionToEscPos(mockTx, mockStore, {
    paperWidth: '80mm',
    language: 'fr',
    compact: false,
  });

  assert.equal(compiled.columns, 48);
  assert.equal(compiled.printableDots, 576);
  assert.equal(compiled.drawerPulseIncluded, true);
  assert.ok(compiled.byteLength > 200);
  // Check ESC @ (0x1B 0x40) at start
  assert.equal(compiled.bytes[0], 0x1b);
  assert.equal(compiled.bytes[1], 0x40);
  // Check GS V 66 0 (0x1D 0x56 0x42 0x00) at end
  const len = compiled.bytes.length;
  assert.equal(compiled.bytes[len - 4], 0x1d);
  assert.equal(compiled.bytes[len - 3], 0x56);
  assert.equal(compiled.bytes[len - 2], 0x42);
  assert.equal(compiled.bytes[len - 1], 0x00);
});

test('compileTransactionToEscPos injects DUPLICATA banner on reprint and suppresses drawer on card-only', () => {
  const cardOnlyTx: Transaction = {
    ...mockTx,
    payments: [{ method: 'card', amount: 18.6 }],
    reprintCount: 2,
  };
  const compiled = compileTransactionToEscPos(cardOnlyTx, mockStore, {
    paperWidth: '58mm',
    language: 'fr',
    compact: true,
  });

  assert.equal(compiled.columns, 32);
  assert.equal(compiled.drawerPulseIncluded, false);
  assert.ok(compiled.textPreview.includes('DUPLICATA (COPIE #2)'));
});

test('compileTransactionToEscPos formats liter (L) and meter (m) quantities accurately', () => {
  const unitTx: Transaction = {
    ...mockTx,
    items: [
      {
        id: 'ci_liter',
        productId: 'prod_05',
        productName: 'Peinture Satinée',
        barcode: '619123456005',
        quantity: 2.5,
        vatRate: 19,
        unitPriceTTC: 14.5,
        appliedPriceTTC: 14.5,
        discountPercent: 0,
        unit: 'liter',
      },
      {
        id: 'ci_meter',
        productId: 'prod_04',
        productName: 'Cable R2V',
        barcode: '619123456004',
        quantity: 3.5,
        vatRate: 19,
        unitPriceTTC: 4.8,
        appliedPriceTTC: 4.8,
        discountPercent: 0,
        unit: 'meter',
      },
    ],
  };
  const compiled = compileTransactionToEscPos(unitTx, mockStore, {
    paperWidth: '80mm',
    language: 'fr',
    compact: false,
  });

  assert.ok(compiled.textPreview.includes('2.50L'));
  assert.ok(compiled.textPreview.includes('3.50m'));
});

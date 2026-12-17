import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStoreControlReport,
  createInitialTimeFilter,
  isTimestampInFilter,
  resolvePresetRange,
  TimeFilterState,
} from './reportsEngine';
import { Category, Customer, Product, Supplier, Transaction, ZReport } from '../types/pos';

const makeTx = (overrides: Partial<Transaction>): Transaction => ({
  id: 'TKT-2026-C01-000001',
  seqNumber: 1,
  posNumber: 1,
  timestamp: '2026-12-04T10:15:00.000Z',
  cashierId: 'usr_01',
  cashierName: 'Amira Ben Salah',
  items: [
    {
      id: 'ci_1',
      productId: 'prod_01',
      productName: 'Perceuse 20V',
      barcode: '619001',
      unitPriceTTC: 119,
      appliedPriceTTC: 119,
      quantity: 1,
      unit: 'piece',
      vatRate: 19,
    },
  ],
  subtotalHT: 100,
  totalVAT: 19,
  vatBreakdown: { 19: { ht: 100, vat: 19, ttc: 119 } },
  discountTotal: 0,
  stampDuty: 0,
  totalTTC: 119,
  payments: [{ method: 'cash', amount: 119 }],
  amountTendered: 120,
  changeGiven: 1,
  status: 'completed',
  nf525Hash: 'HASH_1',
  previousHash: 'GENESIS',
  ...overrides,
});

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'prod_01',
    barcode: '619001',
    name: 'Perceuse 20V',
    categoryId: 'cat_outillage',
    priceHT: 100,
    vatRate: 19,
    priceTTC: 119,
    costPrice: 70,
    cmpCostPrice: 70,
    stockQuantity: 10,
    minStockAlert: 3,
    unit: 'piece',
    active: true,
    isStockTracked: true,
  },
  {
    id: 'prod_02',
    barcode: '619002',
    name: 'Vis Inox (kg)',
    categoryId: 'cat_visserie',
    priceHT: 20,
    vatRate: 19,
    priceTTC: 23.8,
    costPrice: 12,
    cmpCostPrice: 12,
    stockQuantity: 2,
    minStockAlert: 5,
    unit: 'kg',
    active: true,
    isStockTracked: true,
  },
];

const SAMPLE_CATEGORIES: Category[] = [
  { id: 'cat_outillage', name: 'Outillage', active: true },
  { id: 'cat_visserie', name: 'Visserie', active: true },
];

const SAMPLE_CUSTOMERS: Customer[] = [
  {
    id: 'cust_01',
    name: 'Entreprise BTP',
    phone: '98000001',
    creditBalance: 250.5,
    creditLimit: 1000,
    voucherBalance: 0,
    gdprConsent: true,
  },
];

const SAMPLE_SUPPLIERS: Supplier[] = [
  {
    id: 'sup_01',
    name: 'SOTUCA Outillage',
    contactName: 'Sami',
    email: 'contact@sotuca.tn',
    phone: '71000000',
    balanceDueTND: 640,
  },
];

test('resolvePresetRange handles today, yesterday, this_week, this_month, last_month, and all', () => {
  const ref = new Date(2026, 11, 4, 15, 30); // Dec 4, 2026 (Friday)
  const today = resolvePresetRange('today', ref);
  assert.equal(today.startDate, '2026-12-04');
  assert.equal(today.endDate, '2026-12-04');
  assert.equal(today.startTime, '00:00');
  assert.equal(today.endTime, '23:59');

  const yesterday = resolvePresetRange('yesterday', ref);
  assert.equal(yesterday.startDate, '2026-12-03');
  assert.equal(yesterday.endDate, '2026-12-03');

  const week = resolvePresetRange('this_week', ref);
  assert.equal(week.startDate, '2026-11-30'); // Monday
  assert.equal(week.endDate, '2026-12-06'); // Sunday

  const month = resolvePresetRange('this_month', ref);
  assert.equal(month.startDate, '2026-12-01');
  assert.equal(month.endDate, '2026-12-31');

  const lastMonth = resolvePresetRange('last_month', ref);
  assert.equal(lastMonth.startDate, '2026-11-01');
  assert.equal(lastMonth.endDate, '2026-11-30');

  const all = resolvePresetRange('all', ref);
  assert.equal(all.startDate, '');
  assert.equal(all.endDate, '');
});

test('isTimestampInFilter filters down to exact minute precision', () => {
  const filter: TimeFilterState = {
    preset: 'custom',
    startDate: '2026-12-04',
    startTime: '08:30',
    endDate: '2026-12-04',
    endTime: '12:15',
    registerFilter: 'all',
    cashierFilter: 'all',
    paymentFilter: 'all',
    statusFilter: 'all',
  };

  const before = new Date(2026, 11, 4, 8, 29, 59).toISOString();
  const insideStart = new Date(2026, 11, 4, 8, 30, 0).toISOString();
  const insideEnd = new Date(2026, 11, 4, 12, 15, 45).toISOString();
  const after = new Date(2026, 11, 4, 12, 16, 0).toISOString();

  assert.equal(isTimestampInFilter(before, filter), false);
  assert.equal(isTimestampInFilter(insideStart, filter), true);
  assert.equal(isTimestampInFilter(insideEnd, filter), true);
  assert.equal(isTimestampInFilter(after, filter), false);
});

test('computeStoreControlReport calculates revenue, margin, payments, low stock, and adaptive chart', () => {
  const refDate = new Date(2026, 11, 4, 14, 0);
  const filter = createInitialTimeFilter(refDate);

  const tx1 = makeTx({
    id: 'TKT-1',
    timestamp: new Date(2026, 11, 4, 9, 10).toISOString(),
    subtotalHT: 100,
    totalVAT: 19,
    totalTTC: 119,
    payments: [{ method: 'cash', amount: 119 }],
  });
  const tx2 = makeTx({
    id: 'TKT-2',
    posNumber: 2,
    cashierId: 'usr_02',
    cashierName: 'Karim Trabelsi',
    timestamp: new Date(2026, 11, 4, 11, 40).toISOString(),
    items: [
      {
        id: 'ci_2',
        productId: 'prod_02',
        productName: 'Vis Inox (kg)',
        barcode: '619002',
        unitPriceTTC: 23.8,
        appliedPriceTTC: 23.8,
        quantity: 2,
        unit: 'kg',
        vatRate: 19,
      },
    ],
    subtotalHT: 40,
    totalVAT: 7.6,
    vatBreakdown: { 19: { ht: 40, vat: 7.6, ttc: 47.6 } },
    totalTTC: 47.6,
    payments: [{ method: 'credit', amount: 47.6 }],
  });
  const txYesterday = makeTx({
    id: 'TKT-OLD',
    timestamp: new Date(2026, 11, 3, 16, 0).toISOString(),
    totalTTC: 500,
    subtotalHT: 420.168,
    totalVAT: 79.832,
  });

  const zRep: ZReport = {
    id: 'Z-2026-C01-0001',
    timestamp: new Date(2026, 11, 4, 19, 0).toISOString(),
    shiftId: 'sh_1',
    posNumber: 1,
    cashierName: 'Amira Ben Salah',
    openingFloat: 100,
    closingCashCounted: 219,
    expectedCash: 219,
    discrepancy: 0,
    totalRevenueHT: 100,
    totalVAT: 19,
    totalRevenueTTC: 119,
    transactionCount: 1,
    returnsCount: 0,
    returnsTotalTTC: 0,
    paymentBreakdown: { cash: 119, card: 0, check: 0, other: 0 },
    vatBreakdown: { 19: { ht: 100, vat: 19, ttc: 119 } },
    nf525Hash: 'Z_HASH',
  };

  const report = computeStoreControlReport({
    transactions: [tx1, tx2, txYesterday],
    products: SAMPLE_PRODUCTS,
    categories: SAMPLE_CATEGORIES,
    customers: SAMPLE_CUSTOMERS,
    suppliers: SAMPLE_SUPPLIERS,
    cashMovements: [],
    zReports: [zRep],
    auditLogs: [],
    stockMovements: [],
    filter,
  });

  // Excludes yesterday's ticket
  assert.equal(report.completedCount, 2);
  assert.equal(report.totalRevenueTTC, 166.6);
  assert.equal(report.totalRevenueHT, 140);
  // Estimated cost: 70*1 + 12*2 = 94 HT -> Margin HT = 140 - 94 = 46 HT
  assert.equal(report.estimatedCostHT, 94);
  assert.equal(report.grossMarginHT, 46);
  assert.equal(report.payments.cash, 119);
  assert.equal(report.payments.credit, 47.6);
  assert.equal(report.collectedNowTTC, 119);
  assert.equal(report.lowStockProducts.length, 1);
  assert.equal(report.totalCustomerCreditDue, 250.5);
  assert.equal(report.totalSupplierDebtDue, 640);
  assert.equal(report.chartGranularity, 'hour');
  assert.equal(report.filteredZReports.length, 1);
  assert.equal(report.topProducts[0].productId, 'prod_01');
  assert.equal(report.cashierPerformance.length, 2);
});

test('resolvePresetRange handles last_15_min and last_1_hour with minute precision', () => {
  const ref = new Date(2026, 11, 4, 10, 5); // 10:05
  const r15 = resolvePresetRange('last_15_min', ref);
  assert.equal(r15.startDate, '2026-12-04');
  assert.equal(r15.startTime, '09:50');
  assert.equal(r15.endDate, '2026-12-04');
  assert.equal(r15.endTime, '10:05');

  const r1h = resolvePresetRange('last_1_hour', ref);
  assert.equal(r1h.startDate, '2026-12-04');
  assert.equal(r1h.startTime, '09:05');
  assert.equal(r1h.endDate, '2026-12-04');
  assert.equal(r1h.endTime, '10:05');
});

test('computeStoreControlReport supports advanced filtering, sorting, detailedSaleLines, and filteredSummary', () => {
  const refDate = new Date(2026, 11, 4, 18, 0);
  const baseFilter = createInitialTimeFilter(refDate);

  const tx1 = makeTx({
    id: 'TKT-101',
    posNumber: 1,
    cashierId: 'usr_01',
    cashierName: 'Amira Ben Salah',
    timestamp: new Date(2026, 11, 4, 9, 12).toISOString(),
    subtotalHT: 100,
    totalVAT: 19,
    totalTTC: 119,
    payments: [{ method: 'cash', amount: 119 }],
  });

  const tx2 = makeTx({
    id: 'TKT-102',
    posNumber: 2,
    cashierId: 'usr_02',
    cashierName: 'Karim Trabelsi',
    customerId: 'cust_01',
    customerName: 'Entreprise BTP',
    timestamp: new Date(2026, 11, 4, 14, 45).toISOString(),
    items: [
      {
        id: 'ci_2',
        productId: 'prod_02',
        productName: 'Vis Inox (kg)',
        barcode: '619002',
        unitPriceTTC: 23.8,
        appliedPriceTTC: 23.8,
        quantity: 3,
        unit: 'kg',
        vatRate: 19,
      },
    ],
    subtotalHT: 60,
    totalVAT: 11.4,
    vatBreakdown: { 19: { ht: 60, vat: 11.4, ttc: 71.4 } },
    totalTTC: 71.4,
    payments: [{ method: 'card', amount: 71.4 }],
  });

  const tx3 = makeTx({
    id: 'TKT-103',
    posNumber: 1,
    cashierId: 'usr_01',
    cashierName: 'Amira Ben Salah',
    timestamp: new Date(2026, 11, 4, 16, 20).toISOString(),
    status: 'cancelled',
    subtotalHT: 100,
    totalVAT: 19,
    totalTTC: 119,
    payments: [{ method: 'cash', amount: 119 }],
  });

  // Category filter: Visserie -> matches only tx2
  const catReport = computeStoreControlReport({
    transactions: [tx1, tx2, tx3],
    products: SAMPLE_PRODUCTS,
    categories: SAMPLE_CATEGORIES,
    customers: SAMPLE_CUSTOMERS,
    suppliers: SAMPLE_SUPPLIERS,
    cashMovements: [],
    zReports: [],
    auditLogs: [],
    stockMovements: [],
    filter: { ...baseFilter, categoryFilter: 'cat_visserie' },
  });
  assert.equal(catReport.filteredTransactions.length, 1);
  assert.equal(catReport.filteredTransactions[0].id, 'TKT-102');
  assert.equal(catReport.detailedSaleLines.length, 1);
  assert.equal(catReport.detailedSaleLines[0].categoryName, 'Visserie');
  assert.equal(catReport.detailedSaleLines[0].timeStr, '14:45');
  assert.equal(catReport.filteredSummary.itemsCount, 3);
  assert.equal(catReport.filteredSummary.totalTTC, 71.4);

  // Customer filter: walk_in + status completed -> matches only tx1
  const walkInReport = computeStoreControlReport({
    transactions: [tx1, tx2, tx3],
    products: SAMPLE_PRODUCTS,
    categories: SAMPLE_CATEGORIES,
    customers: SAMPLE_CUSTOMERS,
    suppliers: SAMPLE_SUPPLIERS,
    cashMovements: [],
    zReports: [],
    auditLogs: [],
    stockMovements: [],
    filter: { ...baseFilter, customerFilter: 'walk_in', statusFilter: 'completed' },
  });
  assert.equal(walkInReport.filteredTransactions.length, 1);
  assert.equal(walkInReport.filteredTransactions[0].id, 'TKT-101');

  // Min/Max TTC + sortBy amount_asc + searchQuery
  const amountSortedReport = computeStoreControlReport({
    transactions: [tx1, tx2, tx3],
    products: SAMPLE_PRODUCTS,
    categories: SAMPLE_CATEGORIES,
    customers: SAMPLE_CUSTOMERS,
    suppliers: SAMPLE_SUPPLIERS,
    cashMovements: [],
    zReports: [],
    auditLogs: [],
    stockMovements: [],
    filter: { ...baseFilter, minAmount: '70', maxAmount: '100', sortBy: 'amount_asc' },
    searchQuery: 'Entreprise',
  });
  assert.equal(amountSortedReport.filteredTransactions.length, 1);
  assert.equal(amountSortedReport.filteredTransactions[0].id, 'TKT-102');

  const multiSortReport = computeStoreControlReport({
    transactions: [tx1, tx2],
    products: SAMPLE_PRODUCTS,
    categories: SAMPLE_CATEGORIES,
    customers: SAMPLE_CUSTOMERS,
    suppliers: SAMPLE_SUPPLIERS,
    cashMovements: [],
    zReports: [],
    auditLogs: [],
    stockMovements: [],
    filter: { ...baseFilter, sortBy: 'items_desc' },
  });
  assert.equal(multiSortReport.filteredTransactions[0].id, 'TKT-102'); // qty 3 vs qty 1
  assert.equal(multiSortReport.filteredTransactions[1].id, 'TKT-101');
});


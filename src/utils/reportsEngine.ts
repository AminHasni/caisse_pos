import {
  AuditLogEntry,
  CashMovement,
  Category,
  Customer,
  Product,
  StockMovement,
  Supplier,
  Transaction,
  ZReport,
} from '../types/pos';
import { formatDateTimeWithMin } from './clientCreditPdf';

export type PeriodPresetId =
  | 'last_15_min'
  | 'last_1_hour'
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_7_days'
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'all'
  | 'custom';

export type ReportSortBy = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc' | 'items_desc';

export interface TimeFilterState {
  preset: PeriodPresetId;
  startDate: string; // YYYY-MM-DD or ''
  startTime: string; // HH:MM
  endDate: string; // YYYY-MM-DD or ''
  endTime: string; // HH:MM
  registerFilter: string; // 'all' | '1' | '2' ...
  cashierFilter: string; // 'all' | userId
  paymentFilter: 'all' | 'cash' | 'card' | 'credit' | 'mobile' | 'check' | 'other';
  statusFilter: 'all' | 'completed' | 'cancelled' | 'refunded';
  categoryFilter?: string; // 'all' | categoryId
  customerFilter?: string; // 'all' | 'walk_in' | customerId
  minAmount?: string; // '' or numeric string
  maxAmount?: string; // '' or numeric string
  sortBy?: ReportSortBy;
}

export interface DetailedSaleLine {
  lineKey: string;
  transactionId: string;
  timestamp: string;
  dateStr: string;
  timeStr: string;
  posNumber: number;
  cashierId: string;
  cashierName: string;
  customerName: string;
  status: Transaction['status'];
  paymentSummary: string;
  productId: string;
  productName: string;
  barcode: string;
  categoryId: string;
  categoryName: string;
  quantity: number;
  unit: string;
  unitPriceTTC: number;
  appliedPriceTTC: number;
  discountPercent: number;
  vatRate: number;
  lineTotalTTC: number;
  estimatedMarginHT: number;
}

export interface ChartBucket {
  key: string;
  label: string;
  revenueTTC: number;
  ticketCount: number;
}

export interface ProductSalesMetric {
  productId: string;
  productName: string;
  barcode: string;
  unit: string;
  quantitySold: number;
  revenueTTC: number;
  revenueHT: number;
  estimatedCostHT: number;
  marginHT: number;
  marginPercent: number;
  currentStock: number | null;
}

export interface CategorySalesMetric {
  categoryId: string;
  categoryName: string;
  itemsSold: number;
  revenueTTC: number;
  sharePercent: number;
}

export interface CashierSalesMetric {
  cashierId: string;
  cashierName: string;
  posNumber: number;
  ticketCount: number;
  cancelledCount: number;
  revenueTTC: number;
  cashTTC: number;
  cardTTC: number;
  creditTTC: number;
}

export interface StoreControlReport {
  periodLabel: string;
  windowStartMs: number | null;
  windowEndMs: number | null;
  periodTransactions: Transaction[];
  filteredTransactions: Transaction[];
  completedTransactions: Transaction[];
  cancelledOrRefundedTransactions: Transaction[];
  filteredCashMovements: CashMovement[];
  filteredZReports: ZReport[];
  filteredAuditLogs: AuditLogEntry[];
  filteredStockMovements: StockMovement[];
  totalRevenueTTC: number;
  totalRevenueHT: number;
  totalVAT: number;
  totalStampDuty: number;
  totalDiscount: number;
  estimatedCostHT: number;
  grossMarginHT: number;
  grossMarginPercent: number;
  completedCount: number;
  cancelledCount: number;
  cancelledTotalTTC: number;
  avgBasketTTC: number;
  payments: {
    cash: number;
    card: number;
    mobile: number;
    check: number;
    credit: number;
    voucher: number;
    loyalty: number;
    other: number;
  };
  collectedNowTTC: number;
  creditSalesTTC: number;
  creditSettledInPeriod: number;
  cashInTotal: number;
  cashOutTotal: number;
  netDrawerCashFlow: number;
  vatByRate: Array<{ rate: number; ht: number; vat: number; ttc: number }>;
  chartGranularity: 'hour' | 'day' | 'month';
  chartSeries: ChartBucket[];
  peakBucket: ChartBucket | null;
  topProducts: ProductSalesMetric[];
  categoryPerformance: CategorySalesMetric[];
  cashierPerformance: CashierSalesMetric[];
  lowStockProducts: Product[];
  outOfStockCount: number;
  stockValuationCostHT: number;
  stockValuationRetailTTC: number;
  totalCustomerCreditDue: number;
  customersWithCreditCount: number;
  totalSupplierDebtDue: number;
  stockReceptionsInPeriodCount: number;
  stockBreakageLossInPeriodCount: number;
  detailedSaleLines: DetailedSaleLine[];
  filteredSummary: {
    ticketCount: number;
    itemsCount: number;
    subtotalHT: number;
    totalVAT: number;
    stampDuty: number;
    discountTotal: number;
    totalTTC: number;
    estimatedMarginHT: number;
  };
}

const round3 = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000;

export function toLocalDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function toLocalTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function resolvePresetRange(
  preset: PeriodPresetId,
  referenceNow: Date = new Date()
): { startDate: string; startTime: string; endDate: string; endTime: string } {
  const ref = new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate());

  if (preset === 'last_15_min') {
    const start = new Date(referenceNow.getTime() - 15 * 60 * 1000);
    return {
      startDate: toLocalDateInputValue(start),
      startTime: toLocalTimeInputValue(start),
      endDate: toLocalDateInputValue(referenceNow),
      endTime: toLocalTimeInputValue(referenceNow),
    };
  }

  if (preset === 'last_1_hour') {
    const start = new Date(referenceNow.getTime() - 60 * 60 * 1000);
    return {
      startDate: toLocalDateInputValue(start),
      startTime: toLocalTimeInputValue(start),
      endDate: toLocalDateInputValue(referenceNow),
      endTime: toLocalTimeInputValue(referenceNow),
    };
  }

  if (preset === 'all') {
    return { startDate: '', startTime: '00:00', endDate: '', endTime: '23:59' };
  }

  if (preset === 'today') {
    const d = toLocalDateInputValue(ref);
    return { startDate: d, startTime: '00:00', endDate: d, endTime: '23:59' };
  }

  if (preset === 'yesterday') {
    const y = new Date(ref);
    y.setDate(y.getDate() - 1);
    const d = toLocalDateInputValue(y);
    return { startDate: d, startTime: '00:00', endDate: d, endTime: '23:59' };
  }

  if (preset === 'this_week') {
    const day = ref.getDay(); // 0=Sun, 1=Mon
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(ref);
    monday.setDate(ref.getDate() + diffToMonday);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return {
      startDate: toLocalDateInputValue(monday),
      startTime: '00:00',
      endDate: toLocalDateInputValue(sunday),
      endTime: '23:59',
    };
  }

  if (preset === 'last_7_days') {
    const start = new Date(ref);
    start.setDate(ref.getDate() - 6);
    return {
      startDate: toLocalDateInputValue(start),
      startTime: '00:00',
      endDate: toLocalDateInputValue(ref),
      endTime: '23:59',
    };
  }

  if (preset === 'this_month') {
    const start = new Date(ref.getFullYear(), ref.getMonth(), 1);
    const end = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
    return {
      startDate: toLocalDateInputValue(start),
      startTime: '00:00',
      endDate: toLocalDateInputValue(end),
      endTime: '23:59',
    };
  }

  if (preset === 'last_month') {
    const start = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
    const end = new Date(ref.getFullYear(), ref.getMonth(), 0);
    return {
      startDate: toLocalDateInputValue(start),
      startTime: '00:00',
      endDate: toLocalDateInputValue(end),
      endTime: '23:59',
    };
  }

  if (preset === 'this_quarter') {
    const qMonth = Math.floor(ref.getMonth() / 3) * 3;
    const start = new Date(ref.getFullYear(), qMonth, 1);
    const end = new Date(ref.getFullYear(), qMonth + 3, 0);
    return {
      startDate: toLocalDateInputValue(start),
      startTime: '00:00',
      endDate: toLocalDateInputValue(end),
      endTime: '23:59',
    };
  }

  // this_year (and fallback for custom)
  const start = new Date(ref.getFullYear(), 0, 1);
  const end = new Date(ref.getFullYear(), 11, 31);
  return {
    startDate: toLocalDateInputValue(start),
    startTime: '00:00',
    endDate: toLocalDateInputValue(end),
    endTime: '23:59',
  };
}

export function createInitialTimeFilter(referenceNow: Date = new Date()): TimeFilterState {
  const range = resolvePresetRange('today', referenceNow);
  return {
    preset: 'today',
    ...range,
    registerFilter: 'all',
    cashierFilter: 'all',
    paymentFilter: 'all',
    statusFilter: 'all',
    categoryFilter: 'all',
    customerFilter: 'all',
    minAmount: '',
    maxAmount: '',
    sortBy: 'date_desc',
  };
}

export function parseLocalBoundaryMs(
  dateStr: string,
  timeStr: string,
  isEnd: boolean
): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  const safeTime = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : isEnd ? '23:59' : '00:00';
  const [hour, minute] = safeTime.split(':').map(Number);
  const sec = isEnd ? 59 : 0;
  const ms = isEnd ? 999 : 0;
  const d = new Date(year, month - 1, day, hour, minute, sec, ms);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export function isTimestampInFilter(
  isoTimestamp: string | undefined,
  filter: Pick<TimeFilterState, 'preset' | 'startDate' | 'startTime' | 'endDate' | 'endTime'>
): boolean {
  if (!isoTimestamp) return false;
  const ts = new Date(isoTimestamp).getTime();
  if (Number.isNaN(ts)) return false;
  if (filter.preset === 'all' && !filter.startDate && !filter.endDate) {
    return true;
  }

  const startMs = parseLocalBoundaryMs(filter.startDate, filter.startTime, false);
  const endMs = parseLocalBoundaryMs(filter.endDate, filter.endTime, true);

  if (startMs !== null && ts < startMs) return false;
  if (endMs !== null && ts > endMs) return false;
  return true;
}

export function formatDisplayDate(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

export function formatFilterWindowLabel(filter: TimeFilterState, isAr = false): string {
  if (filter.preset === 'all' && !filter.startDate && !filter.endDate) {
    return isAr ? 'كل الفترات (السجل الكامل)' : 'Tout l’historique complet';
  }
  const startPart = filter.startDate
    ? `${formatDisplayDate(filter.startDate)} ${filter.startTime || '00:00'}`
    : '…';
  const endPart = filter.endDate
    ? `${formatDisplayDate(filter.endDate)} ${filter.endTime || '23:59'}`
    : '…';
  return isAr ? `من ${startPart} إلى ${endPart}` : `Du ${startPart} au ${endPart}`;
}

function buildAdaptiveChartSeries(
  completedTx: Transaction[],
  windowStartMs: number | null,
  windowEndMs: number | null,
  filter: TimeFilterState
): { granularity: 'hour' | 'day' | 'month'; buckets: ChartBucket[]; peakBucket: ChartBucket | null } {
  let effStart = windowStartMs;
  let effEnd = windowEndMs;

  if (effStart === null || effEnd === null) {
    const timestamps = completedTx
      .map((t) => new Date(t.timestamp).getTime())
      .filter((n) => !Number.isNaN(n));
    if (timestamps.length > 0) {
      effStart = effStart ?? Math.min(...timestamps);
      effEnd = effEnd ?? Math.max(...timestamps);
    } else {
      const now = new Date();
      effStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime();
      effEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime();
    }
  }

  const spanHours = Math.max(1, (effEnd - effStart) / (1000 * 60 * 60));
  const pad = (n: number) => String(n).padStart(2, '0');

  if (spanHours <= 48) {
    // Hourly buckets
    const startHour =
      filter.startDate && filter.startDate === filter.endDate && /^\d{2}:\d{2}$/.test(filter.startTime)
        ? Math.min(23, Math.max(0, Number(filter.startTime.split(':')[0])))
        : 0;
    const endHour =
      filter.startDate && filter.startDate === filter.endDate && /^\d{2}:\d{2}$/.test(filter.endTime)
        ? Math.min(23, Math.max(startHour, Number(filter.endTime.split(':')[0])))
        : 23;

    // If full day default 00..23, focus on business hours 07..22 plus any tx outside that window
    let minH = startHour;
    let maxH = endHour;
    if (startHour === 0 && endHour === 23) {
      minH = 7;
      maxH = 21;
      for (const tx of completedTx) {
        const h = new Date(tx.timestamp).getHours();
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
      }
    }

    const bucketMap = new Map<number, ChartBucket>();
    for (let h = minH; h <= maxH; h++) {
      bucketMap.set(h, {
        key: `h_${h}`,
        label: `${pad(h)}h`,
        revenueTTC: 0,
        ticketCount: 0,
      });
    }

    for (const tx of completedTx) {
      const h = new Date(tx.timestamp).getHours();
      const b = bucketMap.get(h);
      if (b) {
        b.revenueTTC = round3(b.revenueTTC + tx.totalTTC);
        b.ticketCount += 1;
      } else {
        bucketMap.set(h, {
          key: `h_${h}`,
          label: `${pad(h)}h`,
          revenueTTC: round3(tx.totalTTC),
          ticketCount: 1,
        });
      }
    }

    const buckets = Array.from(bucketMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v);
    const peakBucket =
      buckets.reduce<ChartBucket | null>(
        (best, cur) => (cur.revenueTTC > (best?.revenueTTC ?? 0) ? cur : best),
        null
      ) || null;

    return { granularity: 'hour', buckets, peakBucket };
  }

  if (spanHours <= 35 * 24) {
    // Daily buckets
    const startDay = new Date(effStart);
    startDay.setHours(0, 0, 0, 0);
    const endDay = new Date(effEnd);
    endDay.setHours(0, 0, 0, 0);

    const bucketMap = new Map<string, ChartBucket>();
    const cursor = new Date(startDay);
    let safety = 0;
    while (cursor <= endDay && safety < 40) {
      const key = `${cursor.getFullYear()}-${pad(cursor.getMonth() + 1)}-${pad(cursor.getDate())}`;
      bucketMap.set(key, {
        key,
        label: `${pad(cursor.getDate())}/${pad(cursor.getMonth() + 1)}`,
        revenueTTC: 0,
        ticketCount: 0,
      });
      cursor.setDate(cursor.getDate() + 1);
      safety++;
    }

    for (const tx of completedTx) {
      const d = new Date(tx.timestamp);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const existing = bucketMap.get(key);
      if (existing) {
        existing.revenueTTC = round3(existing.revenueTTC + tx.totalTTC);
        existing.ticketCount += 1;
      } else {
        bucketMap.set(key, {
          key,
          label: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`,
          revenueTTC: round3(tx.totalTTC),
          ticketCount: 1,
        });
      }
    }

    const buckets = Array.from(bucketMap.values());
    const peakBucket =
      buckets.reduce<ChartBucket | null>(
        (best, cur) => (cur.revenueTTC > (best?.revenueTTC ?? 0) ? cur : best),
        null
      ) || null;

    return { granularity: 'day', buckets, peakBucket };
  }

  // Monthly buckets
  const monthNames = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
  const startMonth = new Date(effStart);
  startMonth.setDate(1);
  startMonth.setHours(0, 0, 0, 0);
  const endMonth = new Date(effEnd);
  endMonth.setDate(1);
  endMonth.setHours(0, 0, 0, 0);

  const bucketMap = new Map<string, ChartBucket>();
  const cursor = new Date(startMonth);
  let safety = 0;
  while (cursor <= endMonth && safety < 24) {
    const key = `${cursor.getFullYear()}-${pad(cursor.getMonth() + 1)}`;
    bucketMap.set(key, {
      key,
      label: `${monthNames[cursor.getMonth()]} ${String(cursor.getFullYear()).slice(-2)}`,
      revenueTTC: 0,
      ticketCount: 0,
    });
    cursor.setMonth(cursor.getMonth() + 1);
    safety++;
  }

  for (const tx of completedTx) {
    const d = new Date(tx.timestamp);
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    const existing = bucketMap.get(key);
    if (existing) {
      existing.revenueTTC = round3(existing.revenueTTC + tx.totalTTC);
      existing.ticketCount += 1;
    } else {
      bucketMap.set(key, {
        key,
        label: `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`,
        revenueTTC: round3(tx.totalTTC),
        ticketCount: 1,
      });
    }
  }

  const buckets = Array.from(bucketMap.values());
  const peakBucket =
    buckets.reduce<ChartBucket | null>(
      (best, cur) => (cur.revenueTTC > (best?.revenueTTC ?? 0) ? cur : best),
      null
    ) || null;

  return { granularity: 'month', buckets, peakBucket };
}

export function computeStoreControlReport(params: {
  transactions: Transaction[];
  products: Product[];
  categories: Category[];
  customers: Customer[];
  suppliers: Supplier[];
  cashMovements: CashMovement[];
  zReports: ZReport[];
  auditLogs: AuditLogEntry[];
  stockMovements: StockMovement[];
  filter: TimeFilterState;
  searchQuery?: string;
  isAr?: boolean;
}): StoreControlReport {
  const {
    transactions,
    products,
    categories,
    customers,
    suppliers,
    cashMovements,
    zReports,
    auditLogs,
    stockMovements,
    filter,
    searchQuery = '',
    isAr = false,
  } = params;

  const productById = new Map<string, Product>();
  products.forEach((p) => productById.set(p.id, p));

  const categoryById = new Map<string, Category>();
  categories.forEach((c) => categoryById.set(c.id, c));

  const windowStartMs =
    filter.preset === 'all' && !filter.startDate
      ? null
      : parseLocalBoundaryMs(filter.startDate, filter.startTime, false);
  const windowEndMs =
    filter.preset === 'all' && !filter.endDate
      ? null
      : parseLocalBoundaryMs(filter.endDate, filter.endTime, true);

  const matchesRegisterAndCashier = (posNum?: number, cashierId?: string) => {
    if (filter.registerFilter !== 'all' && String(posNum || 1) !== filter.registerFilter) {
      return false;
    }
    if (filter.cashierFilter !== 'all' && cashierId !== filter.cashierFilter) {
      return false;
    }
    return true;
  };

  const categoryFilter = filter.categoryFilter || 'all';
  const customerFilter = filter.customerFilter || 'all';
  const minAmtRaw = (filter.minAmount || '').trim();
  const maxAmtRaw = (filter.maxAmount || '').trim();
  const minAmt = minAmtRaw !== '' && !Number.isNaN(Number(minAmtRaw)) ? Number(minAmtRaw) : null;
  const maxAmt = maxAmtRaw !== '' && !Number.isNaN(Number(maxAmtRaw)) ? Number(maxAmtRaw) : null;
  const q = searchQuery.trim().toLowerCase();

  const matchesAdvancedTxCriteria = (tx: Transaction): boolean => {
    if (filter.paymentFilter !== 'all') {
      const hasMethod = tx.payments.some((p) => {
        if (filter.paymentFilter === 'other') {
          return p.method === 'voucher' || p.method === 'loyalty';
        }
        return p.method === filter.paymentFilter;
      });
      if (!hasMethod) return false;
    }

    if (categoryFilter !== 'all') {
      const hasCat = tx.items.some((it) => {
        const prod = productById.get(it.productId);
        return (prod?.categoryId || 'cat_other') === categoryFilter;
      });
      if (!hasCat) return false;
    }

    if (customerFilter !== 'all') {
      if (customerFilter === 'walk_in') {
        if (tx.customerId) return false;
      } else if (tx.customerId !== customerFilter) {
        return false;
      }
    }

    if (minAmt !== null && tx.totalTTC < minAmt) return false;
    if (maxAmt !== null && tx.totalTTC > maxAmt) return false;

    if (q) {
      const hitId = tx.id.toLowerCase().includes(q);
      const hitCashier = tx.cashierName.toLowerCase().includes(q);
      const hitCustomer = (tx.customerName || '').toLowerCase().includes(q);
      const hitRegister = `c0${tx.posNumber || 1}`.includes(q);
      const hitNotes = (tx.notes || '').toLowerCase().includes(q);
      const hitPayment = tx.payments.some((p) => p.method.toLowerCase().includes(q));
      const hitItem = tx.items.some((it) => {
        const prod = productById.get(it.productId);
        const catObj = prod ? categoryById.get(prod.categoryId) : undefined;
        return (
          it.productName.toLowerCase().includes(q) ||
          (it.barcode || '').toLowerCase().includes(q) ||
          (catObj?.name || '').toLowerCase().includes(q)
        );
      });
      if (!hitId && !hitCashier && !hitCustomer && !hitRegister && !hitNotes && !hitPayment && !hitItem) {
        return false;
      }
    }

    return true;
  };

  // Period-scoped transactions (respects time + register + cashier + advanced criteria)
  const periodTransactions = transactions
    .filter(
      (tx) =>
        isTimestampInFilter(tx.timestamp, filter) &&
        matchesRegisterAndCashier(tx.posNumber, tx.cashierId) &&
        matchesAdvancedTxCriteria(tx)
    )
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // Table-scoped transactions (additionally respects statusFilter & sortBy)
  const sortBy = filter.sortBy || 'date_desc';
  const filteredTransactions = periodTransactions
    .filter((tx) => {
      if (filter.statusFilter !== 'all' && tx.status !== filter.statusFilter) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'date_asc') {
        return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
      }
      if (sortBy === 'amount_desc') return b.totalTTC - a.totalTTC;
      if (sortBy === 'amount_asc') return a.totalTTC - b.totalTTC;
      if (sortBy === 'items_desc') {
        const countA = a.items.reduce((s, it) => s + it.quantity, 0);
        const countB = b.items.reduce((s, it) => s + it.quantity, 0);
        return countB - countA;
      }
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });

  const completedTransactions = periodTransactions.filter((tx) => tx.status === 'completed');
  const cancelledOrRefundedTransactions = periodTransactions.filter(
    (tx) => tx.status !== 'completed'
  );

  let totalRevenueTTC = 0;
  let totalRevenueHT = 0;
  let totalVAT = 0;
  let totalStampDuty = 0;
  let totalDiscount = 0;
  let estimatedCostHT = 0;

  const payments = {
    cash: 0,
    card: 0,
    mobile: 0,
    check: 0,
    credit: 0,
    voucher: 0,
    loyalty: 0,
    other: 0,
  };

  const vatMap = new Map<number, { ht: number; vat: number; ttc: number }>([
    [7, { ht: 0, vat: 0, ttc: 0 }],
    [13, { ht: 0, vat: 0, ttc: 0 }],
    [19, { ht: 0, vat: 0, ttc: 0 }],
  ]);

  const productMetricsMap = new Map<string, ProductSalesMetric>();
  const categoryMetricsMap = new Map<string, { categoryId: string; categoryName: string; itemsSold: number; revenueTTC: number }>();

  for (const tx of completedTransactions) {
    totalRevenueTTC += tx.totalTTC;
    totalRevenueHT += tx.subtotalHT;
    totalVAT += tx.totalVAT;
    totalStampDuty += tx.stampDuty || 0;
    totalDiscount += tx.discountTotal || 0;

    for (const p of tx.payments) {
      const amt = Number(p.amount || 0);
      if (p.method === 'cash') payments.cash += amt;
      else if (p.method === 'card') payments.card += amt;
      else if (p.method === 'mobile') payments.mobile += amt;
      else if (p.method === 'check') payments.check += amt;
      else if (p.method === 'credit') payments.credit += amt;
      else if (p.method === 'voucher') {
        payments.voucher += amt;
        payments.other += amt;
      } else if (p.method === 'loyalty') {
        payments.loyalty += amt;
        payments.other += amt;
      } else {
        payments.other += amt;
      }
    }

    Object.entries(tx.vatBreakdown || {}).forEach(([rateStr, vals]) => {
      const rate = Number(rateStr);
      const cur = vatMap.get(rate) || { ht: 0, vat: 0, ttc: 0 };
      cur.ht += vals.ht;
      cur.vat += vals.vat;
      cur.ttc += vals.ttc;
      vatMap.set(rate, cur);
    });

    for (const item of tx.items) {
      const prod = productById.get(item.productId);
      const unitCostHT = prod ? prod.cmpCostPrice ?? prod.costPrice ?? 0 : 0;
      const lineQty = Number(item.quantity || 0);
      const lineTTC = Number((item.appliedPriceTTC * lineQty).toFixed(3));
      const lineHT = item.vatRate > 0 ? lineTTC / (1 + item.vatRate / 100) : lineTTC;
      const lineCostHT = unitCostHT * lineQty;
      estimatedCostHT += lineCostHT;

      const existingProd = productMetricsMap.get(item.productId) || {
        productId: item.productId,
        productName: item.productName,
        barcode: item.barcode || prod?.barcode || '',
        unit: item.unit || prod?.unit || 'piece',
        quantitySold: 0,
        revenueTTC: 0,
        revenueHT: 0,
        estimatedCostHT: 0,
        marginHT: 0,
        marginPercent: 0,
        currentStock: prod ? prod.stockQuantity : null,
      };
      existingProd.quantitySold = round3(existingProd.quantitySold + lineQty);
      existingProd.revenueTTC = round3(existingProd.revenueTTC + lineTTC);
      existingProd.revenueHT = round3(existingProd.revenueHT + lineHT);
      existingProd.estimatedCostHT = round3(existingProd.estimatedCostHT + lineCostHT);
      existingProd.marginHT = round3(existingProd.revenueHT - existingProd.estimatedCostHT);
      existingProd.marginPercent =
        existingProd.revenueHT > 0
          ? Math.round((existingProd.marginHT / existingProd.revenueHT) * 1000) / 10
          : 0;
      productMetricsMap.set(item.productId, existingProd);

      const catId = prod?.categoryId || 'cat_other';
      const catObj = categoryById.get(catId);
      const catName =
        (isAr && catObj?.nameAr ? catObj.nameAr : catObj?.name) ||
        (isAr ? 'أقسام أخرى' : 'Divers / Libre');
      const existingCat = categoryMetricsMap.get(catId) || {
        categoryId: catId,
        categoryName: catName,
        itemsSold: 0,
        revenueTTC: 0,
      };
      existingCat.itemsSold = round3(existingCat.itemsSold + lineQty);
      existingCat.revenueTTC = round3(existingCat.revenueTTC + lineTTC);
      categoryMetricsMap.set(catId, existingCat);
    }
  }

  // Cashier breakdown over periodTransactions
  const cashierMap = new Map<string, CashierSalesMetric>();
  for (const tx of periodTransactions) {
    const key = `${tx.cashierId}_${tx.posNumber || 1}`;
    const existing = cashierMap.get(key) || {
      cashierId: tx.cashierId,
      cashierName: tx.cashierName,
      posNumber: tx.posNumber || 1,
      ticketCount: 0,
      cancelledCount: 0,
      revenueTTC: 0,
      cashTTC: 0,
      cardTTC: 0,
      creditTTC: 0,
    };
    if (tx.status === 'completed') {
      existing.ticketCount += 1;
      existing.revenueTTC = round3(existing.revenueTTC + tx.totalTTC);
      tx.payments.forEach((p) => {
        if (p.method === 'cash') existing.cashTTC = round3(existing.cashTTC + p.amount);
        else if (p.method === 'card') existing.cardTTC = round3(existing.cardTTC + p.amount);
        else if (p.method === 'credit') existing.creditTTC = round3(existing.creditTTC + p.amount);
      });
    } else {
      existing.cancelledCount += 1;
    }
    cashierMap.set(key, existing);
  }

  const filteredCashMovements = cashMovements
    .filter(
      (m) =>
        isTimestampInFilter(m.timestamp, filter) &&
        matchesRegisterAndCashier(m.posNumber, m.userId)
    )
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const cashInTotal = round3(
    filteredCashMovements
      .filter((m) => m.type === 'in')
      .reduce((sum, m) => sum + Number(m.amount || 0), 0)
  );
  const cashOutTotal = round3(
    filteredCashMovements
      .filter((m) => m.type === 'out')
      .reduce((sum, m) => sum + Number(m.amount || 0), 0)
  );

  const filteredZReports = zReports
    .filter((z) => {
      if (!isTimestampInFilter(z.timestamp, filter)) return false;
      if (filter.registerFilter !== 'all' && String(z.posNumber || 1) !== filter.registerFilter) {
        return false;
      }
      if (
        filter.cashierFilter !== 'all' &&
        !z.cashierName.toLowerCase().includes(filter.cashierFilter.toLowerCase())
      ) {
        // Note: cashierFilter is usually userId, check matching via period transactions or allow if matched
        const matchingTx = transactions.some(
          (tx) => tx.cashierId === filter.cashierFilter && tx.cashierName === z.cashierName
        );
        if (!matchingTx) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const filteredAuditLogs = auditLogs
    .filter((log) => {
      if (!isTimestampInFilter(log.timestamp, filter)) return false;
      if (filter.cashierFilter !== 'all' && log.userId !== filter.cashierFilter) return false;
      return true;
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const filteredStockMovements = stockMovements
    .filter(
      (sm) =>
        isTimestampInFilter(sm.timestamp, filter) &&
        matchesRegisterAndCashier(sm.posNumber, sm.userId)
    )
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // Extract credit settlements received in period from audit logs
  let creditSettledInPeriod = 0;
  for (const log of filteredAuditLogs) {
    if (log.action === 'CREDIT_SETTLED') {
      const m = (log.details || '').match(/:\s*([0-9]+(?:\.[0-9]+)?)\s*TND/i);
      if (m) creditSettledInPeriod += parseFloat(m[1]) || 0;
    }
  }

  totalRevenueTTC = round3(totalRevenueTTC);
  totalRevenueHT = round3(totalRevenueHT);
  totalVAT = round3(totalVAT);
  totalStampDuty = round3(totalStampDuty);
  totalDiscount = round3(totalDiscount);
  estimatedCostHT = round3(estimatedCostHT);

  const grossMarginHT = round3(totalRevenueHT - estimatedCostHT);
  const grossMarginPercent =
    totalRevenueHT > 0 ? Math.round((grossMarginHT / totalRevenueHT) * 1000) / 10 : 0;

  const cancelledTotalTTC = round3(
    cancelledOrRefundedTransactions.reduce((sum, tx) => sum + tx.totalTTC, 0)
  );
  const avgBasketTTC =
    completedTransactions.length > 0 ? round3(totalRevenueTTC / completedTransactions.length) : 0;

  const roundedPayments = {
    cash: round3(payments.cash),
    card: round3(payments.card),
    mobile: round3(payments.mobile),
    check: round3(payments.check),
    credit: round3(payments.credit),
    voucher: round3(payments.voucher),
    loyalty: round3(payments.loyalty),
    other: round3(payments.other),
  };

  const collectedNowTTC = round3(
    roundedPayments.cash +
      roundedPayments.card +
      roundedPayments.mobile +
      roundedPayments.check +
      roundedPayments.voucher +
      roundedPayments.loyalty
  );
  const netDrawerCashFlow = round3(roundedPayments.cash + cashInTotal - cashOutTotal);

  const vatByRate = Array.from(vatMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([rate, vals]) => ({
      rate,
      ht: round3(vals.ht),
      vat: round3(vals.vat),
      ttc: round3(vals.ttc),
    }));

  const chart = buildAdaptiveChartSeries(
    completedTransactions,
    windowStartMs,
    windowEndMs,
    filter
  );

  const topProducts = Array.from(productMetricsMap.values())
    .sort((a, b) => b.revenueTTC - a.revenueTTC)
    .slice(0, 12);

  const categoryPerformance: CategorySalesMetric[] = Array.from(categoryMetricsMap.values())
    .sort((a, b) => b.revenueTTC - a.revenueTTC)
    .map((cat) => ({
      ...cat,
      sharePercent:
        totalRevenueTTC > 0
          ? Math.round((cat.revenueTTC / totalRevenueTTC) * 1000) / 10
          : 0,
    }));

  const cashierPerformance = Array.from(cashierMap.values()).sort(
    (a, b) => b.revenueTTC - a.revenueTTC
  );

  const lowStockProducts = products.filter(
    (p) => p.active !== false && p.isStockTracked !== false && p.stockQuantity <= p.minStockAlert
  );
  const outOfStockCount = products.filter(
    (p) => p.active !== false && p.isStockTracked !== false && p.stockQuantity <= 0
  ).length;
  const stockValuationCostHT = round3(
    products
      .filter((p) => p.active !== false && p.isStockTracked !== false)
      .reduce((sum, p) => sum + Math.max(0, p.stockQuantity) * (p.cmpCostPrice ?? p.costPrice), 0)
  );
  const stockValuationRetailTTC = round3(
    products
      .filter((p) => p.active !== false && p.isStockTracked !== false)
      .reduce((sum, p) => sum + Math.max(0, p.stockQuantity) * p.priceTTC, 0)
  );

  const customersWithCredit = customers.filter((c) => (c.creditBalance || 0) > 0.0005);
  const totalCustomerCreditDue = round3(
    customersWithCredit.reduce((sum, c) => sum + (c.creditBalance || 0), 0)
  );
  const totalSupplierDebtDue = round3(
    suppliers.reduce((sum, s) => sum + (s.balanceDueTND || 0), 0)
  );

  const stockReceptionsInPeriodCount = filteredStockMovements.filter(
    (m) => m.type === 'RECEPTION'
  ).length;
  const stockBreakageLossInPeriodCount = filteredStockMovements.filter((m) =>
    ['CASSE', 'PEREMPTION', 'VOL_PERTE'].includes(m.type)
  ).length;

  const detailedSaleLines: DetailedSaleLine[] = [];
  let filteredItemsCount = 0;
  let filteredSubtotalHT = 0;
  let filteredTotalVAT = 0;
  let filteredStampDuty = 0;
  let filteredDiscountTotal = 0;
  let filteredTotalTTC = 0;
  let filteredMarginHT = 0;

  for (const tx of filteredTransactions) {
    const dt = formatDateTimeWithMin(tx.timestamp);
    const paymentSummary = tx.payments
      .map((p) => `${p.method}:${Number(p.amount || 0).toFixed(3)}`)
      .join(' + ');

    filteredSubtotalHT += tx.subtotalHT;
    filteredTotalVAT += tx.totalVAT;
    filteredStampDuty += tx.stampDuty || 0;
    filteredDiscountTotal += tx.discountTotal || 0;
    filteredTotalTTC += tx.totalTTC;

    tx.items.forEach((it, idx) => {
      const prod = productById.get(it.productId);
      const catId = prod?.categoryId || 'cat_other';
      const catObj = categoryById.get(catId);
      const catName =
        (isAr && catObj?.nameAr ? catObj.nameAr : catObj?.name) ||
        (isAr ? 'أقسام أخرى' : 'Divers / Libre');
      const qty = Number(it.quantity || 0);
      const lineTotalTTC = round3(it.appliedPriceTTC * qty);
      const lineHT = it.vatRate > 0 ? lineTotalTTC / (1 + it.vatRate / 100) : lineTotalTTC;
      const unitCostHT = prod ? prod.cmpCostPrice ?? prod.costPrice ?? 0 : 0;
      const lineMarginHT = round3(lineHT - unitCostHT * qty);

      filteredItemsCount += qty;
      if (tx.status === 'completed') {
        filteredMarginHT += lineMarginHT;
      }

      detailedSaleLines.push({
        lineKey: `${tx.id}_${it.id || idx}`,
        transactionId: tx.id,
        timestamp: tx.timestamp,
        dateStr: dt.dateStr,
        timeStr: dt.timeStr,
        posNumber: tx.posNumber || 1,
        cashierId: tx.cashierId,
        cashierName: tx.cashierName,
        customerName: tx.customerName || (isAr ? 'حريف عادي' : 'Client de passage'),
        status: tx.status,
        paymentSummary,
        productId: it.productId,
        productName: it.productName,
        barcode: it.barcode || prod?.barcode || '',
        categoryId: catId,
        categoryName: catName,
        quantity: qty,
        unit: it.unit || prod?.unit || 'piece',
        unitPriceTTC: it.unitPriceTTC,
        appliedPriceTTC: it.appliedPriceTTC,
        discountPercent: it.discountPercent || 0,
        vatRate: it.vatRate,
        lineTotalTTC,
        estimatedMarginHT: lineMarginHT,
      });
    });
  }

  return {
    periodLabel: formatFilterWindowLabel(filter, isAr),
    windowStartMs,
    windowEndMs,
    periodTransactions,
    filteredTransactions,
    completedTransactions,
    cancelledOrRefundedTransactions,
    filteredCashMovements,
    filteredZReports,
    filteredAuditLogs,
    filteredStockMovements,
    totalRevenueTTC,
    totalRevenueHT,
    totalVAT,
    totalStampDuty,
    totalDiscount,
    estimatedCostHT,
    grossMarginHT,
    grossMarginPercent,
    completedCount: completedTransactions.length,
    cancelledCount: cancelledOrRefundedTransactions.length,
    cancelledTotalTTC,
    avgBasketTTC,
    payments: roundedPayments,
    collectedNowTTC,
    creditSalesTTC: roundedPayments.credit,
    creditSettledInPeriod: round3(creditSettledInPeriod),
    cashInTotal,
    cashOutTotal,
    netDrawerCashFlow,
    vatByRate,
    chartGranularity: chart.granularity,
    chartSeries: chart.buckets,
    peakBucket: chart.peakBucket,
    topProducts,
    categoryPerformance,
    cashierPerformance,
    lowStockProducts,
    outOfStockCount,
    stockValuationCostHT,
    stockValuationRetailTTC,
    totalCustomerCreditDue,
    customersWithCreditCount: customersWithCredit.length,
    totalSupplierDebtDue,
    stockReceptionsInPeriodCount,
    stockBreakageLossInPeriodCount,
    detailedSaleLines,
    filteredSummary: {
      ticketCount: filteredTransactions.length,
      itemsCount: round3(filteredItemsCount),
      subtotalHT: round3(filteredSubtotalHT),
      totalVAT: round3(filteredTotalVAT),
      stampDuty: round3(filteredStampDuty),
      discountTotal: round3(filteredDiscountTotal),
      totalTTC: round3(filteredTotalTTC),
      estimatedMarginHT: round3(filteredMarginHT),
    },
  };
}

export function formatReportDateTime(iso: string): string {
  return formatDateTimeWithMin(iso).dateTimeDisplay;
}

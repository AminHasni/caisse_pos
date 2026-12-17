import React, { useMemo, useRef, useState } from 'react';
import { usePOS } from '../../context/POSContext';
import { Transaction, ZReport } from '../../types/pos';
import {
  FileText,
  Printer,
  Download,
  ShieldCheck,
  AlertCircle,
  CreditCard,
  Banknote,
  FileCheck,
  Search,
  TrendingUp,
  RotateCcw,
  Edit2,
  Calendar,
  Clock,
  Eye,
  X,
  CheckCircle2,
  Package,
  Users,
  Wallet,
  Smartphone,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ListOrdered,
  Layers,
} from 'lucide-react';
import { ThermalReceipt } from '../receipt/ThermalReceipt';
import { DailyGlobalReportPanel } from './DailyGlobalReportPanel';
import { AuditLogExplorer } from '../audit/AuditLogExplorer';
import {
  computeStoreControlReport,
  createInitialTimeFilter,
  PeriodPresetId,
  ReportSortBy,
  resolvePresetRange,
  TimeFilterState,
  formatReportDateTime,
  isTimestampInFilter,
} from '../../utils/reportsEngine';
import { formatDateTimeWithMin } from '../../utils/clientCreditPdf';
import {
  downloadDetailedSaleLinesCsv,
  downloadPeriodReportPdf,
  downloadFinanceSectorPdf,
  downloadRegisterSessionsPdf,
  downloadCreditSectorPdf,
  downloadTransactionsCsv,
  downloadZReportPdf,
} from '../../utils/reportsExport';
import {
  computeStockThresholdState,
  computeSuggestedRestockQuantity,
} from '../../utils/stockEngine';

export const ReportsView: React.FC = () => {
  type ReportSector = 'cash' | 'finance' | 'sales' | 'credits' | 'all';
  type ReportTab =
    | 'sector_select'
    | 'dashboard'
    | 'finance'
    | 'credits'
    | 'z_closure'
    | 'transactions'
    | 'cancellations'
    | 'z_history'
    | 'daily_global'
    | 'audit_trail';

  const {
    locale,
    transactions,
    products,
    categories,
    customers,
    suppliers,
    cashMovements,
    stockMovements,
    adjustStock,
    currentShift,
    openShifts,
    shiftsHistory,
    validateAndCloseShift,
    zReports,
    storeConfig,
    formatPrice,
    currentUser,
    users,
    verifyManagerPin,
    reprintTransactionDuplicate,
    cancelTransaction,
    correctTransaction,
    auditLogs,
    setActiveView,
  } = usePOS();

  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  const [activeTab, setActiveTab] = useState<ReportTab>('sector_select');
  const [activeSector, setActiveSector] = useState<ReportSector | null>(null);
  const [timeFilter, setTimeFilter] = useState<TimeFilterState>(() => createInitialTimeFilter());
  const sectorFiltersRef = useRef<Record<ReportSector, TimeFilterState>>({
    cash: createInitialTimeFilter(),
    finance: createInitialTimeFilter(),
    sales: createInitialTimeFilter(),
    credits: createInitialTimeFilter(),
    all: createInitialTimeFilter(),
  });
  const [txFilterQuery, setTxFilterQuery] = useState<string>('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);
  const [salesDetailViewMode, setSalesDetailViewMode] = useState<'tickets' | 'lines'>('tickets');
  const [expandedTxIds, setExpandedTxIds] = useState<Record<string, boolean>>({});
  const [detailModalTx, setDetailModalTx] = useState<Transaction | null>(null);
  const [hoveredBarIndex, setHoveredBarIndex] = useState<number | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [showPrintPreviewModal, setShowPrintPreviewModal] = useState<boolean>(false);

  const updateTimeFilter = (action: React.SetStateAction<TimeFilterState>) => {
    const next = typeof action === 'function' ? action(timeFilter) : action;
    sectorFiltersRef.current[activeSector || 'all'] = next;
    setTimeFilter(next);
  };

  const sectorForTab = (tab: ReportTab): ReportSector => {
    if (tab === 'z_closure' || tab === 'z_history') return 'cash';
    if (tab === 'finance') return 'finance';
    if (tab === 'transactions' || tab === 'cancellations') return 'sales';
    if (tab === 'credits') return 'credits';
    return 'all';
  };

  const switchReportTab = (tab: ReportTab) => {
    const nextSector = sectorForTab(tab);
    if (activeSector !== nextSector) {
      if (activeSector) sectorFiltersRef.current[activeSector] = timeFilter;
      setTimeFilter(sectorFiltersRef.current[nextSector]);
    }
    setActiveSector(nextSector);
    setActiveTab(tab);
  };

  const returnToSectorPicker = () => {
    if (activeSector) sectorFiltersRef.current[activeSector] = timeFilter;
    setActiveSector(null);
    setActiveTab('sector_select');
  };

  // Z-Closure state
  const [cashCountInput, setCashCountInput] = useState<string>('');
  const [zClosureJustification, setZClosureJustification] = useState<string>('');
  const [zClosureManagerPin, setZClosureManagerPin] = useState<string>('');
  const [zClosureError, setZClosureError] = useState<string | null>(null);
  const [activeZReportModal, setActiveZReportModal] = useState<ZReport | null>(null);
  const [selectedTxForTicket, setSelectedTxForTicket] = useState<Transaction | null>(null);

  // T3: Manager PIN check for DUPLICATA reprint
  const [pendingReprintTxId, setPendingReprintTxId] = useState<string | null>(null);
  const [managerPinInput, setManagerPinInput] = useState<string>('');
  const [managerPinError, setManagerPinError] = useState<boolean>(false);

  // RG-03 / CAI-10: Inline Cancel / Modify modal
  const [pendingTicketAction, setPendingTicketAction] = useState<{
    tx: Transaction;
    mode: 'cancel' | 'correct';
  } | null>(null);
  const [ticketActionReason, setTicketActionReason] = useState<string>(
    'Erreur de saisie / Demande client'
  );
  const [ticketActionPin, setTicketActionPin] = useState<string>('');
  const [ticketActionError, setTicketActionError] = useState<string | null>(null);
  const [ticketActionLoading, setTicketActionLoading] = useState<boolean>(false);
  const [ticketActionSuccess, setTicketActionSuccess] = useState<string | null>(null);

  const report = useMemo(
    () =>
      computeStoreControlReport({
        transactions,
        products,
        categories,
        customers,
        suppliers,
        cashMovements,
        zReports,
        auditLogs,
        stockMovements,
        filter: timeFilter,
        searchQuery: txFilterQuery,
        isAr,
      }),
    [
      transactions,
      products,
      categories,
      customers,
      suppliers,
      cashMovements,
      zReports,
      auditLogs,
      stockMovements,
      timeFilter,
      txFilterQuery,
      isAr,
    ]
  );

  const filteredRegisterSessions = useMemo(
    () =>
      [...shiftsHistory, ...openShifts]
        .filter((shift) => {
          if (!isTimestampInFilter(shift.closedAt || shift.openedAt, timeFilter)) {
            return false;
          }
          if (
            timeFilter.registerFilter !== 'all' &&
            String(shift.posNumber || 1) !== timeFilter.registerFilter
          ) {
            return false;
          }
          return timeFilter.cashierFilter === 'all' || shift.cashierId === timeFilter.cashierFilter;
        })
        .sort(
          (a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime()
        ),
    [shiftsHistory, openShifts, timeFilter]
  );

  // Section 9.4 : Rapport quotidien de réapprovisionnement basé sur alertThreshold, criticalThreshold et targetStock
  const dailyRestockItems = useMemo(() => {
    const severityOrder: Record<string, number> = {
      OUT_OF_STOCK: 0,
      CRITICAL: 1,
      LOW: 2,
    };
    return products
      .filter((p) => p.active !== false && p.isStockTracked !== false)
      .map((p) => {
        const alertThreshold = Math.max(0, Number(p.alertThreshold ?? p.minStockAlert ?? 5));
        const criticalThreshold = Math.max(
          0,
          Math.min(alertThreshold, Number(p.criticalThreshold ?? Math.min(2, alertThreshold)))
        );
        const state = computeStockThresholdState(
          p.stockQuantity,
          alertThreshold,
          criticalThreshold
        );
        const suggestedQty = computeSuggestedRestockQuantity(
          p.stockQuantity,
          alertThreshold,
          p.targetStock,
          p.packQuantity
        );
        const resolvedTarget =
          p.targetStock && p.targetStock > 0
            ? p.targetStock
            : Math.max(alertThreshold * 3, 10);
        return {
          product: p,
          alertThreshold,
          criticalThreshold,
          targetStock: resolvedTarget,
          state,
          suggestedQty,
        };
      })
      .filter((item) => item.state !== 'OK')
      .sort((a, b) => {
        const rankDiff =
          (severityOrder[a.state] ?? 9) - (severityOrder[b.state] ?? 9);
        if (rankDiff !== 0) return rankDiff;
        return a.product.stockQuantity - b.product.stockQuantity;
      });
  }, [products]);

  const handleExportDailyRestockCsv = () => {
    const headers = [
      'Code-Barres',
      'Article',
      'Etat',
      'Stock Actuel',
      'Unite',
      'Seuil Alerte',
      'Seuil Critique',
      'Stock Cible',
      'Qte Reappro Suggeree',
    ];
    const rows = dailyRestockItems.map((it) => [
      it.product.barcode,
      `"${String(it.product.name || '').replace(/"/g, '""')}"`,
      it.state,
      it.product.stockQuantity,
      it.product.unit,
      it.alertThreshold,
      it.criticalThreshold,
      it.targetStock,
      it.suggestedQty,
    ]);
    const csv = [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10);
    const filename = `rapport-reappro-quotidien-${today}.csv`;
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notifyExport(
      tr(`Rapport quotidien réappro CSV : ${filename}`, `تم تصدير تقرير التزويد : ${filename}`)
    );
  };

  const registerNumbers = useMemo(() => {
    const nums = new Set<number>([1, 2, 3]);
    users.forEach((u) => {
      if (u.posNumber) nums.add(u.posNumber);
    });
    transactions.forEach((tx) => {
      if (tx.posNumber) nums.add(tx.posNumber);
    });
    return Array.from(nums).sort((a, b) => a - b);
  }, [users, transactions]);

  const applyPreset = (preset: PeriodPresetId) => {
    const range = resolvePresetRange(preset);
    updateTimeFilter((prev) => ({
      ...prev,
      preset,
      ...range,
    }));
  };

  const updateDateBoundary = (
    field: 'startDate' | 'startTime' | 'endDate' | 'endTime',
    value: string
  ) => {
    updateTimeFilter((prev) => ({
      ...prev,
      preset: 'custom',
      [field]: value,
    }));
  };

  const applyTimeSlotShortcut = (startTime: string, endTime: string) => {
    updateTimeFilter((prev) => {
      const fallbackDate =
        prev.startDate || prev.endDate || resolvePresetRange('today').startDate;
      return {
        ...prev,
        preset: 'custom',
        startDate: prev.startDate || fallbackDate,
        endDate: prev.endDate || fallbackDate,
        startTime,
        endTime,
      };
    });
  };

  const notifyExport = (msg: string) => {
    setExportNotice(msg);
    setTimeout(() => setExportNotice(null), 5000);
  };

  const handleExtractPeriodPdf = () => {
    const filename = downloadPeriodReportPdf({
      report,
      filter: timeFilter,
      storeConfig,
      generatedBy: currentUser?.name || 'Administrateur',
      includeTicketJournal: true,
      activeFilterLabels: activeChips.map((c) => c.label),
    });
    notifyExport(
      tr(`Rapport PDF extrait : ${filename}`, `تم استخراج تقرير PDF : ${filename}`)
    );
  };

  const handleSectorPdf = () => {
    let filename: string;
    if (activeSector === 'cash') {
      filename = downloadRegisterSessionsPdf({
        sessions: filteredRegisterSessions,
        transactions,
        cashMovements,
        storeConfig,
        generatedBy: currentUser?.name || 'Administrateur',
        period: report.periodLabel,
      });
    } else if (activeSector === 'finance') {
      filename = downloadFinanceSectorPdf({
        report,
        storeConfig,
        generatedBy: currentUser?.name || 'Administrateur',
      });
    } else if (activeSector === 'credits') {
      filename = downloadCreditSectorPdf({
        customers,
        transactions: report.filteredTransactions,
        report,
        storeConfig,
        generatedBy: currentUser?.name || 'Administrateur',
      });
    } else {
      filename = downloadPeriodReportPdf({
        report,
        filter: timeFilter,
        storeConfig,
        generatedBy: currentUser?.name || 'Administrateur',
        includeTicketJournal: activeSector === 'sales' || activeSector === 'all',
        activeFilterLabels: activeChips.map((chip) => chip.label),
      });
    }
    notifyExport(
      tr(`Rapport PDF téléchargé : ${filename}`, `تم تنزيل التقرير بصيغة PDF: ${filename}`)
    );
  };

  const handleExtractCsv = () => {
    const filename =
      activeTab === 'transactions' && salesDetailViewMode === 'lines'
        ? downloadDetailedSaleLinesCsv({
            lines: report.detailedSaleLines,
            storeConfig,
            filter: timeFilter,
          })
        : downloadTransactionsCsv({
            transactions: report.filteredTransactions,
            storeConfig,
            filter: timeFilter,
          });
    notifyExport(
      tr(`Export CSV téléchargé : ${filename}`, `تم تحميل ملف CSV : ${filename}`)
    );
  };

  const resetAllFilters = () => {
    updateTimeFilter(createInitialTimeFilter());
    setTxFilterQuery('');
  };

  const toggleExpandTx = (txId: string) => {
    setExpandedTxIds((prev) => ({ ...prev, [txId]: !prev[txId] }));
  };

  const areAllExpanded =
    report.filteredTransactions.length > 0 &&
    report.filteredTransactions.every((tx) => Boolean(expandedTxIds[tx.id]));

  const toggleExpandAll = () => {
    if (areAllExpanded) {
      setExpandedTxIds({});
    } else {
      const next: Record<string, boolean> = {};
      report.filteredTransactions.forEach((tx) => {
        next[tx.id] = true;
      });
      setExpandedTxIds(next);
    }
  };

  const formatPaymentLabel = (method: string) => {
    const map: Record<string, string> = {
      cash: tr('Espèces', 'كاش'),
      card: tr('Carte TPE', 'بطاقة'),
      credit: tr('Crédit', 'كريدي'),
      mobile: 'D17',
      check: tr('Chèque', 'شيك'),
      voucher: tr('Avoir', 'وصل'),
      loyalty: tr('Fidélité', 'وفاء'),
    };
    return map[method] || method;
  };

  const handleDownloadZPdf = (z: ZReport) => {
    const filename = downloadZReportPdf({
      zReport: z,
      storeConfig,
      generatedBy: currentUser?.name || 'Administrateur',
    });
    notifyExport(
      tr(`Rapport Z PDF extrait : ${filename}`, `تم استخراج تقرير Z PDF : ${filename}`)
    );
  };

  const handleRequestDuplicateReprint = (tx: Transaction) => {
    if (currentUser?.role === 'admin') {
      const res = reprintTransactionDuplicate(tx.id);
      setSelectedTxForTicket((res.ok && res.transaction) ? res.transaction : tx);
    } else {
      setPendingReprintTxId(tx.id);
      setManagerPinInput('');
      setManagerPinError(false);
    }
  };

  const handleConfirmManagerReprint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingReprintTxId) return;
    if (verifyManagerPin(managerPinInput, `Réimpression DUPLICATA ticket ${pendingReprintTxId}`)) {
      const res = reprintTransactionDuplicate(pendingReprintTxId);
      setPendingReprintTxId(null);
      if (res.ok && res.transaction) setSelectedTxForTicket(res.transaction);
    } else {
      setManagerPinError(true);
      setManagerPinInput('');
    }
  };

  const openTicketActionModal = (tx: Transaction, mode: 'cancel' | 'correct') => {
    setTicketActionError(null);
    setTicketActionSuccess(null);
    setTicketActionPin('');
    setTicketActionReason(
      mode === 'correct'
        ? 'Correction quantité ou article sur vente validée'
        : 'Erreur de caisse / Annulation client'
    );
    setPendingTicketAction({ tx, mode });
  };

  const handleConfirmTicketAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTicketAction || ticketActionLoading) return;
    setTicketActionError(null);

    if (currentUser?.role !== 'admin') {
      const pinOk = verifyManagerPin(
        ticketActionPin,
        `${pendingTicketAction.mode === 'correct' ? 'Modification (RG-03)' : 'Annulation'} ticket ${pendingTicketAction.tx.id}`
      );
      if (!pinOk) {
        setTicketActionError(tr('Code PIN Administrateur invalide.', 'كود المسؤول غالط.'));
        setTicketActionPin('');
        return;
      }
    }

    setTicketActionLoading(true);
    try {
      const pinToSend =
        currentUser?.role === 'admin' ? currentUser.pin || '0000' : ticketActionPin;
      if (pendingTicketAction.mode === 'cancel') {
        const res = await cancelTransaction(
          pendingTicketAction.tx.id,
          ticketActionReason,
          pinToSend
        );
        if (!res.ok) {
          setTicketActionError(res.error || tr('Annulation impossible.', 'تعذر إلغاء التيكي.'));
          return;
        }
        setTicketActionSuccess(
          tr(
            `Ticket ${pendingTicketAction.tx.id} annulé avec traçabilité RG-03 (stock restauré).`,
            `تم إلغاء التيكي ${pendingTicketAction.tx.id} وتسجيل الأثر.`
          )
        );
        setPendingTicketAction(null);
      } else {
        const res = await correctTransaction(
          pendingTicketAction.tx.id,
          ticketActionReason,
          pinToSend
        );
        if (!res.ok) {
          setTicketActionError(res.error || tr('Modification impossible.', 'تعذر التعديل.'));
          return;
        }
        setPendingTicketAction(null);
        setActiveView('cashier');
      }
    } finally {
      setTicketActionLoading(false);
    }
  };

  // Z-Closure calculations
  const expectedCashInDrawer = currentShift
    ? currentShift.openingFloat +
      currentShift.cashSalesTotal +
      (currentShift.cashInTotal || 0) -
      (currentShift.cashOutTotal || 0)
    : 0;
  const hasEnteredCashCount = cashCountInput.trim() !== '';
  const countedNumeric = parseFloat(cashCountInput) || 0;
  const liveVariance = Number((countedNumeric - expectedCashInDrawer).toFixed(3));

  const handlePerformZClosure = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentShift || !hasEnteredCashCount) return;
    setZClosureError(null);
    const result = validateAndCloseShift({
      actualCashCounted: countedNumeric,
      justification: zClosureJustification,
      managerPin: zClosureManagerPin,
      ignoreActiveCart: true,
    });
    if (!result.allowed || !result.zReport) {
      setZClosureError(
        isAr
          ? result.failureMessageAr || 'تسكير الصندوق مرفوض'
          : result.failureMessageFr || 'Clôture refusée par la machine à états'
      );
      return;
    }
    setCashCountInput('');
    setZClosureJustification('');
    setZClosureManagerPin('');
    setActiveZReportModal(result.zReport);
  };

  const traceabilityAuditLogs = report.filteredAuditLogs.filter((log) =>
    [
      'SALE_CANCELLED',
      'SALE_REFUNDED',
      'VOID_ITEM',
      'PRICE_OVERRIDE',
      'DISCOUNT_APPLIED',
      'CREDIT_SETTLED',
      'SUPPLIER_PAYMENT',
    ].includes(log.action)
  );

  const maxChartRevenue = Math.max(
    ...report.chartSeries.map((b) => b.revenueTTC),
    1
  );

  const periodPresets: Array<{ id: PeriodPresetId; label: string }> = [
    { id: 'last_15_min', label: tr('15 min', '15 دق') },
    { id: 'last_1_hour', label: tr('1 heure', 'ساعة') },
    { id: 'today', label: tr("Aujourd'hui", 'اليوم') },
    { id: 'yesterday', label: tr('Hier', 'البارح') },
    { id: 'this_week', label: tr('Semaine', 'الأسبوع') },
    { id: 'last_7_days', label: tr('7 jours', '7 أيام') },
    { id: 'this_month', label: tr('Ce mois', 'هذا الشهر') },
    { id: 'last_month', label: tr('Mois dernier', 'الشهر الفارط') },
    { id: 'this_quarter', label: tr('Trimestre', 'الثلاثي') },
    { id: 'this_year', label: tr('Année', 'السنة') },
    { id: 'all', label: tr('Tout', 'الكل') },
  ];

  const activeAdvancedFilterCount = [
    timeFilter.registerFilter !== 'all',
    timeFilter.paymentFilter !== 'all',
    timeFilter.statusFilter !== 'all',
    (timeFilter.categoryFilter || 'all') !== 'all',
    (timeFilter.customerFilter || 'all') !== 'all',
    Boolean((timeFilter.minAmount || '').trim()),
    Boolean((timeFilter.maxAmount || '').trim()),
    (timeFilter.sortBy || 'date_desc') !== 'date_desc',
  ].filter(Boolean).length;

  const activeChips: Array<{ id: string; label: string; onClear: () => void }> = [];
  if (txFilterQuery.trim()) {
    activeChips.push({
      id: 'q',
      label: `${tr('Recherche', 'بحث')}: "${txFilterQuery.trim()}"`,
      onClear: () => setTxFilterQuery(''),
    });
  }
  if (timeFilter.cashierFilter !== 'all') {
    const u = users.find((usr) => usr.id === timeFilter.cashierFilter);
    activeChips.push({
      id: 'cashier',
      label: `${tr('Caissier', 'القباض')}: ${u ? (isAr && u.nameAr ? u.nameAr : u.name) : timeFilter.cashierFilter}`,
      onClear: () => updateTimeFilter((prev) => ({ ...prev, cashierFilter: 'all' })),
    });
  }
  if (timeFilter.registerFilter !== 'all') {
    activeChips.push({
      id: 'register',
      label: `${tr('Caisse', 'الصندوق')}: C0${timeFilter.registerFilter}`,
      onClear: () => updateTimeFilter((prev) => ({ ...prev, registerFilter: 'all' })),
    });
  }
  if (timeFilter.paymentFilter !== 'all') {
    activeChips.push({
      id: 'payment',
      label: `${tr('Paiement', 'الخلاص')}: ${formatPaymentLabel(timeFilter.paymentFilter)}`,
      onClear: () => updateTimeFilter((prev) => ({ ...prev, paymentFilter: 'all' })),
    });
  }
  if (timeFilter.statusFilter !== 'all') {
    activeChips.push({
      id: 'status',
      label: `${tr('Statut', 'الحالة')}: ${timeFilter.statusFilter}`,
      onClear: () => updateTimeFilter((prev) => ({ ...prev, statusFilter: 'all' })),
    });
  }
  if ((timeFilter.categoryFilter || 'all') !== 'all') {
    const cat = categories.find((c) => c.id === timeFilter.categoryFilter);
    activeChips.push({
      id: 'category',
      label: `${tr('Rayon', 'القسم')}: ${cat ? (isAr && cat.nameAr ? cat.nameAr : cat.name) : timeFilter.categoryFilter}`,
      onClear: () => updateTimeFilter((prev) => ({ ...prev, categoryFilter: 'all' })),
    });
  }
  if ((timeFilter.customerFilter || 'all') !== 'all') {
    const cust = customers.find((c) => c.id === timeFilter.customerFilter);
    activeChips.push({
      id: 'customer',
      label: `${tr('Client', 'الحريف')}: ${
        timeFilter.customerFilter === 'walk_in'
          ? tr('Client de passage', 'حريف عادي')
          : cust?.name || timeFilter.customerFilter
      }`,
      onClear: () => updateTimeFilter((prev) => ({ ...prev, customerFilter: 'all' })),
    });
  }
  if ((timeFilter.minAmount || '').trim() || (timeFilter.maxAmount || '').trim()) {
    activeChips.push({
      id: 'amount',
      label: `${tr('Montant TTC', 'المبلغ')}: ${timeFilter.minAmount || '0'} – ${timeFilter.maxAmount || '∞'} TND`,
      onClear: () => updateTimeFilter((prev) => ({ ...prev, minAmount: '', maxAmount: '' })),
    });
  }

  const paymentMethodRows = [
    {
      label: tr('Espèces (Tiroir)', 'نقداً (القجر)'),
      amount: report.payments.cash,
      icon: Banknote,
      barClass: 'bg-emerald-600',
    },
    {
      label: tr('Carte Bancaire (TPE)', 'بطاقة بنكية (TPE)'),
      amount: report.payments.card,
      icon: CreditCard,
      barClass: 'bg-emerald-400',
    },
    {
      label: tr('Mobile D17 & Chèque', 'D17 وشيك بنكي'),
      amount: report.payments.mobile + report.payments.check,
      icon: Wallet,
      barClass: 'bg-sky-500',
    },
    {
      label: tr('Ventes à Crédit (Ardoise)', 'بيوعات بالكريدي'),
      amount: report.creditSalesTTC,
      icon: Users,
      barClass: 'bg-amber-500',
    },
  ];
  const financePaymentRows = [
    { label: tr('Espèces', 'نقداً'), amount: report.payments.cash, icon: Banknote },
    { label: tr('Carte bancaire', 'بطاقة بنكية'), amount: report.payments.card, icon: CreditCard },
    {
      label: tr('Mobile D17', 'دفع هاتفي D17'),
      amount: report.payments.mobile,
      icon: Smartphone,
    },
    { label: tr('Chèques', 'شيكات'), amount: report.payments.check, icon: FileText },
    {
      label: tr('Avoirs, fidélité et autres', 'قسائم ووفاء وطرق أخرى'),
      amount: report.payments.voucher + report.payments.loyalty + report.payments.other,
      icon: Wallet,
    },
  ];
  const sectorTitle =
    activeSector === 'cash'
      ? tr('Rapport des caisses', 'تقرير الصناديق')
      : activeSector === 'finance'
        ? tr('Rapport financier', 'التقرير المالي')
        : activeSector === 'sales'
          ? tr('Rapport des ventes détaillées', 'تقرير تفاصيل المبيعات')
          : activeSector === 'credits'
            ? tr('Rapport des crédits clients', 'تقرير كريدي الحرفاء')
            : tr('Rapport complet', 'التقرير الكامل');

  return (
    <div className="flex-1 p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto space-y-5">
      {/* EN-TÊTE SIMPLE AVEC ACTIONS D'EXTRACTION */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4 ps-28">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {activeTab === 'sector_select' ? tr('Rapports X / Z - Choisir un secteur', 'تقارير X / Z - اختر قسم') : sectorTitle}
          </h1>
          {activeTab !== 'sector_select' && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
            <span>{report.periodLabel}</span>
            <span aria-hidden="true">·</span>
            <span>
              {timeFilter.registerFilter === 'all'
                ? tr('Toutes les caisses', 'كل الصناديق')
                : `C0${timeFilter.registerFilter}`}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {report.completedCount} {tr('vente(s) validée(s)', 'عملية بيع')}
            </span>
          </p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSector && (
            <button
              type="button"
              onClick={returnToSectorPicker}
              className="min-h-[44px] px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
            >
              {tr('Changer de secteur', 'تغيير القسم')}
            </button>
          )}
          {activeSector === 'all' && <button
            type="button"
            onClick={() => setShowPrintPreviewModal(true)}
            className="min-h-[44px] px-3.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold flex items-center gap-2 ds-transition whitespace-nowrap shrink-0"
          >
            <Eye className="w-4 h-4 text-slate-600 dark:text-slate-300" />
            <span>{tr('Aperçu A4', 'معاينة A4')}</span>
          </button>}

          {(activeSector === 'sales' || activeSector === 'all') && <button
            type="button"
            onClick={handleExtractCsv}
            className="min-h-[44px] px-3.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold flex items-center gap-2 ds-transition whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4 text-slate-600 dark:text-slate-300" />
            <span>{tr('Exporter CSV', 'تصدير CSV')}</span>
          </button>}

          {activeSector && <button
            type="button"
            data-testid="extract-period-pdf-btn"
            onClick={handleSectorPdf}
            className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 ds-transition ds-card-shadow whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>{tr(`PDF · ${sectorTitle}`, `PDF · ${sectorTitle}`)}</span>
          </button>}
        </div>
      </div>

      {/* SYSTÈME DE FILTRAGE AVANCÉ & INTUITIF */}
      {activeSector && <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 ds-card-shadow space-y-3">
        {/* Ligne 1 : Raccourcis de périodes (y compris 15 min & 1h) + Tranches horaires */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
            {periodPresets.map((p) => {
              const active = timeFilter.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold ds-transition whitespace-nowrap ${
                    active
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500 flex items-center gap-1 me-1">
              <Clock className="w-3.5 h-3.5" />
              <span>{tr('Tranche :', 'الفترة :')}</span>
            </span>
            {[
              { label: tr('Journée 00h–23h59', 'كامل اليوم'), s: '00:00', e: '23:59' },
              { label: tr('Matin 07h–13h', 'الصباح 07-13'), s: '07:00', e: '13:00' },
              { label: tr('Après-midi 13h–21h', 'العشية 13-21'), s: '13:00', e: '21:00' },
              { label: tr('Soir 18h–23h59', 'المساء 18-00'), s: '18:00', e: '23:59' },
            ].map((slot) => (
              <button
                key={slot.label}
                type="button"
                onClick={() => applyTimeSlotShortcut(slot.s, slot.e)}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-medium ds-transition whitespace-nowrap ${
                  timeFilter.startTime === slot.s && timeFilter.endTime === slot.e
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {slot.label}
              </button>
            ))}
          </div>
        </div>

        {/* Ligne 2 : Recherche globale + Date & Heure:Min début/fin + Caissier + Bouton Filtres Avancés */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 items-end text-xs">
          <div className="md:col-span-3 space-y-1">
            <label className="font-semibold text-slate-500 block">
              {tr('Recherche rapide', 'بحث سريع')}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-testid="reports-global-search"
                placeholder={tr(
                  'Ticket, article, code, client, caissier...',
                  'تيكي، سلعة، باركود، حريف، قباض...'
                )}
                value={txFilterQuery}
                onChange={(e) => setTxFilterQuery(e.target.value)}
                className="w-full min-h-[40px] ps-9 pe-8 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
              />
              {txFilterQuery && (
                <button
                  type="button"
                  onClick={() => setTxFilterQuery('')}
                  aria-label={tr('Effacer la recherche', 'مسح البحث')}
                  className="absolute end-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="font-semibold text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{tr('Début (Date & Heure:Min)', 'البداية (التاريخ والساعة:دق)')}</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label={tr('Date de début', 'تاريخ البداية')}
                value={timeFilter.startDate}
                onChange={(e) => updateDateBoundary('startDate', e.target.value)}
                className="flex-1 min-w-0 min-h-[40px] px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs tabular-nums"
              />
              <input
                type="time"
                step={60}
                aria-label={tr('Heure et minute de début', 'ساعة ودقيقة البداية')}
                value={timeFilter.startTime}
                onChange={(e) => updateDateBoundary('startTime', e.target.value)}
                className="w-24 min-h-[40px] px-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="font-semibold text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{tr('Fin (Date & Heure:Min)', 'النهاية (التاريخ والساعة:دق)')}</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label={tr('Date de fin', 'تاريخ النهاية')}
                value={timeFilter.endDate}
                onChange={(e) => updateDateBoundary('endDate', e.target.value)}
                className="flex-1 min-w-0 min-h-[40px] px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs tabular-nums"
              />
              <input
                type="time"
                step={60}
                aria-label={tr('Heure et minute de fin', 'ساعة ودقيقة النهاية')}
                value={timeFilter.endTime}
                onChange={(e) => updateDateBoundary('endTime', e.target.value)}
                className="w-24 min-h-[40px] px-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="md:col-span-3 flex items-end gap-2">
            <div className="flex-1 min-w-0 space-y-1">
              <label className="font-semibold text-slate-500 block">
                {tr('Caissier', 'القباض')}
              </label>
              <select
                aria-label={tr('Filtrer par caissier', 'تصفية حسب القباض')}
                value={timeFilter.cashierFilter}
                onChange={(e) =>
                  updateTimeFilter((prev) => ({ ...prev, cashierFilter: e.target.value }))
                }
                className="w-full min-h-[40px] px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
              >
                <option value="all">{tr('Tous caissiers', 'كل القباضين')}</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {isAr && u.nameAr ? u.nameAr : u.name} (C0{u.posNumber || 1})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              data-testid="toggle-advanced-filters-btn"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ds-transition whitespace-nowrap shrink-0 ${
                showAdvancedFilters || activeAdvancedFilterCount > 0
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {activeAdvancedFilterCount > 0
                  ? `${tr('Filtres', 'تصفية')} (${activeAdvancedFilterCount})`
                  : tr('Avancé', 'متقدم')}
              </span>
            </button>
          </div>
        </div>

        {/* Ligne 3 : Panneau de filtres avancés (Caisse, Paiement, Statut, Catégorie, Client, Montant Min/Max, Tri) */}
        {showAdvancedFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-500 block">
                {tr('Caisse', 'الصندوق')}
              </label>
              <select
                aria-label={tr('Filtrer par caisse', 'تصفية حسب الصندوق')}
                value={timeFilter.registerFilter}
                onChange={(e) =>
                  updateTimeFilter((prev) => ({ ...prev, registerFilter: e.target.value }))
                }
                className="w-full min-h-[38px] px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
              >
                <option value="all">{tr('Toutes caisses', 'كل الصناديق')}</option>
                {registerNumbers.map((num) => (
                  <option key={num} value={String(num)}>
                    {tr(`Caisse C0${num}`, `صندوق C0${num}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-500 block">
                {tr('Mode de paiement', 'طريقة الخلاص')}
              </label>
              <select
                aria-label={tr('Filtrer par mode de paiement', 'تصفية حسب طريقة الخلاص')}
                value={timeFilter.paymentFilter}
                onChange={(e) =>
                  updateTimeFilter((prev) => ({
                    ...prev,
                    paymentFilter: e.target.value as TimeFilterState['paymentFilter'],
                  }))
                }
                className="w-full min-h-[38px] px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
              >
                <option value="all">{tr('Tous règlements', 'الكل')}</option>
                <option value="cash">{tr('Espèces', 'نقداً')}</option>
                <option value="card">{tr('Carte TPE', 'بطاقة بنكية')}</option>
                <option value="credit">{tr('Crédit Client', 'كريدي')}</option>
                <option value="mobile">Mobile D17</option>
                <option value="check">{tr('Chèque', 'شيك')}</option>
                <option value="other">{tr('Avoir / Fidélité', 'وصل / وفاء')}</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-500 block">
                {tr('Statut ticket', 'حالة التيكي')}
              </label>
              <select
                aria-label={tr('Filtrer par statut', 'تصفية حسب الحالة')}
                value={timeFilter.statusFilter}
                onChange={(e) =>
                  updateTimeFilter((prev) => ({
                    ...prev,
                    statusFilter: e.target.value as TimeFilterState['statusFilter'],
                  }))
                }
                className="w-full min-h-[38px] px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
              >
                <option value="all">{tr('Tous statuts', 'كل الحالات')}</option>
                <option value="completed">{tr('Validés', 'المؤكدة')}</option>
                <option value="cancelled">{tr('Annulés', 'الملغاة')}</option>
                <option value="refunded">{tr('Remboursés', 'المرجعة')}</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-500 block">
                {tr('Rayon / Catégorie', 'القسم')}
              </label>
              <select
                aria-label={tr('Filtrer par catégorie', 'تصفية حسب القسم')}
                value={timeFilter.categoryFilter || 'all'}
                onChange={(e) =>
                  updateTimeFilter((prev) => ({ ...prev, categoryFilter: e.target.value }))
                }
                className="w-full min-h-[38px] px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
              >
                <option value="all">{tr('Tous rayons', 'كل الأقسام')}</option>
                {categories
                  .filter((c) => c.id !== 'cat_all')
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {isAr && c.nameAr ? c.nameAr : c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-500 block">
                {tr('Client', 'الحريف')}
              </label>
              <select
                aria-label={tr('Filtrer par client', 'تصفية حسب الحريف')}
                value={timeFilter.customerFilter || 'all'}
                onChange={(e) =>
                  updateTimeFilter((prev) => ({ ...prev, customerFilter: e.target.value }))
                }
                className="w-full min-h-[38px] px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
              >
                <option value="all">{tr('Tous clients', 'كل الحرفاء')}</option>
                <option value="walk_in">{tr('Client de passage', 'حريف عادي')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-500 block">
                {tr('Montant TTC (Min–Max)', 'المبلغ (من–إلى)')}
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  placeholder={tr('Min', 'أدنى')}
                  value={timeFilter.minAmount || ''}
                  onChange={(e) =>
                    updateTimeFilter((prev) => ({ ...prev, minAmount: e.target.value }))
                  }
                  className="w-1/2 min-h-[38px] px-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs tabular-nums"
                />
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  placeholder={tr('Max', 'أقصى')}
                  value={timeFilter.maxAmount || ''}
                  onChange={(e) =>
                    updateTimeFilter((prev) => ({ ...prev, maxAmount: e.target.value }))
                  }
                  className="w-1/2 min-h-[38px] px-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-500 block">
                {tr('Trier par', 'ترتيب حسب')}
              </label>
              <select
                aria-label={tr('Trier les résultats', 'ترتيب النتائج')}
                value={timeFilter.sortBy || 'date_desc'}
                onChange={(e) =>
                  updateTimeFilter((prev) => ({
                    ...prev,
                    sortBy: e.target.value as ReportSortBy,
                  }))
                }
                className="w-full min-h-[38px] px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
              >
                <option value="date_desc">{tr('Plus récent d’abord', 'الأحدث أولاً')}</option>
                <option value="date_asc">{tr('Plus ancien d’abord', 'الأقدم أولاً')}</option>
                <option value="amount_desc">{tr('Montant décroissant', 'الأعلى مبلغاً')}</option>
                <option value="amount_asc">{tr('Montant croissant', 'الأقل مبلغاً')}</option>
                <option value="items_desc">{tr('Plus d’articles', 'الأكثر سلعاً')}</option>
              </select>
            </div>
          </div>
        )}

        {/* Puces interactives des filtres actifs (suppression en 1 clic) */}
        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="text-slate-400 me-1">{tr('Actifs :', 'التصفيات :')}</span>
            {activeChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onClear}
                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:hover:text-rose-300 text-slate-700 dark:text-slate-200 font-medium inline-flex items-center gap-1.5 ds-transition"
              >
                <span>{chip.label}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
            <button
              type="button"
              onClick={resetAllFilters}
              className="min-h-[30px] px-2.5 py-1 rounded-lg text-emerald-700 dark:text-emerald-400 hover:underline font-semibold"
            >
              {tr('Tout réinitialiser', 'إعادة ضبط الكل')}
            </button>
          </div>
        )}
      </div>}

      {/* NOTIFICATIONS */}
      {exportNotice && (
        <div
          role="status"
          className="no-print px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-semibold flex items-center justify-between"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{exportNotice}</span>
          </span>
          <button type="button" onClick={() => setExportNotice(null)} className="underline ms-3">
            {tr('Fermer', 'إغلاق')}
          </button>
        </div>
      )}

      {ticketActionSuccess && (
        <div
          role="status"
          className="no-print px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-semibold flex items-center justify-between"
        >
          <span>{ticketActionSuccess}</span>
          <button
            type="button"
            onClick={() => setTicketActionSuccess(null)}
            className="text-xs underline ms-3"
          >
            {tr('Fermer', 'إغلاق')}
          </button>
        </div>
      )}

      {activeTab === 'sector_select' && (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-label={tr('Choisir le secteur du rapport', 'اختيار قسم التقرير')}>
          {[
            { sector: 'cash' as const, tab: 'z_closure' as const, title: tr('Rapport des caisses', 'تقرير الصناديق'), desc: tr('Ouvertures, clôtures, fonds, ventes, comptage et écarts.', 'فتح الصناديق وتسكيرها والمبالغ والفوارق.'), icon: FileCheck },
            { sector: 'sales' as const, tab: 'transactions' as const, title: tr('Ventes avec détails', 'المبيعات بالتفاصيل'), desc: tr('Tickets, articles, règlements et caissier responsable.', 'التيكيات والسلع والخلاص والقابض المسؤول.'), icon: FileText },
            { sector: 'finance' as const, tab: 'finance' as const, title: tr('Rapport financier', 'التقرير المالي'), desc: tr('Chiffre d’affaires, marge, TVA et encaissements.', 'رقم المعاملات والهامش والأداء والمقبوضات.'), icon: Wallet },
            { sector: 'credits' as const, tab: 'credits' as const, title: tr('Rapport des crédits', 'تقرير الكريدي'), desc: tr('Encours par client, ventes à crédit et règlements.', 'الرصيد حسب الحريف ومبيعات الكريدي والخلاصات.'), icon: CreditCard },
            { sector: 'all' as const, tab: 'dashboard' as const, title: tr('Rapport complet', 'التقرير الكامل'), desc: tr('Synthèse générale et contrôle de toute l’activité.', 'ملخص ومراقبة كاملة للنشاط.'), icon: TrendingUp },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.sector}
                type="button"
                onClick={() => switchReportTab(card.tab)}
                className="min-h-[150px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-start ds-card-shadow hover:border-emerald-500 hover:-translate-y-0.5 ds-transition"
              >
                <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="block font-bold">{card.title}</span>
                <span className="mt-1 block text-xs text-slate-500">{card.desc}</span>
              </button>
            );
          })}
        </section>
      )}

      {/* Navigation entre secteurs et rapports complémentaires */}
      {activeTab !== 'sector_select' && <div className="no-print flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={returnToSectorPicker}
          className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          {tr('Secteurs', 'الأقسام')}
        </button>
        {(
          [
            {
              id: 'dashboard',
              label: tr('Synthèse X', 'ملخص X'),
            },
            {
              id: 'z_closure',
              label: tr('Caisses · ouvertures et clôtures', 'الصناديق · الفتح والتسكير'),
              icon: FileCheck,
            },
            {
              id: 'finance',
              label: tr('Finances', 'المالية'),
              icon: Wallet,
            },
            {
              id: 'transactions',
              label: tr(
                `Ventes détaillées (${report.filteredTransactions.length})`,
                `تفاصيل المبيعات (${report.filteredTransactions.length})`
              ),
            },
            {
              id: 'credits',
              label: tr('Crédits clients', 'كريدي الحرفاء'),
              icon: CreditCard,
            },
            {
              id: 'cancellations',
              label: tr(
                `Annulations & Audit (${report.cancelledCount})`,
                `الإلغاءات والمراقبة (${report.cancelledCount})`
              ),
              icon: RotateCcw,
              testId: 'tab-cancellations-traceability',
            },
            {
              id: 'z_history',
              label: tr(
                `Archives Z (${report.filteredZReports.length})`,
                `أرشيف Z (${report.filteredZReports.length})`
              ),
            },
            ...(currentUser?.role === 'admin'
              ? [
                  {
                    id: 'daily_global' as const,
                    label: tr('6. Rapport Global Jour (Admin)', '6. التقرير اليومي الشامل'),
                    icon: TrendingUp,
                    testId: 'tab-daily-global-report',
                  },
                  {
                    id: 'audit_trail' as const,
                    label: tr('7. Journal Audit & SHA-256', '7. سجل المراقبة SHA-256'),
                    icon: ShieldCheck,
                    testId: 'tab-audit-trail-admin',
                  },
                ]
              : []),
          ] as Array<{
            id: typeof activeTab;
            label: string;
            icon?: React.ElementType;
            testId?: string;
          }>
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={tab.testId}
              onClick={() => switchReportTab(tab.id)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 ds-transition whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-emerald-600 text-white ds-card-shadow'
                  : 'bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {Icon && <Icon className="w-4 h-4" />}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>}

      {/* ===================================================================== */}
      {/* ONGLET 1 : RAPPORT X & CONTRÔLE COMPLET MAGASIN / QUINCAILLERIE       */}
      {/* ===================================================================== */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6 tabular-nums">
          {/* 4 Indicateurs Clés (Simple, lisible, un seul niveau d'élévation) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 ds-card-shadow">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                {tr('Chiffre d’Affaires TTC', 'رقم المعاملات الجملي TTC')}
              </span>
              <div className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 font-mono mt-2 tracking-tight">
                {formatPrice(report.totalRevenueTTC)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                {report.completedCount} {tr('tickets', 'تيكي')} · {tr('Panier moyen', 'المعدل')}{' '}
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                  {formatPrice(report.avgBasketTTC)}
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 ds-card-shadow">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                {tr('Marge Brute Estimée HT', 'هامش الربح الصافي HT')}
              </span>
              <div className="text-3xl font-extrabold text-green-700 dark:text-green-400 font-mono mt-2 tracking-tight">
                {formatPrice(report.grossMarginHT)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                {tr('Taux de marge', 'نسبة الربح')} :{' '}
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {report.grossMarginPercent.toFixed(1)} %
                </span>{' '}
                · {tr('Coût', 'التكلفة')} {formatPrice(report.estimatedCostHT)}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 ds-card-shadow">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                {tr('Encaissé Direct vs Crédit', 'المقبوض مباشرة والكريدي')}
              </span>
              <div className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 font-mono mt-2 tracking-tight">
                {formatPrice(report.collectedNowTTC)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                {tr('Crédit vendu', 'كريدي')} :{' '}
                <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                  {formatPrice(report.creditSalesTTC)}
                </span>{' '}
                · {tr('Règl.', 'خلاص')} {formatPrice(report.creditSettledInPeriod)}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 ds-card-shadow">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                {tr('TVA Collectée & Annulations', 'الأداء TVA والإلغاءات')}
              </span>
              <div className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 font-mono mt-2 tracking-tight">
                {formatPrice(report.totalVAT)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                {tr('CA HT', 'المبيعات HT')} {formatPrice(report.totalRevenueHT)} ·{' '}
                <span
                  className={
                    report.cancelledCount > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''
                  }
                >
                  {report.cancelledCount} {tr('annulé(s)', 'ملغى')}
                </span>
              </div>
            </div>
          </div>

          {/* Graphique Réel Adaptatif + Trésorerie & Modes de Règlement */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Graphique 100% réel selon la période */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {report.chartGranularity === 'hour'
                        ? tr('Évolution Horaire des Ventes (Réel)', 'تطور المبيعات بالساعة (حقيقي)')
                        : report.chartGranularity === 'day'
                        ? tr('Évolution Journalière des Ventes (Réel)', 'تطور المبيعات باليوم (حقيقي)')
                        : tr('Évolution Mensuelle des Ventes (Réel)', 'تطور المبيعات بالشهر (حقيقي)')}
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {report.periodLabel} · {tr('Montants TTC en TND', 'المبالغ الجمليّة بالدينار')}
                  </p>
                </div>
                {report.peakBucket && report.peakBucket.revenueTTC > 0 && (
                  <span className="text-xs font-mono text-emerald-700 dark:text-emerald-300 font-semibold">
                    {tr('Pic :', 'الذروة :')} {report.peakBucket.label} (
                    {report.peakBucket.revenueTTC.toFixed(3)} TND)
                  </span>
                )}
              </div>

              {report.completedCount === 0 ? (
                <div className="h-52 flex flex-col items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-6 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    {tr(
                      'Aucune vente enregistrée sur cette plage horaire.',
                      'لا توجد مبيعات مسجلة في هذه الفترة الزمنية.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => applyPreset('all')}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold ds-transition"
                  >
                    {tr('Afficher tout l’historique', 'عرض كل السجل')}
                  </button>
                </div>
              ) : (
                <>
                  <div className="h-48 flex items-end gap-1.5 pt-6 border-b border-slate-100 dark:border-slate-800 pb-2 overflow-x-auto">
                    {report.chartSeries.map((item, idx) => {
                      const heightPercent = Math.round((item.revenueTTC / maxChartRevenue) * 100);
                      const isHovered = hoveredBarIndex === idx;
                      return (
                        <div
                          key={item.key}
                          onMouseEnter={() => setHoveredBarIndex(idx)}
                          onMouseLeave={() => setHoveredBarIndex(null)}
                          title={`${item.label} · ${item.revenueTTC.toFixed(3)} TND (${item.ticketCount} tickets)`}
                          className="flex-1 min-w-[24px] flex flex-col items-center justify-end h-full group cursor-pointer"
                        >
                          <span
                            className={`text-[10px] font-mono tabular-nums mb-1 ds-transition ${
                              isHovered
                                ? 'text-emerald-600 dark:text-emerald-400 font-bold opacity-100'
                                : item.revenueTTC > 0
                                ? 'text-slate-500 opacity-85'
                                : 'opacity-0'
                            }`}
                          >
                            {item.revenueTTC > 0 ? item.revenueTTC.toFixed(0) : ''}
                          </span>
                          <div
                            className={`w-full max-w-[36px] rounded-t-md ds-transition ${
                              item.revenueTTC <= 0
                                ? 'bg-slate-200 dark:bg-slate-800'
                                : isHovered
                                ? 'bg-emerald-700 dark:bg-emerald-400'
                                : 'bg-emerald-600/85 dark:bg-emerald-500/80'
                            }`}
                            style={{
                              height: `${item.revenueTTC > 0 ? Math.max(heightPercent, 10) : 3}%`,
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-1.5 pt-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 overflow-x-auto">
                    {report.chartSeries.map((item) => (
                      <span key={item.key} className="flex-1 min-w-[24px] text-center truncate">
                        {item.label}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Modes de Règlement & Mouvements Espèces Tiroir */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow flex flex-col justify-between space-y-4">
              <div>
                <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {tr('Contrôle des Encaissements', 'مراقبة المقابيض وطرق الخلاص')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr('Répartition sur la période filtrée', 'توزيع المبالغ حسب الفترة المختارة')}
                </p>
              </div>

              <div className="space-y-3.5">
                {paymentMethodRows.map((row) => {
                  const Icon = row.icon;
                  const denom = Math.max(report.totalRevenueTTC, 0.001);
                  const ratio =
                    report.totalRevenueTTC > 0
                      ? Math.min(100, Math.round((row.amount / denom) * 100))
                      : 0;
                  return (
                    <div key={row.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-2">
                          <Icon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>{row.label}</span>
                        </span>
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatPrice(row.amount)} · {ratio}%
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.barClass} ds-transition`}
                          style={{ width: `${row.amount > 0 ? Math.max(ratio, 4) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs font-mono">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="font-sans">
                    {tr('Entrées / Sorties tiroir (période)', 'دخول / خروج من القجر')}
                  </span>
                  <span>
                    +{report.cashInTotal.toFixed(3)} / -{report.cashOutTotal.toFixed(3)} TND
                  </span>
                </div>
                <div className="flex items-center justify-between font-bold text-slate-900 dark:text-slate-100">
                  <span className="font-sans">{tr('Flux net espèces tiroir', 'صافي الكاش في القجر')}</span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {formatPrice(report.netDrawerCashFlow)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Meilleures Ventes Articles & Répartition par Rayon Quincaillerie */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {tr(
                      `Meilleures Ventes & Marge Articles (${report.topProducts.length})`,
                      `أكثر السلع مبيعاً والربح (${report.topProducts.length})`
                    )}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {tr(
                      'Contrôle rentabilité par article sur la période filtrée',
                      'مراقبة الربح حسب كل سلعة في الفترة المختارة'
                    )}
                  </p>
                </div>
              </div>

              {report.topProducts.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  {tr('Aucun article vendu sur cette période.', 'ما فماش بيع في هذه الفترة.')}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs tabular-nums">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="py-2 text-start">{tr('Article', 'السلعة')}</th>
                        <th className="py-2 text-end">{tr('Qté', 'الكمية')}</th>
                        <th className="py-2 text-end">{tr('CA TTC', 'المبيعات TTC')}</th>
                        <th className="py-2 text-end">{tr('Marge HT', 'الربح HT')}</th>
                        <th className="py-2 text-end">{tr('Stock', 'الستوك')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {report.topProducts.slice(0, 8).map((item) => (
                        <tr key={item.productId}>
                          <td className="py-2.5 pe-2">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[210px]">
                              {item.productName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {item.barcode || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 text-end font-mono">
                            {item.quantitySold} {item.unit}
                          </td>
                          <td className="py-2.5 text-end font-mono font-bold">
                            {item.revenueTTC.toFixed(3)}
                          </td>
                          <td className="py-2.5 text-end font-mono text-green-700 dark:text-green-400 font-semibold">
                            {item.marginHT.toFixed(3)} ({item.marginPercent.toFixed(0)}%)
                          </td>
                          <td className="py-2.5 text-end font-mono text-slate-500">
                            {item.currentStock !== null ? item.currentStock : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Performance par Rayon + État Global Quincaillerie */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow space-y-5">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr('Ventes par Rayon & Santé Magasin', 'المبيعات حسب القسم وصحة المغازة')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr('Stock valorisé, crédits clients & dettes fournisseurs', 'قيمة المخزون، الكريدي وديون المزوّدين')}
                </p>
              </div>

              {report.categoryPerformance.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 text-center">
                  {tr('Aucune vente par rayon sur la période.', 'لا توجد مبيعات بالأقسام.')}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {report.categoryPerformance.slice(0, 5).map((cat) => (
                    <div key={cat.categoryId} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-700 dark:text-slate-300 truncate max-w-[180px]">
                          {cat.categoryName}
                        </span>
                        <span className="font-mono font-bold tabular-nums">
                          {formatPrice(cat.revenueTTC)} · {cat.sharePercent.toFixed(1)}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${Math.max(cat.sharePercent, 3)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 block">{tr('Valeur Stock (CMP)', 'قيمة المخزون (CMP)')}</span>
                  <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100 mt-1 block">
                    {formatPrice(report.stockValuationCostHT)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 block">{tr('Créances Clients', 'كريدي الحرفاء')}</span>
                  <span className="font-mono font-bold text-sm text-amber-600 dark:text-amber-400 mt-1 block">
                    {formatPrice(report.totalCustomerCreditDue)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 block">{tr('Dettes Fournisseurs', 'ديون المزوّدين')}</span>
                  <span className="font-mono font-bold text-sm text-rose-600 dark:text-rose-400 mt-1 block">
                    {formatPrice(report.totalSupplierDebtDue)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 block">{tr('Alertes / Ruptures', 'تنبيهات الستوك')}</span>
                  <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100 mt-1 block">
                    {report.lowStockProducts.length} ({report.outOfStockCount} {tr('rupt.', 'نفاد')})
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Ventilation TVA + Performance Caissiers + Alertes Stock S3 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Tableau TVA */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr('Ventilation Fiscale TVA (Période)', 'التفصيل الجبائي TVA (الفترة)')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr('Taux 7 %, 13 %, 19 % et exonéré · Arrondi millime', 'نسب 7%، 13%، 19% بالمليم')}
                </p>
              </div>
              <table className="w-full text-xs font-mono tabular-nums">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 font-sans">
                  <tr>
                    <th className="py-2 text-start">{tr('Taux TVA', 'نسبة TVA')}</th>
                    <th className="py-2 text-end">{tr('Base HT', 'الصافي HT')}</th>
                    <th className="py-2 text-end">{tr('Montant TVA', 'مبلغ TVA')}</th>
                    <th className="py-2 text-end">{tr('Total TTC', 'الجملي TTC')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.vatByRate.map((row) => (
                    <tr key={row.rate}>
                      <td className="py-2.5 font-bold text-emerald-600 dark:text-emerald-400">
                        TVA {row.rate} %
                      </td>
                      <td className="py-2.5 text-end">{row.ht.toFixed(3)}</td>
                      <td className="py-2.5 text-end font-semibold">{row.vat.toFixed(3)}</td>
                      <td className="py-2.5 text-end font-bold">{row.ttc.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Contrôle Caissiers sur la période */}
              {report.cashierPerformance.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {tr('Activité par Caissier (Période)', 'نشاط القباضين (الفترة)')}
                  </h3>
                  <div className="space-y-1.5 text-xs">
                    {report.cashierPerformance.map((cp) => (
                      <div
                        key={`${cp.cashierId}_${cp.posNumber}`}
                        className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0"
                      >
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            C0{cp.posNumber} · {cp.cashierName}
                          </span>
                          <span className="text-slate-500 ms-2">
                            {cp.ticketCount} {tr('tickets', 'تيكي')}
                            {cp.cancelledCount > 0 ? ` · ${cp.cancelledCount} ann.` : ''}
                          </span>
                        </div>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {formatPrice(cp.revenueTTC)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Rapport Quotidien de Réapprovisionnement (Section 9.3 / 9.4) */}
            <div
              data-testid="daily-restock-report-card"
              className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Package className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>
                      {tr(
                        `Rapport Quotidien de Réapprovisionnement (${dailyRestockItems.length})`,
                        `التقرير اليومي للتزويد بالمخزون (${dailyRestockItems.length})`
                      )}
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {tr(
                      'Seuils alerte/critique, ruptures et quantités suggérées (cible - actuel)',
                      'عتبات التنبيه والحرجة، النفاد والكميات المقترحة للتزويد'
                    )}
                  </p>
                </div>
                {dailyRestockItems.length > 0 && (
                  <button
                    type="button"
                    data-testid="export-daily-restock-csv-btn"
                    onClick={handleExportDailyRestockCsv}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-xs font-semibold flex items-center gap-1.5 ds-transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                )}
              </div>

              {dailyRestockItems.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  {tr(
                    'Tous les articles suivis disposent d’un stock supérieur aux seuils configurés.',
                    'كل السلع عندها مخزون كافي فوق الحدود المسجلة.'
                  )}
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {dailyRestockItems.map((it) => {
                    const p = it.product;
                    const quickQty = it.suggestedQty > 0 ? it.suggestedQty : 20;
                    const refCode = `REAPPRO-${new Date().toISOString().slice(0, 10)}`;
                    return (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {isAr && p.nameAr ? p.nameAr : p.name}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                                it.state === 'OUT_OF_STOCK'
                                  ? 'bg-rose-600 text-white'
                                  : it.state === 'CRITICAL'
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              }`}
                            >
                              {it.state === 'OUT_OF_STOCK'
                                ? tr('RUPTURE', 'نفاد')
                                : it.state === 'CRITICAL'
                                ? tr('CRITIQUE', 'حرج')
                                : tr('STOCK BAS', 'منخفض')}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 block mt-0.5">
                            {tr('Actuel', 'الحالي')}: {p.stockQuantity} {p.unit} ·{' '}
                            {tr('Alerte', 'التنبيه')}: {it.alertThreshold} ·{' '}
                            {tr('Critique', 'الحرج')}: {it.criticalThreshold} ·{' '}
                            {tr('Cible', 'الهدف')}: {it.targetStock}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            adjustStock(
                              p.id,
                              quickQty,
                              'RECEPTION',
                              'Réapprovisionnement quotidien depuis Rapport',
                              refCode
                            )
                          }
                          className="min-h-[38px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shrink-0 ds-transition whitespace-nowrap font-mono"
                        >
                          +{quickQty} {p.unit === 'piece' ? tr('u.', 'قطعة') : p.unit}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Aperçu direct des dernières ventes détaillées (Date, Heure:Min, Caissier, Articles, Total) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(
                    `Dernières Ventes Détaillées (${report.filteredTransactions.length})`,
                    `آخر المبيعات المفصّلة (${report.filteredTransactions.length})`
                  )}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'Date, heure et minute exactes, caissier, articles vendus et règlement',
                    'التاريخ والساعة والدقيقة، القباض، السلع المباعة وطريقة الخلاص'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchReportTab('transactions')}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold flex items-center gap-1.5 ds-transition"
              >
                <span>{tr('Voir tous les détails des ventes', 'عرض كل تفاصيل المبيعات')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {report.filteredTransactions.length === 0 ? (
              <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                {tr('Aucune vente ne correspond aux filtres sélectionnés.', 'لا توجد مبيعات مطابقة للتصفية المختارة.')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs tabular-nums">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2 text-start">{tr('N° Ticket', 'التيكي')}</th>
                      <th className="py-2 text-start">{tr('Date', 'التاريخ')}</th>
                      <th className="py-2 text-start">{tr('Heure:Min', 'الساعة:دق')}</th>
                      <th className="py-2 text-start">{tr('Caissier', 'القباض')}</th>
                      <th className="py-2 text-start">{tr('Articles vendus', 'السلع المباعة')}</th>
                      <th className="py-2 text-start">{tr('Paiement', 'الخلاص')}</th>
                      <th className="py-2 text-end">{tr('Total TTC', 'المجموع TTC')}</th>
                      <th className="py-2 text-end">{tr('Détail', 'التفاصيل')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {report.filteredTransactions.slice(0, 6).map((tx) => {
                      const dt = formatDateTimeWithMin(tx.timestamp);
                      return (
                        <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 pe-2 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                            {tx.id}
                          </td>
                          <td className="py-2.5 pe-2 font-mono text-slate-600 dark:text-slate-300">
                            {dt.dateStr}
                          </td>
                          <td className="py-2.5 pe-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {dt.timeStr}
                          </td>
                          <td className="py-2.5 pe-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {tx.cashierName}
                            </span>
                            <span className="text-slate-400 ms-1.5 font-mono">C0{tx.posNumber || 1}</span>
                          </td>
                          <td className="py-2.5 pe-2 max-w-[240px] truncate text-slate-600 dark:text-slate-300">
                            {tx.items.map((it) => `${it.productName} ×${it.quantity}`).join(', ')}
                          </td>
                          <td className="py-2.5 pe-2 text-slate-600 dark:text-slate-300">
                            {tx.payments.map((p) => formatPaymentLabel(p.method)).join(' + ')}
                          </td>
                          <td className="py-2.5 text-end font-mono font-bold">
                            {tx.totalTTC.toFixed(3)} TND
                          </td>
                          <td className="py-2.5 text-end">
                            <button
                              type="button"
                              onClick={() => setDetailModalTx(tx)}
                              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-xs font-semibold ds-transition"
                            >
                              {tr('Ouvrir', 'عرض')}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'finance' && (
        <section className="space-y-5 tabular-nums" aria-labelledby="finance-report-title">
          <div>
            <h2 id="finance-report-title" className="text-xl font-bold">
              {tr('Rapport financier', 'التقرير المالي')}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {tr('Ventes, encaissements, TVA, marge et mouvements de trésorerie sur la période sélectionnée.', 'المبيعات والمقبوضات والأداء والهامش وحركة الخزينة في الفترة المختارة.')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {[
              { label: tr('Chiffre d’affaires TTC', 'رقم المعاملات TTC'), value: report.totalRevenueTTC, tone: 'text-emerald-600 dark:text-emerald-400' },
              { label: tr('Ventes HT', 'المبيعات HT'), value: report.totalRevenueHT, tone: 'text-slate-900 dark:text-slate-100' },
              { label: tr('TVA collectée', 'الأداء TVA'), value: report.totalVAT, tone: 'text-indigo-600 dark:text-indigo-400' },
              { label: tr('Marge brute HT', 'الهامش الخام HT'), value: report.grossMarginHT, tone: 'text-green-700 dark:text-green-400' },
              { label: tr('Espèces encaissées', 'المبالغ المقبوضة نقداً'), value: report.payments.cash, tone: 'text-emerald-600 dark:text-emerald-400' },
              { label: tr('Carte bancaire', 'البطاقة البنكية'), value: report.payments.card, tone: 'text-blue-600 dark:text-blue-400' },
              { label: tr('Flux net du tiroir', 'صافي حركة الصندوق'), value: report.netDrawerCashFlow, tone: 'text-slate-900 dark:text-slate-100' },
              { label: tr('Dettes fournisseurs', 'ديون المزودين'), value: report.totalSupplierDebtDue, tone: 'text-rose-600 dark:text-rose-400' },
            ].map((metric) => (
              <div key={metric.label} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 ds-card-shadow">
                <div className="text-xs font-medium text-slate-500">{metric.label}</div>
                <div className={`mt-2 text-2xl font-extrabold font-mono ${metric.tone}`}>
                  {formatPrice(metric.value)}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 ds-card-shadow">
              <h3 className="font-bold">{tr('Encaissements par mode de paiement', 'المقبوضات حسب طريقة الدفع')}</h3>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {financePaymentRows.map((row) => {
                  const Icon = row.icon;
                  return (
                    <div key={row.label} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Icon className="w-4 h-4 text-emerald-600" /> {row.label}
                      </span>
                      <span className="font-mono font-bold">{formatPrice(row.amount)}</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 border-t border-slate-200 dark:border-slate-800 pt-3 flex justify-between text-xs text-slate-500">
                <span>{tr('Entrées / sorties espèces', 'مداخيل / مصاريف نقدية')}</span>
                <span className="font-mono">+{formatPrice(report.cashInTotal)} / −{formatPrice(report.cashOutTotal)}</span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 ds-card-shadow">
              <h3 className="font-bold">{tr('Ventilation de TVA', 'تفصيل الأداء على القيمة المضافة')}</h3>
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-sm">
                  <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2 text-start">{tr('Taux', 'النسبة')}</th>
                      <th className="py-2 text-end">{tr('Base HT', 'القاعدة HT')}</th>
                      <th className="py-2 text-end">TVA</th>
                      <th className="py-2 text-end">TTC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                    {report.vatByRate.map((row) => (
                      <tr key={row.rate}>
                        <td className="py-2.5 font-semibold">{row.rate}%</td>
                        <td className="py-2.5 text-end">{formatPrice(row.ht)}</td>
                        <td className="py-2.5 text-end">{formatPrice(row.vat)}</td>
                        <td className="py-2.5 text-end font-bold">{formatPrice(row.ttc)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex justify-between border-t border-slate-200 dark:border-slate-800 pt-3 text-sm">
                <span className="text-slate-500">{tr('Coût estimé des ventes', 'الكلفة التقديرية للمبيعات')}</span>
                <span className="font-mono font-bold">{formatPrice(report.estimatedCostHT)}</span>
              </div>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'credits' && (
        <section className="space-y-5 tabular-nums" aria-labelledby="credit-report-title">
          <div>
            <h2 id="credit-report-title" className="text-xl font-bold">
              {tr('Rapport des crédits clients', 'تقرير كريدي الحرفاء')}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {tr('Ventes à crédit et encours actuel des clients pour la période sélectionnée.', 'المبيعات بالكريدي والرصيد الحالي للحرفاء في الفترة المختارة.')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { label: tr('Crédit accordé sur la période', 'الكريدي الممنوح في الفترة'), value: report.creditSalesTTC },
              { label: tr('Règlements reçus sur la période', 'الخلاصات في الفترة'), value: report.creditSettledInPeriod },
              { label: tr('Encours total actuel', 'إجمالي الرصيد الحالي'), value: report.totalCustomerCreditDue },
            ].map((metric) => (
              <div key={metric.label} className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-slate-900 p-4 ds-card-shadow">
                <div className="text-xs text-slate-500">{metric.label}</div>
                <div className="mt-2 text-2xl font-extrabold font-mono text-amber-600 dark:text-amber-400">
                  {formatPrice(metric.value)}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 ds-card-shadow">
            <h3 className="font-bold">{tr('Soldes clients débiteurs', 'أرصدة الحرفاء المدينة')}</h3>
            {customers.filter((customer) => customer.creditBalance > 0.0005).length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">{tr('Aucun crédit client en cours.', 'ما فماش كريدي متخلد.')}</p>
            ) : (
              <div className="overflow-x-auto mt-3">
                <table className="w-full min-w-[620px] text-sm">
                  <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2 text-start">{tr('Client', 'الحريف')}</th>
                      <th className="py-2 text-start">{tr('Téléphone', 'الهاتف')}</th>
                      <th className="py-2 text-end">{tr('Plafond', 'السقف')}</th>
                      <th className="py-2 text-end">{tr('Solde dû', 'الرصيد المطلوب')}</th>
                      <th className="py-2 text-end">{tr('Disponible', 'المتاح')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {customers
                      .filter((customer) => customer.creditBalance > 0.0005)
                      .sort((a, b) => b.creditBalance - a.creditBalance)
                      .map((customer) => (
                        <tr key={customer.id}>
                          <td className="py-3 font-semibold">{customer.name}</td>
                          <td className="py-3 text-slate-500">{customer.phone || '—'}</td>
                          <td className="py-3 text-end font-mono">{formatPrice(customer.creditLimit)}</td>
                          <td className="py-3 text-end font-mono font-bold text-amber-600">{formatPrice(customer.creditBalance)}</td>
                          <td className="py-3 text-end font-mono">{formatPrice(Math.max(0, customer.creditLimit - customer.creditBalance))}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 ds-card-shadow">
            <h3 className="font-bold">{tr('Ventes à crédit par ticket', 'المبيعات بالكريدي حسب التيكي')}</h3>
            {report.filteredTransactions.filter((tx) => tx.payments.some((payment) => payment.method === 'credit')).length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">{tr('Aucune vente à crédit sur cette période.', 'ما فماش مبيعات بالكريدي في الفترة هاذي.')}</p>
            ) : (
              <div className="overflow-x-auto mt-3">
                <table className="w-full min-w-[780px] text-sm">
                  <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2 text-start">{tr('Date', 'التاريخ')}</th>
                      <th className="py-2 text-start">{tr('Ticket', 'التيكي')}</th>
                      <th className="py-2 text-start">{tr('Client', 'الحريف')}</th>
                      <th className="py-2 text-start">{tr('Caissier responsable · Caisse', 'القابض المسؤول · الصندوق')}</th>
                      <th className="py-2 text-end">{tr('Montant crédit', 'مبلغ الكريدي')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {report.filteredTransactions
                      .filter((tx) => tx.payments.some((payment) => payment.method === 'credit'))
                      .map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-3 font-mono">{formatReportDateTime(tx.timestamp)}</td>
                          <td className="py-3 font-mono font-semibold">{tx.id}</td>
                          <td className="py-3">{tx.customerName || tr('Client de passage', 'حريف عادي')}</td>
                          <td className="py-3">{tx.cashierName} · C0{tx.posNumber || 1}</td>
                          <td className="py-3 text-end font-mono font-bold text-amber-600">
                            {formatPrice(tx.payments
                              .filter((payment) => payment.method === 'credit')
                              .reduce((sum, payment) => sum + Number(payment.amount || 0), 0))}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 2 : CLÔTURE DE CAISSE (RAPPORT Z)                              */}
      {/* ===================================================================== */}
      {activeTab === 'z_closure' && (
        <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/70 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold tracking-tight">
                  {tr('Clôture de Caisse Journalière (Rapport Z)', 'تسكير الصندوق اليومي (تقرير Z)')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'Comptage contradictoire des espèces, calcul d’écart et scellement SHA-256',
                    'حساب الكاش، الفارق والختم الجبائي SHA-256'
                  )}
                </p>
              </div>
            </div>
          </div>

          {currentUser?.role === 'admin' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-slate-100">
                    {tr('Historique des ouvertures et clôtures', 'سجل فتح وتسكير الصناديق')}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {tr(
                      'Chaque session est rattachée à sa caisse et à son caissier, de l’ouverture à la clôture.',
                      'كل حصة مربوطة بالصندوق والقابض متاعها، من الفتح للتسكير.'
                    )}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-mono font-bold">
                  {filteredRegisterSessions.length} {tr('session(s)', 'حصة')}
                </span>
              </div>

              {filteredRegisterSessions.length === 0 ? (
                <div className="p-8 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 text-center">
                  <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    {tr('Aucune session de caisse sur cette période.', 'ما فماش حصة صندوق في الفترة هاذي.')}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full min-w-[1320px] text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-950 text-slate-500">
                      <tr>
                        <th className="p-3 text-start">{tr('Ouverture', 'الفتح')}</th>
                        <th className="p-3 text-start">{tr('Clôture', 'التسكير')}</th>
                        <th className="p-3 text-start">{tr('Caisse', 'الصندوق')}</th>
                        <th className="p-3 text-start">{tr('Caissier', 'القابض')}</th>
                        <th className="p-3 text-end">{tr('Fond initial', 'الرصيد الأولي')}</th>
                        <th className="p-3 text-end">{tr('Ventes', 'المبيعات')}</th>
                        <th className="p-3 text-end">{tr('Espèces attendues', 'الكاش المتوقع')}</th>
                        <th className="p-3 text-end">{tr('Espèces comptées', 'الكاش المحسوب')}</th>
                        <th className="p-3 text-end">{tr('Écart', 'الفارق')}</th>
                        <th className="p-3 text-start">{tr('Mouvements tiroir', 'حركات الصندوق')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredRegisterSessions.map((shift) => {
                        const sessionTransactions = transactions.filter(
                          (tx) =>
                            tx.sessionId === shift.id ||
                            (!tx.sessionId &&
                              tx.cashierId === shift.cashierId &&
                              (tx.posNumber || 1) === (shift.posNumber || 1) &&
                              tx.timestamp >= shift.openedAt &&
                              (!shift.closedAt || tx.timestamp <= shift.closedAt))
                        );
                        const completedTransactions = sessionTransactions.filter(
                          (tx) => tx.status === 'completed'
                        );
                        const totalSales = completedTransactions.reduce(
                          (sum, tx) => sum + Number(tx.totalTTC || 0),
                          0
                        );
                        const paymentTotals = completedTransactions.reduce(
                          (totals, tx) => {
                            for (const payment of tx.payments || []) {
                              const method =
                                payment.method === 'cash' ||
                                payment.method === 'card' ||
                                payment.method === 'check'
                                  ? payment.method
                                  : 'other';
                              totals[method] += Number(payment.amount || 0);
                            }
                            return totals;
                          },
                          { cash: 0, card: 0, check: 0, other: 0 }
                        );
                        const sessionMovements = cashMovements.filter(
                          (movement) => movement.shiftId === shift.id
                        );
                        const cashIn = sessionMovements.length
                          ? sessionMovements
                              .filter((movement) => movement.type === 'in')
                              .reduce((sum, movement) => sum + movement.amount, 0)
                          : shift.cashInTotal || 0;
                        const cashOut = sessionMovements.length
                          ? sessionMovements
                              .filter((movement) => movement.type === 'out')
                              .reduce((sum, movement) => sum + movement.amount, 0)
                          : shift.cashOutTotal || 0;
                        const expectedCash =
                          shift.expectedCash ??
                          shift.openingFloat +
                            shift.cashSalesTotal +
                            (shift.cashInTotal || 0) -
                            (shift.cashOutTotal || 0);

                        return (
                          <tr key={shift.id} className="bg-white dark:bg-slate-900">
                            <td className="p-3 font-mono whitespace-nowrap">
                              {formatReportDateTime(shift.openedAt)}
                            </td>
                            <td className="p-3 font-mono whitespace-nowrap">
                              {shift.closedAt
                                ? formatReportDateTime(shift.closedAt)
                                : tr('En cours', 'مفتوحة')}
                            </td>
                            <td className="p-3 font-mono font-bold">
                              {shift.registerCode || `C0${shift.posNumber || 1}`}
                              <div className="text-[10px] font-normal text-slate-500">{shift.id}</div>
                            </td>
                            <td className="p-3 font-semibold">{shift.cashierName}</td>
                            <td className="p-3 text-end font-mono">{formatPrice(shift.openingFloat)}</td>
                            <td className="p-3 text-end font-mono">
                              {completedTransactions.length} {tr('ticket(s)', 'تيكي')}
                              <div className="text-[10px] text-slate-500">{formatPrice(totalSales)}</div>
                              <div className="text-[10px] text-slate-500 whitespace-nowrap">
                                {tr('Esp.', 'كاش')} {formatPrice(paymentTotals.cash)} ·{' '}
                                {tr('Carte', 'بطاقة')} {formatPrice(paymentTotals.card)} ·{' '}
                                {tr('Chq.', 'شيك')} {formatPrice(paymentTotals.check)} ·{' '}
                                {tr('Autres', 'أخرى')} {formatPrice(paymentTotals.other)}
                              </div>
                            </td>
                            <td className="p-3 text-end font-mono">{formatPrice(expectedCash)}</td>
                            <td className="p-3 text-end font-mono">
                              {shift.actualCashCounted === undefined
                                ? '—'
                                : formatPrice(shift.actualCashCounted)}
                            </td>
                            <td
                              className={`p-3 text-end font-mono font-bold ${
                                Math.abs(shift.discrepancy || 0) >= 0.05
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {shift.discrepancy === undefined
                                ? '—'
                                : formatPrice(shift.discrepancy)}
                            </td>
                            <td className="p-3 font-mono whitespace-nowrap">
                              +{formatPrice(cashIn)} / −{formatPrice(cashOut)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : !currentShift ? (
            <div className="p-8 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
              <p className="text-base font-bold">
                {tr('La session de caisse est déjà clôturée.', 'حصة الصندوق مسكّرة ديجا.')}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    (window as Window & { __openRegisterModalPending?: boolean }).__openRegisterModalPending = true;
                    setActiveView('cashier');
                    window.dispatchEvent(new CustomEvent('open-register-modal'));
                  }}
                  className="min-h-[44px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 ds-transition"
                >
                  <span>{tr('Ouvrir ma caisse', 'فتح الصندوق')}</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePerformZClosure} className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-7 space-y-4">
                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs font-mono tabular-nums">
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-500">{tr('Caissier & Caisse', 'القباض والصندوق')}</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      C0{currentShift.posNumber || currentUser?.posNumber || storeConfig.posNumber || 1} ·{' '}
                      {currentShift.cashierName}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-500">{tr('Fond de caisse initial', 'خميرة الصندوق')}</span>
                    <span>{formatPrice(currentShift.openingFloat)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-500">{tr('Encaissements Espèces', 'خلاص كاش')}</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      +{formatPrice(currentShift.cashSalesTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-500">{tr('Entrées / Sorties tiroir', 'دخول / خروج')}</span>
                    <span>
                      +{(currentShift.cashInTotal || 0).toFixed(3)} / -
                      {(currentShift.cashOutTotal || 0).toFixed(3)} TND
                    </span>
                  </div>
                  <div className="flex justify-between pt-2.5 border-t border-slate-200 dark:border-slate-800 font-bold text-sm">
                    <span className="font-sans">{tr('Espèces attendues', 'الكاش المنتظر')}</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {formatPrice(expectedCashInDrawer)}
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-500">
                      {tr('Espèces physiques comptées (TND)', 'الكاش المحسوب في القجر (د.ت)')}
                    </label>
                  </div>
                  <input
                    type="number"
                    step="0.001"
                    required
                    placeholder="0.000"
                    value={cashCountInput}
                    onChange={(e) => {
                      setCashCountInput(e.target.value);
                      setZClosureError(null);
                    }}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 text-2xl font-extrabold font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />

                  <div className="flex items-center justify-between pt-2 text-xs font-mono tabular-nums">
                    <span className="font-sans text-slate-500">{tr('Écart constaté :', 'فارق الصندوق :')}</span>
                    <span
                      className={`text-base font-bold ${
                        !hasEnteredCashCount
                          ? 'text-slate-400'
                          : Math.abs(liveVariance) < 0.05
                          ? 'text-green-700 dark:text-green-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {!hasEnteredCashCount
                        ? '—'
                        : liveVariance > 0
                        ? `+${formatPrice(liveVariance)}`
                        : formatPrice(liveVariance)}
                    </span>
                  </div>

                  {hasEnteredCashCount && Math.abs(liveVariance) >= 0.05 && (
                    <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 space-y-2.5 text-xs">
                      <p className="font-bold text-amber-900 dark:text-amber-200">
                        {tr(
                          'Écart détecté : Motif obligatoire',
                          'فارق في الصندوق : السبب إجباري'
                        )}
                      </p>
                      <input
                        type="text"
                        value={zClosureJustification}
                        onChange={(e) => setZClosureJustification(e.target.value)}
                        placeholder={tr('Motif de l’écart...', 'سبب الفارق...')}
                        className="w-full p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs"
                      />
                      {currentUser?.role === 'caissier' && (
                        <input
                          type="password"
                          maxLength={4}
                          value={zClosureManagerPin}
                          onChange={(e) => setZClosureManagerPin(e.target.value)}
                          placeholder={tr('Code PIN Administrateur', 'رمز المسؤول')}
                          className="w-full p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-mono font-bold text-center tracking-widest"
                        />
                      )}
                    </div>
                  )}

                  {zClosureError && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold">
                      {zClosureError}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[52px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-2xl ds-transition ds-card-shadow"
                >
                  {tr('Sceller la Clôture & Éditer le Rapport Z', 'ختم تسكير الصندوق وإصدار تقرير Z')}
                </button>
              </div>

              <div className="md:col-span-5 flex flex-col justify-between bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="space-y-2.5">
                  <span className="text-xs font-bold text-slate-500 block">
                    {tr('Session Active · Ventes', 'الحصة الحالية · المبيعات')}
                  </span>
                  <div className="space-y-2 text-xs font-mono tabular-nums">
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex justify-between">
                      <span className="font-sans text-slate-500">{tr('Espèces', 'كاش')}</span>
                      <span className="font-bold text-emerald-600">
                        {formatPrice(currentShift.cashSalesTotal)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex justify-between">
                      <span className="font-sans text-slate-500">{tr('Carte TPE', 'بطاقة TPE')}</span>
                      <span className="font-bold">{formatPrice(currentShift.cardSalesTotal)}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex justify-between">
                      <span className="font-sans text-slate-500">{tr('Chèques / Autres', 'شيكات / أخرى')}</span>
                      <span className="font-bold">
                        {formatPrice(currentShift.checkSalesTotal + (currentShift.otherSalesTotal || 0))}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{tr('Scellement Fiscal SHA-256', 'الختم الجبائي SHA-256')}</span>
                  </div>
                  <p className="text-[11px] opacity-85 leading-relaxed">
                    {tr(
                      'La clôture Z génère une empreinte chaînée non modifiable téléchargeable en PDF.',
                      'تسكير Z يولّد بصمة رقمية مشفّرة قابلة للتحميل بصيغة PDF.'
                    )}
                  </p>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 3 : DÉTAILS COMPLETS DES VENTES (TICKETS + LIGNES ARTICLES)    */}
      {/* ===================================================================== */}
      {activeTab === 'transactions' && (
        <div className="space-y-4">
          <div>
            <h2 className="text-xl font-bold">{tr('Rapport des ventes détaillées', 'تقرير تفاصيل المبيعات')}</h2>
            <p className="mt-1 text-xs text-slate-500">
              {tr('Chaque ticket indique le caissier responsable et sa caisse. Ouvrez le ticket pour consulter les articles et le règlement.', 'كل تيكي يبيّن القابض المسؤول والصندوق متاعه. افتح التيكي باش تشوف السلع والخلاص.')}
            </p>
          </div>
          {/* Bandeau récapitulatif dynamique des ventes filtrées */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
              <span className="text-[11px] text-slate-500 block">{tr('Tickets affichés', 'عدد التيكيات')}</span>
              <span className="font-mono font-bold text-lg text-slate-900 dark:text-slate-100">
                {report.filteredSummary.ticketCount}
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
              <span className="text-[11px] text-slate-500 block">{tr('Articles vendus', 'مجموع السلع')}</span>
              <span className="font-mono font-bold text-lg text-slate-900 dark:text-slate-100">
                {report.filteredSummary.itemsCount}
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
              <span className="text-[11px] text-slate-500 block">{tr('Total HT', 'المجموع HT')}</span>
              <span className="font-mono font-bold text-lg text-slate-900 dark:text-slate-100">
                {formatPrice(report.filteredSummary.subtotalHT)}
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
              <span className="text-[11px] text-slate-500 block">{tr('TVA + Timbre', 'الأداء + الطابع')}</span>
              <span className="font-mono font-bold text-lg text-slate-900 dark:text-slate-100">
                {formatPrice(report.filteredSummary.totalVAT + report.filteredSummary.stampDuty)}
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
              <span className="text-[11px] text-slate-500 block">{tr('Total TTC', 'المجموع TTC')}</span>
              <span className="font-mono font-bold text-lg text-emerald-600 dark:text-emerald-400">
                {formatPrice(report.filteredSummary.totalTTC)}
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
              <span className="text-[11px] text-slate-500 block">{tr('Marge est. HT', 'الربح التقديري HT')}</span>
              <span className="font-mono font-bold text-lg text-green-700 dark:text-green-400">
                {formatPrice(report.filteredSummary.estimatedMarginHT)}
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden ds-card-shadow">
            {/* Barre de bascule Vue Ticket / Vue Ligne-à-ligne */}
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  data-testid="sales-mode-tickets-btn"
                  onClick={() => setSalesDetailViewMode('tickets')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ds-transition whitespace-nowrap ${
                    salesDetailViewMode === 'tickets'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>
                    {tr(
                      `Par Ticket (${report.filteredTransactions.length})`,
                      `حسب التيكي (${report.filteredTransactions.length})`
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="sales-mode-lines-btn"
                  onClick={() => setSalesDetailViewMode('lines')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ds-transition whitespace-nowrap ${
                    salesDetailViewMode === 'lines'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                  <span>
                    {tr(
                      `Détail Articles Ligne par Ligne (${report.detailedSaleLines.length})`,
                      `تفاصيل كل السلع سطراً بسطر (${report.detailedSaleLines.length})`
                    )}
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {salesDetailViewMode === 'tickets' && report.filteredTransactions.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleExpandAll}
                    className="min-h-[38px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 ds-transition whitespace-nowrap"
                  >
                    {areAllExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {areAllExpanded
                        ? tr('Tout replier', 'طي الكل')
                        : tr('Tout déplier (articles)', 'فتح تفاصيل كل السلع')}
                    </span>
                  </button>
                )}

                {salesDetailViewMode === 'lines' && report.detailedSaleLines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const fn = downloadDetailedSaleLinesCsv({
                        lines: report.detailedSaleLines,
                        storeConfig,
                        filter: timeFilter,
                      });
                      notifyExport(
                        tr(`Export CSV lignes téléchargé : ${fn}`, `تم تحميل CSV التفاصيل : ${fn}`)
                      );
                    }}
                    className="min-h-[38px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 ds-transition whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{tr('Exporter Lignes CSV', 'تصدير السطور CSV')}</span>
                  </button>
                )}
              </div>
            </div>

            {report.filteredTransactions.length === 0 ? (
              <div className="p-10 text-center space-y-3 text-xs text-slate-500">
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  {tr(
                    'Aucune vente trouvée pour cette période et ces filtres.',
                    'لا توجد أي مبيعات مطابقة لهذه الفترة وهذه التصفيات.'
                  )}
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-xs font-semibold ds-transition"
                >
                  {tr('Réinitialiser tous les filtres', 'إعادة ضبط كل التصفيات')}
                </button>
              </div>
            ) : salesDetailViewMode === 'tickets' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs tabular-nums">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3 w-8" aria-label={tr('Déplier', 'فتح')}></th>
                      <th className="p-3 text-start">{tr('N° Ticket', 'نومرو التيكي')}</th>
                      <th className="p-3 text-start">{tr('Date', 'التاريخ')}</th>
                      <th className="p-3 text-start">{tr('Heure:Min', 'الساعة:دق')}</th>
                      <th className="p-3 text-start">{tr('Caissier & Caisse', 'القباض والصندوق')}</th>
                      <th className="p-3 text-start">{tr('Client & Articles', 'الحريف والسلع')}</th>
                      <th className="p-3 text-start">{tr('Règlement', 'الخلاص')}</th>
                      <th className="p-3 text-end">{tr('HT', 'HT')}</th>
                      <th className="p-3 text-end">{tr('TVA+Timbre', 'الأداء')}</th>
                      <th className="p-3 text-end font-bold">{tr('Total TTC', 'المجموع TTC')}</th>
                      <th className="p-3 text-end">{tr('Actions', 'إجراءات')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {report.filteredTransactions.map((tx) => {
                      const dt = formatDateTimeWithMin(tx.timestamp);
                      const isExpanded = Boolean(expandedTxIds[tx.id]);
                      const totalQty = tx.items.reduce((s, it) => s + Number(it.quantity || 0), 0);
                      return (
                        <React.Fragment key={tx.id}>
                          <tr
                            className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ds-transition ${
                              isExpanded ? 'bg-slate-50/90 dark:bg-slate-800/30' : ''
                            }`}
                          >
                            <td className="p-3">
                              <button
                                type="button"
                                onClick={() => toggleExpandTx(tx.id)}
                                aria-label={
                                  isExpanded
                                    ? tr('Masquer les articles', 'إخفاء السلع')
                                    : tr('Afficher les articles', 'عرض السلع')
                                }
                                className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white flex items-center justify-center ds-transition"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </td>
                            <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              <button
                                type="button"
                                onClick={() => setDetailModalTx(tx)}
                                className="hover:underline text-start"
                              >
                                {tx.id}
                              </button>
                              {tx.status !== 'completed' && (
                                <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase mt-0.5">
                                  {tx.status === 'cancelled'
                                    ? tr('ANNULÉ (RG-03)', 'ملغى')
                                    : tr('REMBOURSÉ', 'مرجع')}
                                </div>
                              )}
                            </td>
                            <td className="p-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {dt.dateStr}
                            </td>
                            <td className="p-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {dt.timeStr}
                            </td>
                            <td className="p-3">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {tx.cashierName}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                C0{tx.posNumber || 1}
                              </div>
                            </td>
                            <td className="p-3">
                              <div className="font-medium text-slate-800 dark:text-slate-200">
                                {tx.customerName || tr('Client de passage', 'حريف عادي')}
                              </div>
                              <div className="text-[11px] text-slate-500 max-w-[230px] truncate">
                                {totalQty} {tr('art.', 'سلعة')} ·{' '}
                                {tx.items.map((it) => `${it.productName} ×${it.quantity}`).join(', ')}
                              </div>
                            </td>
                            <td className="p-3 text-slate-700 dark:text-slate-300">
                              {tx.payments
                                .map(
                                  (p) =>
                                    `${formatPaymentLabel(p.method)} (${Number(p.amount || 0).toFixed(3)})`
                                )
                                .join(' + ')}
                            </td>
                            <td className="p-3 text-end font-mono whitespace-nowrap">
                              {tx.subtotalHT.toFixed(3)}
                            </td>
                            <td className="p-3 text-end font-mono whitespace-nowrap">
                              {(tx.totalVAT + (tx.stampDuty || 0)).toFixed(3)}
                            </td>
                            <td className="p-3 text-end font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {tx.totalTTC.toFixed(3)} TND
                              {(tx.discountTotal || 0) > 0 && (
                                <div className="text-[10px] font-normal text-amber-600 dark:text-amber-400">
                                  -{tx.discountTotal.toFixed(3)} {tr('rem.', 'تخفيض')}
                                </div>
                              )}
                            </td>
                            <td className="p-3 text-end">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setDetailModalTx(tx)}
                                  className="min-h-[34px] px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 ds-transition whitespace-nowrap"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{tr('Détails', 'التفاصيل')}</span>
                                </button>
                                {tx.status === 'completed' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openTicketActionModal(tx, 'correct')}
                                      className="min-h-[34px] px-2 py-1 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-600 hover:text-white text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ds-transition whitespace-nowrap"
                                      title={tr('Modifier', 'تعديل')}
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openTicketActionModal(tx, 'cancel')}
                                      className="min-h-[34px] px-2 py-1 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-600 hover:text-white text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ds-transition whitespace-nowrap"
                                      title={tr('Annuler', 'إلغاء')}
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRequestDuplicateReprint(tx)}
                                  className="min-h-[34px] px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 ds-transition whitespace-nowrap"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>{tr('DUPLICATA', 'نسخة')}</span>
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Ligne dépliée : Détail complet article par article */}
                          {isExpanded && (
                            <tr className="bg-slate-50 dark:bg-slate-950/80">
                              <td colSpan={11} className="px-6 py-4">
                                <div className="space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                                        {tr('Détail des articles vendus', 'تفاصيل السلع المباعة')}
                                      </span>
                                      <span>·</span>
                                      <span className="font-mono">
                                        {dt.dateStr} {dt.timeStr}
                                      </span>
                                      <span>·</span>
                                      <span>
                                        {tr('Caissier', 'القباض')} : {tx.cashierName} (C0{tx.posNumber || 1})
                                      </span>
                                      {tx.notes && (
                                        <>
                                          <span>·</span>
                                          <span>{tx.notes}</span>
                                        </>
                                      )}
                                    </div>
                                    <div className="font-mono">
                                      {tr('Reçu', 'المقبوض')}: {tx.amountTendered.toFixed(3)} TND ·{' '}
                                      {tr('Rendu', 'الباقي')}: {tx.changeGiven.toFixed(3)} TND
                                    </div>
                                  </div>

                                  <table className="w-full text-xs border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
                                    <thead className="bg-slate-100 dark:bg-slate-800/70 text-slate-500">
                                      <tr>
                                        <th className="py-2 px-3 text-start">{tr('Article', 'السلعة')}</th>
                                        <th className="py-2 px-3 text-start">{tr('Code-barres', 'الباركود')}</th>
                                        <th className="py-2 px-3 text-end">{tr('Qté', 'الكمية')}</th>
                                        <th className="py-2 px-3 text-end">{tr('PU TTC', 'سعر الوحدة')}</th>
                                        <th className="py-2 px-3 text-end">{tr('Remise', 'تخفيض')}</th>
                                        <th className="py-2 px-3 text-end">{tr('TVA', 'TVA')}</th>
                                        <th className="py-2 px-3 text-end">{tr('Total TTC', 'المجموع')}</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                                      {tx.items.map((it, idx) => (
                                        <tr key={it.id || `${tx.id}_${idx}`}>
                                          <td className="py-2 px-3 font-sans font-medium text-slate-900 dark:text-slate-100">
                                            {it.productName}
                                          </td>
                                          <td className="py-2 px-3 text-slate-500">
                                            {it.barcode || '—'}
                                          </td>
                                          <td className="py-2 px-3 text-end">
                                            {it.quantity} {it.unit || 'pce'}
                                          </td>
                                          <td className="py-2 px-3 text-end">
                                            {it.appliedPriceTTC.toFixed(3)} TND
                                          </td>
                                          <td className="py-2 px-3 text-end text-amber-600 dark:text-amber-400">
                                            {it.discountPercent ? `-${it.discountPercent}%` : '—'}
                                          </td>
                                          <td className="py-2 px-3 text-end">{it.vatRate}%</td>
                                          <td className="py-2 px-3 text-end font-bold text-slate-900 dark:text-slate-100">
                                            {(it.appliedPriceTTC * it.quantity).toFixed(3)} TND
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>

                                  {tx.cancelReason && (
                                    <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                                      {tr('Motif annulation :', 'سبب الإلغاء :')} {tx.cancelReason}
                                    </p>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              /* MODE 2 : TABLEAU PLAT LIGNE PAR LIGNE (CHAQUE ARTICLE VENDU AVEC DATE, HEURE:MIN, CAISSIER) */
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs tabular-nums">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3 text-start">{tr('Date', 'التاريخ')}</th>
                      <th className="p-3 text-start">{tr('Heure:Min', 'الساعة:دق')}</th>
                      <th className="p-3 text-start">{tr('N° Ticket', 'التيكي')}</th>
                      <th className="p-3 text-start">{tr('Caissier', 'القباض')}</th>
                      <th className="p-3 text-start">{tr('Article & Code', 'السلعة')}</th>
                      <th className="p-3 text-start">{tr('Rayon', 'القسم')}</th>
                      <th className="p-3 text-end">{tr('Qté', 'الكمية')}</th>
                      <th className="p-3 text-end">{tr('PU TTC', 'سعر الوحدة')}</th>
                      <th className="p-3 text-end">{tr('TVA', 'TVA')}</th>
                      <th className="p-3 text-end font-bold">{tr('Total TTC', 'المجموع')}</th>
                      <th className="p-3 text-end">{tr('Marge HT', 'الربح')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {report.detailedSaleLines.map((line) => {
                      const parentTx = report.filteredTransactions.find(
                        (t) => t.id === line.transactionId
                      );
                      return (
                        <tr
                          key={line.lineKey}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ds-transition"
                        >
                          <td className="p-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {line.dateStr}
                          </td>
                          <td className="p-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {line.timeStr}
                          </td>
                          <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => parentTx && setDetailModalTx(parentTx)}
                              className="hover:underline"
                            >
                              {line.transactionId}
                            </button>
                            {line.status !== 'completed' && (
                              <span className="ms-1.5 text-[10px] text-rose-600">
                                ({line.status === 'cancelled' ? tr('Ann.', 'ملغى') : tr('Remb.', 'مرجع')})
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {line.cashierName}
                            </span>
                            <span className="text-slate-400 ms-1 font-mono">C0{line.posNumber}</span>
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {line.productName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {line.barcode || '—'} · {line.customerName}
                            </div>
                          </td>
                          <td className="p-3 text-slate-600 dark:text-slate-300">
                            {line.categoryName}
                          </td>
                          <td className="p-3 text-end font-mono whitespace-nowrap">
                            {line.quantity} {line.unit}
                          </td>
                          <td className="p-3 text-end font-mono whitespace-nowrap">
                            {line.appliedPriceTTC.toFixed(3)}
                          </td>
                          <td className="p-3 text-end font-mono">{line.vatRate}%</td>
                          <td className="p-3 text-end font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {line.lineTotalTTC.toFixed(3)} TND
                          </td>
                          <td className="p-3 text-end font-mono text-green-700 dark:text-green-400 font-semibold whitespace-nowrap">
                            {line.estimatedMarginHT.toFixed(3)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 4 : ANNULATIONS, RETOURS & AUDIT (FILTRÉS PAR PÉRIODE)         */}
      {/* ===================================================================== */}
      {activeTab === 'cancellations' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden ds-card-shadow">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(
                    'Tickets Annulés & Remboursés (Période)',
                    'التيكيات الملغاة والمرجعة (الفترة)'
                  )}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'Conservation intégrale RG-03 avec motif et restauration automatique du stock.',
                    'حفظ كامل RG-03 مع السبب وإرجاع المخزون تلقائياً.'
                  )}
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {report.cancelledOrRefundedTransactions.length} {tr('opération(s)', 'عملية')}
              </span>
            </div>

            {report.cancelledOrRefundedTransactions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {tr(
                  'Aucune annulation ni remboursement sur la période sélectionnée.',
                  'لا يوجد أي إلغاء أو ترجيع في الفترة المختارة.'
                )}
              </div>
            ) : (
              <table className="w-full text-start text-xs tabular-nums">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3.5 text-start">{tr('N° Ticket', 'نومرو التيكي')}</th>
                    <th className="p-3.5 text-start">{tr('Statut', 'الحالة')}</th>
                    <th className="p-3.5 text-start">{tr('Responsable', 'المسؤول')}</th>
                    <th className="p-3.5 text-start">{tr('Motif tracé', 'السبب المسجل')}</th>
                    <th className="p-3.5 text-end">{tr('Montant', 'المبلغ')}</th>
                    <th className="p-3.5 text-end">{tr('Ticket', 'التيكي')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.cancelledOrRefundedTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="p-3.5 font-mono font-bold">
                        <div>{tx.id}</div>
                        <div className="text-[11px] font-normal text-slate-500">
                          {formatReportDateTime(tx.cancelledAt || tx.timestamp)}
                        </div>
                      </td>
                      <td className="p-3.5 font-bold uppercase text-rose-600 dark:text-rose-400">
                        {tx.status === 'cancelled'
                          ? tr('ANNULÉ', 'ملغى')
                          : tr('REMBOURSÉ', 'مرجع')}
                      </td>
                      <td className="p-3.5">
                        <div className="font-semibold">{tx.cancelledBy || tx.cashierName}</div>
                        <div className="text-[11px] text-slate-500">
                          {tr('Caissier:', 'القباض:')} {tx.cashierName}
                        </div>
                      </td>
                      <td className="p-3.5 max-w-xs text-slate-700 dark:text-slate-300">
                        {tx.cancelReason || tx.notes || '—'}
                      </td>
                      <td className="p-3.5 text-end font-mono font-bold">
                        {tx.totalTTC.toFixed(3)} TND
                      </td>
                      <td className="p-3.5 text-end">
                        <button
                          type="button"
                          onClick={() => setSelectedTxForTicket(tx)}
                          className="min-h-[36px] px-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white rounded-lg text-xs font-semibold ds-transition"
                        >
                          {tr('Voir Ticket', 'عرض التيكي')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 ds-card-shadow">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {tr(
                    'Journal des Opérations Sensibles (Période)',
                    'سجل العمليات الحساسة (الفترة)'
                  )}
                </h3>
                <p className="text-xs text-slate-500">
                  {tr(
                    'Annulations, retours, remises, règlements et paiements fournisseurs.',
                    'الإلغاءات، الترجيع، التخفيضات وخلاص الديون.'
                  )}
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {traceabilityAuditLogs.length} {tr('trace(s)', 'سجل')}
              </span>
            </div>

            {traceabilityAuditLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                {tr(
                  'Aucune opération sensible sur la période filtrée.',
                  'لا توجد عمليات حساسة في هذه الفترة.'
                )}
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {traceabilityAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="font-mono flex flex-wrap items-center gap-2">
                        <span className="font-bold text-rose-600 dark:text-rose-400">
                          [{log.action}]
                        </span>
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {log.userName}
                        </span>
                        <span className="text-slate-400">({log.userRole})</span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        {log.details}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                      {formatReportDateTime(log.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 5 : ARCHIVES RAPPORTS Z (AVEC APERÇU ET EXTRACTION PDF)        */}
      {/* ===================================================================== */}
      {activeTab === 'z_history' && (
        <div className="space-y-3">
          {report.filteredZReports.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {tr(
                  'Aucun rapport Z archivé sur cette période',
                  'ما فما حتى تقرير Z مؤرشف في هذه الفترة'
                )}
              </p>
              <p className="text-xs text-slate-500">
                {tr(
                  'Effectuez une clôture depuis « Clôture de Caisse (Z) » ou élargissez le filtre temporel.',
                  'اعمل تسكير من « غلق الصندوق (Z) » أو وسّع الفترة الزمنية.'
                )}
              </p>
            </div>
          ) : (
            report.filteredZReports.map((z) => (
              <div
                key={z.id}
                className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-wrap items-center justify-between gap-4 text-xs font-mono tabular-nums ds-card-shadow"
              >
                <div>
                  <span className="font-bold text-sm block text-slate-900 dark:text-slate-100">
                    {z.id}
                  </span>
                  <span className="font-sans text-slate-500">
                    {formatReportDateTime(z.timestamp)} · C0{z.posNumber || 1} · {z.cashierName}
                  </span>
                </div>
                <div className="flex items-center gap-6">
                  <div>
                    <span className="text-slate-400 block text-[10px]">{tr('Total TTC', 'المجموع TTC')}</span>
                    <span className="font-bold">{formatPrice(z.totalRevenueTTC)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">{tr('Compté', 'المحسوب')}</span>
                    <span className="font-bold text-emerald-600">
                      {formatPrice(z.closingCashCounted)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">{tr('Écart', 'الفارق')}</span>
                    <span className={z.discrepancy !== 0 ? 'text-rose-600 font-bold' : ''}>
                      {formatPrice(z.discrepancy)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 font-sans">
                  <button
                    type="button"
                    onClick={() => setActiveZReportModal(z)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 ds-transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{tr('Détails', 'التفاصيل')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadZPdf(z)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 ds-transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 6 (ADMIN) : RAPPORT GLOBAL JOURNALIER READ-ONLY                */}
      {/* ===================================================================== */}
      {activeTab === 'daily_global' && currentUser?.role === 'admin' && (
        <DailyGlobalReportPanel />
      )}

      {/* ===================================================================== */}
      {/* ONGLET 7 (ADMIN) : JOURNAL D'AUDIT & VÉRIFICATION SHA-256             */}
      {/* ===================================================================== */}
      {activeTab === 'audit_trail' && currentUser?.role === 'admin' && (
        <AuditLogExplorer />
      )}

      {/* ===================================================================== */}
      {/* MODALE APERÇU A4 IMPRIMABLE DU RAPPORT DE CONTRÔLE                    */}
      {/* ===================================================================== */}
      {showPrintPreviewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Aperçu A4 Rapport de Contrôle"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md flex items-start justify-center p-4 overflow-y-auto"
          onClick={() => setShowPrintPreviewModal(false)}
        >
          <div
            className="bg-white text-slate-900 rounded-2xl w-full max-w-4xl ds-modal-shadow overflow-hidden my-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Barre d'actions modale */}
            <div className="no-print px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  {tr('Aperçu Rapport de Contrôle A4', 'معاينة تقرير المراقبة A4')}
                </h3>
                <p className="text-xs text-slate-500">{report.periodLabel}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>{tr('Imprimer', 'طباعة')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExtractPeriodPdf}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>{tr('Télécharger PDF', 'تحميل PDF')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintPreviewModal(false)}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-200 hover:bg-slate-300 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Feuille A4 Imprimable — Design Exécutif */}
            <div className="printable-po p-8 space-y-5 text-xs tabular-nums bg-white text-slate-900">
              {/* En-tête Exécutif Obsidian + Émeraude */}
              <div className="relative bg-slate-900 text-white p-5 rounded-2xl border-s-4 border-emerald-500 flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white font-extrabold text-base flex items-center justify-center shrink-0">
                    {(storeConfig.name || 'POS')
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join('')
                      .toUpperCase()}
                  </div>
                  <div>
                    <div className="text-lg font-extrabold tracking-tight">{storeConfig.name}</div>
                    <div className="text-slate-300 mt-0.5">
                      MF : {storeConfig.siret} · {storeConfig.address}, {storeConfig.city} · Tél : {storeConfig.phone}
                    </div>
                    <div className="text-emerald-300 font-semibold mt-1">
                      Période : {report.periodLabel}
                    </div>
                  </div>
                </div>
                <div className="bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-end">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                    Dossier de Contrôle & Audit
                  </div>
                  <div className="font-extrabold text-sm text-white mt-0.5">RAPPORT DE VENTES</div>
                  <div className="text-slate-300 text-[11px] mt-0.5">
                    Édité par : {currentUser?.name || 'Administrateur'}
                  </div>
                  <div className="text-slate-400 font-mono text-[11px]">
                    {formatReportDateTime(new Date().toISOString())}
                  </div>
                </div>
              </div>

              {activeChips.length > 0 && (
                <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-700">Filtres appliqués :</span>
                  {activeChips.map((chip) => (
                    <span
                      key={chip.id}
                      className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-800 font-medium"
                    >
                      {chip.label}
                    </span>
                  ))}
                </div>
              )}

              {/* 4 KPI Cards à bordure supérieure */}
              <div className="grid grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl border border-slate-200 border-t-4 border-t-emerald-600 bg-white">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Chiffre d’Affaires TTC
                  </span>
                  <span className="font-mono font-extrabold text-base text-emerald-700 mt-1 block">
                    {formatPrice(report.totalRevenueTTC)}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">
                    {report.completedCount} ticket(s) validé(s)
                  </span>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 border-t-4 border-t-slate-900 bg-white">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Chiffre d’Affaires HT
                  </span>
                  <span className="font-mono font-extrabold text-base text-slate-900 mt-1 block">
                    {formatPrice(report.totalRevenueHT)}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">
                    TVA : {formatPrice(report.totalVAT)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 border-t-4 border-t-emerald-500 bg-white">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Marge Brute HT
                  </span>
                  <span className="font-mono font-extrabold text-base text-emerald-700 mt-1 block">
                    {formatPrice(report.grossMarginHT)}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">
                    Taux : {report.grossMarginPercent.toFixed(1)}%
                  </span>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 border-t-4 border-t-indigo-600 bg-white">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Panier Moyen TTC
                  </span>
                  <span className="font-mono font-extrabold text-base text-slate-900 mt-1 block">
                    {formatPrice(report.avgBasketTTC)}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">
                    Annulés : {report.cancelledCount} ({formatPrice(report.cancelledTotalTTC)})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <h4 className="font-bold text-slate-900 bg-slate-50 border-b border-slate-200 px-4 py-2">
                    1. Trésorerie & Modes de Règlement
                  </h4>
                  <div className="p-4 space-y-2">
                    <div className="flex justify-between">
                      <span>Espèces (Ventes)</span>
                      <span className="font-mono font-semibold">{formatPrice(report.payments.cash)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Carte Bancaire TPE</span>
                      <span className="font-mono font-semibold">{formatPrice(report.payments.card)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Mobile D17 & Chèque</span>
                      <span className="font-mono font-semibold">
                        {formatPrice(report.payments.mobile + report.payments.check)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Ventes à Crédit / Règlements</span>
                      <span className="font-mono font-semibold">
                        {formatPrice(report.creditSalesTTC)} / {formatPrice(report.creditSettledInPeriod)}
                      </span>
                    </div>
                    <div className="flex justify-between px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 font-bold">
                      <span>Flux net tiroir espèces</span>
                      <span className="font-mono">{formatPrice(report.netDrawerCashFlow)}</span>
                    </div>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <h4 className="font-bold text-slate-900 bg-slate-50 border-b border-slate-200 px-4 py-2">
                    2. TVA & Santé Magasin
                  </h4>
                  <div className="p-4 space-y-2">
                    {report.vatByRate.map((v) => (
                      <div key={v.rate} className="flex justify-between font-mono">
                        <span>TVA {v.rate}% (Base {v.ht.toFixed(3)})</span>
                        <span className="font-semibold">{v.vat.toFixed(3)} TND</span>
                      </div>
                    ))}
                    <div className="flex justify-between pt-1.5 border-t border-slate-100">
                      <span>Valeur Stock (CMP)</span>
                      <span className="font-mono font-bold">
                        {formatPrice(report.stockValuationCostHT)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Encours Crédits Clients</span>
                      <span className="font-mono font-bold">
                        {formatPrice(report.totalCustomerCreditDue)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {report.cashierPerformance.length > 0 && (
                <div>
                  <h4 className="font-bold text-slate-900 mb-2">
                    3. Performance par Caissier ({report.cashierPerformance.length})
                  </h4>
                  <table className="w-full border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-800 text-white">
                      <tr>
                        <th className="p-2 text-start">Caisse · Caissier</th>
                        <th className="p-2 text-end">Validés</th>
                        <th className="p-2 text-end">Espèces</th>
                        <th className="p-2 text-end">Carte TPE</th>
                        <th className="p-2 text-end">Total TTC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {report.cashierPerformance.map((cp) => (
                        <tr key={`${cp.cashierId}_${cp.posNumber}`}>
                          <td className="p-2 font-semibold">
                            C0{cp.posNumber} · {cp.cashierName}
                          </td>
                          <td className="p-2 text-end font-mono">{cp.ticketCount}</td>
                          <td className="p-2 text-end font-mono">{cp.cashTTC.toFixed(3)} TND</td>
                          <td className="p-2 text-end font-mono">{cp.cardTTC.toFixed(3)} TND</td>
                          <td className="p-2 text-end font-mono font-bold text-emerald-700">
                            {cp.revenueTTC.toFixed(3)} TND
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {report.topProducts.length > 0 && (
                <div>
                  <h4 className="font-bold text-slate-900 mb-2">
                    4. Meilleures Ventes Articles ({report.topProducts.length})
                  </h4>
                  <table className="w-full border border-slate-200">
                    <thead className="bg-slate-800 text-white">
                      <tr>
                        <th className="p-2 text-start">Article</th>
                        <th className="p-2 text-end">Qté</th>
                        <th className="p-2 text-end">CA TTC</th>
                        <th className="p-2 text-end">Marge HT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {report.topProducts.slice(0, 10).map((p) => (
                        <tr key={p.productId}>
                          <td className="p-2 font-medium">{p.productName}</td>
                          <td className="p-2 text-end font-mono">
                            {p.quantitySold} {p.unit}
                          </td>
                          <td className="p-2 text-end font-mono font-bold">
                            {p.revenueTTC.toFixed(3)} TND
                          </td>
                          <td className="p-2 text-end font-mono text-emerald-700 font-semibold">
                            {p.marginHT.toFixed(3)} TND ({p.marginPercent.toFixed(1)}%)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {report.filteredTransactions.length > 0 && (
                <div>
                  <h4 className="font-bold text-slate-900 mb-2">
                    5. Extrait du Journal Détaillé des Ventes ({Math.min(20, report.filteredTransactions.length)} / {report.filteredTransactions.length})
                  </h4>
                  <table className="w-full border border-slate-200">
                    <thead className="bg-slate-800 text-white">
                      <tr>
                        <th className="p-2 text-start">Ticket</th>
                        <th className="p-2 text-start">Date & Heure:Min</th>
                        <th className="p-2 text-start">Caissier</th>
                        <th className="p-2 text-start">Articles</th>
                        <th className="p-2 text-end">Total TTC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {report.filteredTransactions.slice(0, 20).map((tx) => {
                        const dt = formatDateTimeWithMin(tx.timestamp);
                        return (
                          <tr key={tx.id}>
                            <td className="p-2 font-mono font-bold">{tx.id}</td>
                            <td className="p-2 font-mono">
                              {dt.dateStr} <span className="font-bold text-emerald-700">{dt.timeStr}</span>
                            </td>
                            <td className="p-2">
                              C0{tx.posNumber || 1} · {tx.cashierName}
                            </td>
                            <td className="p-2 text-[11px] text-slate-600">
                              {tx.items.map((it) => `${it.productName} ×${it.quantity}`).join(', ')}
                            </td>
                            <td className="p-2 text-end font-mono font-bold">
                              {tx.totalTTC.toFixed(3)} TND
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODALE APERÇU TICKET */}
      {selectedTxForTicket && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Aperçu Ticket"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-md flex items-start justify-center p-4 py-6 overflow-y-auto"
        >
          <ThermalReceipt
            transaction={selectedTxForTicket}
            storeConfig={storeConfig}
            onClose={() => setSelectedTxForTicket(null)}
            onCancelTicket={(tx) => {
              setSelectedTxForTicket(null);
              openTicketActionModal(tx, 'cancel');
            }}
            onModifyTicket={(tx) => {
              setSelectedTxForTicket(null);
              openTicketActionModal(tx, 'correct');
            }}
          />
        </div>
      )}

      {/* MODALE RAPPORT Z INDIVIDUEL + PDF */}
      {activeZReportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rapport de Clôture Z"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md ds-modal-shadow space-y-4 font-mono text-xs tabular-nums">
            <div className="text-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-emerald-600 dark:text-emerald-400">
                {tr('RAPPORT DE CLÔTURE Z', 'تقرير تسكير الصندوق Z')} — {activeZReportModal.id}
              </h3>
              <p className="text-xs text-slate-500 font-sans mt-0.5">
                {storeConfig.name} · {formatReportDateTime(activeZReportModal.timestamp)}
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="font-sans text-slate-500">{tr('Caisse / Caissier', 'الصندوق / القباض')}</span>
                <span>
                  C0{activeZReportModal.posNumber || 1} · {activeZReportModal.cashierName}
                </span>
              </div>
              <div className="flex justify-between font-bold">
                <span className="font-sans">{tr('Chiffre d’Affaires TTC', 'رقم المعاملات TTC')}</span>
                <span>{formatPrice(activeZReportModal.totalRevenueTTC)}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-slate-500">{tr('Espèces attendues', 'الكاش المنتظر')}</span>
                <span>{formatPrice(activeZReportModal.expectedCash)}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-slate-500">{tr('Espèces comptées', 'الكاش المحسوب')}</span>
                <span>{formatPrice(activeZReportModal.closingCashCounted)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span className="font-sans">{tr('Écart de caisse', 'فارق الصندوق')}</span>
                <span className={activeZReportModal.discrepancy !== 0 ? 'text-rose-600' : 'text-green-600'}>
                  {formatPrice(activeZReportModal.discrepancy)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 break-all">
                {tr('Signature SHA-256 :', 'إمضاء SHA-256 :')} {activeZReportModal.nf525Hash}
              </div>
            </div>
            <div className="flex items-center gap-2 font-sans">
              <button
                type="button"
                onClick={() => handleDownloadZPdf(activeZReportModal)}
                className="flex-1 min-h-[44px] bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white font-semibold rounded-xl flex items-center justify-center gap-2 ds-transition"
              >
                <Download className="w-4 h-4" />
                <span>{tr('Extraire PDF', 'تحميل PDF')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveZReportModal(null)}
                className="flex-1 min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl ds-transition"
              >
                {tr('Fermer', 'إغلاق')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE PIN DUPLICATA T3 */}
      {pendingReprintTxId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Autorisation Administrateur Réimpression Duplicata"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmManagerReprint}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-sm ds-modal-shadow space-y-4"
          >
            <h3 className="font-bold text-base">
              {tr('Autorisation Administrateur Requise (T3)', 'ترخيص المسؤول لازم (T3)')}
            </h3>
            <input
              type="password"
              maxLength={4}
              autoFocus
              required
              value={managerPinInput}
              onChange={(e) => setManagerPinInput(e.target.value)}
              placeholder={tr('PIN Administrateur', 'كود المسؤول')}
              className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-center text-lg font-bold tracking-widest"
            />
            {managerPinError && (
              <p className="text-xs text-rose-600 font-semibold">
                {tr('Code PIN Administrateur invalide.', 'كود المسؤول غالط.')}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingReprintTxId(null)}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                {tr('Autoriser & Imprimer', 'موافقة وطباعة')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE ANNULATION / MODIFICATION TICKET RG-03 */}
      {pendingTicketAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Annulation ou Modification Ticket"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleConfirmTicketAction(e)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md ds-modal-shadow space-y-4"
          >
            <div>
              <h3 className="font-bold text-base">
                {pendingTicketAction.mode === 'correct'
                  ? tr(
                      `Modifier le ticket ${pendingTicketAction.tx.id} (RG-03)`,
                      `تعديل التيكي ${pendingTicketAction.tx.id} (RG-03)`
                    )
                  : tr(
                      `Annuler le ticket ${pendingTicketAction.tx.id} (CAI-10)`,
                      `إلغاء التيكي ${pendingTicketAction.tx.id} (CAI-10)`
                    )}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {pendingTicketAction.mode === 'correct'
                  ? tr(
                      'Le ticket validé d’origine est annulé avec traçabilité et ses articles sont rechargés en caisse.',
                      'يتم إلغاء التيكي الأصلي مع تسجيل الأثر وإعادة تحميل السلع في الصندوق.'
                    )
                  : tr(
                      'Le ticket reste archivé en statut ANNULÉ et le stock est restauré.',
                      'يبقى التيكي محفوظاً كملغى ويتم إرجاع المخزون.'
                    )}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono flex justify-between">
              <span>{pendingTicketAction.tx.cashierName}</span>
              <span className="font-bold">{pendingTicketAction.tx.totalTTC.toFixed(3)} TND</span>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-1">
                {tr('Motif obligatoire (journalisé RG-08)', 'السبب الإجباري')}
              </label>
              <input
                type="text"
                required
                value={ticketActionReason}
                onChange={(e) => setTicketActionReason(e.target.value)}
                className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
              />
            </div>

            {currentUser?.role !== 'admin' && (
              <div>
                <label className="text-xs font-semibold text-slate-500 block mb-1">
                  {tr('Code PIN Administrateur requis', 'كود المسؤول إجباري')}
                </label>
                <input
                  type="password"
                  maxLength={6}
                  required
                  value={ticketActionPin}
                  onChange={(e) => setTicketActionPin(e.target.value)}
                  placeholder="••••"
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-center text-lg font-bold tracking-widest"
                />
              </div>
            )}

            {ticketActionError && (
              <p role="alert" className="text-xs text-rose-600 font-semibold">
                {ticketActionError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={ticketActionLoading}
                onClick={() => setPendingTicketAction(null)}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Fermer', 'إغلاق')}
              </button>
              <button
                type="submit"
                disabled={ticketActionLoading}
                className={`min-h-[44px] px-5 rounded-xl text-white text-xs font-semibold ${
                  pendingTicketAction.mode === 'correct'
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {ticketActionLoading
                  ? tr('Traitement...', 'جاري التنفيذ...')
                  : pendingTicketAction.mode === 'correct'
                  ? tr('Annuler & Modifier en Caisse', 'إلغاء وتعديل في الصندوق')
                  : tr('Confirmer Annulation RG-03', 'تأكيد الإلغاء RG-03')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE DÉTAILS COMPLETS D'UNE VENTE (DATE, HEURE:MIN, CAISSIER, ARTICLES, PAIEMENT) */}
      {detailModalTx && (() => {
        const dt = formatDateTimeWithMin(detailModalTx.timestamp);
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={tr('Détails de la vente', 'تفاصيل عملية البيع')}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setDetailModalTx(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl ds-modal-shadow overflow-hidden my-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 font-mono">
                    {detailModalTx.id}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {dt.dateStr} · {dt.timeStr}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {tr('Caissier', 'القباض')}: {detailModalTx.cashierName} (C0{detailModalTx.posNumber || 1})
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{detailModalTx.customerName || tr('Client de passage', 'حريف عادي')}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailModalTx(null)}
                  aria-label={tr('Fermer', 'إغلاق')}
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-5 text-xs tabular-nums">
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2.5 px-3 text-start">{tr('Article', 'السلعة')}</th>
                        <th className="py-2.5 px-3 text-end">{tr('Qté', 'الكمية')}</th>
                        <th className="py-2.5 px-3 text-end">{tr('PU TTC', 'سعر الوحدة')}</th>
                        <th className="py-2.5 px-3 text-end">{tr('Remise', 'تخفيض')}</th>
                        <th className="py-2.5 px-3 text-end">{tr('TVA', 'TVA')}</th>
                        <th className="py-2.5 px-3 text-end">{tr('Total TTC', 'المجموع')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detailModalTx.items.map((it, idx) => (
                        <tr key={it.id || `${detailModalTx.id}_m_${idx}`}>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {it.productName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {it.barcode || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono">
                            {it.quantity} {it.unit || 'pce'}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono">
                            {it.appliedPriceTTC.toFixed(3)}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono text-amber-600 dark:text-amber-400">
                            {it.discountPercent ? `-${it.discountPercent}%` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono">{it.vatRate}%</td>
                          <td className="py-2.5 px-3 text-end font-mono font-bold text-slate-900 dark:text-slate-100">
                            {(it.appliedPriceTTC * it.quantity).toFixed(3)} TND
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 font-mono">
                    <span className="font-sans font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      {tr('Règlements & Caisse', 'تفاصيل الخلاص')}
                    </span>
                    {detailModalTx.payments.map((p, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span className="font-sans text-slate-500">
                          {formatPaymentLabel(p.method)}
                        </span>
                        <span className="font-semibold">{Number(p.amount || 0).toFixed(3)} TND</span>
                      </div>
                    ))}
                    <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-800 text-slate-500">
                      <span className="font-sans">{tr('Montant reçu / Rendu', 'المقبوض / الباقي')}</span>
                      <span>
                        {detailModalTx.amountTendered.toFixed(3)} / {detailModalTx.changeGiven.toFixed(3)} TND
                      </span>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 font-mono">
                    <div className="flex justify-between text-slate-500">
                      <span className="font-sans">{tr('Total HT', 'المجموع HT')}</span>
                      <span>{detailModalTx.subtotalHT.toFixed(3)} TND</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span className="font-sans">{tr('TVA + Timbre fiscal', 'الأداء + الطابع')}</span>
                      <span>
                        {(detailModalTx.totalVAT + (detailModalTx.stampDuty || 0)).toFixed(3)} TND
                      </span>
                    </div>
                    {(detailModalTx.discountTotal || 0) > 0 && (
                      <div className="flex justify-between text-amber-600 dark:text-amber-400">
                        <span className="font-sans">{tr('Remise totale', 'مجموع التخفيض')}</span>
                        <span>-{detailModalTx.discountTotal.toFixed(3)} TND</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-800 text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      <span className="font-sans">{tr('Total TTC', 'المجموع TTC')}</span>
                      <span>{detailModalTx.totalTTC.toFixed(3)} TND</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      const tx = detailModalTx;
                      setDetailModalTx(null);
                      handleRequestDuplicateReprint(tx);
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-xs font-semibold flex items-center gap-1.5 ds-transition"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{tr('Imprimer Duplicata', 'طباعة نسخة')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailModalTx(null)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold ds-transition"
                  >
                    {tr('Fermer', 'إغلاق')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

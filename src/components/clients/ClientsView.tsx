import React, { useMemo, useState } from 'react';
import { usePOS } from '../../context/POSContext';
import { Customer, CustomerType, Transaction } from '../../types/pos';
import {
  Plus,
  Users,
  Phone,
  MapPin,
  FileText,
  CreditCard,
  X,
  Search,
  ShoppingCart,
  CheckCircle2,
  Banknote,
  Pencil,
  Trash2,
  Download,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Building2,
  Wrench,
  User as UserIcon,
  Printer,
  FileDown,
  Clock,
  Lock,
} from 'lucide-react';
import {
  buildClientCreditHistory,
  downloadClientCreditPdf,
  formatDateTimeWithMin,
} from '../../utils/clientCreditPdf';

type CustomerFormState = {
  name: string;
  phone: string;
  email: string;
  address: string;
  customerType: CustomerType;
  matriculeFiscal: string;
  creditLimit: string;
  voucherBalance: string;
  notes: string;
  gdprConsent: boolean;
};

const EMPTY_CUSTOMER_FORM: CustomerFormState = {
  name: '',
  phone: '+216 ',
  email: '',
  address: '',
  customerType: 'particulier',
  matriculeFiscal: '',
  creditLimit: '',
  voucherBalance: '',
  notes: '',
  gdprConsent: true,
};

export const ClientsView: React.FC = () => {
  const {
    currentUser,
    currentShift,
    customers,
    selectedCustomer,
    setSelectedCustomer,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    settleCustomerCredit,
    transactions,
    auditLogs,
    setActiveView,
    formatPrice,
    locale,
    storeConfig,
  } = usePOS();

  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);
  const isAdmin = currentUser?.role === 'admin';

  const [searchQuery, setSearchQuery] = useState('');
  const [creditFilter, setCreditFilter] = useState<'all' | 'debtors' | 'near_limit' | 'clear'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | CustomerType>('all');
  const [sortBy, setSortBy] = useState<'name' | 'credit_desc' | 'last_visit'>('name');

  // Customer Create / Edit Modal
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [customerForm, setCustomerForm] = useState<CustomerFormState>(EMPTY_CUSTOMER_FORM);
  const [customerFormError, setCustomerFormError] = useState<string | null>(null);

  // Customer Delete Confirmation Modal (Admin only)
  const [deleteTargetCustomer, setDeleteTargetCustomer] = useState<Customer | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingCustomer, setIsDeletingCustomer] = useState(false);

  // Credit Settlement Modal
  const [creditPaymentCustomer, setCreditPaymentCustomer] = useState<Customer | null>(null);
  const [creditPayAmount, setCreditPayAmount] = useState<string>('');
  const [creditPayMethod, setCreditPayMethod] = useState<'cash' | 'card' | 'mobile_d17' | 'check'>('cash');
  const [creditPayNote, setCreditPayNote] = useState<string>('');
  const [creditPayError, setCreditPayError] = useState<string | null>(null);
  const [isSubmittingCreditPay, setIsSubmittingCreditPay] = useState(false);

  // Client Statement / Dossier Modal
  const [historyCustomerId, setHistoryCustomerId] = useState<string | null>(null);
  const [historyTab, setHistoryTab] = useState<'tickets' | 'credit_log'>('tickets');
  const [expandedTxIds, setExpandedTxIds] = useState<Record<string, boolean>>({});

  // Admin Client Credit & Payment PDF Sheet Modal
  const [pdfCustomerId, setPdfCustomerId] = useState<string | null>(null);

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const triggerNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  // Helper labels
  const getCustomerTypeLabel = (t?: CustomerType) => {
    if (t === 'entreprise') return tr('Entreprise BTP', 'شركة بناء');
    if (t === 'artisan') return tr('Artisan Pro', 'حرفي محترف');
    return tr('Particulier', 'حريف عادي');
  };

  const getCreditRatio = (c: Customer) => {
    const limit = Number(c.creditLimit || 0);
    if (limit <= 0) return c.creditBalance > 0 ? 100 : 0;
    return Math.min(100, Math.round((c.creditBalance / limit) * 100));
  };

  // Filtered & sorted customers
  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = customers.filter((c) => {
      const limit = Number(c.creditLimit || 0);
      const ratio = limit > 0 ? c.creditBalance / limit : c.creditBalance > 0 ? 1 : 0;
      const matchCredit =
        creditFilter === 'all' ||
        (creditFilter === 'debtors' && c.creditBalance > 0.0005) ||
        (creditFilter === 'near_limit' && c.creditBalance > 0.0005 && ratio >= 0.8) ||
        (creditFilter === 'clear' && c.creditBalance <= 0.0005);

      const effectiveType: CustomerType = c.customerType || 'particulier';
      const matchType = typeFilter === 'all' || effectiveType === typeFilter;

      const matchQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.matriculeFiscal && c.matriculeFiscal.toLowerCase().includes(q)) ||
        (c.address && c.address.toLowerCase().includes(q)) ||
        (c.notes && c.notes.toLowerCase().includes(q));

      return matchCredit && matchType && matchQuery;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'credit_desc') {
        return b.creditBalance - a.creditBalance;
      }
      if (sortBy === 'last_visit') {
        return (b.lastVisit || '').localeCompare(a.lastVisit || '');
      }
      return a.name.localeCompare(b.name, 'fr');
    });
  }, [customers, searchQuery, creditFilter, typeFilter, sortBy]);

  // Live resolved customer for statement modal & Admin PDF sheet modal
  const historyCustomer = useMemo(
    () => (historyCustomerId ? customers.find((c) => c.id === historyCustomerId) || null : null),
    [customers, historyCustomerId]
  );

  const pdfCustomer = useMemo(
    () => (pdfCustomerId ? customers.find((c) => c.id === pdfCustomerId) || null : null),
    [customers, pdfCustomerId]
  );

  // Open Create Customer modal (Admin only)
  const openCreateCustomerModal = () => {
    if (!isAdmin) {
      triggerNotice(
        tr(
          'Action réservée à l’administrateur.',
          'هذا الإجراء مخصص للمدير فقط.'
        ),
        'error'
      );
      return;
    }
    setEditingCustomer(null);
    setCustomerForm(EMPTY_CUSTOMER_FORM);
    setCustomerFormError(null);
    setCustomerModalOpen(true);
  };

  // Open Edit Customer modal (Admin only)
  const openEditCustomerModal = (c: Customer) => {
    if (!isAdmin) {
      triggerNotice(
        tr(
          'La modification des fiches clients est réservée à l’administrateur.',
          'تعديل بطاقات الحرفاء مخصص للمدير فقط.'
        ),
        'error'
      );
      return;
    }
    setEditingCustomer(c);
    setCustomerForm({
      name: c.name,
      phone: c.phone,
      email: c.email || '',
      address: c.address || '',
      customerType: c.customerType || 'particulier',
      matriculeFiscal: c.matriculeFiscal || '',
      creditLimit: String(c.creditLimit ?? 0),
      voucherBalance: String(c.voucherBalance ?? 0),
      notes: c.notes || '',
      gdprConsent: c.gdprConsent,
    });
    setCustomerFormError(null);
    setCustomerModalOpen(true);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomerFormError(null);
    if (!isAdmin) {
      setCustomerFormError(
        tr(
          'Action refusée : seul l’administrateur peut créer ou modifier une fiche client.',
          'المدير فقط يمكنه إضافة أو تعديل بطاقة الحريف.'
        )
      );
      return;
    }

    const trimmedName = customerForm.name.trim();
    const trimmedPhone = customerForm.phone.trim();
    if (!trimmedName || !trimmedPhone || trimmedPhone === '+216') {
      setCustomerFormError(
        tr('Le nom et le numéro de téléphone du client sont obligatoires.', 'الاسم ورقم التليفون إجباريين.')
      );
      return;
    }

    const parsedLimit = customerForm.creditLimit.trim() === '' ? 0 : Number(customerForm.creditLimit);
    const parsedVoucher =
      customerForm.voucherBalance.trim() === '' ? 0 : Number(customerForm.voucherBalance);

    if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
      setCustomerFormError(tr('Le plafond crédit doit être positif ou nul.', 'سقف الكريدي لازم يكون رقم موجب.'));
      return;
    }
    if (!Number.isFinite(parsedVoucher) || parsedVoucher < 0) {
      setCustomerFormError(tr("Le solde d'avoir doit être positif ou nul.", 'رصيد التسبقة لازم يكون موجب.'));
      return;
    }

    const payload = {
      name: trimmedName,
      phone: trimmedPhone,
      email: customerForm.email.trim() || undefined,
      address: customerForm.address.trim() || undefined,
      customerType: customerForm.customerType,
      matriculeFiscal: customerForm.matriculeFiscal.trim() || undefined,
      creditLimit: Number(parsedLimit.toFixed(3)),
      voucherBalance: Number(parsedVoucher.toFixed(3)),
      notes: customerForm.notes.trim() || undefined,
      gdprConsent: customerForm.gdprConsent,
    };

    if (editingCustomer) {
      updateCustomer(editingCustomer.id, payload);
      setCustomerModalOpen(false);
      triggerNotice(tr(`Fiche client « ${trimmedName} » mise à jour.`, `تم تحيين بطاقة « ${trimmedName} ».`));
    } else {
      addCustomer({
        ...payload,
        creditBalance: 0,
        lastVisit: new Date().toISOString().split('T')[0],
      });
      setCustomerModalOpen(false);
      triggerNotice(tr(`Fiche client « ${trimmedName} » créée avec succès.`, `تم تسجيل الحريف « ${trimmedName} ».`));
    }
  };

  const handleConfirmDeleteCustomer = async () => {
    if (!deleteTargetCustomer || isDeletingCustomer) return;
    setDeleteError(null);
    setIsDeletingCustomer(true);
    try {
      const res = await deleteCustomer(deleteTargetCustomer.id);
      if (!res.ok) {
        setDeleteError(
          res.error || tr('Suppression impossible pour ce client.', 'تعذر حذف بطاقة الحريف.')
        );
        return;
      }
      const deletedName = deleteTargetCustomer.name;
      setDeleteTargetCustomer(null);
      if (historyCustomerId === deleteTargetCustomer.id) {
        setHistoryCustomerId(null);
      }
      triggerNotice(tr(`Fiche client « ${deletedName} » supprimée.`, `تم حذف بطاقة « ${deletedName} ».`));
    } finally {
      setIsDeletingCustomer(false);
    }
  };

  const handleAssignToCashier = (customer: Customer) => {
    setSelectedCustomer(customer);
    setActiveView('cashier');
  };

  const openCreditSettlementModal = (c: Customer) => {
    setCreditPaymentCustomer(c);
    setCreditPayAmount('');
    setCreditPayMethod(currentShift ? 'cash' : 'card');
    setCreditPayNote('');
    setCreditPayError(null);
  };

  const handleSettleCustomerCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creditPaymentCustomer || isSubmittingCreditPay) return;
    setCreditPayError(null);

    const amt = parseFloat(creditPayAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setCreditPayError(
        tr('Saisissez un montant valide supérieur à 0.000 TND.', 'أدخل مبلغ صالح أكبر من 0.000 د.ت.')
      );
      return;
    }

    setIsSubmittingCreditPay(true);
    try {
      const res = await settleCustomerCredit(
        creditPaymentCustomer.id,
        amt,
        creditPayMethod,
        creditPayNote.trim() || undefined
      );
      if (!res.ok) {
        setCreditPayError(res.error || tr("Échec de l'encaissement.", 'فشل تسجيل الخلاص.'));
        return;
      }
      const name = creditPaymentCustomer.name;
      setCreditPaymentCustomer(null);
      triggerNotice(
        tr(
          `Règlement de ${(res.paid || 0).toFixed(3)} TND enregistré pour ${name} (Nouveau solde : ${(res.nextBalance || 0).toFixed(3)} TND).`,
          `تم خلاص ${(res.paid || 0).toFixed(3)} د.ت للحريف ${name} (الباقي : ${(res.nextBalance || 0).toFixed(3)} د.ت).`
        )
      );
    } finally {
      setIsSubmittingCreditPay(false);
    }
  };

  const downloadCsv = (filename: string, headers: string[], rows: Array<Array<string | number>>) => {
    const escape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportCustomersCsv = () => {
    downloadCsv(
      `clients_quincaillerie_${new Date().toISOString().split('T')[0]}.csv`,
      [
        'ID',
        'Nom',
        'Type',
        'Téléphone',
        'Email',
        'Adresse',
        'Matricule Fiscal',
        'Avoir (TND)',
        'Encours Crédit (TND)',
        'Plafond Crédit (TND)',
        'Dernière Visite',
      ],
      filteredCustomers.map((c) => [
        c.id,
        c.name,
        getCustomerTypeLabel(c.customerType),
        c.phone,
        c.email || '',
        c.address || '',
        c.matriculeFiscal || '',
        (c.voucherBalance || 0).toFixed(3),
        (c.creditBalance || 0).toFixed(3),
        (c.creditLimit ?? 0).toFixed(3),
        c.lastVisit || '',
      ])
    );
    triggerNotice(tr(`${filteredCustomers.length} fiche(s) client exportée(s) en CSV.`, `تم تصدير ${filteredCustomers.length} بطاقة حريف.`));
  };

  const handleExportCustomerStatementCsv = (c: Customer, clientTxs: Transaction[]) => {
    downloadCsv(
      `releve_client_${c.id}_${new Date().toISOString().split('T')[0]}.csv`,
      ['Date', 'Référence Ticket', 'Articles', 'Paiements', 'Statut', 'Total TTC (TND)'],
      clientTxs.map((tx) => [
        new Date(tx.timestamp).toLocaleString('fr-TN'),
        tx.id,
        tx.items.map((i) => `${i.productName} x${i.quantity}`).join(' | '),
        tx.payments.map((p) => `${p.method}:${p.amount.toFixed(3)}`).join(' + '),
        tx.status,
        tx.totalTTC.toFixed(3),
      ])
    );
    triggerNotice(tr(`Relevé de ${c.name} exporté en CSV.`, `تم تصدير كشف حساب ${c.name}.`));
  };

  // KPI computations
  const totalCustomerCredit = customers.reduce((sum, c) => sum + (c.creditBalance || 0), 0);
  const totalCreditLimit = customers.reduce((sum, c) => sum + (c.creditLimit || 0), 0);
  const debtorCount = customers.filter((c) => c.creditBalance > 0.0005).length;
  const nearLimitCount = customers.filter(
    (c) => c.creditBalance > 0.0005 && (c.creditLimit || 0) > 0 && c.creditBalance / c.creditLimit >= 0.8
  ).length;
  const proAccountsCount = customers.filter(
    (c) => c.customerType === 'artisan' || c.customerType === 'entreprise'
  ).length;
  const totalVouchers = customers.reduce((sum, c) => sum + (c.voucherBalance || 0), 0);
  const customersWithVoucher = customers.filter((c) => (c.voucherBalance || 0) > 0.0005).length;

  // Preview remaining credit inside Settlement Modal
  const parsedSettlementAmt = parseFloat(creditPayAmount);
  const previewSettlementPaid =
    creditPaymentCustomer && Number.isFinite(parsedSettlementAmt) && parsedSettlementAmt > 0
      ? Math.min(creditPaymentCustomer.creditBalance, Number(parsedSettlementAmt.toFixed(3)))
      : 0;
  const previewRemainingCredit = creditPaymentCustomer
    ? Number(Math.max(0, creditPaymentCustomer.creditBalance - previewSettlementPaid).toFixed(3))
    : 0;

  return (
    <div className="flex-1 p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 ps-36">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-emerald-600 dark:text-emerald-400 font-semibold">
            {tr(
              'GESTION CLIENTS, ARTISANS BTP & CRÉDIT CHANTIER',
              'إدارة الحرفاء، الحرفيين وكريدي الورشات'
            )}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            {tr('Fichier Clients & Comptes Pro', 'قائمة الحرفاء وحسابات المحترفين')}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {notice && (
            <div
              role="status"
              className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                notice.type === 'error'
                  ? 'bg-rose-600 text-white border-rose-700'
                  : 'bg-emerald-600 text-white border-emerald-700'
              }`}
            >
              {notice.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={handleExportCustomersCsv}
                disabled={filteredCustomers.length === 0}
                className="min-h-[48px] px-4 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-800 font-semibold rounded-xl text-xs flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <Download className="w-4 h-4 text-slate-500" />
                <span>{tr('Exporter CSV', 'تصدير CSV')}</span>
              </button>

              <button
                type="button"
                onClick={openCreateCustomerModal}
                className="min-h-[48px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <Plus className="w-4 h-4" />
                <span>{tr('Nouveau Client', '+ حريف جديد')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {!isAdmin && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-100/90 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
          <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            {tr(
              'Mode Caissier : recherche client, consultation du crédit, passage de vente à crédit en caisse et règlement uniquement. La création et modification des fiches clients sont réservées à l’administrateur.',
              'وضع القابض : البحث عن الحريف، الاطلاع على الكريدي، تمرير البيع بالكريدي وخلاص الديون فقط. إضافة وتعديل بطاقات الحرفاء مخصصة للمدير.'
            )}
          </span>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-medium">{tr('Clients & Comptes Pro', 'الحرفاء وحسابات المحترفين')}</span>
            <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-slate-900 dark:text-slate-100">
            {customers.length} {tr('fiches', 'بطاقة')}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {proAccountsCount} {tr('Artisan / BTP', 'حرفي / شركة')} ·{' '}
            {selectedCustomer
              ? `${tr('Actif :', 'الحالي :')} ${selectedCustomer.name.split('—')[0].trim()}`
              : tr('Client de passage', 'حريف عابر')}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-medium">{tr('Encours Crédit Clients', 'مجموع كريدي الحرفاء')}</span>
            <CreditCard className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-slate-900 dark:text-slate-100">
            {formatPrice(totalCustomerCredit)}
          </div>
          <p className="text-xs text-slate-500 mt-1 font-mono">
            {tr('Plafonds cumulés :', 'سقف جملي :')} {formatPrice(totalCreditLimit)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-medium">{tr('Comptes Débiteurs', 'الحرفاء المدينين')}</span>
            <Banknote className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-amber-600 dark:text-amber-400">
            {debtorCount} {tr('débiteur(s)', 'مدين')}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {nearLimitCount > 0
              ? tr(`${nearLimitCount} proche(s) du plafond (≥80%)`, `${nearLimitCount} قريب من السقف`)
              : tr('Aucun dépassement critique', 'لا يوجد تجاوز للسقف')}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-medium">{tr('Avoirs & Avances Clients', 'التسبقات ورصيد الحرفاء')}</span>
            <Banknote className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
            {formatPrice(totalVouchers)}
          </div>
          <p className="text-xs text-slate-500 mt-1 font-mono">
            {customersWithVoucher} {tr('client(s) avec avoir', 'حريف مع تسبقة')}
          </p>
        </div>
      </div>

      {/* Search & Filters (Zero card-mode toggle) */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr(
              'Nom, téléphone, M.F., adresse...',
              'الاسم، الهاتف، المعرف الجبائي...'
            )}
            className="w-full min-h-[48px] ps-10 pe-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={tr('Filtrer par statut crédit', 'تصفية حسب الكريدي')}
            value={creditFilter}
            onChange={(e) =>
              setCreditFilter(e.target.value as 'all' | 'debtors' | 'near_limit' | 'clear')
            }
            className="min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <option value="all">{tr('Tous statuts', 'كل الحالات')}</option>
            <option value="debtors">{tr('Débiteurs', 'المدينين')}</option>
            <option value="near_limit">{tr('Plafond ≥ 80%', 'قريب من السقف ≥80%')}</option>
            <option value="clear">{tr('Solde à jour', 'حساب خالص')}</option>
          </select>

          <select
            aria-label={tr('Filtrer par type client', 'تصفية حسب النوع')}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | CustomerType)}
            className="min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <option value="all">{tr('Tous types', 'كل الأنواع')}</option>
            <option value="particulier">{tr('Particulier', 'حريف عادي')}</option>
            <option value="artisan">{tr('Artisan Pro', 'حرفي محترف')}</option>
            <option value="entreprise">{tr('Entreprise BTP', 'شركة بناء')}</option>
          </select>

          <select
            aria-label={tr('Trier les clients', 'ترتيب الحرفاء')}
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'name' | 'credit_desc' | 'last_visit')
            }
            className="min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <option value="name">{tr('Tri : Nom (A-Z)', 'ترتيب : الاسم (أ-ي)')}</option>
            <option value="credit_desc">{tr('Tri : Crédit dû', 'ترتيب : الكريدي')}</option>
            <option value="last_visit">{tr('Tri : Dernière visite', 'ترتيب : آخر زيارة')}</option>
          </select>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* CUSTOMERS DIRECTORY (STRICT TABLE ROWS - ZERO CARDS)                  */}
      {/* ===================================================================== */}
      {filteredCustomers.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-4">
            <Users className="w-10 h-10 text-slate-400 mx-auto" />
            <div className="space-y-1">
              <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
                {customers.length === 0
                  ? tr('Aucun client enregistré', 'لا يوجد حرفاء مسجلون')
                  : tr('Aucun client ne correspond aux filtres', 'لا يوجد حريف يطابق البحث')}
              </h3>
            </div>
            <div className="flex items-center justify-center gap-2">
              {(searchQuery || creditFilter !== 'all' || typeFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCreditFilter('all');
                    setTypeFilter('all');
                  }}
                  className="min-h-[48px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                >
                  {tr('Réinitialiser les filtres', 'إعادة ضبط التصفية')}
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={openCreateCustomerModal}
                  className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>{tr('Créer une Fiche Client', 'إضافة حريف جديد')}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          /* High-Density Row-based Table */
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono text-[11px]">
                  <tr>
                    <th className="text-start py-3.5 px-4">{tr('Client / Raison Sociale', 'الحريف / الشركة')}</th>
                    <th className="text-start py-3.5 px-3">{tr('Type de Compte', 'نوع الحساب')}</th>
                    <th className="text-start py-3.5 px-3">{tr('Téléphone & M.F.', 'الهاتف والمعرف')}</th>
                    <th className="text-end py-3.5 px-3">{tr('Encours Crédit', 'الكريدي المستحق')}</th>
                    <th className="text-end py-3.5 px-3">{tr('Plafond Autorisé', 'سقف الكريدي')}</th>
                    <th className="text-end py-3.5 px-3">{tr('Avoir Disponible', 'التسبقة المتوفرة')}</th>
                    <th className="text-end py-3.5 px-4">{tr('Actions', 'الإجراءات')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {filteredCustomers.map((c) => {
                    const isSelected = selectedCustomer?.id === c.id;
                    const creditRatio = getCreditRatio(c);
                    return (
                      <tr
                        key={c.id}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                          isSelected ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : ''
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-bold text-sm text-slate-900 dark:text-slate-100">{c.name}</div>
                          {c.address && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[240px] flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate">{c.address}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {c.customerType === 'entreprise' ? (
                              <Building2 className="w-3.5 h-3.5 text-blue-600" />
                            ) : c.customerType === 'artisan' ? (
                              <Wrench className="w-3.5 h-3.5 text-amber-600" />
                            ) : (
                              <UserIcon className="w-3.5 h-3.5 text-slate-500" />
                            )}
                            <span>{getCustomerTypeLabel(c.customerType)}</span>
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono">
                          <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>{c.phone}</span>
                          </div>
                          {c.matriculeFiscal ? (
                            <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                              <FileText className="w-3 h-3 shrink-0" />
                              <span>{c.matriculeFiscal}</span>
                            </div>
                          ) : null}
                        </td>
                        <td className="py-3 px-3 text-end font-mono">
                          <div
                            className={`font-bold text-sm ${
                              c.creditBalance > 0.0005
                                ? creditRatio >= 85
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {c.creditBalance.toFixed(3)} TND
                          </div>
                          {c.creditBalance > 0.0005 && (
                            <div className="text-[10px] text-slate-400">
                              {creditRatio}% du plafond
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-end font-mono text-emerald-600 dark:text-emerald-400 font-semibold text-xs">
                          {formatPrice(c.creditLimit)}
                        </td>
                        <td className="py-3 px-3 text-end font-mono">
                          {(c.voucherBalance || 0) > 0.0005 ? (
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              {(c.voucherBalance || 0).toFixed(3)} TND
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            {c.creditBalance > 0.0005 && (
                              <button
                                type="button"
                                onClick={() => openCreditSettlementModal(c)}
                                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-semibold flex items-center gap-1.5"
                              >
                                <Banknote className="w-3.5 h-3.5 shrink-0" />
                                <span>{tr('Régler', 'خلاص')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setHistoryCustomerId(c.id);
                                setHistoryTab('tickets');
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1.5"
                            >
                              <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              <span>{tr('Dossier', 'الملف')}</span>
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => setPdfCustomerId(c.id)}
                                title={tr(
                                  'Fiche PDF Crédit & Paiements (Admin)',
                                  'بطاقة PDF للكريدي والخلاص (المسؤول)'
                                )}
                                aria-label={tr(`Fiche PDF ${c.name}`, `بطاقة PDF ${c.name}`)}
                                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold flex items-center gap-1.5 ds-transition"
                              >
                                <FileDown className="w-3.5 h-3.5 shrink-0" />
                                <span>{tr('Fiche PDF', 'PDF')}</span>
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => openEditCustomerModal(c)}
                                title={tr('Modifier (Admin)', 'تعديل (مسؤول)')}
                                aria-label={tr(`Modifier ${c.name}`, `تعديل ${c.name}`)}
                                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTargetCustomer(c);
                                }}
                                title={tr('Supprimer la fiche client (Admin)', 'حذف بطاقة الحريف (مسؤول)')}
                                aria-label={tr(`Supprimer ${c.name}`, `حذف ${c.name}`)}
                                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-600 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400 flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleAssignToCashier(c)}
                              className={`min-h-[36px] px-3 py-1.5 rounded-xl font-semibold flex items-center gap-1.5 ${
                                isSelected
                                  ? 'bg-emerald-700 text-white'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              }`}
                            >
                              <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                              <span>{isSelected ? tr('Actif', 'مربوط') : tr('Caisse', 'الصندوق')}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL : CREATE / EDIT CUSTOMER (ADMIN ONLY)                           */}
      {/* ===================================================================== */}
      {isAdmin && customerModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingCustomer ? 'Modifier Fiche Client' : 'Nouveau Client'}
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveCustomer}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-xl space-y-4 my-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-base">
                  {editingCustomer
                    ? tr('Modifier la Fiche Client', 'تعديل بطاقة الحريف')
                    : tr('Créer une Fiche Client', 'إضافة بطاقة حريف')}
                </h3>
                <p className="text-xs text-slate-500">
                  {tr(
                    'Particulier, artisan chantier ou compte entreprise BTP',
                    'حريف عادي، حرفي محترف أو شركة بناء'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomerModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {customerFormError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {customerFormError}
              </div>
            )}

            {/* Account Type Selector */}
            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-1.5">
                {tr('Catégorie de compte', 'صنف الحساب')}
              </label>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {(
                  [
                    { id: 'particulier', label: tr('Particulier', 'حريف عادي'), Icon: UserIcon },
                    { id: 'artisan', label: tr('Artisan Pro', 'حرفي محترف'), Icon: Wrench },
                    { id: 'entreprise', label: tr('Entreprise BTP', 'شركة بناء'), Icon: Building2 },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCustomerForm({ ...customerForm, customerType: id })}
                    className={`min-h-[44px] px-3 rounded-xl font-semibold border flex items-center justify-center gap-1.5 ${
                      customerForm.customerType === id
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Nom complet ou Raison sociale *', 'الاسم الكامل أو اسم الشركة *')}
                </label>
                <input
                  type="text"
                  required
                  value={customerForm.name}
                  onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
                  placeholder={tr('Ex: Entreprise Trabelsi BTP / Mohamed Ben Ali', 'مثال: شركة البناء...')}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Numéro Téléphone (+216) *', 'رقم الهاتف (+216) *')}
                </label>
                <input
                  type="tel"
                  required
                  value={customerForm.phone}
                  onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                  placeholder="+216 98 123 456"
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Adresse Email', 'البريد الإلكتروني')}
                </label>
                <input
                  type="email"
                  value={customerForm.email}
                  onChange={(e) => setCustomerForm({ ...customerForm, email: e.target.value })}
                  placeholder="contact@artisan-btp.tn"
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Matricule Fiscal Tunisien (M.F.)', 'المعرف الجبائي (M.F.)')}
                </label>
                <input
                  type="text"
                  value={customerForm.matriculeFiscal}
                  onChange={(e) =>
                    setCustomerForm({ ...customerForm, matriculeFiscal: e.target.value })
                  }
                  placeholder="ex: 1284901/A/M/000"
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Adresse / Ville / Chantier', 'العنوان / المدينة / الورشة')}
                </label>
                <input
                  type="text"
                  value={customerForm.address}
                  onChange={(e) => setCustomerForm({ ...customerForm, address: e.target.value })}
                  placeholder="Tunis, Ariana, Sfax..."
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Plafond Crédit autorisé (TND)', 'سقف الكريدي المسموح بيه (د.ت)')}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={customerForm.creditLimit}
                  onChange={(e) =>
                    setCustomerForm({ ...customerForm, creditLimit: e.target.value })
                  }
                  placeholder="0.000"
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Solde Avoir / Avance (TND)', 'رصيد التسبقة (د.ت)')}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={customerForm.voucherBalance}
                  onChange={(e) =>
                    setCustomerForm({ ...customerForm, voucherBalance: e.target.value })
                  }
                  placeholder="0.000"
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Notes internes (chantier, conditions, remises)', 'ملاحظات داخلية')}
                </label>
                <textarea
                  rows={2}
                  value={customerForm.notes}
                  onChange={(e) => setCustomerForm({ ...customerForm, notes: e.target.value })}
                  placeholder={tr(
                    'Ex: Règlement fin de mois sur bon de commande signé...',
                    'مثال: خلاص آخر الشهر...'
                  )}
                  className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={customerForm.gdprConsent}
                onChange={(e) =>
                  setCustomerForm({ ...customerForm, gdprConsent: e.target.checked })
                }
                className="w-4 h-4 accent-emerald-600"
              />
              <span>
                {tr(
                  'Consentement protection des données personnelles (INPDP / RGPD)',
                  'موافقة الحريف على حماية المعطيات الشخصية (INPDP)'
                )}
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCustomerModalOpen(false)}
                className="min-h-[48px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="min-h-[48px] px-5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs"
              >
                {editingCustomer
                  ? tr('Enregistrer les Modifications', 'حفظ التعديلات')
                  : tr('Enregistrer la Fiche Client', 'تسجيل الحريف')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL : DELETE CUSTOMER CONFIRMATION (ADMIN ONLY)                     */}
      {/* ===================================================================== */}
      {isAdmin && deleteTargetCustomer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmation suppression client"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                </div>
                <div>
                  <h3 className="font-bold text-base">
                    {tr('Supprimer la fiche client ?', 'حذف بطاقة الحريف ؟')}
                  </h3>
                  <p className="text-xs text-slate-500 truncate max-w-[260px]">
                    {deleteTargetCustomer.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTargetCustomer(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {deleteTargetCustomer.creditBalance > 0.0005 ? (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 space-y-2">
                <p className="font-semibold">
                  {tr(
                    `Suppression bloquée : ce client possède un encours crédit de ${deleteTargetCustomer.creditBalance.toFixed(
                      3
                    )} TND.`,
                    `الحذف ممنوع : الحريف عندو كريدي جاري بـ ${deleteTargetCustomer.creditBalance.toFixed(
                      3
                    )} د.ت.`
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const target = deleteTargetCustomer;
                    setDeleteTargetCustomer(null);
                    openCreditSettlementModal(target);
                  }}
                  className="px-3 py-2 rounded-lg bg-amber-600 text-white font-semibold text-xs"
                >
                  {tr('Régler le crédit maintenant', 'خلاص الكريدي الآن')}
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {tr(
                  'Cette fiche sera retirée du répertoire clients. Les anciens tickets fiscaux restent conservés dans le journal de caisse.',
                  'سيتم حذف البطاقة من قائمة الحرفاء مع بقاء التيكيات القديمة محفوظة في سجل الصندوق.'
                )}
              </p>
            )}

            {!isAdmin && deleteTargetCustomer.creditBalance <= 0.0005 && (
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300">
                {tr(
                  'Note : la suppression nécessite les privilèges Administrateur.',
                  'ملاحظة : الحذف يتطلب صلاحيات المدير.'
                )}
              </div>
            )}

            {deleteError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {deleteError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTargetCustomer(null)}
                className="min-h-[48px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              {isAdmin && deleteTargetCustomer.creditBalance <= 0.0005 && (
                <button
                  type="button"
                  disabled={isDeletingCustomer}
                  onClick={handleConfirmDeleteCustomer}
                  className="min-h-[48px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {isDeletingCustomer
                    ? tr('Suppression...', 'جاري الحذف...')
                    : tr('Confirmer la Suppression', 'تأكيد الحذف')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL : CREDIT SETTLEMENT                                             */}
      {/* ===================================================================== */}
      {creditPaymentCustomer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Règlement Crédit Client"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSettleCustomerCredit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-base">
                  {tr('Encaisser un Règlement Crédit', 'خلاص كريدي الحريف')}
                </h3>
                <p className="text-xs text-slate-500">{creditPaymentCustomer.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setCreditPaymentCustomer(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {creditPayError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {creditPayError}
              </div>
            )}

            {/* Credit Overview */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 font-mono text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="font-sans text-slate-500">
                  {tr('Dette actuelle :', 'الكريدي الحالي :')}
                </span>
                <span className="font-bold text-amber-600 dark:text-amber-400 text-sm">
                  {creditPaymentCustomer.creditBalance.toFixed(3)} TND
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-slate-500">
                  {tr('Plafond autorisé :', 'سقف الكريدي :')}
                </span>
                <span>{formatPrice(creditPaymentCustomer.creditLimit)}</span>
              </div>
              {previewSettlementPaid > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between font-bold">
                  <span className="font-sans text-emerald-600 dark:text-emerald-400">
                    {tr('Nouveau solde après versement :', 'الباقي بعد الخلاص :')}
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {previewRemainingCredit.toFixed(3)} TND
                  </span>
                </div>
              )}
            </div>

            {/* Quick Settle All Button */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCreditPayAmount(creditPaymentCustomer.creditBalance.toFixed(3))}
                className="flex-1 min-h-[40px] rounded-xl bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold"
              >
                {tr('Régler la totalité', 'خلاص كامل الكريدي')} ({creditPaymentCustomer.creditBalance.toFixed(3)} DT)
              </button>
            </div>

            {/* Amount input */}
            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-1">
                {tr('Montant versé (TND) *', 'المبلغ المدفوع (د.ت) *')}
              </label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                max={creditPaymentCustomer.creditBalance}
                required
                value={creditPayAmount}
                onChange={(e) => setCreditPayAmount(e.target.value)}
                placeholder="0.000"
                className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-base font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
            </div>

            {/* Payment method */}
            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-1">
                {tr('Mode de règlement', 'طريقة الدفع')}
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    { id: 'cash', label: tr('Espèces (Tiroir)', 'نقداً (الصندوق)') },
                    { id: 'card', label: tr('Carte Bancaire TPE', 'بطاقة بنكية TPE') },
                    { id: 'check', label: tr('Chèque bancaire', 'شيك بنكي') },
                    { id: 'mobile_d17', label: tr('Mobile D17 Poste', 'دفع إلكتروني D17') },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCreditPayMethod(id)}
                    className={`min-h-[44px] px-3 rounded-xl font-semibold border text-center ${
                      creditPayMethod === id
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Note */}
            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-1">
                {tr('Référence / Reçu / Chèque n° (Optionnel)', 'مرجع / وصل / رقم الشيك')}
              </label>
              <input
                type="text"
                value={creditPayNote}
                onChange={(e) => setCreditPayNote(e.target.value)}
                placeholder={tr('Ex: Reçu n° 4598 / Chèque UIB...', 'مثال: شيك رقم...')}
                className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreditPaymentCustomer(null)}
                className="min-h-[48px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              <button
                type="submit"
                disabled={isSubmittingCreditPay || !parseFloat(creditPayAmount)}
                className="min-h-[48px] px-5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold rounded-xl text-xs"
              >
                {isSubmittingCreditPay
                  ? tr('Enregistrement...', 'جاري التسجيل...')
                  : tr('Valider l’Encaissement', 'تأكيد الخلاص')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL : CLIENT STATEMENT / DOSSIER                                    */}
      {/* ===================================================================== */}
      {historyCustomer && (() => {
        const clientTxs = transactions.filter((tx) => tx.customerId === historyCustomer.id);
        const totalSpent = clientTxs.reduce((sum, tx) => sum + tx.totalTTC, 0);
        const creditHistory = buildClientCreditHistory({
          customer: historyCustomer,
          transactions,
          auditLogs,
        });
        const clientCreditLogs = creditHistory.entries;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Dossier client ${historyCustomer.name}`}
            className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          >
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-2xl space-y-4 my-auto max-h-[90vh] flex flex-col">
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-lg">{historyCustomer.name}</h3>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                      {getCustomerTypeLabel(historyCustomer.customerType)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    {historyCustomer.phone}
                    {historyCustomer.matriculeFiscal && ` · M.F. ${historyCustomer.matriculeFiscal}`}
                    {historyCustomer.address && ` · ${historyCustomer.address}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryCustomerId(null)}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 4 Dossier Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono tabular-nums">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="font-sans text-[11px] text-slate-500 block">
                    {tr('Total Achats', 'مجموع المشتريات')}
                  </span>
                  <span className="font-bold text-sm">{totalSpent.toFixed(3)} TND</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="font-sans text-[11px] text-slate-500 block">
                    {tr('Encours / Plafond', 'الكريدي / السقف')}
                  </span>
                  <span className="font-bold text-sm text-amber-600 dark:text-amber-400">
                    {historyCustomer.creditBalance.toFixed(3)} / {historyCustomer.creditLimit.toFixed(0)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="font-sans text-[11px] text-slate-500 block">
                    {tr('Avoir Disponible', 'رصيد التسبقة')}
                  </span>
                  <span className="font-bold text-sm text-emerald-600 dark:text-emerald-400">
                    {(historyCustomer.voucherBalance || 0).toFixed(3)} TND
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="font-sans text-[11px] text-slate-500 block">
                    {tr('Total Commandes', 'عدد المشتريات')}
                  </span>
                  <span className="font-bold text-sm text-slate-800 dark:text-slate-200">
                    {clientTxs.length} {tr('ticket(s)', 'وصل')}
                  </span>
                </div>
              </div>

              {/* Sub-tabs */}
              <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 text-xs">
                <button
                  type="button"
                  onClick={() => setHistoryTab('tickets')}
                  className={`px-3.5 py-2 rounded-lg font-semibold ${
                    historyTab === 'tickets'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr(`Tickets & Achats (${clientTxs.length})`, `التيكيات والمشتريات (${clientTxs.length})`)}
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryTab('credit_log')}
                  className={`px-3.5 py-2 rounded-lg font-semibold ${
                    historyTab === 'credit_log'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr(
                    `Journal Crédit & Fiche (${clientCreditLogs.length})`,
                    `سجل الكريدي والبطاقة (${clientCreditLogs.length})`
                  )}
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 overflow-y-auto space-y-2 min-h-[180px] pr-1">
                {historyTab === 'tickets' ? (
                  clientTxs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-8 text-center">
                      {tr(
                        'Aucun ticket enregistré pour ce client. Associez-le au panier en caisse pour suivre ses achats et son crédit.',
                        'ما فما حتى تيكي مسجّل للحريف هذا. اربطو بالقفة في الكاسة لمتابعة مشترياتو وكريديه.'
                      )}
                    </p>
                  ) : (
                    clientTxs.map((tx) => {
                      const isExpanded = Boolean(expandedTxIds[tx.id]);
                      return (
                        <div
                          key={tx.id}
                          className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTxIds((prev) => ({ ...prev, [tx.id]: !prev[tx.id] }))
                            }
                            className="w-full p-3.5 flex items-center justify-between text-start hover:bg-slate-100/70 dark:hover:bg-slate-900/70"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                  {tx.id}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-sans uppercase">
                                  {tx.status}
                                </span>
                              </div>
                              <div className="text-[11px] font-sans text-slate-500 mt-0.5">
                                {formatDateTimeWithMin(tx.timestamp).dateTimeDisplay} · {tx.items.length}{' '}
                                {tr('article(s)', 'سلعة')} ·{' '}
                                {tx.payments.map((p) => `${p.method} (${p.amount.toFixed(3)})`).join(' + ')}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold">{tx.totalTTC.toFixed(3)} TND</span>
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4 text-slate-400" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="px-3.5 pb-3 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 bg-white dark:bg-slate-900">
                              {tx.items.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex items-center justify-between text-[11px]"
                                >
                                  <span className="font-sans text-slate-700 dark:text-slate-300">
                                    {item.productName} × {item.quantity} {item.unit || 'u'}
                                  </span>
                                  <span>
                                    {(item.appliedPriceTTC * item.quantity).toFixed(3)} TND
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )
                ) : clientCreditLogs.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    {tr(
                      'Aucun mouvement de crédit ou de paiement enregistré pour ce client.',
                      'لا توجد حركات كريدي أو خلاص مسجلة لهذا الحريف.'
                    )}
                  </p>
                ) : (
                  clientCreditLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                        <span
                          className={`font-bold ${
                            entry.kind === 'REGLEMENT_CREDIT'
                              ? 'text-green-600 dark:text-green-400'
                              : entry.kind === 'PRISE_CREDIT' || entry.kind === 'ACHAT_MIXTE'
                              ? 'text-amber-600 dark:text-amber-400'
                              : entry.kind === 'ANNULATION_RETOUR'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {entry.typeLabel} · {entry.reference}
                        </span>
                        <span className="text-slate-500 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{entry.dateTimeDisplay}</span>
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        {entry.details}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
                        <span>{tr('Opérateur :', 'المسؤول :')} {entry.operatorName}</span>
                        <div className="flex items-center gap-3 tabular-nums">
                          {entry.paidAmount > 0 && (
                            <span className="text-slate-800 dark:text-slate-200 font-semibold">
                              {tr('Payé :', 'مدفوع :')} {entry.paidAmount.toFixed(3)} TND
                            </span>
                          )}
                          {entry.creditAddedAmount > 0 && (
                            <span className="text-amber-600 dark:text-amber-400 font-bold">
                              {tr('Crédit :', 'كريدي :')} +{entry.creditAddedAmount.toFixed(3)} TND
                            </span>
                          )}
                          {entry.settlementAmount > 0 && (
                            <span className="text-green-600 dark:text-green-400 font-bold">
                              {tr('Règlement :', 'خلاص :')} -{entry.settlementAmount.toFixed(3)} TND
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = historyCustomer.id;
                        setHistoryCustomerId(null);
                        setPdfCustomerId(targetId);
                      }}
                      className="min-h-[42px] px-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold flex items-center gap-1.5 ds-transition"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>{tr('Fiche PDF Crédit & Paiements', 'بطاقة PDF للكريدي والخلاص')}</span>
                    </button>
                  )}
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleExportCustomerStatementCsv(historyCustomer, clientTxs)}
                        className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{tr('Exporter CSV', 'تصدير CSV')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = historyCustomer;
                          setHistoryCustomerId(null);
                          openEditCustomerModal(target);
                        }}
                        className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{tr('Modifier Fiche', 'تعديل البطاقة')}</span>
                      </button>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {historyCustomer.creditBalance > 0.0005 && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = historyCustomer;
                        setHistoryCustomerId(null);
                        openCreditSettlementModal(target);
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                    >
                      {tr('Régler Crédit', 'خلاص الكريدي')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleAssignToCashier(historyCustomer)}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    <span>{tr('Ouvrir en Caisse', 'حل في الصندوق')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* MODAL : ADMIN CLIENT CREDIT & PAYMENT PDF SHEET                       */}
      {/* ===================================================================== */}
      {isAdmin && pdfCustomer && (() => {
        const { entries, summary } = buildClientCreditHistory({
          customer: pdfCustomer,
          transactions,
          auditLogs,
        });
        const generatedStamp = formatDateTimeWithMin(new Date().toISOString());

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Fiche PDF Client ${pdfCustomer.name}`}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden ds-modal-shadow">
              <div className="no-print px-6 py-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FileDown className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <h3 className="font-bold text-sm">
                      {tr(
                        `Fiche PDF Crédit & Paiements · ${pdfCustomer.name}`,
                        `بطاقة PDF للكريدي والخلاص · ${pdfCustomer.name}`
                      )}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {tr(
                        'Document Administrateur avec historique complet daté (Date, Heure & Minute)',
                        'وثيقة المسؤول بسجل مفصل بالتاريخ والساعة والدقيقة'
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={tr('Fermer', 'غلق')}
                  onClick={() => setPdfCustomerId(null)}
                  className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 bg-slate-100/70 dark:bg-slate-950/70">
                <div className="printable-po bg-white text-slate-900 rounded-2xl border border-slate-200 p-6 space-y-5 shadow-xs">
                  {/* PDF Document Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-emerald-600 pb-4">
                    <div>
                      <div className="text-lg font-extrabold tracking-tight text-slate-900">
                        {storeConfig.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        MF : {storeConfig.siret} · {storeConfig.address}, {storeConfig.city}
                      </div>
                      <div className="text-xs text-slate-500">{storeConfig.phone}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-[11px] font-mono uppercase font-bold text-emerald-700">
                        {tr('Fiche Client — Crédit & Paiements', 'بطاقة حريف — الكريدي والخلاص')}
                      </div>
                      <div className="text-xs font-mono text-slate-600 mt-1">
                        {tr('Édité le', 'حُرّر يوم')} {generatedStamp.dateStr}{' '}
                        {tr('à', 'على الساعة')} {generatedStamp.timeStr}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {tr('Par :', 'بواسطة :')} {currentUser?.name || 'Administrateur'}
                      </div>
                    </div>
                  </div>

                  {/* Client Identity Box */}
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-start justify-between gap-4 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-base text-slate-900">
                          {pdfCustomer.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-semibold text-slate-700">
                          {getCustomerTypeLabel(pdfCustomer.customerType)}
                        </span>
                      </div>
                      <div className="font-mono text-slate-600">
                        {tr('Tél :', 'الهاتف :')} {pdfCustomer.phone}
                        {pdfCustomer.matriculeFiscal ? ` · MF : ${pdfCustomer.matriculeFiscal}` : ''}
                      </div>
                      {(pdfCustomer.address || pdfCustomer.email) && (
                        <div className="text-slate-500">
                          {pdfCustomer.address || ''}
                          {pdfCustomer.address && pdfCustomer.email ? ' · ' : ''}
                          {pdfCustomer.email || ''}
                        </div>
                      )}
                    </div>
                    <div className="text-end font-mono space-y-1 tabular-nums">
                      <div className="text-slate-600">
                        {tr('Plafond Crédit :', 'سقف الكريدي :')}{' '}
                        <span className="font-bold text-slate-900">
                          {summary.creditLimit.toFixed(3)} TND
                        </span>
                      </div>
                      <div className="text-slate-600">
                        {tr('Avoir disponible :', 'التسبقة المتوفرة :')}{' '}
                        <span className="font-bold text-emerald-700">
                          {summary.voucherBalance.toFixed(3)} TND
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {tr('Dernière visite :', 'آخر زيارة :')} {pdfCustomer.lastVisit || '—'}
                      </div>
                    </div>
                  </div>

                  {/* 4 Financial Summary KPIs */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                    <div className="p-3 rounded-xl border border-slate-200 bg-white">
                      <div className="text-[11px] text-slate-500">
                        {tr('Total Achats TTC', 'مجموع المشتريات')}
                      </div>
                      <div className="font-mono font-extrabold text-sm text-slate-900 mt-0.5">
                        {summary.totalPurchasesTTC.toFixed(3)} TND
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {summary.transactionsCount} {tr('ticket(s)', 'وصل')}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200 bg-white">
                      <div className="text-[11px] text-slate-500">
                        {tr('Total Pris à Crédit', 'مجموع الكريدي المأخوذ')}
                      </div>
                      <div className="font-mono font-extrabold text-sm text-amber-700 mt-0.5">
                        {summary.totalCreditTaken.toFixed(3)} TND
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {tr('Cumul des achats à terme', 'تراكم البيع بالكريدي')}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200 bg-white">
                      <div className="text-[11px] text-slate-500">
                        {tr('Total Paiements Reçus', 'مجموع المدفوعات')}
                      </div>
                      <div className="font-mono font-extrabold text-sm text-green-700 mt-0.5">
                        {summary.totalPaymentsReceived.toFixed(3)} TND
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {summary.settlementsCount} {tr('règlement(s) crédit', 'عملية خلاص')}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200 bg-white">
                      <div className="text-[11px] text-slate-500">
                        {tr('Solde Crédit Restant', 'الباقي للخلاص')}
                      </div>
                      <div
                        className={`font-mono font-extrabold text-sm mt-0.5 ${
                          summary.currentCreditBalance > 0.0005
                            ? 'text-rose-600'
                            : 'text-green-700'
                        }`}
                      >
                        {summary.currentCreditBalance.toFixed(3)} TND
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {summary.currentCreditBalance > 0.0005
                          ? tr('Reste à encaisser', 'في انتظار الخلاص')
                          : tr('Compte soldé', 'حساب خالص')}
                      </div>
                    </div>
                  </div>

                  {/* Detailed Chronological Table */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-800 uppercase tracking-wide font-mono">
                      {tr(
                        `Historique Détaillé Crédits & Paiements (${entries.length})`,
                        `السجل المفصل للكريدي والمدفوعات (${entries.length})`
                      )}
                    </div>
                    {entries.length === 0 ? (
                      <div className="p-8 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                        {tr(
                          'Aucune opération de crédit ni de paiement enregistrée pour ce client.',
                          'لا توجد عمليات كريدي أو خلاص مسجلة لهذا الحريف.'
                        )}
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-100 border-b border-slate-200 text-slate-600 font-mono text-[11px] uppercase">
                            <tr>
                              <th className="text-start py-2.5 px-3">
                                {tr('Date & Heure', 'التاريخ والساعة')}
                              </th>
                              <th className="text-start py-2.5 px-3">
                                {tr('Opération / Réf.', 'العملية والمرجع')}
                              </th>
                              <th className="text-start py-2.5 px-3">
                                {tr('Détails (Articles, Mode, Opérateur)', 'التفاصيل')}
                              </th>
                              <th className="text-end py-2.5 px-3">{tr('Payé', 'مدفوع')}</th>
                              <th className="text-end py-2.5 px-3">{tr('Crédit (+)', 'كريدي (+)')}</th>
                              <th className="text-end py-2.5 px-3">{tr('Règl. (-)', 'خلاص (-)')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 tabular-nums">
                            {entries.map((entry) => (
                              <tr key={entry.id} className="align-top">
                                <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                                  <div className="font-bold text-slate-900">{entry.dateStr}</div>
                                  <div className="text-[11px] text-emerald-700 font-semibold">
                                    {entry.timeStr}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <div
                                    className={`font-bold ${
                                      entry.kind === 'REGLEMENT_CREDIT'
                                        ? 'text-green-700'
                                        : entry.kind === 'PRISE_CREDIT' ||
                                          entry.kind === 'ACHAT_MIXTE'
                                        ? 'text-amber-700'
                                        : entry.kind === 'ANNULATION_RETOUR'
                                        ? 'text-rose-600'
                                        : 'text-slate-900'
                                    }`}
                                  >
                                    {entry.typeLabel}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500">
                                    {entry.reference}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-slate-700 leading-relaxed max-w-[300px]">
                                  <div>{entry.details}</div>
                                  <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                                    {tr('Par :', 'بواسطة :')} {entry.operatorName}
                                    {entry.resultingBalanceHint !== undefined &&
                                      ` · ${tr('Solde après :', 'الباقي :')} ${entry.resultingBalanceHint.toFixed(
                                        3
                                      )} TND`}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-end font-mono font-semibold text-slate-900 whitespace-nowrap">
                                  {entry.paidAmount > 0 ? `${entry.paidAmount.toFixed(3)}` : '—'}
                                </td>
                                <td className="py-2.5 px-3 text-end font-mono font-bold text-amber-700 whitespace-nowrap">
                                  {entry.creditAddedAmount > 0
                                    ? `+${entry.creditAddedAmount.toFixed(3)}`
                                    : '—'}
                                </td>
                                <td className="py-2.5 px-3 text-end font-mono font-bold text-green-700 whitespace-nowrap">
                                  {entry.settlementAmount > 0
                                    ? `-${entry.settlementAmount.toFixed(3)}`
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Signature Footer */}
                  <div className="pt-3 border-t border-slate-200 grid grid-cols-2 gap-4 text-[11px] text-slate-500">
                    <div>
                      {tr('Visa Administration / Caisse :', 'ختم وإمضاء الإدارة :')}
                      <div className="h-12 border border-dashed border-slate-300 rounded-lg mt-1" />
                    </div>
                    <div>
                      {tr('Signature du Client :', 'إمضاء الحريف :')}
                      <div className="h-12 border border-dashed border-slate-300 rounded-lg mt-1" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer Buttons */}
              <div className="no-print px-6 py-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPdfCustomerId(null)}
                  className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  {tr('Fermer', 'غلق')}
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-2"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{tr('Imprimer', 'طباعة')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const file = downloadClientCreditPdf({
                        customer: pdfCustomer,
                        storeConfig,
                        transactions,
                        auditLogs,
                        generatedBy: currentUser?.name || 'Administrateur',
                      });
                      triggerNotice(
                        tr(
                          `Fiche PDF « ${file} » téléchargée avec succès.`,
                          `تم تحميل بطاقة PDF « ${file} » بنجاح.`
                        )
                      );
                    }}
                    className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>{tr('Télécharger PDF (.pdf)', 'تحميل ملف PDF')}</span>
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

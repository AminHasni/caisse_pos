import React, { useEffect, useMemo, useState } from 'react';
import { usePOS } from '../../context/POSContext';
import { Supplier, PurchaseOrder } from '../../types/pos';
import {
  validatePreReceptionRules,
  computePostReceptionState,
  validateAndComputeSupplierReturn,
} from '../../utils/stockEngine';
import {
  Truck,
  Plus,
  Search,
  Phone,
  Mail,
  MapPin,
  FileText,
  PackageCheck,
  RotateCcw,
  Banknote,
  CheckCircle2,
  AlertTriangle,
  X,
  Keyboard,
  Building2,
  Edit2,
  Trash2,
  Package,
  History,
  ClipboardList,
  Printer,
  Send,
} from 'lucide-react';
import { TouchNumpad, TouchSearchKeyboard } from '../common/TouchKeyboards';

type SupplierKbdField =
  | 'name'
  | 'matriculeFiscal'
  | 'contactName'
  | 'phone'
  | 'email'
  | 'address';

export const SuppliersView: React.FC = () => {
  const {
    locale,
    formatPrice,
    storeConfig,
    suppliers,
    addSupplier,
    updateSupplier,
    deleteSupplier,
    settleSupplierDebt,
    products,
    stockMovements,
    auditLogs,
    validateSupplierReception,
    validateSupplierReturn,
    autoPurchaseOrders,
    issuedPurchaseOrders,
    updateAutoPoItem,
    confirmAndSendPurchaseOrder,
    markPurchaseOrderReceived,
    cancelPurchaseOrder,
  } = usePOS();

  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  const [activeTab, setActiveTab] = useState<
    'directory' | 'orders' | 'reception' | 'return' | 'payments'
  >('directory');
  const [searchQuery, setSearchQuery] = useState('');
  const [debtFilter, setDebtFilter] = useState<'all' | 'with_debt' | 'settled'>('all');
  const [showTouchSearchKbd, setShowTouchSearchKbd] = useState(false);
  const [printingPo, setPrintingPo] = useState<PurchaseOrder | null>(null);
  const [poNotes, setPoNotes] = useState<Record<string, string>>({});

  // Toast feedback
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  };

  // Add / Edit Supplier Modal
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supForm, setSupForm] = useState({
    name: '',
    matriculeFiscal: '',
    contactName: '',
    phone: '+216 71 ',
    email: '',
    address: '',
    balanceDueTND: 0,
  });
  const [activeFieldKbd, setActiveFieldKbd] = useState<SupplierKbdField | null>(null);

  // Supplier Delete Confirmation Modal
  const [deleteTargetSupplier, setDeleteTargetSupplier] = useState<Supplier | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingSupplier, setIsDeletingSupplier] = useState(false);

  // Supplier Dossier / History Modal
  const [dossierSupplierId, setDossierSupplierId] = useState<string | null>(null);
  const [dossierTab, setDossierTab] = useState<'products' | 'movements' | 'audit'>('products');

  // Reception BL Form
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [blNumber, setBlNumber] = useState<string>('BL-2026-0412');
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [receptionQty, setReceptionQty] = useState<string>('24');
  const [receptionCostHT, setReceptionCostHT] = useState<string>(
    (products[0]?.costPrice || 10.5).toFixed(3)
  );
  const [receptionLotNumber, setReceptionLotNumber] = useState<string>('');
  const [receptionExpiryDate, setReceptionExpiryDate] = useState<string>('');
  const [receptionFocusField, setReceptionFocusField] = useState<'qty' | 'cost'>('qty');
  const [addDebtToSupplier, setAddDebtToSupplier] = useState<boolean>(true);
  const [isSubmittingReception, setIsSubmittingReception] = useState<boolean>(false);
  const [lastReceptionSummary, setLastReceptionSummary] = useState<string | null>(null);

  // Supplier Return Form
  const [returnSupplierId, setReturnSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [returnProductId, setReturnProductId] = useState<string>(products[0]?.id || '');
  const [returnQty, setReturnQty] = useState<string>('2');
  const [returnSourceBl, setReturnSourceBl] = useState<string>('');
  const [returnReason, setReturnReason] = useState<string>(
    'Marchandise non conforme au BL'
  );
  const [isSubmittingReturn, setIsSubmittingReturn] = useState<boolean>(false);
  const [lastReturnSummary, setLastReturnSummary] = useState<string | null>(null);

  // Supplier Debt Payment Form
  const [paymentSupplierId, setPaymentSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [paymentAmountInput, setPaymentAmountInput] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'virement' | 'cheque' | 'traite' | 'especes'>(
    'virement'
  );
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [applyWithholdingTax, setApplyWithholdingTax] = useState<boolean>(true);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState<boolean>(false);

  useEffect(() => {
    const openAutoPurchaseOrders = () => setActiveTab('orders');
    window.addEventListener('open-auto-purchase-orders', openAutoPurchaseOrders);
    return () => window.removeEventListener('open-auto-purchase-orders', openAutoPurchaseOrders);
  }, []);

  // Keep selected supplier/product IDs synchronized when async DB loads or items are deleted
  useEffect(() => {
    if (suppliers.length > 0) {
      if (!suppliers.some((s) => s.id === selectedSupplierId)) {
        setSelectedSupplierId(suppliers[0].id);
      }
      if (!suppliers.some((s) => s.id === returnSupplierId)) {
        setReturnSupplierId(suppliers[0].id);
      }
      if (!suppliers.some((s) => s.id === paymentSupplierId)) {
        const firstDebtor = suppliers.find((s) => (s.balanceDueTND || 0) > 0) || suppliers[0];
        setPaymentSupplierId(firstDebtor.id);
      }
    }
  }, [suppliers, selectedSupplierId, returnSupplierId, paymentSupplierId]);

  useEffect(() => {
    if (products.length > 0) {
      if (!products.some((p) => p.id === selectedProductId)) {
        setSelectedProductId(products[0].id);
        setReceptionCostHT(products[0].costPrice.toFixed(3));
      }
      if (!products.some((p) => p.id === returnProductId)) {
        setReturnProductId(products[0].id);
      }
    }
  }, [products, selectedProductId, returnProductId]);

  // Filtered suppliers for directory
  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return suppliers.filter((s) => {
      const debt = Number(s.balanceDueTND || 0);
      const matchesDebt =
        debtFilter === 'all' ||
        (debtFilter === 'with_debt' && debt > 0.0005) ||
        (debtFilter === 'settled' && debt <= 0.0005);

      const matchesQuery =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.matriculeFiscal && s.matriculeFiscal.toLowerCase().includes(q)) ||
        s.contactName.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        (s.email && s.email.toLowerCase().includes(q)) ||
        (s.address && s.address.toLowerCase().includes(q));

      return matchesDebt && matchesQuery;
    });
  }, [suppliers, searchQuery, debtFilter]);

  const totalSupplierDebt = useMemo(
    () => suppliers.reduce((sum, s) => sum + Number(s.balanceDueTND || 0), 0),
    [suppliers]
  );

  const suppliersWithDebtCount = useMemo(
    () => suppliers.filter((s) => Number(s.balanceDueTND || 0) > 0.0005).length,
    [suppliers]
  );

  const receptionMovements = useMemo(
    () => stockMovements.filter((m) => m.type === 'RECEPTION'),
    [stockMovements]
  );

  const returnMovements = useMemo(
    () => stockMovements.filter((m) => m.type === 'RETOUR_FOURNISSEUR'),
    [stockMovements]
  );

  const paymentLogs = useMemo(
    () => auditLogs.filter((l) => l.action === 'SUPPLIER_PAYMENT'),
    [auditLogs]
  );

  const autoPoProductsCount = useMemo(
    () => autoPurchaseOrders.reduce((sum, po) => sum + po.items.length, 0),
    [autoPurchaseOrders]
  );

  const autoPoTotalTTC = useMemo(
    () => autoPurchaseOrders.reduce((sum, po) => sum + po.totalTTC, 0),
    [autoPurchaseOrders]
  );

  const dossierSupplier = useMemo(
    () => (dossierSupplierId ? suppliers.find((s) => s.id === dossierSupplierId) || null : null),
    [suppliers, dossierSupplierId]
  );

  const handleOpenCreateSupplier = () => {
    setEditingSupplier(null);
    setSupForm({
      name: '',
      matriculeFiscal: '1740821/B/A/000',
      contactName: '',
      phone: '+216 71 ',
      email: '',
      address: 'Zone Industrielle, Tunisie',
      balanceDueTND: 0,
    });
    setActiveFieldKbd('name');
    setShowSupplierModal(true);
  };

  const handleOpenEditSupplier = (sup: Supplier) => {
    setEditingSupplier(sup);
    setSupForm({
      name: sup.name,
      matriculeFiscal: sup.matriculeFiscal || '',
      contactName: sup.contactName,
      phone: sup.phone,
      email: sup.email || '',
      address: sup.address || '',
      balanceDueTND: Number(sup.balanceDueTND || 0),
    });
    setActiveFieldKbd(null);
    setShowSupplierModal(true);
  };

  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = supForm.name.trim();
    if (!trimmedName) return;

    const payload = {
      name: trimmedName,
      matriculeFiscal: supForm.matriculeFiscal.trim(),
      contactName: supForm.contactName.trim(),
      phone: supForm.phone.trim(),
      email: supForm.email.trim(),
      address: supForm.address.trim(),
      balanceDueTND: Math.max(0, Number(supForm.balanceDueTND || 0)),
    };

    if (editingSupplier) {
      updateSupplier(editingSupplier.id, payload);
      showToast(tr(`Fournisseur « ${trimmedName} » mis à jour`, `تم تحديث المزوّد « ${trimmedName} »`));
    } else {
      addSupplier(payload);
      showToast(tr(`Fournisseur « ${trimmedName} » ajouté au répertoire`, `تمت إضافة المزوّد « ${trimmedName} »`));
    }
    setShowSupplierModal(false);
  };

  const handleConfirmDeleteSupplier = async () => {
    if (!deleteTargetSupplier || isDeletingSupplier) return;
    setIsDeletingSupplier(true);
    setDeleteError(null);
    try {
      const res = await deleteSupplier(deleteTargetSupplier.id);
      if (!res.ok) {
        setDeleteError(res.error || tr('Suppression impossible.', 'تعذر حذف المزوّد.'));
        return;
      }
      if (dossierSupplierId === deleteTargetSupplier.id) {
        setDossierSupplierId(null);
      }
      showToast(
        tr(
          `Fournisseur « ${deleteTargetSupplier.name} » supprimé`,
          `تم حذف المزوّد « ${deleteTargetSupplier.name} »`
        )
      );
      setDeleteTargetSupplier(null);
    } finally {
      setIsDeletingSupplier(false);
    }
  };

  const selectedRecProduct = products.find((p) => p.id === selectedProductId);
  const selectedRecSupplier = suppliers.find((s) => s.id === selectedSupplierId);
  const parsedRecQty = parseFloat(receptionQty);
  const parsedRecCost = parseFloat(receptionCostHT);

  const livePreReception = validatePreReceptionRules({
    product: selectedRecProduct,
    supplier: selectedRecSupplier,
    blNumber,
    quantity: Number.isFinite(parsedRecQty) ? parsedRecQty : 0,
    unitCostHT: Number.isFinite(parsedRecCost) ? parsedRecCost : 0,
    existingMovements: stockMovements.filter((m) => m.productId === selectedProductId),
    lotNumber: receptionLotNumber || undefined,
    expiryDate: receptionExpiryDate || undefined,
  });

  const livePostPreview =
    livePreReception.valid && selectedRecProduct && selectedRecSupplier
      ? computePostReceptionState({
          product: selectedRecProduct,
          supplier: selectedRecSupplier,
          blNumber,
          quantity: parsedRecQty,
          unitCostHT: parsedRecCost,
          addDebtToSupplier,
          lotNumber: receptionLotNumber || undefined,
          expiryDate: receptionExpiryDate || undefined,
          userId: 'preview',
          userName: 'Aperçu',
        })
      : null;

  const selectedReturnProduct = products.find((p) => p.id === returnProductId);
  const selectedReturnSupplier = suppliers.find((s) => s.id === returnSupplierId);
  const parsedReturnQty = parseFloat(returnQty);
  const liveReturnPreview = validateAndComputeSupplierReturn({
    product: selectedReturnProduct,
    supplier: selectedReturnSupplier,
    quantity: Number.isFinite(parsedReturnQty) ? parsedReturnQty : 0,
    reason: returnReason,
    sourceBlNumber: returnSourceBl || undefined,
    userId: 'preview',
    userName: 'Aperçu',
  });

  const handleValidateReception = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingReception) return;
    setIsSubmittingReception(true);
    try {
      const res = await validateSupplierReception({
        productId: selectedProductId,
        supplierId: selectedSupplierId,
        blNumber: blNumber.trim(),
        quantity: Number.isFinite(parsedRecQty) ? parsedRecQty : 0,
        unitCostHT: Number.isFinite(parsedRecCost) ? parsedRecCost : 0,
        addDebtToSupplier,
        lotNumber: receptionLotNumber.trim() || undefined,
        expiryDate: receptionExpiryDate.trim() || undefined,
      });

      if (!res.ok) {
        showToast(res.error || tr('Réception BL bloquée par les règles de contrôle.', 'تم رفض وصل الاستلام.'), 'error');
        return;
      }

      setLastReceptionSummary(res.summary || null);
      const warnSuffix =
        res.warnings && res.warnings.length > 0 ? ` · ${res.warnings.join(' | ')}` : '';
      showToast(
        `Réception ${blNumber} validée : Stock ${res.previousStock} -> ${res.newStock} · CMP ${res.previousCMP?.toFixed(
          3
        )} -> ${res.newCMP?.toFixed(3)} TND${warnSuffix}`
      );
      setReceptionLotNumber('');
      setReceptionExpiryDate('');
      setBlNumber(`BL-2026-${Math.floor(1000 + Math.random() * 9000)}`);
    } finally {
      setIsSubmittingReception(false);
    }
  };

  const handleValidateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingReturn) return;
    setIsSubmittingReturn(true);
    try {
      const res = await validateSupplierReturn({
        productId: returnProductId,
        supplierId: returnSupplierId,
        quantity: Number.isFinite(parsedReturnQty) ? parsedReturnQty : 0,
        reason: returnReason,
        sourceBlNumber: returnSourceBl.trim() || undefined,
      });
      if (!res.ok) {
        showToast(res.error || tr('Retour fournisseur bloqué.', 'تم رفض الترجيع.'), 'error');
        return;
      }
      setLastReturnSummary(res.summary || null);
      showToast(
        `Retour fournisseur enregistré · Avoir déduit : -${(res.creditTTC || 0).toFixed(3)} TND`
      );
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  const selectedPaymentSupplier = suppliers.find((s) => s.id === paymentSupplierId);
  const currentPaySupplierDebt = Number((selectedPaymentSupplier?.balanceDueTND || 0).toFixed(3));
  const parsedPaymentAmount = parseFloat(paymentAmountInput) || 0;
  const rsEligible = parsedPaymentAmount >= 1000 && applyWithholdingTax;
  const computedWithholding = rsEligible ? Number((parsedPaymentAmount * 0.01).toFixed(3)) : 0;
  const computedNetDisbursed = Math.max(0, Number((parsedPaymentAmount - computedWithholding).toFixed(3)));
  const projectedDebtAfterPay = Math.max(
    0,
    Number((currentPaySupplierDebt - parsedPaymentAmount).toFixed(3))
  );

  const handleSupplierPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingPayment || !selectedPaymentSupplier) return;
    setIsSubmittingPayment(true);
    try {
      const res = await settleSupplierDebt({
        supplierId: selectedPaymentSupplier.id,
        grossAmount: parsedPaymentAmount,
        mode: paymentMode,
        applyWithholdingTax,
        reference: paymentReference,
      });
      if (!res.ok) {
        showToast(res.error || tr('Règlement refusé.', 'تعذر تسجيل الخلاص.'), 'error');
        return;
      }
      showToast(
        `Règlement validé pour ${selectedPaymentSupplier.name} : ${(res.grossAmount || 0).toFixed(3)} TND${
          (res.withholdingTax || 0) > 0
            ? ` (Net versé ${(res.netDisbursed || 0).toFixed(3)} TND + RS 1% ${(res.withholdingTax || 0).toFixed(3)} TND)`
            : ''
        }`
      );
      setPaymentAmountInput('');
      setPaymentReference('');
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  return (
    <div className="flex-1 p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto space-y-6 select-none">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 ps-36">
        <div>
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            {tr(
              'Gestion des achats, réceptions BL & échéanciers',
              'إدارة المشتريات، وصولات التسليم وخلاص الديون'
            )}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            {tr(
              'Fournisseurs, Bons de Livraison & Règlements',
              'المزوّدين، وصولات التسليم وخلاص الديون'
            )}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          {toast && (
            <div
              role="status"
              className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ds-card-shadow ${
                toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-green-600 text-white'
              }`}
            >
              {toast.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleOpenCreateSupplier}
            className="min-h-[48px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs flex items-center gap-2 ds-card-shadow ds-transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{tr('Nouveau Fournisseur', 'إضافة مزوّد جديد')}</span>
          </button>
        </div>
      </div>

      {/* Live 4-KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl ds-card-shadow">
          <div className="text-xs text-slate-500 font-medium">
            {tr('Fournisseurs actifs', 'المزوّدين النشيطين')}
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums mt-1">
            {suppliers.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {tr(
              `${products.filter((p) => p.supplierId).length} articles rattachés`,
              `${products.filter((p) => p.supplierId).length} منتج مربوط`
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl ds-card-shadow">
          <div className="text-xs text-slate-500 font-medium">
            {tr('Encours Dettes Fournisseurs', 'مجموع ديون المزوّدين')}
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {formatPrice(totalSupplierDebt)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {tr('Solde global TTC à régler', 'الباقي للخلاص بالتونسي')}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 p-4 rounded-2xl ds-card-shadow ds-transition group"
        >
          <div className="text-xs text-slate-500 font-medium flex items-center justify-between gap-2">
            <span>{tr('Bons de Commande Auto', 'طلبات التزود الآلية')}</span>
            <ClipboardList className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${
              autoPoProductsCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-green-600 dark:text-green-400'
            }`}
          >
            {autoPurchaseOrders.length}{' '}
            <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
              BC · {autoPoProductsCount} {tr('art. en seuil', 'في حد التنبيه')}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
            {autoPoProductsCount > 0
              ? tr(
                  `Total estimé ${formatPrice(autoPoTotalTTC)} TTC`,
                  `المبلغ التقديري ${formatPrice(autoPoTotalTTC)}`
                )
              : tr('Tous les stocks au-dessus du seuil', 'المخزون الكل فوق حد التنبيه')}
          </div>
        </button>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl ds-card-shadow">
          <div className="text-xs text-slate-500 font-medium">
            {tr('Réceptions BL & Comptes', 'وصولات الاستلام والديون')}
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {receptionMovements.length}{' '}
            <span className="text-sm font-semibold text-slate-400">
              BL · {suppliersWithDebtCount} {tr('à régler', 'للخلاص')}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {tr(
              `${returnMovements.length} retour(s) · ${paymentLogs.length} règlement(s)`,
              `${returnMovements.length} ترجيع · ${paymentLogs.length} خلاص`
            )}
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800">
          {[
            {
              id: 'directory',
              label: tr('1. Répertoire Fournisseurs', '1. دفتر المزوّدين'),
              icon: Building2,
            },
            {
              id: 'reception',
              label: tr('2. Réception BL & Calcul CMP', '2. استلام سلعة (BL & CMP)'),
              icon: PackageCheck,
            },
            {
              id: 'return',
              label: tr('3. Retour Fournisseur (Avoir)', '3. إرجاع سلعة للمزوّد'),
              icon: RotateCcw,
            },
            {
              id: 'payments',
              label: tr('4. Règlement Dettes & RS 1%', '4. خلاص المزوّدين (RS 1%)'),
              icon: Banknote,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`min-h-[48px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 ds-transition whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-emerald-600 text-white ds-card-shadow'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: SUPPLIER DIRECTORY (STRICT TABLE ROWS + FULL CRUD + DOSSIER) */}
      {/* =================================================================== */}
      {activeTab === 'directory' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr(
                    'Rechercher (Raison sociale, Matricule Fiscal, Contact, Téléphone)...',
                    'لوّج على مزوّد (الاسم، المعرّف الجبائي، الهاتف)...'
                  )}
                  className="w-full min-h-[48px] ps-10 pe-9 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label={tr('Effacer recherche', 'مسح البحث')}
                    onClick={() => setSearchQuery('')}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Debt Status Filter */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                {(
                  [
                    { id: 'all', label: tr('Tous', 'الكل') },
                    { id: 'with_debt', label: tr('Avec dette', 'بدين') },
                    { id: 'settled', label: tr('Soldés', 'خالصين') },
                  ] as const
                ).map((flt) => (
                  <button
                    key={flt.id}
                    type="button"
                    onClick={() => setDebtFilter(flt.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ds-transition ${
                      debtFilter === flt.id
                        ? 'bg-white dark:bg-slate-950 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {flt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowTouchSearchKbd((p) => !p)}
                className={`min-h-[48px] px-4 rounded-xl border text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 ds-transition ${
                  showTouchSearchKbd
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Keyboard className="w-4 h-4" />
                <span>{tr('Clavier Tactile', 'كلافيي اللمس')}</span>
              </button>
            </div>

            {showTouchSearchKbd && (
              <TouchSearchKeyboard
                value={searchQuery}
                onChange={setSearchQuery}
                locale={locale}
                onClose={() => setShowTouchSearchKbd(false)}
              />
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden ds-card-shadow">
            {filteredSuppliers.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Truck className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
                <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  {tr('Aucun fournisseur ne correspond à votre recherche', 'لا يوجد مزوّد مطابق للبحث')}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setDebtFilter('all');
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  {tr('Réinitialiser les filtres', 'إعادة ضبط البحث')}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono text-[11px]">
                    <tr>
                      <th className="text-start py-3.5 px-4">
                        {tr('Fournisseur / Raison Sociale', 'المزوّد / الشركة')}
                      </th>
                      <th className="text-start py-3.5 px-3">
                        {tr('Matricule Fiscal', 'المعرف الجبائي')}
                      </th>
                      <th className="text-start py-3.5 px-3">
                        {tr('Contact & Téléphone', 'المسؤول التجاري')}
                      </th>
                      <th className="text-start py-3.5 px-3">
                        {tr('Email & Adresse', 'العنوان والبريد')}
                      </th>
                      <th className="text-center py-3.5 px-3">
                        {tr('Réf. Liées', 'السلع المربوطة')}
                      </th>
                      <th className="text-end py-3.5 px-3">
                        {tr('Solde Dû (TTC)', 'الدين المتخلد')}
                      </th>
                      <th className="text-end py-3.5 px-4">{tr('Actions', 'الإجراءات')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {filteredSuppliers.map((sup) => {
                      const linkedProductsCount = products.filter((p) => p.supplierId === sup.id).length;
                      const debt = Number(sup.balanceDueTND || 0);
                      return (
                        <tr
                          key={sup.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => {
                                setDossierSupplierId(sup.id);
                                setDossierTab('products');
                              }}
                              className="font-bold text-sm text-slate-900 dark:text-slate-100 hover:text-emerald-600 dark:hover:text-emerald-400 flex items-center gap-2 text-start"
                            >
                              <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>{sup.name}</span>
                            </button>
                          </td>
                          <td className="py-3 px-3 font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {sup.matriculeFiscal || tr('Non renseigné', 'غير مسجل')}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {sup.contactName || '—'}
                            </div>
                            <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-0.5">
                              <Phone className="w-3 h-3 shrink-0" />
                              <span>{sup.phone || '—'}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-500 text-[11px]">
                            {sup.email && (
                              <div className="truncate max-w-[200px] flex items-center gap-1">
                                <Mail className="w-3 h-3 shrink-0 text-slate-400" />
                                <span className="truncate">{sup.email}</span>
                              </div>
                            )}
                            {sup.address && (
                              <div className="truncate max-w-[200px] text-slate-400 flex items-center gap-1 mt-0.5">
                                <MapPin className="w-3 h-3 shrink-0" />
                                <span className="truncate">{sup.address}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {linkedProductsCount}
                          </td>
                          <td className="py-3 px-3 text-end font-mono">
                            <span
                              className={`font-bold text-sm ${
                                debt > 0
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-green-600 dark:text-green-400'
                              }`}
                            >
                              {formatPrice(debt)}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setDossierSupplierId(sup.id);
                                  setDossierTab('products');
                                }}
                                title={tr('Dossier & Historique', 'ملف المزوّد والسجل')}
                                aria-label={tr(`Dossier ${sup.name}`, `ملف ${sup.name}`)}
                                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
                              >
                                <History className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditSupplier(sup)}
                                title={tr('Modifier le fournisseur', 'تعديل المزوّد')}
                                aria-label={tr(`Modifier ${sup.name}`, `تعديل ${sup.name}`)}
                                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSupplierId(sup.id);
                                  setActiveTab('reception');
                                }}
                                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-xs font-semibold ds-transition flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>{tr('Réception BL', 'استلام BL')}</span>
                              </button>
                              {debt > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPaymentSupplierId(sup.id);
                                    setPaymentAmountInput(debt.toFixed(3));
                                    setActiveTab('payments');
                                  }}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold ds-transition flex items-center gap-1.5 whitespace-nowrap"
                                >
                                  <Banknote className="w-3.5 h-3.5 shrink-0" />
                                  <span>{tr('Régler', 'خلاص')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteTargetSupplier(sup);
                                  setDeleteError(null);
                                }}
                                title={tr('Supprimer le fournisseur', 'حذف المزوّد')}
                                aria-label={tr(`Supprimer ${sup.name}`, `حذف ${sup.name}`)}
                                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-600 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400 flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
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

      {/* =================================================================== */}
      {/* TAB 2: AUTOMATIC PURCHASE ORDERS (BONS DE COMMANDE AUTO)            */}
      {/* =================================================================== */}
      {activeTab === 'orders' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 ds-card-shadow">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <h2 className="font-bold text-base">
                  {tr(
                    'Bons de Commande Automatiques (Seuil Minimum)',
                    'طلبات التزود الآلية (حد التنبيه الأدنى)'
                  )}
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                {tr(
                  'Tout article actif tombant à ou sous son seuil minimum (stock ≤ seuil min) est automatiquement ajouté au Bon de Commande de son fournisseur, et retiré dès son réapprovisionnement.',
                  'كل سلعة نشيطة تصل إلى أو تنزل تحت حد التنبيه تُضاف آلياً إلى طلب التزود الخاص بمزوّدها وتُحذف فور إعادة التزويد.'
                )}
              </p>
            </div>
            <div className="text-end tabular-nums">
              <div className="text-[11px] font-mono uppercase text-slate-400">
                {tr('Total à commander (TTC)', 'المجموع التقديري بالتونسي')}
              </div>
              <div className="text-xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
                {formatPrice(autoPoTotalTTC)}
              </div>
            </div>
          </div>

          {autoPurchaseOrders.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2 ds-card-shadow">
              <CheckCircle2 className="w-9 h-9 text-green-600 dark:text-green-400 mx-auto" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {tr(
                  'Aucun bon de commande automatique en attente',
                  'لا يوجد أي طلب تزود آلي في الانتظار'
                )}
              </div>
              <p className="text-xs text-slate-500 max-w-lg mx-auto">
                {tr(
                  'Tous vos articles suivis ont un stock supérieur au seuil minimum configuré. Dès qu’une vente ou une sortie fait passer un article sous son seuil, son BC sera créé ici automatiquement.',
                  'كل السلع المتابعة في المخزون فوق حد التنبيه. بمجرد نزول أي سلعة إلى حد التنبيه سيظهر طلب التزود هنا آلياً.'
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {autoPurchaseOrders.map((po) => {
                const draftNote = poNotes[po.id] || '';
                return (
                  <div
                    key={po.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden ds-card-shadow"
                  >
                    {/* PO Header */}
                    <div className="p-4 sm:p-5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-600 text-white">
                            {po.orderNumber}
                          </span>
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {po.supplierName}
                          </span>
                          {po.supplierMatricule && (
                            <span className="text-[11px] font-mono text-slate-500">
                              MF: {po.supplierMatricule}
                            </span>
                          )}
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            {tr('Généré automatiquement', 'مُولّد آلياً')}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {tr(
                            `${po.items.length} article(s) en seuil · Total HT ${formatPrice(
                              po.totalHT
                            )} · Total TTC ${formatPrice(po.totalTTC)}`,
                            `${po.items.length} سلعة في حد التنبيه · المجموع HT ${formatPrice(
                              po.totalHT
                            )} · TTC ${formatPrice(po.totalTTC)}`
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={draftNote}
                          onChange={(e) =>
                            setPoNotes((prev) => ({ ...prev, [po.id]: e.target.value }))
                          }
                          placeholder={tr('Note BC (délai, livraison)...', 'ملاحظة للطلب...')}
                          className="min-h-[42px] px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs w-48"
                        />
                        <button
                          type="button"
                          onClick={() => setPrintingPo({ ...po, notes: draftNote || undefined })}
                          className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Printer className="w-4 h-4" />
                          <span>{tr('Imprimer BC', 'طباعة الطلب')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const issued = confirmAndSendPurchaseOrder(po.id, draftNote);
                            if (issued) {
                              setPoNotes((prev) => ({ ...prev, [po.id]: '' }));
                              showToast(
                                tr(
                                  `Bon de commande ${issued.orderNumber} validé & archivé pour ${issued.supplierName}`,
                                  `تم تأكيد طلب التزود ${issued.orderNumber} للمزوّد ${issued.supplierName}`
                                )
                              );
                            }
                          }}
                          className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <Send className="w-4 h-4" />
                          <span>{tr('Valider & Envoyer BC', 'تأكيد وإرسال الطلب')}</span>
                        </button>
                      </div>
                    </div>

                    {/* PO Items Strict Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono text-[11px]">
                          <tr>
                            <th className="text-start py-3 px-4">{tr('Article', 'السلعة')}</th>
                            <th className="text-center py-3 px-3">
                              {tr('Stock / Seuil Min', 'المخزون / الحد الأدنى')}
                            </th>
                            <th className="text-start py-3 px-3">
                              {tr('Fournisseur', 'المزوّد')}
                            </th>
                            <th className="text-center py-3 px-3">
                              {tr('Qté Commandée', 'الكمية المطلوبة')}
                            </th>
                            <th className="text-end py-3 px-3">
                              {tr('PA HT Unit.', 'سعر الشراء HT')}
                            </th>
                            <th className="text-end py-3 px-3">
                              {tr('Total TTC', 'المجموع TTC')}
                            </th>
                            <th className="text-end py-3 px-4">
                              {tr('Conversion BL', 'تحويل لوصل استلام')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                          {po.items.map((item) => {
                            const outOfStock = item.currentStock <= 0;
                            return (
                              <tr
                                key={item.productId}
                                className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                              >
                                <td className="py-3 px-4">
                                  <div className="font-bold text-slate-900 dark:text-slate-100">
                                    {item.productName}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-400">
                                    {item.barcode || item.productId} · {item.unit}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-mono font-bold text-[11px] ${
                                      outOfStock
                                        ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800'
                                        : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                    }`}
                                  >
                                    {item.currentStock} / {item.minStockAlert}
                                  </span>
                                </td>
                                <td className="py-3 px-3">
                                  <select
                                    aria-label={tr(
                                      `Fournisseur pour ${item.productName}`,
                                      `مزود ${item.productName}`
                                    )}
                                    value={po.supplierId}
                                    onChange={(e) =>
                                      updateAutoPoItem(item.productId, {
                                        supplierId: e.target.value,
                                      })
                                    }
                                    className="min-h-[38px] px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold max-w-[180px]"
                                  >
                                    {suppliers.map((s) => (
                                      <option key={s.id} value={s.id}>
                                        {s.name}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      aria-label={tr('Diminuer quantité', 'نقص الكمية')}
                                      onClick={() =>
                                        updateAutoPoItem(item.productId, {
                                          orderedQty: Math.max(1, item.orderedQty - 1),
                                        })
                                      }
                                      className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-bold"
                                    >
                                      -
                                    </button>
                                    <input
                                      type="number"
                                      min="1"
                                      step="1"
                                      value={item.orderedQty}
                                      onChange={(e) => {
                                        const val = parseFloat(e.target.value);
                                        if (Number.isFinite(val) && val > 0) {
                                          updateAutoPoItem(item.productId, { orderedQty: val });
                                        }
                                      }}
                                      className="w-16 h-8 text-center font-mono font-bold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                                    />
                                    <button
                                      type="button"
                                      aria-label={tr('Augmenter quantité', 'زيادة الكمية')}
                                      onClick={() =>
                                        updateAutoPoItem(item.productId, {
                                          orderedQty: item.orderedQty + 1,
                                        })
                                      }
                                      className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-bold"
                                    >
                                      +
                                    </button>
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-end font-mono">
                                  {item.unitCostHT.toFixed(3)}
                                </td>
                                <td className="py-3 px-3 text-end font-mono font-bold text-slate-900 dark:text-white">
                                  {formatPrice(item.totalTTC)}
                                </td>
                                <td className="py-3 px-4 text-end">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedSupplierId(po.supplierId);
                                      setSelectedProductId(item.productId);
                                      setReceptionQty(String(item.orderedQty));
                                      setReceptionCostHT(item.unitCostHT.toFixed(3));
                                      setActiveTab('reception');
                                    }}
                                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 ds-transition whitespace-nowrap"
                                  >
                                    <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                                    <span>{tr('Réception BL', 'استلام BL')}</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Issued / Archived Purchase Orders History */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden ds-card-shadow">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-bold text-sm">
                  {tr(
                    `Historique des Bons de Commande validés (${issuedPurchaseOrders.length})`,
                    `سجل طلبات التزود المؤكدة (${issuedPurchaseOrders.length})`
                  )}
                </h3>
              </div>
            </div>
            {issuedPurchaseOrders.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                {tr(
                  'Aucun bon de commande validé/envoyé pour le moment.',
                  'لا يوجد أي طلب تزود مؤكد حالياً.'
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono text-[11px]">
                    <tr>
                      <th className="text-start py-3 px-4">{tr('N° BC / Date', 'رقم الطلب / التاريخ')}</th>
                      <th className="text-start py-3 px-3">{tr('Fournisseur', 'المزوّد')}</th>
                      <th className="text-center py-3 px-3">{tr('Articles', 'السلع')}</th>
                      <th className="text-end py-3 px-3">{tr('Total TTC', 'المجموع TTC')}</th>
                      <th className="text-center py-3 px-3">{tr('Statut', 'الحالة')}</th>
                      <th className="text-end py-3 px-4">{tr('Actions', 'الإجراءات')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {issuedPurchaseOrders.map((ord) => (
                      <tr key={ord.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {ord.orderNumber}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {new Date(ord.sentAt || ord.createdAt).toLocaleString('fr-TN', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold">{ord.supplierName}</div>
                          {ord.notes && (
                            <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                              {ord.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-semibold">
                          {ord.items.length}
                        </td>
                        <td className="py-3 px-3 text-end font-mono font-bold">
                          {formatPrice(ord.totalTTC)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                              ord.status === 'received'
                                ? 'bg-green-50 dark:bg-green-950/60 text-green-700 dark:text-green-400'
                                : ord.status === 'cancelled'
                                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {ord.status === 'received'
                              ? tr('Reçu', 'تم الاستلام')
                              : ord.status === 'cancelled'
                              ? tr('Annulé', 'ملغى')
                              : tr('Envoyé', 'مُرسل')}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPrintingPo(ord)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>{tr('Imprimer', 'طباعة')}</span>
                            </button>
                            {ord.status === 'sent' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    markPurchaseOrderReceived(ord.id);
                                    showToast(
                                      tr(
                                        `BC ${ord.orderNumber} marqué comme reçu`,
                                        `تم تأشير الطلب ${ord.orderNumber} كمستلم`
                                      )
                                    );
                                  }}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-semibold"
                                >
                                  {tr('Marquer reçu', 'تأكيد الاستلام')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    cancelPurchaseOrder(ord.id);
                                    showToast(
                                      tr(
                                        `BC ${ord.orderNumber} annulé`,
                                        `تم إلغاء الطلب ${ord.orderNumber}`
                                      )
                                    );
                                  }}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-600 hover:text-rose-600 text-xs font-semibold"
                                >
                                  {tr('Annuler', 'إلغاء')}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: SUPPLIER RECEPTION & CMP                                     */}
      {/* =================================================================== */}
      {activeTab === 'reception' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleValidateReception}
              className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 ds-card-shadow"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="font-bold text-base">
                    {tr('Validation de Bon de Livraison (BL) & Calcul CMP', 'تسجيل وصل استلام وحساب الكلفة الوسطية')}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {tr(
                      'Incrémente le stock réel, contrôle le numéro de BL et recalcule le Coût Moyen Pondéré.',
                      'يرفّع المخزون، يثبّت رقم وصل التسليم ويحسب الكلفة الوسطية المرجّحة.'
                    )}
                  </p>
                </div>
                <FileText className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-500 block mb-1">
                    {tr('Fournisseur émetteur', 'المزوّد')}
                  </label>
                  <select
                    value={selectedSupplierId}
                    onChange={(e) => setSelectedSupplierId(e.target.value)}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.matriculeFiscal || 'N/A'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-500 block mb-1">
                    {tr('N° Bon de Livraison (BL)', 'رقم وصل التسليم')}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={blNumber}
                      onChange={(e) => setBlNumber(e.target.value)}
                      className="flex-1 min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs font-bold"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setBlNumber(`BL-2026-${Math.floor(1000 + Math.random() * 9000)}`)
                      }
                      className="min-h-[48px] px-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl text-xs font-semibold"
                    >
                      Auto
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('Article réceptionné', 'المنتج المستلم')}
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => {
                    setSelectedProductId(e.target.value);
                    const prod = products.find((p) => p.id === e.target.value);
                    if (prod) setReceptionCostHT(prod.costPrice.toFixed(3));
                  }}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — Stock : {p.stockQuantity} {p.unit} (PA HT : {p.costPrice.toFixed(3)} TND)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div
                  onClick={() => setReceptionFocusField('qty')}
                  className={`p-3 rounded-xl border cursor-pointer ds-transition ${
                    receptionFocusField === 'qty'
                      ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                  }`}
                >
                  <span className="text-xs font-bold text-slate-500 block">
                    {tr('Quantité reçue (Tactile)', 'الكمية المستلمة')}
                  </span>
                  <span className="text-2xl font-extrabold font-mono tabular-nums">
                    {receptionQty || '0'}
                  </span>
                </div>

                <div
                  onClick={() => setReceptionFocusField('cost')}
                  className={`p-3 rounded-xl border cursor-pointer ds-transition ${
                    receptionFocusField === 'cost'
                      ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                  }`}
                >
                  <span className="text-xs font-bold text-slate-500 block">
                    {tr('Prix d’achat unitaire HT (TND)', 'سعر الشراء بدون أداء (د.ت)')}
                  </span>
                  <span className="text-2xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {receptionCostHT || '0.000'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-500 block mb-1">
                    {tr('N° Lot (FEFO — Optionnel)', 'رقم الدفعة (اختياري)')}
                  </label>
                  <input
                    type="text"
                    value={receptionLotNumber}
                    onChange={(e) => setReceptionLotNumber(e.target.value)}
                    placeholder="Ex: LOT-2026-12A"
                    className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-500 block mb-1">
                    {tr('Date de péremption / DLC (Optionnel)', 'تاريخ انتهاء الصلاحية (اختياري)')}
                  </label>
                  <input
                    type="date"
                    value={receptionExpiryDate}
                    onChange={(e) => setReceptionExpiryDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={addDebtToSupplier}
                  onChange={(e) => setAddDebtToSupplier(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span>
                  {tr(
                    'Inscrire le montant TTC de ce BL au crédit du compte fournisseur (Facture à échéance)',
                    'تسجيل مبلغ الوصل بالدين في حساب المزوّد (فاتورة آجلة الدفع)'
                  )}
                </span>
              </label>

              {!livePreReception.valid && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-xs text-rose-900 dark:text-rose-200 font-semibold flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{livePreReception.error}</span>
                </div>
              )}

              {livePreReception.valid && livePreReception.warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-xs text-amber-900 dark:text-amber-200 font-semibold space-y-1">
                  {livePreReception.warnings.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {livePostPreview && selectedRecProduct && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <div className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px]">
                    {tr('Aperçu Impact Post-Réception (Avant → Après)', 'التأثير المتوقع بعد التأكيد')}
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-sans">Stock réel</span>
                      <span className="font-bold text-green-600 dark:text-green-400">
                        {livePostPreview.previousStock} → {livePostPreview.newStock}{' '}
                        {selectedRecProduct.unit}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-sans">CMP HT</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {livePostPreview.previousCMP.toFixed(3)} → {livePostPreview.newCMP.toFixed(3)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-sans">Dette TTC</span>
                      <span className="font-bold text-amber-600 dark:text-amber-400">
                        {livePostPreview.previousSupplierDebt.toFixed(3)} →{' '}
                        {livePostPreview.newSupplierDebt.toFixed(3)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {lastReceptionSummary && (
                <div className="p-3 rounded-xl bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] font-mono text-green-800 dark:text-green-300">
                  {lastReceptionSummary}
                </div>
              )}

              <button
                type="submit"
                disabled={!livePreReception.valid || isSubmittingReception}
                className="w-full min-h-[54px] bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold rounded-2xl text-sm ds-card-shadow ds-transition"
              >
                {isSubmittingReception
                  ? tr('Validation atomique en cours...', 'جاري التسجيل...')
                  : tr('Valider Réception BL & Mettre à jour Stock + CMP', 'تأكيد وصل الاستلام وتحديث المخزون')}
              </button>
            </form>

            {/* Right column: Touch Numpad for Qty / Cost */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 ds-card-shadow">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {tr('Pavé Tactile :', 'لوحة الأرقام :')}{' '}
                  {receptionFocusField === 'qty'
                    ? tr('Quantité reçue', 'الكمية')
                    : tr('Prix Achat HT (TND)', 'سعر الشراء HT')}
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setReceptionFocusField('qty')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      receptionFocusField === 'qty'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    Qté
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceptionFocusField('cost')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      receptionFocusField === 'cost'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    Prix HT
                  </button>
                </div>
              </div>

              {receptionFocusField === 'qty' ? (
                <TouchNumpad
                  value={receptionQty}
                  onChange={setReceptionQty}
                  allowDecimal
                  presets={[
                    { label: '6 u', value: '6' },
                    { label: '12 u (Pack)', value: '12' },
                    { label: '24 u (Carton)', value: '24' },
                    { label: '50 u', value: '50' },
                  ]}
                />
              ) : (
                <TouchNumpad
                  value={receptionCostHT}
                  onChange={setReceptionCostHT}
                  allowDecimal
                />
              )}
            </div>
          </div>

          {/* Recent BL Receptions History Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden ds-card-shadow">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {tr('Historique des Réceptions BL', 'سجل وصولات الاستلام الأخيرة')}
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {receptionMovements.length} {tr('entrée(s)', 'عملية')}
              </span>
            </div>
            {receptionMovements.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                {tr('Aucune réception BL enregistrée pour le moment.', 'لا توجد وصولات استلام مسجلة حالياً.')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50/70 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-mono text-[11px]">
                    <tr>
                      <th className="text-start py-2.5 px-4">{tr('Date', 'التاريخ')}</th>
                      <th className="text-start py-2.5 px-3">{tr('N° BL', 'رقم الوصل')}</th>
                      <th className="text-start py-2.5 px-3">{tr('Article', 'السلعة')}</th>
                      <th className="text-end py-2.5 px-3">{tr('Qté', 'الكمية')}</th>
                      <th className="text-end py-2.5 px-3">{tr('Stock Avant → Après', 'المخزون')}</th>
                      <th className="text-end py-2.5 px-3">{tr('PA HT', 'سعر الشراء')}</th>
                      <th className="text-start py-2.5 px-4">{tr('Opérateur', 'المسؤول')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {receptionMovements.slice(0, 12).map((mv) => (
                      <tr key={mv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">
                          {new Date(mv.timestamp).toLocaleString('fr-TN', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                          {mv.sourceDocument || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-semibold">{mv.productName}</td>
                        <td className="py-2.5 px-3 text-end font-mono font-bold text-green-600 dark:text-green-400">
                          +{mv.quantityChange}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono text-slate-500">
                          {mv.previousStock} → {mv.newStock}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono">
                          {typeof mv.costPrice === 'number' ? `${mv.costPrice.toFixed(3)} TND` : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                          {mv.userName}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: SUPPLIER RETURN (RETOUR_FOURNISSEUR)                         */}
      {/* =================================================================== */}
      {activeTab === 'return' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleValidateReturn}
              className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 ds-card-shadow"
            >
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="font-bold text-base">
                  {tr('Retour de Marchandise au Fournisseur', 'إرجاع سلعة للمزوّد')}
                </h2>
                <p className="text-xs text-slate-500">
                  {tr(
                    'Décrémente le stock réel (bloqué si quantité supérieure au stock) et déduit l’avoir TTC de la dette fournisseur.',
                    'ينقص المخزون الفعلي ويخصم قيمة الإرجاع من دين المزوّد.'
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-500 block mb-1">
                    {tr('Fournisseur', 'المزوّد')}
                  </label>
                  <select
                    value={returnSupplierId}
                    onChange={(e) => setReturnSupplierId(e.target.value)}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-500 block mb-1">
                    {tr('Produit à retourner', 'السلعة المرجعة')}
                  </label>
                  <select
                    value={returnProductId}
                    onChange={(e) => setReturnProductId(e.target.value)}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Stock : {p.stockQuantity} {p.unit})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('Motif du retour fournisseur', 'سبب الترجيع')}
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    'Marchandise non conforme au BL',
                    'DLC trop courte à la livraison',
                    'Emballage endommagé / Casse transport',
                    'Erreur de référence commandée',
                  ].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setReturnReason(m)}
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold border ds-transition ${
                        returnReason === m
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('N° BL d’origine (Optionnel)', 'رقم وصل التسليم الأصلي (اختياري)')}
                </label>
                <input
                  type="text"
                  value={returnSourceBl}
                  onChange={(e) => setReturnSourceBl(e.target.value)}
                  placeholder="Ex: BL-2026-0412"
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs"
                />
              </div>

              {!liveReturnPreview.valid ? (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-xs text-rose-900 dark:text-rose-200 font-semibold flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{liveReturnPreview.error}</span>
                </div>
              ) : (
                selectedReturnProduct && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-sans">Stock</span>
                      <span className="font-bold">
                        {liveReturnPreview.previousStock} → {liveReturnPreview.newStock}{' '}
                        {selectedReturnProduct.unit}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-sans">Avoir TTC</span>
                      <span className="font-bold text-green-600 dark:text-green-400">
                        -{(liveReturnPreview.creditTTC || 0).toFixed(3)} TND
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-sans">Dette</span>
                      <span className="font-bold text-amber-600 dark:text-amber-400">
                        {(liveReturnPreview.previousSupplierDebt || 0).toFixed(3)} →{' '}
                        {(liveReturnPreview.newSupplierDebt || 0).toFixed(3)}
                      </span>
                    </div>
                  </div>
                )
              )}

              {lastReturnSummary && (
                <div className="p-3 rounded-xl bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] font-mono text-green-800 dark:text-green-300">
                  {lastReturnSummary}
                </div>
              )}

              <button
                type="submit"
                disabled={!liveReturnPreview.valid || isSubmittingReturn}
                className="w-full min-h-[52px] bg-rose-600 hover:bg-rose-700 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold rounded-2xl text-sm ds-transition"
              >
                {isSubmittingReturn
                  ? tr('Enregistrement en cours...', 'جاري التسجيل...')
                  : tr(`Valider le Retour Fournisseur (${returnQty} u)`, `تأكيد الترجيع (${returnQty})`)}
              </button>
            </form>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 ds-card-shadow">
              <span className="text-xs font-bold text-slate-500 block">
                {tr('Quantité à retourner :', 'الكمية المرجعة :')}{' '}
                <strong className="font-mono text-lg text-slate-900 dark:text-white">{returnQty}</strong>
              </span>
              <TouchNumpad
                value={returnQty}
                onChange={setReturnQty}
                allowDecimal
                presets={[
                  { label: '1', value: '1' },
                  { label: '2', value: '2' },
                  { label: '6', value: '6' },
                  { label: '12', value: '12' },
                ]}
              />
            </div>
          </div>

          {/* Recent Supplier Returns History */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden ds-card-shadow">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {tr('Historique des Retours Fournisseurs', 'سجل ترجيع السلع للمزوّدين')}
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {returnMovements.length} {tr('retour(s)', 'عملية')}
              </span>
            </div>
            {returnMovements.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                {tr('Aucun retour fournisseur enregistré.', 'لا توجد عمليات ترجيع مسجلة.')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50/70 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-mono text-[11px]">
                    <tr>
                      <th className="text-start py-2.5 px-4">{tr('Date', 'التاريخ')}</th>
                      <th className="text-start py-2.5 px-3">{tr('Document', 'الوثيقة')}</th>
                      <th className="text-start py-2.5 px-3">{tr('Article', 'السلعة')}</th>
                      <th className="text-end py-2.5 px-3">{tr('Qté', 'الكمية')}</th>
                      <th className="text-start py-2.5 px-4">{tr('Motif', 'السبب')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {returnMovements.slice(0, 12).map((mv) => (
                      <tr key={mv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">
                          {new Date(mv.timestamp).toLocaleString('fr-TN', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-rose-600 dark:text-rose-400">
                          {mv.sourceDocument || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-semibold">{mv.productName}</td>
                        <td className="py-2.5 px-3 text-end font-mono font-bold text-rose-600">
                          {mv.quantityChange}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500 truncate max-w-[260px]">
                          {mv.reason || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: SUPPLIER PAYMENTS & TUNISIAN WITHHOLDING TAX (RS 1%)         */}
      {/* =================================================================== */}
      {activeTab === 'payments' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSupplierPayment}
              className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 ds-card-shadow"
            >
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="font-bold text-base">
                  {tr(
                    'Règlement Fournisseur & Retenue à la Source (RS 1 % Tunisie)',
                    'خلاص المزوّدين والخصم من المورد (1%)'
                  )}
                </h2>
                <p className="text-xs text-slate-500">
                  {tr(
                    'Tout règlement ≥ 1 000,000 TND TTC est éligible au certificat de Retenue à la Source de 1 %. Les paiements en espèces sont plafonnés sous 5 000,000 TND.',
                    'الخلاص انطلاقاً من 1000 د.ت يخضع للخصم من المورد 1%. الدفع نقداً محدود بأقل من 5000 د.ت.'
                  )}
                </p>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('Fournisseur à régler', 'المزوّد المعني بالخلاص')}
                </label>
                <div className="flex gap-2">
                  <select
                    value={paymentSupplierId}
                    onChange={(e) => {
                      setPaymentSupplierId(e.target.value);
                      const s = suppliers.find((sup) => sup.id === e.target.value);
                      setPaymentAmountInput(s && s.balanceDueTND ? s.balanceDueTND.toFixed(3) : '');
                    }}
                    className="flex-1 min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — Solde dû : {(s.balanceDueTND || 0).toFixed(3)} TND
                      </option>
                    ))}
                  </select>
                  {currentPaySupplierDebt > 0 && (
                    <button
                      type="button"
                      onClick={() => setPaymentAmountInput(currentPaySupplierDebt.toFixed(3))}
                      className="min-h-[48px] px-3.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      {tr('Solder tout', 'خلاص الكل')}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'virement', label: 'Virement' },
                    { id: 'cheque', label: 'Chèque' },
                    { id: 'traite', label: 'Traite / Effet' },
                    { id: 'especes', label: 'Espèces (< 5000)' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMode(m.id)}
                    className={`min-h-[44px] rounded-xl text-xs font-bold border ds-transition ${
                      paymentMode === m.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('Référence de règlement (N° Chèque, Virement ou Effet)', 'مرجع الخلاص (رقم الصك أو التحويل)')}
                </label>
                <input
                  type="text"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder={tr('Ex: CHQ-409182 / VIR-BIAT-09', 'مثال: صك رقم 409182')}
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs"
                />
              </div>

              {parsedPaymentAmount >= 1000 && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between font-bold text-amber-900 dark:text-amber-300">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      {tr('Seuil fiscal tunisien ≥ 1 000,000 TND atteint', 'تجاوز سقف 1000 د.ت (الخصم من المورد)')}
                    </span>
                    <span className="font-mono">
                      RS 1% = {(parsedPaymentAmount * 0.01).toFixed(3)} TND
                    </span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyWithholdingTax}
                      onChange={(e) => setApplyWithholdingTax(e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>
                      {tr('Appliquer la Retenue à la Source 1% (Net à verser :', 'تطبيق الخصم من المورد 1% (الصافي للدفع :')}{' '}
                      <strong className="font-mono">
                        {(parsedPaymentAmount * 0.99).toFixed(3)} TND
                      </strong>
                      )
                    </span>
                  </label>
                </div>
              )}

              {/* Live Settlement Preview */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div>
                  <span className="text-[10px] text-slate-400 block font-sans">
                    {tr('Dette actuelle', 'الدين الحالي')}
                  </span>
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    {currentPaySupplierDebt.toFixed(3)} TND
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-sans">
                    {tr('Net à verser', 'الصافي للدفع')}
                  </span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {computedNetDisbursed.toFixed(3)} TND
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-sans">
                    {tr('Nouveau solde', 'الرصيد الجديد')}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {projectedDebtAfterPay.toFixed(3)} TND
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={
                  isSubmittingPayment ||
                  !selectedPaymentSupplier ||
                  !(parsedPaymentAmount > 0) ||
                  parsedPaymentAmount > currentPaySupplierDebt + 0.001
                }
                className="w-full min-h-[54px] bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold rounded-2xl text-sm ds-transition"
              >
                {isSubmittingPayment
                  ? tr('Enregistrement en cours...', 'جاري التسجيل...')
                  : tr(
                      `Enregistrer le Règlement Fournisseur (${parsedPaymentAmount.toFixed(3)} TND)`,
                      `تسجيل خلاص المزوّد (${parsedPaymentAmount.toFixed(3)} د.ت)`
                    )}
              </button>
            </form>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 ds-card-shadow">
              <span className="text-xs font-bold text-slate-500 block">
                {tr('Montant TTC à régler :', 'المبلغ للخلاص :')}{' '}
                <strong className="font-mono text-lg text-slate-900 dark:text-white">
                  {parsedPaymentAmount.toFixed(3)} TND
                </strong>
              </span>
              <TouchNumpad
                value={paymentAmountInput}
                onChange={setPaymentAmountInput}
                allowDecimal
                presets={[
                  { label: '200 TND', value: '200.000' },
                  { label: '500 TND', value: '500.000' },
                  { label: '1000 TND (RS 1%)', value: '1000.000' },
                  ...(currentPaySupplierDebt > 0
                    ? [{ label: tr('Solde total', 'كامل الدين'), value: currentPaySupplierDebt.toFixed(3) }]
                    : [{ label: '1450 TND', value: '1450.000' }]),
                ]}
              />
            </div>
          </div>

          {/* Supplier Payments History Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden ds-card-shadow">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {tr('Journal des Règlements Fournisseurs', 'سجل خلاص المزوّدين')}
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {paymentLogs.length} {tr('opération(s)', 'عملية')}
              </span>
            </div>
            {paymentLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                {tr('Aucun règlement fournisseur enregistré.', 'لا توجد عمليات خلاص مسجلة.')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50/70 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-mono text-[11px]">
                    <tr>
                      <th className="text-start py-2.5 px-4">{tr('Date', 'التاريخ')}</th>
                      <th className="text-start py-2.5 px-3">{tr('Opérateur', 'المسؤول')}</th>
                      <th className="text-start py-2.5 px-4">{tr('Détails du règlement', 'تفاصيل الخلاص')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {paymentLogs.slice(0, 12).map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {new Date(entry.timestamp).toLocaleString('fr-TN', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                          {entry.userName}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                          {entry.details.replace(/^\[[^\]]+\]\s*/, '')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: CREATE / EDIT SUPPLIER (COMPLETE FIELDS + TOUCH KEYBOARD)    */}
      {/* =================================================================== */}
      {showSupplierModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveSupplier}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-2xl space-y-4 ds-modal-shadow max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-base">
                {editingSupplier
                  ? tr('Modifier le fournisseur', 'تعديل بيانات المزوّد')
                  : tr('Nouveau fournisseur (Tunisie)', 'إضافة مزوّد جديد')}
              </h3>
              <button
                type="button"
                aria-label={tr('Fermer', 'غلق')}
                onClick={() => setShowSupplierModal(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('Raison Sociale *', 'الاسم التجاري *')}
                </label>
                <input
                  type="text"
                  required
                  value={supForm.name}
                  onFocus={() => setActiveFieldKbd('name')}
                  onChange={(e) => setSupForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Ex: Société Tunisienne Outillage Pro"
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('Matricule Fiscal (MF) *', 'المعرف الجبائي *')}
                </label>
                <input
                  type="text"
                  required
                  value={supForm.matriculeFiscal}
                  onFocus={() => setActiveFieldKbd('matriculeFiscal')}
                  onChange={(e) => setSupForm((p) => ({ ...p, matriculeFiscal: e.target.value }))}
                  placeholder="Ex: 1104829/B/A/000"
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('Nom du Contact commercial', 'اسم المسؤول التجاري')}
                </label>
                <input
                  type="text"
                  value={supForm.contactName}
                  onFocus={() => setActiveFieldKbd('contactName')}
                  onChange={(e) => setSupForm((p) => ({ ...p, contactName: e.target.value }))}
                  placeholder="Ex: Karim Ben Ammar"
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('Téléphone (+216)', 'الهاتف (+216)')}
                </label>
                <input
                  type="text"
                  value={supForm.phone}
                  onFocus={() => setActiveFieldKbd('phone')}
                  onChange={(e) => setSupForm((p) => ({ ...p, phone: e.target.value }))}
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('E-mail professionnel', 'البريد الإلكتروني')}
                </label>
                <input
                  type="email"
                  value={supForm.email}
                  onFocus={() => setActiveFieldKbd('email')}
                  onChange={(e) => setSupForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="commercial@fournisseur.tn"
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {tr('Adresse / Dépôt', 'العنوان / المستودع')}
                </label>
                <input
                  type="text"
                  value={supForm.address}
                  onFocus={() => setActiveFieldKbd('address')}
                  onChange={(e) => setSupForm((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Zone Industrielle Ben Arous"
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
                />
              </div>

              {!editingSupplier && (
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-slate-500 block mb-1">
                    {tr('Solde dû initial (TND)', 'الدين الأولي (د.ت)')}
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={supForm.balanceDueTND}
                    onFocus={() => setActiveFieldKbd(null)}
                    onChange={(e) =>
                      setSupForm((p) => ({
                        ...p,
                        balanceDueTND: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono font-bold tabular-nums"
                  />
                </div>
              )}
            </div>

            {activeFieldKbd && (
              <TouchSearchKeyboard
                value={supForm[activeFieldKbd]}
                onChange={(nextVal) =>
                  setSupForm((prev) => ({ ...prev, [activeFieldKbd]: nextVal }))
                }
                locale={locale}
                defaultMode={activeFieldKbd === 'phone' ? 'num' : 'alpha'}
                showPhonePresets={activeFieldKbd === 'phone'}
                compact
                onClose={() => setActiveFieldKbd(null)}
              />
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowSupplierModal(false)}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                {tr('Enregistrer Fournisseur', 'حفظ المزوّد')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: SUPPLIER DOSSIER / STATEMENT & LINKED PRODUCTS               */}
      {/* =================================================================== */}
      {dossierSupplier && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          {(() => {
            const linkedProducts = products.filter((p) => p.supplierId === dossierSupplier.id);
            const linkedProductIds = new Set(linkedProducts.map((p) => p.id));
            const supMovements = stockMovements.filter(
              (m) =>
                (m.type === 'RECEPTION' || m.type === 'RETOUR_FOURNISSEUR') &&
                (linkedProductIds.has(m.productId) ||
                  (m.reason && m.reason.toLowerCase().includes(dossierSupplier.name.toLowerCase())))
            );
            const supAudits = auditLogs.filter(
              (a) =>
                a.details.includes(`[${dossierSupplier.id}]`) ||
                ((a.action === 'SUPPLIER_PAYMENT' ||
                  a.action === 'SUPPLIER_CREATED' ||
                  a.action === 'SUPPLIER_UPDATED') &&
                  a.details.toLowerCase().includes(dossierSupplier.name.toLowerCase()))
            );
            const debt = Number(dossierSupplier.balanceDueTND || 0);

            return (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden ds-modal-shadow">
                <div className="p-5 bg-slate-900 text-white flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Truck className="w-5 h-5 text-sky-300 shrink-0" />
                      <h3 className="font-bold text-lg truncate">{dossierSupplier.name}</h3>
                    </div>
                    <div className="text-xs text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono">
                      <span>MF : {dossierSupplier.matriculeFiscal || 'N/A'}</span>
                      <span>·</span>
                      <span className="font-sans">{dossierSupplier.contactName || '—'}</span>
                      <span>·</span>
                      <span>{dossierSupplier.phone || '—'}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={tr('Fermer', 'غلق')}
                    onClick={() => setDossierSupplierId(null)}
                    className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Dossier Summary Strip */}
                <div className="grid grid-cols-3 gap-3 p-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs tabular-nums">
                  <div>
                    <span className="text-slate-500 block">{tr('Solde Dû (TTC)', 'الدين المتخلد')}</span>
                    <span
                      className={`font-mono text-base font-extrabold ${
                        debt > 0 ? 'text-amber-600' : 'text-green-600'
                      }`}
                    >
                      {formatPrice(debt)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">{tr('Articles rattachés', 'السلع المربوطة')}</span>
                    <span className="font-mono text-base font-extrabold">{linkedProducts.length}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">{tr('Mouvements & Règlements', 'العمليات')}</span>
                    <span className="font-mono text-base font-extrabold">
                      {supMovements.length + supAudits.length}
                    </span>
                  </div>
                </div>

                {/* Dossier Internal Tabs */}
                <div className="px-4 pt-3 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
                  {[
                    {
                      id: 'products',
                      label: tr(`Articles (${linkedProducts.length})`, `السلع (${linkedProducts.length})`),
                      icon: Package,
                    },
                    {
                      id: 'movements',
                      label: tr(`BL & Retours (${supMovements.length})`, `الوصولات والترجيع (${supMovements.length})`),
                      icon: PackageCheck,
                    },
                    {
                      id: 'audit',
                      label: tr(`Règlements & Journal (${supAudits.length})`, `الخلاص والسجل (${supAudits.length})`),
                      icon: History,
                    },
                  ].map((tItem) => {
                    const Icon = tItem.icon;
                    const active = dossierTab === tItem.id;
                    return (
                      <button
                        key={tItem.id}
                        type="button"
                        onClick={() => setDossierTab(tItem.id as typeof dossierTab)}
                        className={`pb-2.5 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 ds-transition ${
                          active
                            ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                            : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{tItem.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Dossier Tab Content */}
                <div className="flex-1 overflow-y-auto p-4">
                  {dossierTab === 'products' &&
                    (linkedProducts.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-8">
                        {tr('Aucun article du catalogue n’est lié à ce fournisseur.', 'لا توجد سلع مربوطة بهذا المزوّد.')}
                      </p>
                    ) : (
                      <table className="w-full text-xs">
                        <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800 font-mono text-[11px]">
                          <tr>
                            <th className="text-start py-2">{tr('Article', 'السلعة')}</th>
                            <th className="text-end py-2">{tr('Stock', 'المخزون')}</th>
                            <th className="text-end py-2">{tr('PA HT / CMP', 'التكلفة HT')}</th>
                            <th className="text-end py-2">{tr('PV TTC', 'سعر البيع TTC')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                          {linkedProducts.map((p) => (
                            <tr key={p.id}>
                              <td className="py-2.5 font-semibold">{p.name}</td>
                              <td className="py-2.5 text-end font-mono">
                                {p.stockQuantity} {p.unit}
                              </td>
                              <td className="py-2.5 text-end font-mono">
                                {(p.cmpCostPrice ?? p.costPrice).toFixed(3)} TND
                              </td>
                              <td className="py-2.5 text-end font-mono font-bold">
                                {p.priceTTC.toFixed(3)} TND
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ))}

                  {dossierTab === 'movements' &&
                    (supMovements.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-8">
                        {tr('Aucun mouvement BL ou retour enregistré.', 'لا توجد حركات استلام أو ترجيع.')}
                      </p>
                    ) : (
                      <table className="w-full text-xs">
                        <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800 font-mono text-[11px]">
                          <tr>
                            <th className="text-start py-2">{tr('Date', 'التاريخ')}</th>
                            <th className="text-start py-2">{tr('Type / Doc', 'النوع')}</th>
                            <th className="text-start py-2">{tr('Article', 'السلعة')}</th>
                            <th className="text-end py-2">{tr('Variation', 'الكمية')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                          {supMovements.map((mv) => (
                            <tr key={mv.id}>
                              <td className="py-2.5 font-mono text-[11px] text-slate-500">
                                {new Date(mv.timestamp).toLocaleDateString('fr-TN')}
                              </td>
                              <td className="py-2.5 font-mono text-[11px]">
                                <span
                                  className={
                                    mv.type === 'RECEPTION'
                                      ? 'text-green-600 font-bold'
                                      : 'text-rose-600 font-bold'
                                  }
                                >
                                  {mv.type}
                                </span>{' '}
                                {mv.sourceDocument ? `· ${mv.sourceDocument}` : ''}
                              </td>
                              <td className="py-2.5 font-semibold">{mv.productName}</td>
                              <td className="py-2.5 text-end font-mono font-bold">
                                {mv.quantityChange > 0 ? `+${mv.quantityChange}` : mv.quantityChange}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ))}

                  {dossierTab === 'audit' &&
                    (supAudits.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-8">
                        {tr('Aucun règlement ni opération journalisée.', 'لا توجد عمليات خلاص مسجلة.')}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {supAudits.map((a) => (
                          <div key={a.id} className="py-2.5 flex items-start justify-between gap-3">
                            <div className="space-y-0.5">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {a.details.replace(/^\[[^\]]+\]\s*/, '')}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono">
                                {a.userName} · {a.action}
                              </div>
                            </div>
                            <span className="text-[11px] font-mono text-slate-400 shrink-0">
                              {new Date(a.timestamp).toLocaleDateString('fr-TN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                </div>

                <div className="p-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = dossierSupplier;
                      setDossierSupplierId(null);
                      handleOpenEditSupplier(target);
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    {tr('Modifier Fiche', 'تعديل البيانات')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSupplierId(dossierSupplier.id);
                      setDossierSupplierId(null);
                      setActiveTab('reception');
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    {tr('Nouvelle Réception BL', 'تسجيل وصل استلام')}
                  </button>
                  {debt > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentSupplierId(dossierSupplier.id);
                        setPaymentAmountInput(debt.toFixed(3));
                        setDossierSupplierId(null);
                        setActiveTab('payments');
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                    >
                      {tr('Régler le solde', 'خلاص الدين')}
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: DELETE SUPPLIER CONFIRMATION                                 */}
      {/* =================================================================== */}
      {deleteTargetSupplier && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md space-y-4 ds-modal-shadow">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-base">
                  {tr('Supprimer ce fournisseur ?', 'حذف هذا المزوّد؟')}
                </h3>
                <p className="text-xs text-slate-500">
                  {tr(
                    `Vous allez supprimer définitivement la fiche de « ${deleteTargetSupplier.name} ». Cette action est bloquée si un solde dû reste à régler.`,
                    `سيتم حذف ملف المزوّد « ${deleteTargetSupplier.name} » نهائياً. لا يمكن الحذف في صورة وجود دين غير خالص.`
                  )}
                </p>
              </div>
            </div>

            {deleteError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300"
              >
                {deleteError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteTargetSupplier(null);
                  setDeleteError(null);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              <button
                type="button"
                disabled={isDeletingSupplier}
                onClick={handleConfirmDeleteSupplier}
                className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                {isDeletingSupplier
                  ? tr('Suppression...', 'جاري الحذف...')
                  : tr('Confirmer la suppression', 'تأكيد الحذف')}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* =================================================================== */}
      {/* MODAL: PRINT PREVIEW BON DE COMMANDE                                */}
      {/* =================================================================== */}
      {printingPo && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden ds-modal-shadow">
            <div className="no-print px-6 py-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Printer className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {tr(
                    `Aperçu Bon de Commande · ${printingPo.orderNumber}`,
                    `معاينة طلب التزود · ${printingPo.orderNumber}`
                  )}
                </span>
              </h3>
              <button
                type="button"
                aria-label={tr('Fermer', 'غلق')}
                onClick={() => setPrintingPo(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <div className="printable-po bg-white text-slate-900 rounded-2xl border border-slate-200 p-6 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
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
                    <div className="text-xs font-mono uppercase text-slate-400">
                      {tr('Bon de Commande Fournisseur', 'طلب تزوّد من المزوّد')}
                    </div>
                    <div className="text-xl font-extrabold font-mono text-emerald-700">
                      {printingPo.orderNumber}
                    </div>
                    <div className="text-xs font-mono text-slate-500">
                      {new Date(printingPo.sentAt || printingPo.createdAt).toLocaleDateString('fr-TN')}
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap justify-between gap-3">
                  <div>
                    <span className="text-slate-400 block uppercase font-mono text-[10px]">
                      {tr('Destinataire (Fournisseur)', 'المزوّد')}
                    </span>
                    <span className="font-bold text-sm text-slate-900">
                      {printingPo.supplierName}
                    </span>
                    {printingPo.supplierMatricule && (
                      <span className="block font-mono text-slate-600 mt-0.5">
                        MF : {printingPo.supplierMatricule}
                      </span>
                    )}
                  </div>
                  {printingPo.notes && (
                    <div className="text-end">
                      <span className="text-slate-400 block uppercase font-mono text-[10px]">
                        {tr('Observations', 'ملاحظات')}
                      </span>
                      <span className="text-slate-700">{printingPo.notes}</span>
                    </div>
                  )}
                </div>

                <table className="w-full text-xs">
                  <thead className="border-b-2 border-slate-200 text-slate-500 uppercase font-mono text-[11px]">
                    <tr>
                      <th className="text-start py-2">{tr('Désignation', 'التعيين')}</th>
                      <th className="text-center py-2">{tr('Unité', 'الوحدة')}</th>
                      <th className="text-end py-2">{tr('Qté', 'الكمية')}</th>
                      <th className="text-end py-2">{tr('PU HT', 'سعر الوحدة HT')}</th>
                      <th className="text-end py-2">{tr('TVA', 'الأداء')}</th>
                      <th className="text-end py-2">{tr('Total TTC', 'المجموع TTC')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 tabular-nums">
                    {printingPo.items.map((it) => (
                      <tr key={it.productId}>
                        <td className="py-2.5 font-semibold text-slate-900">
                          {it.productName}
                          {it.barcode && (
                            <span className="block text-[10px] font-mono text-slate-400">
                              {it.barcode}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-center font-mono">{it.unit}</td>
                        <td className="py-2.5 text-end font-mono font-bold">{it.orderedQty}</td>
                        <td className="py-2.5 text-end font-mono">{it.unitCostHT.toFixed(3)}</td>
                        <td className="py-2.5 text-end font-mono">{it.vatRate}%</td>
                        <td className="py-2.5 text-end font-mono font-bold">
                          {it.totalTTC.toFixed(3)} TND
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="border-t border-slate-200 pt-4 flex flex-wrap justify-between items-end gap-4 tabular-nums">
                  <div className="text-xs text-slate-500">
                    {tr('Cachet & Signature Responsable :', 'ختم وإمضاء المسؤول :')}
                    <div className="h-14 w-48 border border-dashed border-slate-300 rounded-lg mt-1.5" />
                  </div>
                  <div className="space-y-1 text-end font-mono text-xs">
                    <div className="text-slate-600">
                      Total HT : <span className="font-bold">{printingPo.totalHT.toFixed(3)} TND</span>
                    </div>
                    <div className="text-slate-600">
                      TVA Estimée :{' '}
                      <span className="font-bold">
                        {(printingPo.totalTTC - printingPo.totalHT).toFixed(3)} TND
                      </span>
                    </div>
                    <div className="text-base font-extrabold text-emerald-700 pt-1 border-t border-slate-200">
                      Total TTC : {printingPo.totalTTC.toFixed(3)} TND
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="no-print px-6 py-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPrintingPo(null)}
                className="min-h-[42px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                {tr('Fermer', 'غلق')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>{tr('Imprimer le Bon de Commande', 'طباعة طلب التزود')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { usePOS } from '../../context/POSContext';
import {
  Product,
  CartItem,
  AuthorizationActionType,
  DiscountReasonCode,
  Transaction,
} from '../../types/pos';
import {
  Search,
  Barcode,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  Banknote,
  Clock,
  RotateCcw,
  Percent,
  Edit2,
  ShoppingBag,
  X,
  AlertCircle,
  Star,
  Scale,
  UserCheck,
  Undo2,
  ShieldAlert,
  Smartphone,
  Gift,
  ArrowLeftRight,
  FileText,
  Check,
  ChevronDown,
  Ban,
} from 'lucide-react';
import { ThermalReceipt } from '../receipt/ThermalReceipt';
import { TouchNumpad } from '../common/TouchKeyboards';
import { StoreAndRegisterModal } from './StoreAndRegisterModal';

export const CashierView: React.FC = () => {
  const {
    locale,
    t,
    formatPrice,
    currentUser,
    verifyManagerPin,
    hasPermission,
    requestOneTimeAuthorization,
    grantOneTimeAuthorization,
    denyOneTimeAuthorization,
    products,
    categories,
    selectedCategoryId,
    setSelectedCategoryId,
    searchQuery,
    setSearchQuery,
    customers,
    selectedCustomer,
    setSelectedCustomer,
    cart,
    addToCart,
    updateCartItemQty,
    stepCartItemQty,
    updateCartItemPrice,
    updateCartItemDiscount,
    applyGlobalDiscount,
    globalDiscount,
    removeCartItem,
    clearCart,
    stockRuleAlert,
    dismissStockRuleAlert,
    cashierMaxDiscountPercent,
    discountLimits,
    discountReasonCodes,
    validateDiscountForOperator,
    currentRegisterCash,
    checkPermission,
    evaluateProductSelection,
    convertDiscountAmountToPercent,
    quickCreateProductAndAddToCart,
    getCatalogCardViewModel,
    getFilteredCatalogProducts,
    getCatalogCategoryCounts,
    previewCashPayment,
    submitSalePayment,
    validateTicketForAction,
    undoBanner,
    triggerUndo,
    dismissUndo,
    subtotalHT,
    totalVAT,
    totalDiscount,
    stampDuty,
    totalTTC,
    heldCarts,
    holdCurrentCart,
    recallHeldCart,
    deleteHeldCart,
    cancelCurrentSale,
    cancelTransaction,
    correctTransaction,
    lastTransaction,
    simulateBarcodeScan,
    currentShift,
    openShift,
    cashMovements,
    recordCashMovement,
    transactions,
    processRefund,
    storeConfig,
    activeTerminal,
  } = usePOS();

  const isAdminOperator = currentUser?.role === 'admin' || !hasPermission('sale.create');

  // Filter mode: category, favorites, or weighted
  const [catalogFilterMode, setCatalogFilterMode] = useState<'category' | 'favorites' | 'weighted'>(
    'category'
  );

  // Modals state
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showHeldCartsModal, setShowHeldCartsModal] = useState(false);
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [discountScope, setDiscountScope] = useState<'line' | 'cart'>('line');
  const [discountType, setDiscountType] = useState<'percent' | 'amount'>('percent');
  const [customDiscountInput, setCustomDiscountInput] = useState<string>('5');
  const [discountReasonCode, setDiscountReasonCode] =
    useState<DiscountReasonCode>('CLIENT_FIDELE');
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [showQtyNumpadModal, setShowQtyNumpadModal] = useState(false);
  const [qtyNumpadInput, setQtyNumpadInput] = useState<string>('1');
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showPriceOverrideModal, setShowPriceOverrideModal] = useState(false);
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [showCashMovementModal, setShowCashMovementModal] = useState(false);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [showShiftOpenModal, setShowShiftOpenModal] = useState(false);
  const [showWeightModal, setShowWeightModal] = useState(false);
  const [showQuickCreateModal, setShowQuickCreateModal] = useState(false);
  const [showOwnSalesModal, setShowOwnSalesModal] = useState(false);
  const [ownSalesError, setOwnSalesError] = useState<string | null>(null);

  // Manager PIN / 5.1 One-Time Authorization Modal state
  const [managerAuthModal, setManagerAuthModal] = useState<{
    open: boolean;
    reason: string;
    authPayload?: { action: AuthorizationActionType; params: Record<string, unknown> };
    pendingAuthId?: string;
    onApproved: (
      approvedPin?: string,
      authResult?: { authorizationId?: string; authorizedBy?: string; authorizedByName?: string }
    ) => void;
  }>({ open: false, reason: '', onApproved: () => {} });
  const [managerPinInput, setManagerPinInput] = useState('');
  const [managerPinError, setManagerPinError] = useState(false);
  const [managerAuthErrorMsg, setManagerAuthErrorMsg] = useState<string | null>(null);
  const [isSubmittingManagerAuth, setIsSubmittingManagerAuth] = useState(false);

  // Active target item for line edits or weighted addition
  const [selectedCartItem, setSelectedCartItem] = useState<CartItem | null>(null);
  const [pendingWeightedProduct, setPendingWeightedProduct] = useState<Product | null>(null);
  const [weightInputKg, setWeightInputKg] = useState<string>('0.750');

  // Payment State
  const [amountTenderedInput, setAmountTenderedInput] = useState<string>('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState<boolean>(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [saleCancelBanner, setSaleCancelBanner] = useState<string | null>(null);

  // Unknown Barcode Alert
  const [unknownBarcodeCode, setUnknownBarcodeCode] = useState<string | null>(null);

  // Quick Create Product Form
  const [quickProdName, setQuickProdName] = useState('');
  const [quickProdPrice, setQuickProdPrice] = useState('');
  const [quickProdVat, setQuickProdVat] = useState(19);
  const [quickProdUnit, setQuickProdUnit] = useState<Product['unit']>('piece');

  // Custom Price input
  const [customPriceInput, setCustomPriceInput] = useState<string>('');

  // Cash Movement Form
  const [cashMoveType, setCashMoveType] = useState<'in' | 'out'>('out');
  const [cashMoveAmount, setCashMoveAmount] = useState<string>('');
  const [cashMoveReason, setCashMoveReason] = useState<string>('Achat fournitures / Transport matériel');
  const [cashMoveError, setCashMoveError] = useState<string | null>(null);

  // Refund, Ticket Cancellation & Modification (RG-03) State
  const [refundModalMode, setRefundModalMode] = useState<'refund' | 'cancel' | 'correct'>('refund');
  const [refundSearchQuery, setRefundSearchQuery] = useState<string>('');
  const [refundTxId, setRefundTxId] = useState<string>(transactions[0]?.id || '');
  const [refundMode, setRefundMode] = useState<'same' | 'credit_note' | 'voucher'>('same');
  const [refundReason, setRefundReason] = useState('Retour client dans le délai légal (14j)');
  const [cancelReason, setCancelReason] = useState('Erreur de saisie / Client renonce à l’achat');
  const [refundRestock, setRefundRestock] = useState(true);
  const [refundActionError, setRefundActionError] = useState<string | null>(null);

  const isOwnActiveSessionSale = (tx: Transaction) =>
    currentUser?.role === 'caissier' &&
    currentShift?.status === 'open' &&
    tx.cashierId === currentUser.id &&
    (tx.sessionId
      ? tx.sessionId === currentShift.id
      : tx.timestamp >= currentShift.openedAt);
  const refundTransactions =
    currentUser?.role === 'caissier'
      ? transactions.filter(isOwnActiveSessionSale)
      : transactions;
  const selectedRefundTransaction = transactions.find((tx) => tx.id === refundTxId);
  const canManageSelectedSaleWithoutAdmin =
    selectedRefundTransaction !== undefined &&
    isOwnActiveSessionSale(selectedRefundTransaction);

  const openOwnSaleAction = (transactionId: string, mode: 'cancel' | 'correct') => {
    const transaction = transactions.find((tx) => tx.id === transactionId);
    if (!transaction || !isOwnActiveSessionSale(transaction)) return;
    setRefundTxId(transactionId);
    setRefundModalMode(mode);
    setCancelReason(
      mode === 'correct'
        ? 'Correction demandée par le client'
        : 'Erreur de saisie / Client renonce à l’achat'
    );
    setRefundActionError(null);
    setShowOwnSalesModal(false);
    setShowRefundModal(true);
  };

  useEffect(() => {
    if (!currentShift && currentUser?.role !== 'admin') {
      setShowShiftOpenModal(true);
    }
  }, [currentShift, currentUser]);

  useEffect(() => {
    const win = window as Window & { __openRegisterModalPending?: boolean };
    if (win.__openRegisterModalPending) {
      win.__openRegisterModalPending = false;
      setShowShiftOpenModal(true);
    }
    const onOpenRegisterModal = () => {
      win.__openRegisterModalPending = false;
      setShowShiftOpenModal(true);
    };
    window.addEventListener('open-register-modal', onOpenRegisterModal);
    return () => {
      window.removeEventListener('open-register-modal', onOpenRegisterModal);
    };
  }, []);

  // Product localized name helper
  const getProductName = (p: { name: string; nameAr?: string; nameEn?: string }) => {
    if (locale === 'ar' && p.nameAr) return p.nameAr;
    if (locale === 'en' && p.nameEn) return p.nameEn;
    return p.name;
  };

  const getCategoryName = (c: { name: string; nameAr?: string; nameEn?: string }) => {
    if (locale === 'ar' && c.nameAr) return c.nameAr;
    if (locale === 'en' && c.nameEn) return c.nameEn;
    return c.name;
  };

  // Catalog products filtered by Layer 2 selector
  const filteredProducts = getFilteredCatalogProducts({
    searchQuery,
    filterMode: catalogFilterMode,
    selectedCategoryId,
  });
  const categoryCounts = getCatalogCategoryCounts();

  // Filter customers for dropdown & modal search
  const filteredCustomers = customers.filter((c) => {
    const q = customerSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      (c.email && c.email.toLowerCase().includes(q))
    );
  });

  // Handle clicking a product card (délègue la décision complète à la Couche 2)
  const handleProductCardTap = (product: Product) => {
    if (isAdminOperator) {
      void addToCart(product, 1);
      return;
    }
    const decision = evaluateProductSelection(product);
    if (decision.action === 'PROMPT_MEASUREMENT') {
      setPendingWeightedProduct(product);
      setWeightInputKg(decision.defaultMeasurementInput);
      setShowWeightModal(true);
    } else {
      addToCart(product, decision.defaultQuantity);
    }
  };

  // Confirm weighted item
  const handleConfirmWeight = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingWeightedProduct) return;
    const qty = parseFloat(weightInputKg);
    if (qty > 0) {
      addToCart(pendingWeightedProduct, qty);
    }
    setShowWeightModal(false);
    setPendingWeightedProduct(null);
  };

  // Handle Quick Create Product for Unknown Barcode (tarification HT/TVA déléguée à la Couche 2)
  const handleQuickCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unknownBarcodeCode || !quickProdName.trim()) return;
    quickCreateProductAndAddToCart({
      barcode: unknownBarcodeCode,
      name: quickProdName,
      priceTTC: parseFloat(quickProdPrice) || 1.0,
      vatRate: quickProdVat,
      unit: quickProdUnit,
    });
    setShowQuickCreateModal(false);
    setUnknownBarcodeCode(null);
    setQuickProdName('');
    setQuickProdUnit('piece');
  };

  // Request Manager Approval Helper (Section 5.1 One-Time Authorization Protocol + Couche 2)
  const executeWithManagerCheck = (
    actionType: 'discount' | 'price_override' | 'refund' | 'void_cart' | 'cash_out',
    discountPct: number,
    reasonDesc: string,
    callback: (
      managerApproved: boolean,
      approvedPin?: string,
      authResult?: { authorizationId?: string; authorizedBy?: string; authorizedByName?: string }
    ) => void,
    authPayload?: { action: AuthorizationActionType; params: Record<string, unknown> }
  ) => {
    const perm = checkPermission(actionType, discountPct);
    if (perm.authorizedWithoutPin) {
      callback(false);
      return;
    }
    setManagerPinInput('');
    setManagerPinError(false);
    setManagerAuthErrorMsg(null);
    setIsSubmittingManagerAuth(false);
    setManagerAuthModal({
      open: true,
      reason: reasonDesc,
      authPayload,
      pendingAuthId: undefined,
      onApproved: (approvedPin, authResult) => callback(true, approvedPin, authResult),
    });

    if (authPayload) {
      void requestOneTimeAuthorization(authPayload).then((res) => {
        if (res.ok && res.authorization) {
          setManagerAuthModal((prev) =>
            prev.open ? { ...prev, pendingAuthId: res.authorization!.id } : prev
          );
        } else if (!res.ok) {
          setManagerAuthErrorMsg(
            res.error || 'Impossible de créer la demande d’autorisation.'
          );
        }
      });
    }
  };

  const handleManagerAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingManagerAuth) return;
    const enteredPin = managerPinInput;

    if (managerAuthModal.authPayload) {
      setIsSubmittingManagerAuth(true);
      setManagerPinError(false);
      setManagerAuthErrorMsg(null);
      try {
        let authId = managerAuthModal.pendingAuthId;
        if (!authId) {
          const reqRes = await requestOneTimeAuthorization(managerAuthModal.authPayload);
          if (!reqRes.ok || !reqRes.authorization) {
            setManagerPinError(true);
            setManagerAuthErrorMsg(reqRes.error || 'Demande d’autorisation refusée.');
            return;
          }
          authId = reqRes.authorization.id;
        }
        const grantRes = await grantOneTimeAuthorization(authId, enteredPin);
        if (!grantRes.ok || !grantRes.authorization) {
          setManagerPinError(true);
          const attemptsNote =
            typeof grantRes.remainingAttempts === 'number'
              ? ` (${grantRes.remainingAttempts} essai(s) restant(s))`
              : grantRes.retryAfterSeconds
              ? ` (Verrouillé ${grantRes.retryAfterSeconds}s)`
              : '';
          setManagerAuthErrorMsg(
            `${grantRes.error || 'Code PIN Administrateur refusé.'}${attemptsNote}`
          );
          setManagerPinInput('');
          return;
        }
        const cb = managerAuthModal.onApproved;
        const authResult = {
          authorizationId: grantRes.authorization.id,
          authorizedBy: grantRes.authorization.authorizedBy || undefined,
          authorizedByName: grantRes.authorization.authorizedByName || undefined,
        };
        setManagerAuthModal({ open: false, reason: '', onApproved: () => {} });
        cb(enteredPin, authResult);
      } finally {
        setIsSubmittingManagerAuth(false);
      }
      return;
    }

    if (verifyManagerPin(enteredPin, managerAuthModal.reason)) {
      const cb = managerAuthModal.onApproved;
      setManagerAuthModal({ open: false, reason: '', onApproved: () => {} });
      cb(enteredPin);
    } else {
      setManagerPinError(true);
      setManagerAuthErrorMsg('Code PIN Administrateur invalide ou compte non autorisé.');
      setManagerPinInput('');
    }
  };

  // Open Payment Modal
  const handleOpenPayment = () => {
    if (cart.length === 0 || isAdminOperator) return;
    setAmountTenderedInput(totalTTC.toFixed(3));
    setPaymentError(null);
    setIsSubmittingPayment(false);
    setShowPaymentModal(true);
  };

  // Numpad key tap for Cash Tendered
  const handleNumpadTap = (val: string) => {
    if (val === 'C') {
      setAmountTenderedInput('');
    } else if (val === 'BACK') {
      setAmountTenderedInput((prev) => prev.slice(0, -1));
    } else if (val === '.') {
      if (!amountTenderedInput.includes('.')) {
        setAmountTenderedInput((prev) => (prev === '' ? '0.' : prev + '.'));
      }
    } else {
      setAmountTenderedInput((prev) => (prev === '0' ? val : prev + val));
    }
  };

  const amountTenderedNum = parseFloat(amountTenderedInput) || 0;
  const cashPreview = previewCashPayment(totalTTC, amountTenderedNum);

  // Submit Payment (validation & exécution intégralement déléguées à la Couche 2)
  const handleFinalizePayment = async () => {
    if (isSubmittingPayment) return;
    setPaymentError(null);
    setIsSubmittingPayment(true);

    try {
      const result = await submitSalePayment({
        paymentMethod: 'cash',
        totalTTC,
        amountTendered: amountTenderedNum,
        splitParts: [],
      });
      if (!result.ok) {
        setPaymentError(result.error || t('saleFailedRollback'));
        return;
      }
      setShowPaymentModal(false);
      setShowReceiptModal(true);
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  // Cancel Current Sale when payment fails or customer cancels checkout
  const handleCancelCurrentSale = (reason?: string) => {
    cancelCurrentSale(reason || 'Vente annulée par opérateur depuis le règlement');
    setShowPaymentModal(false);
    setPaymentError(null);
    setSaleCancelBanner(t('saleCancelledNotice'));
  };

  // Shift Opening submit
  const [openingFloatInput, setOpeningFloatInput] = useState('');
  const handleOpenShiftSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const floatVal = parseFloat(openingFloatInput) || 0;
    openShift(floatVal);
    setOpeningFloatInput('');
    setShowShiftOpenModal(false);
  };

  const [isCatalogLoading, setIsCatalogLoading] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowPaymentModal(false);
        setShowHeldCartsModal(false);
        setShowDiscountModal(false);
        setShowCashMovementModal(false);
        setShowRefundModal(false);
        setShowReceiptModal(false);
        setPendingWeightedProduct(null);
        setSelectedCartItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const triggerBriefSkeleton = (callback: () => void) => {
    callback();
  };

  return (
    <div className="flex flex-col lg:flex-row h-full w-full overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* ===================================================================== */}
      {/* ZONE 2 (RIGHT): CART & FIXED BOTTOM PAY BAR                           */}
      {/* ===================================================================== */}
      <section
        aria-label={t('cartTitle')}
        className="w-full lg:w-[440px] xl:w-[480px] lg:order-2 flex flex-col h-full bg-white dark:bg-slate-900 border-s border-slate-200 dark:border-slate-800 shrink-0 ds-card-shadow z-10"
      >
        {/* Top Cart Header + Customer Loyalty Selector */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-bold text-sm tracking-tight text-slate-900 dark:text-slate-100 leading-tight whitespace-nowrap">
                {t('cartTitle')}
              </h2>
              <p className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                {cart.length} {cart.length > 1 ? t('activeLines') : t('activeLine')}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="open-register-modal-btn"
                onClick={() => setShowShiftOpenModal(true)}
                title={
                  isAdminOperator
                    ? 'Un Administrateur ne possède pas de session de caisse'
                    : locale === 'ar'
                    ? `صندوق ${currentUser?.name || ''} (C0${currentUser?.posNumber || storeConfig.posNumber || 1})`
                    : `Caisse de ${currentUser?.name || 'Opérateur'} (C0${currentUser?.posNumber || storeConfig.posNumber || 1})`
                }
                className={`min-h-[48px] px-2.5 py-2 rounded-xl text-xs font-mono font-semibold flex items-center gap-1.5 ds-transition whitespace-nowrap tabular-nums border ${
                  isAdminOperator
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                    : 'bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                  C0{currentUser?.posNumber || storeConfig.posNumber || 1}
                </span>
                <span>
                  {currentShift
                    ? `${currentRegisterCash.toFixed(3)} TND`
                    : isAdminOperator
                    ? locale === 'ar'
                      ? 'المدير · بدون صندوق'
                      : 'Admin (sans caisse)'
                    : locale === 'ar'
                    ? 'مغلقة'
                    : 'Fermée'}
                </span>
              </button>

              {!isAdminOperator && (
                <button
                  type="button"
                  data-testid="own-sales-btn"
                  onClick={() => {
                    setOwnSalesError(null);
                    setShowOwnSalesModal(true);
                  }}
                  title="Consulter mes ventes de la session active & réimprimer mon dernier ticket"
                  className="min-h-[48px] px-2.5 py-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 ds-transition whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{locale === 'ar' ? 'مبيعاتي' : 'Mes ventes'}</span>
                </button>
              )}

              {heldCarts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHeldCartsModal(true)}
                  className="min-h-[48px] px-3 py-2 bg-emerald-50 dark:bg-emerald-950/70 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-semibold flex items-center gap-1.5 ds-transition whitespace-nowrap"
                >
                  <Clock className="w-4 h-4" />
                  <span>{t('recallCart')} ({heldCarts.length})</span>
                </button>
              )}

              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    executeWithManagerCheck(
                      'void_cart',
                      0,
                      `Annulation intégrale du panier actif (${cart.length} ligne(s) · ${totalTTC.toFixed(3)} TND)`,
                      () => clearCart()
                    )
                  }
                  aria-label={t('clearCart')}
                  className="min-h-[48px] px-3 py-2 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-xl text-xs font-semibold flex items-center gap-1.5 ds-transition whitespace-nowrap focus:outline-none"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t('clearCart')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Customer & Loyalty Searchable Dropdown Menu (≥ 48px touch target) */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={showCustomerDropdown}
              aria-haspopup="listbox"
              onClick={() => setShowCustomerDropdown((prev) => !prev)}
              className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border ${
                showCustomerDropdown
                  ? 'border-blue-900 dark:border-blue-500 ring-2 ring-blue-900/15 bg-white dark:bg-slate-900'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-emerald-600/50'
              } flex items-center justify-between text-xs ds-transition`}
            >
              <div className="flex items-center gap-2.5 truncate">
                <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                {selectedCustomer ? (
                  <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                    {selectedCustomer.name}
                  </span>
                ) : (
                  <span className="text-slate-600 dark:text-slate-400 font-medium">
                    {t('customerSelect')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedCustomer ? (
                  <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {selectedCustomer.creditBalance > 0
                      ? `${locale === 'ar' ? 'كريدي:' : 'Crédit:'} ${selectedCustomer.creditBalance.toFixed(3)} DT`
                      : `${locale === 'ar' ? 'سقف:' : 'Plafond:'} ${selectedCustomer.creditLimit.toFixed(0)} DT`}
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">{t('walkInCustomer')}</span>
                )}
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 ds-transition ${
                    showCustomerDropdown ? 'rotate-180 text-blue-900 dark:text-blue-400' : ''
                  }`}
                />
              </div>
            </button>

            {showCustomerDropdown && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setShowCustomerDropdown(false)}
                />
                <div
                  role="listbox"
                  aria-label={t('customerSelect')}
                  className="absolute top-full inset-x-0 mt-1.5 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 ds-modal-shadow space-y-2.5"
                >
                  {/* Search bar inside dropdown */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={customerSearchQuery}
                      onChange={(e) => setCustomerSearchQuery(e.target.value)}
                      placeholder={
                        locale === 'ar'
                          ? 'لوّج على حريف (الاسم، النومرو +216...)'
                          : 'Rechercher un client (nom, tél +216...)'
                      }
                      className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl ps-9 pe-8 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-900 dark:focus:border-blue-500"
                    />
                    {customerSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setCustomerSearchQuery('')}
                        aria-label={locale === 'ar' ? 'فسّخ البحث' : 'Effacer la recherche'}
                        className="absolute end-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Walk-in customer option & Filtered Customer List */}
                  <div className="max-h-48 overflow-y-auto space-y-1.5 pe-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCustomer(null);
                        setShowCustomerDropdown(false);
                        setCustomerSearchQuery('');
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl border text-start text-xs font-semibold flex items-center justify-between ds-transition ${
                        !selectedCustomer
                          ? 'border-blue-900/40 dark:border-blue-500/40 bg-blue-950/5 dark:bg-blue-950/30 text-blue-900 dark:text-blue-300'
                          : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span>
                        {t('walkInCustomer')}{' '}
                        <span className="font-normal text-slate-400">
                          ({locale === 'ar' ? 'حريف عابر' : 'Vente anonyme'})
                        </span>
                      </span>
                      {!selectedCustomer && <Check className="w-4 h-4 shrink-0" />}
                    </button>

                    {filteredCustomers.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400">
                        {locale === 'ar'
                          ? 'ما فمّاش حريف يطابق البحث متاعك'
                          : 'Aucun client ne correspond à votre recherche'}
                      </div>
                    ) : (
                      filteredCustomers.map((c) => {
                        const isSelected = selectedCustomer?.id === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedCustomer(c);
                              setShowCustomerDropdown(false);
                              setCustomerSearchQuery('');
                            }}
                            className={`w-full px-3 py-2.5 rounded-xl border flex items-center justify-between text-start ds-transition ${
                              isSelected
                                ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/30'
                                : 'border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/60 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <div className="min-w-0 pe-2">
                              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
                                {c.name}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                {c.phone}
                              </div>
                            </div>
                            <div className="text-end font-mono text-[11px] shrink-0 tabular-nums">
                              <div className="font-bold text-amber-600 dark:text-amber-400">
                                {locale === 'ar' ? 'كريدي:' : 'Crédit:'} {c.creditBalance.toFixed(3)} DT
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {locale === 'ar' ? 'سقف:' : 'Plafond:'} {c.creditLimit.toFixed(0)} DT
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Scrollable Cart Lines Area */}
        <div className="flex-1 p-4 overflow-y-auto space-y-3 divide-y divide-slate-100 dark:divide-slate-800/80">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 p-6 text-center">
              <div className="w-16 h-16 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 flex items-center justify-center mb-4">
                <ShoppingBag className="w-7 h-7 stroke-[1.5] text-slate-400 dark:text-slate-500" />
              </div>
              <p className="text-base font-bold text-slate-800 dark:text-slate-200 tracking-tight">
                {t('emptyCartTitle')}
              </p>
              <button
                type="button"
                onClick={() => simulateBarcodeScan('619123456001')}
                className="mt-4 min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2 ds-transition active:scale-[0.98]"
              >
                <Barcode className="w-4 h-4" />
                <span>{t('scanDemoBtn')}</span>
              </button>
            </div>
          ) : (
            cart.map((item) => {
              const hasDiscount = item.appliedPriceTTC < item.unitPriceTTC;
              const lineTotal = item.appliedPriceTTC * item.quantity;
              return (
                <div
                  key={item.id}
                  className="pt-3 first:pt-0 flex flex-col gap-2.5 ds-transition"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-[15px] text-slate-900 dark:text-slate-100 block truncate leading-snug">
                        {locale === 'ar' && item.productNameAr
                          ? item.productNameAr
                          : item.productName}
                      </span>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums font-mono">
                        <span>
                          {item.appliedPriceTTC.toFixed(3)} /{' '}
                          {item.unit === 'kg'
                            ? 'kg'
                            : item.unit === 'meter'
                            ? 'm'
                            : item.unit === 'liter'
                            ? 'L'
                            : 'u'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>TVA {item.vatRate}%</span>
                        {hasDiscount && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              {t('discountBtn')} -{item.discountPercent}%
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="text-end shrink-0">
                      <span className="text-[17px] font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums block tracking-tight">
                        {lineTotal.toFixed(3)}{' '}
                        <span className="text-xs font-medium text-slate-500">TND</span>
                      </span>
                      {hasDiscount && (
                        <span className="text-xs text-slate-400 line-through font-mono tabular-nums">
                          {(item.unitPriceTTC * item.quantity).toFixed(3)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Tactile Controls Row (Zones ≥ 48px, espacement ≥ 8px) */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-950 rounded-xl p-1 border border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        aria-label={`Diminuer quantité ${item.productName}`}
                        onClick={() => stepCartItemQty(item.id, 'decrement')}
                        className="min-w-[44px] min-h-[44px] rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center active:scale-95 ds-transition border border-slate-200/70 dark:border-slate-700"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        title="Saisir la quantité au pavé numérique"
                        onClick={() => {
                          setSelectedCartItem(item);
                          setQtyNumpadInput(
                            item.unit === 'kg'
                              ? item.quantity.toFixed(3)
                              : item.unit === 'meter' || item.unit === 'liter'
                              ? item.quantity.toFixed(2)
                              : String(item.quantity)
                          );
                          setShowQtyNumpadModal(true);
                        }}
                        className="min-w-[56px] min-h-[44px] rounded-lg hover:bg-white dark:hover:bg-slate-800 text-center text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 px-2 ds-transition"
                      >
                        {item.unit === 'kg'
                          ? `${item.quantity.toFixed(3)}kg`
                          : item.unit === 'meter'
                          ? `${item.quantity.toFixed(2)}m`
                          : item.unit === 'liter'
                          ? `${item.quantity.toFixed(2)}L`
                          : item.quantity}
                      </button>
                      <button
                        type="button"
                        aria-label={`Augmenter quantité ${item.productName}`}
                        onClick={() => stepCartItemQty(item.id, 'increment')}
                        className="min-w-[44px] min-h-[44px] rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center active:scale-95 ds-transition border border-slate-200/70 dark:border-slate-700"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCartItem(item);
                          setDiscountScope('line');
                          setDiscountType('percent');
                          setCustomDiscountInput(String(item.discountPercent || 5));
                          setShowDiscountModal(true);
                        }}
                        className="min-h-[48px] px-3 py-2 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 ds-transition"
                      >
                        <Percent className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>{t('discountBtn')}</span>
                      </button>



                      <button
                        type="button"
                        aria-label={`Supprimer ${item.productName}`}
                        onClick={() => removeCartItem(item.id)}
                        className="min-w-[48px] min-h-[48px] flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl ds-transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Non-blocking Pre/Post Sale Stock Rule Alert Banner */}
        {stockRuleAlert && (
          <div
            role="alert"
            className={`mx-4 mb-2 px-4 py-3 rounded-xl border flex items-start justify-between gap-3 text-xs font-semibold ${
              stockRuleAlert.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200'
                : 'bg-amber-50 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-snug">{stockRuleAlert.message}</span>
            </div>
            <button
              type="button"
              aria-label="Fermer alerte stock"
              onClick={dismissStockRuleAlert}
              className="min-w-[32px] min-h-[32px] flex items-center justify-center opacity-75 hover:opacity-100 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Non-blocking Sale Cancellation Confirmation Banner */}
        {saleCancelBanner && (
          <div
            role="status"
            className="mx-4 mb-2 px-4 py-3 bg-amber-50 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 rounded-xl flex items-center justify-between gap-3 text-xs font-semibold"
          >
            <span className="truncate">{saleCancelBanner}</span>
            <button
              type="button"
              aria-label="Fermer confirmation annulation"
              onClick={() => setSaleCancelBanner(null)}
              className="min-w-[32px] min-h-[32px] flex items-center justify-center text-amber-700 dark:text-amber-300 hover:text-amber-950"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Non-blocking Undo Toast Bar */}
        {undoBanner && (
          <div className="mx-4 mb-2 px-4 py-3 bg-slate-900 dark:bg-slate-800 text-white rounded-xl flex items-center justify-between gap-3 text-xs ds-modal-shadow">
            <span className="truncate font-medium">{undoBanner.message}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={triggerUndo}
                className="min-h-[36px] px-3 py-1.5 bg-white text-slate-900 font-semibold rounded-lg flex items-center gap-1.5 ds-transition hover:bg-slate-100"
              >
                <Undo2 className="w-3.5 h-3.5" /> {t('undoAction')}
              </button>
              <button
                type="button"
                aria-label="Fermer notification"
                onClick={dismissUndo}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Fixed Bottom Totals & Dominant PAY CTA (≥ 60px) */}
        <div className="p-4 bg-slate-50/80 dark:bg-slate-950/80 border-t border-slate-200 dark:border-slate-800 space-y-3.5 shrink-0">
          {/* Secondary Actions Strip (Zones tactiles ≥ 48px, espacement 8px) */}
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => holdCurrentCart()}
              disabled={cart.length === 0}
              className="min-h-[48px] px-2.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-800 ds-transition"
            >
              <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{t('holdCart')}</span>
            </button>

            <button
              type="button"
              disabled={cart.length === 0 || isAdminOperator}
              onClick={() => {
                setSelectedCartItem(cart[0] || null);
                setDiscountScope('cart');
                setDiscountType('percent');
                setCustomDiscountInput('5');
                setDiscountError(null);
                setShowDiscountModal(true);
              }}
              className="min-h-[48px] px-2.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-800 ds-transition"
            >
              <Percent className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{t('discountBtn')} %</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCashMovementModal(true)}
              className="min-h-[48px] px-2.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-800 ds-transition"
            >
              <ArrowLeftRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{t('cashMovements')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRefundActionError(null);
                const firstEligible = refundTransactions.find((tx) => tx.status === 'completed');
                setRefundTxId(firstEligible?.id || '');
                setShowRefundModal(true);
              }}
              className="min-h-[48px] px-2.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-800 ds-transition"
            >
              <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{t('returnsExchanges')}</span>
            </button>
          </div>

          {/* Compact Fiscal Totals (Chiffres tabulaires stricts) */}
          <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums font-mono">
            <div className="flex justify-between">
              <span className="font-sans">{t('subtotalHT')}</span>
              <span>{formatPrice(subtotalHT)}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans">{t('totalVAT')} (7% / 13% / 19%)</span>
              <span>{formatPrice(totalVAT)}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans">{t('stampDuty')}</span>
              <span>{formatPrice(stampDuty)}</span>
            </div>
            {totalDiscount > 0 && (
              <div className="flex justify-between items-center text-emerald-600 dark:text-emerald-400 font-semibold">
                <span className="font-sans flex items-center gap-1.5">
                  <span>{t('totalDiscount')}</span>
                  {globalDiscount?.reasonCode && (
                    <span className="text-[10px] font-mono bg-emerald-500/10 px-1.5 py-0.5 rounded">
                      {globalDiscount.reasonCode}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-1.5">
                  <span>-{formatPrice(totalDiscount)}</span>
                  {globalDiscount && (
                    <button
                      type="button"
                      title="Retirer remise panier"
                      onClick={() => applyGlobalDiscount(undefined)}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Dominant Primary PAY Button (≥ 60px height, Bleu Marine Impérial #1B3B82) */}
          <button
            type="button"
            data-testid="primary-pay-button"
            onClick={handleOpenPayment}
            disabled={cart.length === 0 || isAdminOperator}
            className="w-full min-h-[62px] px-6 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-lg rounded-2xl flex items-center justify-between ds-transition ds-card-shadow active:scale-[0.99]"
          >
            <span className="flex items-center gap-3 tracking-tight">
              <CreditCard className="w-6 h-6" />
              <span>
                {isAdminOperator
                  ? locale === 'ar'
                    ? 'البيع محظور للمدير'
                    : 'Vente interdite (Admin)'
                  : t('payButton')}
              </span>
            </span>
            <span className="text-3xl font-extrabold font-mono tabular-nums tracking-tight">
              {formatPrice(totalTTC)}
            </span>
          </button>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* ZONE 1 (LEFT): SEARCH, CATEGORIES & PRODUCT CATALOG GRID              */}
      {/* ===================================================================== */}
      <section
        aria-label="Catalogue Produits"
        className="flex-1 lg:order-1 flex flex-col h-full bg-slate-50 dark:bg-slate-950 min-w-0"
      >
        {/* Top Search & Always-On Barcode Bar */}
        <div className="relative p-4 ps-[132px] bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {isAdminOperator && (
            <div
              data-testid="admin-sales-blocked-banner"
              className="w-full p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200 text-xs font-bold flex items-center gap-2.5"
            >
              <Ban className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                {locale === 'ar'
                  ? 'وضع المدير (الصلاحيات 5): البيع وفتح حصة الصندوق مخصص للقباضين فقط.'
                  : 'Mode Administrateur (Section 5 RBAC) : ventes et ouverture de caisse désactivées — rôle réservé aux Caissiers.'}
              </span>
            </div>
          )}

          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              type="text"
              aria-label={t('searchPlaceholder')}
              placeholder={t('searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[48px] ps-11 pe-9 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-[15px] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 ds-transition"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Effacer recherche"
                onClick={() => setSearchQuery('')}
                className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Unknown Barcode Alert with Quick Product Creation */}
          {unknownBarcodeCode && (
            <div className="w-full p-3 bg-amber-50 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 rounded-xl flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  {t('unknownBarcode')} : <strong className="font-mono">{unknownBarcodeCode}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickCreateModal(true)}
                  className="min-h-[40px] px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> {t('quickCreateProduct')}
                </button>
                <button
                  type="button"
                  onClick={() => setUnknownBarcodeCode(null)}
                  className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>



        {/* Tactile Product Grid (Grille 8px, rayons 16px, élévation unique) */}
        <div className="flex-1 p-4 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4 content-start">
          {isCatalogLoading ? (
            Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 min-h-[168px] flex flex-col justify-between animate-pulse"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="w-14 h-14 rounded-xl bg-slate-200 dark:bg-slate-800" />
                  <div className="space-y-1.5">
                    <div className="w-20 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="w-16 h-3 rounded bg-slate-100 dark:bg-slate-800/60 ms-auto" />
                  </div>
                </div>
                <div className="space-y-1.5 my-2">
                  <div className="w-3/4 h-4 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="w-1/2 h-3 rounded bg-slate-100 dark:bg-slate-800/60" />
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="w-24 h-5 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="w-9 h-9 rounded-xl bg-slate-200 dark:bg-slate-800" />
                </div>
              </div>
            ))
          ) : filteredProducts.length === 0 ? (
            <div className="col-span-full py-16 flex flex-col items-center justify-center text-center">
              <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center mb-3 text-slate-400">
                <Search className="w-6 h-6" />
              </div>
              <p className="text-base font-bold text-slate-800 dark:text-slate-200">
                {t('noProductsFound')}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCatalogFilterMode('category');
                  setSelectedCategoryId('cat_all');
                }}
                className="mt-4 min-h-[48px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold ds-transition"
              >
                {t('showAllProducts')}
              </button>
            </div>
          ) : (
            filteredProducts.map((product) => {
              const {
                isUntracked,
                isLowStock,
                isCriticalStock,
                isOutOfStock,
                hasExpiredLot,
                isBlockedCard,
              } = getCatalogCardViewModel(product);

              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={isAdminOperator}
                  aria-disabled={isBlockedCard || isAdminOperator}
                  onClick={() => handleProductCardTap(product)}
                  className={`group text-start flex flex-col justify-between p-4 rounded-2xl border ds-transition select-none min-h-[168px] ${
                    isBlockedCard || isAdminOperator
                      ? 'opacity-65 bg-slate-100 dark:bg-slate-900/40 border-rose-200 dark:border-rose-900/60 hover:border-rose-400 disabled:cursor-not-allowed'
                      : 'bg-white dark:bg-slate-900 hover:border-emerald-600/60 dark:hover:border-emerald-500/60 border-slate-200 dark:border-slate-800 ds-card-shadow active:scale-[0.98]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 w-full mb-2">
                    <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-950 shrink-0 border border-slate-200/80 dark:border-slate-800">
                      <img
                        src={
                          product.imageUrl ||
                          '/src/assets/images/hardware_power_drill_1796310456643.jpg'
                        }
                        alt={getProductName(product)}
                        className="w-full h-full object-cover group-hover:scale-105 ds-transition"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    {/* Discipline Zéro-Pilule & Zéro-Emoji : Métadonnées en texte épuré avec séparateurs · */}
                    <div className="text-end text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <div>
                        TVA {product.vatRate}%
                        {product.unit === 'kg' || product.isWeighted
                          ? ' · kg'
                          : product.unit === 'meter'
                          ? ' · m'
                          : product.unit === 'liter'
                          ? ' · L'
                          : ''}
                        {product.packQuantity && product.packQuantity > 1
                          ? ` · x${product.packQuantity}`
                          : ''}
                      </div>
                      <div
                        className={`mt-0.5 font-medium ${
                          hasExpiredLot || isOutOfStock || isCriticalStock
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : isLowStock
                            ? 'text-amber-600 dark:text-amber-400 font-semibold'
                            : isUntracked
                            ? 'text-blue-700 dark:text-blue-400 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {hasExpiredLot
                          ? locale === 'ar'
                            ? 'دفعة منتهية الصلاحية'
                            : 'Lot expiré (FEFO)'
                          : isUntracked
                          ? locale === 'ar'
                            ? 'خدمة غير مخزنة'
                            : 'Service libre'
                          : isOutOfStock
                          ? t('outOfStock')
                          : `${t('inStockLabel')} ${product.stockQuantity} ${
                              product.unit === 'meter'
                                ? 'm'
                                : product.unit === 'liter'
                                ? 'L'
                                : product.unit
                            }`}
                      </div>
                      {!isUntracked && !isOutOfStock && isLowStock && (
                        <div className="mt-0.5 text-[10px] font-sans font-semibold text-amber-600 dark:text-amber-400">
                          {locale === 'ar' ? 'مخزون منخفض' : 'Stock bas'}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="my-1.5 w-full">
                    <h3 className="font-semibold text-[15px] text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug tracking-tight">
                      {getProductName(product)}
                    </h3>
                    <span className="text-xs text-slate-400 font-mono block mt-0.5 tabular-nums">
                      {product.barcode}
                    </span>
                  </div>

                  <div className="flex items-center justify-between w-full pt-2.5 border-t border-slate-100 dark:border-slate-800/80 mt-auto">
                    <span className="text-[17px] font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums tracking-tight">
                      {product.priceTTC.toFixed(3)}{' '}
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        TND
                        {product.unit === 'kg'
                          ? '/kg'
                          : product.unit === 'meter'
                          ? '/m'
                          : product.unit === 'liter'
                          ? '/L'
                          : ''}
                      </span>
                    </span>
                    <span className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-800 group-hover:bg-emerald-600 text-emerald-600 dark:text-emerald-400 group-hover:text-white flex items-center justify-center ds-transition border border-slate-200/70 dark:border-slate-700 group-hover:border-emerald-600">
                      <Plus className="w-4 h-4" />
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* ===================================================================== */}
      {/* MODAL 1: CASH PAYMENT                                                 */}
      {/* ===================================================================== */}
      {showPaymentModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('paymentTitle')}
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto ds-transition"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-4xl ds-modal-shadow space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {t('paymentTitle')}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Fermer paiement"
                onClick={() => setShowPaymentModal(false)}
                className="min-w-[48px] min-h-[48px] flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-xl bg-slate-100 dark:bg-slate-800 ds-transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Total Due Banner */}
            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-slate-500 block">
                  {t('totalTTC')}
                </span>
              </div>
              <span className="text-4xl font-extrabold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums tracking-tight">
                {formatPrice(totalTTC)}
              </span>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-emerald-600 bg-emerald-600 px-4 py-3 text-sm font-semibold text-white">
              <Banknote className="h-5 w-5 shrink-0" />
              <span>{t('cash')}</span>
            </div>

            {/* CASH MODE: Quick TND Banknotes, Numpad & Giant Change Due */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-3 flex flex-col justify-between">
                  <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                    <label className="text-xs font-semibold text-slate-500 block">
                      {t('amountReceived')} (TND)
                    </label>
                    <input
                      type="text"
                      aria-label={t('amountReceived')}
                      value={amountTenderedInput}
                      onChange={(e) => setAmountTenderedInput(e.target.value)}
                      className="w-full bg-transparent text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none mt-1 tracking-tight"
                    />
                  </div>
                </div>

                {/* On-Screen Tactile Numpad (Zones ≥ 56px, espacement 8px) */}
                <div className="grid grid-cols-3 gap-2">
                  {['7', '8', '9', '4', '5', '6', '1', '2', '3', 'C', '0', '.'].map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleNumpadTap(key)}
                      className="min-h-[56px] bg-slate-50 dark:bg-slate-800/80 hover:bg-emerald-600 hover:text-white border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-bold text-lg rounded-xl ds-transition active:scale-[0.97] font-mono"
                    >
                      {key}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Inline Rollback / Failure Alert when Sale Cannot Pass */}
            {paymentError && (
              <div
                role="alert"
                data-testid="payment-error-alert"
                className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-700 text-rose-950 dark:text-rose-100 space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <p className="font-bold text-sm text-rose-800 dark:text-rose-200">
                      La vente n’a pas pu passer — Rollback automatique effectué
                    </p>
                    <p className="leading-relaxed">{paymentError}</p>
                    <p className="text-[11px] opacity-85">
                      Aucun ticket validé, aucune sortie de stock ni mouvement de caisse enregistré.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="rollback-cancel-sale-button"
                    onClick={() => handleCancelCurrentSale(`Annulation suite échec : ${paymentError}`)}
                    className="min-h-[40px] px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs ds-transition"
                  >
                    Annuler la vente et vider le panier
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentError(null)}
                    className="min-h-[40px] px-3.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 border border-rose-200 dark:border-rose-800 font-semibold rounded-xl text-xs ds-transition"
                  >
                    Corriger le règlement
                  </button>
                </div>
              </div>
            )}

            {/* Action Footer: Cancel Sale + Confirm & Print CTA (≥ 60px) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                data-testid="cancel-sale-button"
                disabled={isSubmittingPayment}
                onClick={() => handleCancelCurrentSale('Annulation volontaire depuis écran paiement')}
                className="min-h-[60px] py-4 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-300 border border-slate-200 dark:border-slate-700 hover:border-rose-300 dark:hover:border-rose-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 font-bold text-sm rounded-2xl ds-transition"
              >
                {t('cancelSale')}
              </button>

              <button
                type="button"
                data-testid="confirm-payment-button"
                onClick={() => void handleFinalizePayment()}
                disabled={
                  isSubmittingPayment ||
                  !cashPreview.isSufficient
                }
                className="sm:col-span-2 w-full min-h-[60px] py-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-base rounded-2xl ds-transition ds-card-shadow tracking-wide"
              >
                {isSubmittingPayment ? 'Validation en cours...' : t('validateAndPrint')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: RECEIPT DISPLAY                                              */}
      {/* ===================================================================== */}
      {showReceiptModal && lastTransaction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ticket de caisse imprimé"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start justify-center p-4 py-6 overflow-y-auto"
        >
          <ThermalReceipt
            transaction={lastTransaction}
            storeConfig={storeConfig}
            onClose={() => setShowReceiptModal(false)}
            onCancelTicket={(tx) => {
            if (currentUser?.role === 'caissier' && !isOwnActiveSessionSale(tx)) {
              setShowReceiptModal(false);
              setSaleCancelBanner(
                'Seules les ventes de la caisse ouverte peuvent être modifiées ou annulées.'
              );
              return;
            }
              setShowReceiptModal(false);
              setRefundTxId(tx.id);
              setRefundModalMode('cancel');
              setRefundActionError(null);
              setShowRefundModal(true);
            }}
            onModifyTicket={(tx) => {
              if (currentUser?.role === 'caissier' && !isOwnActiveSessionSale(tx)) {
                setShowReceiptModal(false);
                setSaleCancelBanner('Seules les ventes de la caisse ouverte peuvent être modifiées ou annulées.');
                return;
              }
              setShowReceiptModal(false);
              setRefundTxId(tx.id);
              setRefundModalMode('correct');
              setRefundActionError(null);
              setShowRefundModal(true);
            }}
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: SCALE / WEIGHTED (kg) OR LINEAR CUT (m) ENTRY                */}
      {/* ===================================================================== */}
      {showWeightModal && pendingWeightedProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('weightPromptTitle')}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmWeight}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Scale className="w-5 h-5 text-emerald-600" />
                {pendingWeightedProduct.unit === 'meter'
                  ? locale === 'ar'
                    ? 'قص بالمتر الخطي (م)'
                    : 'Coupe linéaire au mètre (m)'
                  : pendingWeightedProduct.unit === 'liter'
                  ? locale === 'ar'
                    ? 'البيع باللتر / السوائل (ل)'
                    : 'Vente au litre / Volume (L)'
                  : t('weightPromptTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setShowWeightModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-100 dark:bg-slate-950 rounded-2xl flex items-center justify-between">
              <span className="font-bold text-sm">{getProductName(pendingWeightedProduct)}</span>
              <span className="font-mono font-bold text-emerald-600 dark:text-amber-400">
                {pendingWeightedProduct.priceTTC.toFixed(3)} TND/
                {pendingWeightedProduct.unit === 'meter'
                  ? 'm'
                  : pendingWeightedProduct.unit === 'liter'
                  ? 'L'
                  : 'kg'}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {(pendingWeightedProduct.unit === 'meter'
                ? ['0.50', '1.00', '2.00', '3.00', '5.00', '10.00', '15.00', '25.00']
                : pendingWeightedProduct.unit === 'liter'
                ? ['0.25', '0.50', '1.00', '2.00', '2.50', '5.00', '10.00', '20.00']
                : ['0.100', '0.250', '0.500', '0.750', '1.000', '1.500', '2.000', '5.000']
              ).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWeightInputKg(w)}
                  className={`min-h-[44px] font-mono font-bold text-xs rounded-xl border transition-all ${
                    weightInputKg === w
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {w}{' '}
                  {pendingWeightedProduct.unit === 'meter'
                    ? 'm'
                    : pendingWeightedProduct.unit === 'liter'
                    ? 'L'
                    : 'kg'}
                </button>
              ))}
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 block mb-1">
                {pendingWeightedProduct.unit === 'meter'
                  ? locale === 'ar'
                    ? 'الطول المطلوب (متر)'
                    : 'Longueur de coupe (mètres)'
                  : pendingWeightedProduct.unit === 'liter'
                  ? locale === 'ar'
                    ? 'الكمية باللتر (ل)'
                    : 'Volume / Quantité (Litres)'
                  : locale === 'ar'
                  ? 'الوزن على الميزان (كغ)'
                  : 'Poids sur balance (kg)'}
              </label>
              <input
                type="number"
                step={
                  pendingWeightedProduct.unit === 'meter' || pendingWeightedProduct.unit === 'liter'
                    ? '0.01'
                    : '0.001'
                }
                min={
                  pendingWeightedProduct.unit === 'meter' || pendingWeightedProduct.unit === 'liter'
                    ? '0.05'
                    : '0.001'
                }
                value={weightInputKg}
                onChange={(e) => setWeightInputKg(e.target.value)}
                className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-2xl font-mono font-black text-center"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[52px] bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-2xl text-sm"
            >
              Ajouter au panier (
              {((parseFloat(weightInputKg) || 0) * pendingWeightedProduct.priceTTC).toFixed(3)} TND)
            </button>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3B: ON-SCREEN TACTILE QUANTITY NUMPAD                           */}
      {/* ===================================================================== */}
      {showQtyNumpadModal && selectedCartItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Modifier la quantité au pavé numérique"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const nextQty = parseFloat(qtyNumpadInput);
              if (Number.isFinite(nextQty) && nextQty > 0) {
                updateCartItemQty(selectedCartItem.id, nextQty);
              }
              setShowQtyNumpadModal(false);
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-sm space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Quantité : {selectedCartItem.productName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQtyNumpadModal(false)}
                className="text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl text-center">
              <span className="text-3xl font-black font-mono tabular-nums text-emerald-600 dark:text-amber-400">
                {qtyNumpadInput || '0'}{' '}
                <span className="text-sm font-bold">
                  {selectedCartItem.unit === 'kg'
                    ? 'kg'
                    : selectedCartItem.unit === 'meter'
                    ? 'm'
                    : selectedCartItem.unit === 'liter'
                    ? 'L'
                    : 'u'}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {['7', '8', '9', '4', '5', '6', '1', '2', '3', 'C', '0', '.'].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    if (key === 'C') setQtyNumpadInput('');
                    else if (key === '.') {
                      if (!qtyNumpadInput.includes('.'))
                        setQtyNumpadInput((p) => (p === '' ? '0.' : p + '.'));
                    } else {
                      setQtyNumpadInput((p) => (p === '0' ? key : p + key));
                    }
                  }}
                  className="min-h-[48px] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-mono font-bold text-lg rounded-xl active:scale-95 transition-transform"
                >
                  {key}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowQtyNumpadModal(false)}
                className="flex-1 min-h-[48px] bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[48px] bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase"
              >
                Appliquer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: LINE OR TOTAL DISCOUNT (% OR TND, SECTION 5.2 CONFIG CAPS)   */}
      {/* ===================================================================== */}
      {showDiscountModal && selectedCartItem && (() => {
        const lineGrossTTC = selectedCartItem.unitPriceTTC * selectedCartItem.quantity;
        const cartSubtotalAfterLineDiscountsTTC = cart.reduce(
          (sum, it) => sum + Number(it.appliedPriceTTC || 0) * Number(it.quantity || 1),
          0
        );

        const submitDiscountSelection = (discType: 'PERCENT' | 'AMOUNT', rawValue: number) => {
          const cleanVal = Number(rawValue);
          const check = validateDiscountForOperator({
            scope: discountScope === 'cart' ? 'SALE' : 'LINE',
            discountType: discType,
            value: cleanVal,
            lineGrossTTC,
            cartSubtotalAfterLineDiscountsTTC,
            reasonCode: discountReasonCode,
          });

          if (!check.valid) {
            setDiscountError(check.error || 'Remise invalide.');
            return;
          }

          setDiscountError(null);
          setShowDiscountModal(false);

          const applyWithAuth = (
            managerApproved: boolean,
            authResult?: { authorizationId?: string; authorizedBy?: string; authorizedByName?: string }
          ) => {
            if (discountScope === 'cart') {
              if (cleanVal <= 0) {
                applyGlobalDiscount(undefined);
              } else {
                applyGlobalDiscount({
                  type: discType === 'AMOUNT' ? 'fixed' : 'percent',
                  discountType: discType,
                  value: cleanVal,
                  reasonCode: discountReasonCode,
                  reason: discountReasonCode,
                  authorizedBy: authResult?.authorizedBy,
                  approvedByManager: authResult?.authorizedByName,
                  authorizationId: authResult?.authorizationId,
                });
              }
            } else {
              const equivPct =
                discType === 'PERCENT'
                  ? cleanVal
                  : convertDiscountAmountToPercent(cleanVal, 'line', selectedCartItem);
              updateCartItemDiscount(selectedCartItem.id, equivPct, managerApproved, {
                discountType: discType,
                discountValue: cleanVal,
                reasonCode: discountReasonCode,
                authorizationId: authResult?.authorizationId,
                authorizedBy: authResult?.authorizedBy,
                authorizedByName: authResult?.authorizedByName,
              });
            }
          };

          if (!check.requiresAuthorization) {
            applyWithAuth(false);
            return;
          }

          const params: Record<string, unknown> =
            discountScope === 'cart'
              ? {
                  scope: 'SALE',
                  discountType: discType,
                  value: cleanVal,
                  reasonCode: discountReasonCode,
                }
              : {
                  scope: 'LINE',
                  productId: selectedCartItem.productId,
                  discountType: discType,
                  value: cleanVal,
                  reasonCode: discountReasonCode,
                };

          executeWithManagerCheck(
            'discount',
            Math.max(check.effectivePercent, discountLimits.maxCashierLineDiscountPercent + 1),
            `Remise exceptionnelle ${
              discType === 'PERCENT' ? `-${cleanVal}%` : `-${cleanVal.toFixed(3)} TND`
            } (${discountScope === 'cart' ? 'Panier complet' : selectedCartItem.productName}) · Motif: ${discountReasonCode}`,
            (managerApproved, _pin, authResult) => applyWithAuth(managerApproved, authResult),
            { action: 'DISCOUNT_OVERRIDE', params }
          );
        };

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Appliquer une remise"
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base">
                  {discountScope === 'cart'
                    ? 'Remise sur le Total du Panier'
                    : `Remise sur : ${selectedCartItem.productName}`}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setDiscountError(null);
                    setShowDiscountModal(false);
                  }}
                  className="text-slate-400"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scope Toggle: Ligne vs Total Panier */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setDiscountScope('line');
                    setDiscountError(null);
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                    discountScope === 'line'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  Ligne sélectionnée
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDiscountScope('cart');
                    setDiscountError(null);
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                    discountScope === 'cart'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  Total Panier ({cart.length} art.)
                </button>
              </div>

              {/* Type Toggle: % vs Montant TND */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setDiscountType('percent');
                    setCustomDiscountInput('5');
                    setDiscountError(null);
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                    discountType === 'percent'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-500'
                  }`}
                >
                  En Pourcentage (%)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDiscountType('amount');
                    setCustomDiscountInput('2.000');
                    setDiscountError(null);
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                    discountType === 'amount'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-500'
                  }`}
                >
                  En Montant (TND)
                </button>
              </div>

              {/* Reason Code Selector (Section 5.2) */}
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  Code motif obligatoire (Section 5.2)
                </label>
                <select
                  data-testid="discount-reason-select"
                  value={discountReasonCode}
                  onChange={(e) => setDiscountReasonCode(e.target.value as DiscountReasonCode)}
                  className="w-full min-h-[42px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold"
                >
                  {discountReasonCodes.map((rc) => (
                    <option key={rc.code} value={rc.code}>
                      {rc.code} — {locale === 'ar' ? rc.labelAr : rc.labelFr}
                    </option>
                  ))}
                </select>
              </div>

              <p className="text-xs text-slate-500">
                {discountScope === 'cart'
                  ? `Plafond caissier vente : ${discountLimits.maxCashierSaleDiscountPercent}% ou ${discountLimits.maxCashierSaleDiscountAmountTND.toFixed(
                      3
                    )} TND.`
                  : `Plafond caissier ligne : ${discountLimits.maxCashierLineDiscountPercent}%.`}{' '}
                Au-delà, autorisation ponctuelle PIN Administrateur requise.
              </p>

              {discountError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-xs font-bold text-rose-700 dark:text-rose-200"
                >
                  {discountError}
                </div>
              )}

              {discountType === 'percent' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2.5">
                    {[5, 10, 15, 20, 30, 50].map((pct) => {
                      const valPreview = validateDiscountForOperator({
                        scope: discountScope === 'cart' ? 'SALE' : 'LINE',
                        discountType: 'PERCENT',
                        value: pct,
                        lineGrossTTC,
                        cartSubtotalAfterLineDiscountsTTC,
                        reasonCode: discountReasonCode,
                      });
                      const needsManager = valPreview.requiresAuthorization;
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => submitDiscountSelection('PERCENT', pct)}
                          className={`min-h-[52px] rounded-xl font-bold text-sm flex flex-col items-center justify-center border ${
                            needsManager
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-emerald-600 hover:text-white'
                          }`}
                        >
                          <span>-{pct}%</span>
                          {needsManager && (
                            <span className="text-[9px] font-normal">PIN Admin</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={customDiscountInput}
                      onChange={(e) => setCustomDiscountInput(e.target.value)}
                      className="flex-1 min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-center"
                      placeholder="% personnalisé"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        submitDiscountSelection('PERCENT', parseFloat(customDiscountInput) || 0)
                      }
                      className="min-h-[44px] px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs uppercase"
                    >
                      Appliquer %
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-bold text-slate-500 block mb-1">
                      Montant de la remise en Dinars (TND)
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={customDiscountInput}
                      onChange={(e) => setCustomDiscountInput(e.target.value)}
                      className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-lg text-center mb-2"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      {['1.000', '2.000', '5.000', '10.000', '15.000', '20.000'].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setCustomDiscountInput(val)}
                          className={`min-h-[42px] rounded-xl font-mono text-xs font-bold border transition-all ${
                            customDiscountInput === val
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-emerald-600 hover:text-white'
                          }`}
                        >
                          -{val} TND
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      submitDiscountSelection('AMOUNT', parseFloat(customDiscountInput) || 0)
                    }
                    className="w-full min-h-[48px] bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs uppercase"
                  >
                    Appliquer la remise en TND
                  </button>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setDiscountError(null);
                    setShowDiscountModal(false);
                  }}
                  className="min-h-[44px] px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold"
                >
                  Annuler
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* MODAL 5: PRICE OVERRIDE (Requires 5.1 One-Time Admin Auth)            */}
      {/* ===================================================================== */}
      {showPriceOverrideModal && selectedCartItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Modifier le prix unitaire"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const newPrice = parseFloat(customPriceInput);
              if (Number.isFinite(newPrice) && newPrice >= 0) {
                const cleanPrice = Number(newPrice.toFixed(3));
                setShowPriceOverrideModal(false);
                executeWithManagerCheck(
                  'price_override',
                  0,
                  `Modification prix ${selectedCartItem.productName} -> ${cleanPrice.toFixed(3)} TND`,
                  (managerApproved, _pin, authResult) => {
                    updateCartItemPrice(selectedCartItem.id, cleanPrice, managerApproved, authResult);
                  },
                  {
                    action: 'PRICE_OVERRIDE',
                    params: {
                      productId: selectedCartItem.productId,
                      unitPriceTTC: Number(selectedCartItem.unitPriceTTC),
                      appliedPriceTTC: cleanPrice,
                    },
                  }
                );
              }
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-sm space-y-4 shadow-2xl"
          >
            <h3 className="font-bold text-base">
              Nouveau prix TTC : {selectedCartItem.productName}
            </h3>
            <input
              type="number"
              step="0.001"
              min="0"
              value={customPriceInput}
              onChange={(e) => setCustomPriceInput(e.target.value)}
              className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xl font-mono font-bold text-center"
            />
            <div className="grid grid-cols-4 gap-2">
              {[-2, -1, 1, 2].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => {
                    const current = parseFloat(customPriceInput) || 0;
                    const next = Math.max(0, Number((current + delta).toFixed(3)));
                    setCustomPriceInput(next.toFixed(3));
                  }}
                  className="min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white font-mono text-xs font-bold border border-slate-200 dark:border-slate-700"
                >
                  {delta > 0 ? `+${delta}` : delta} TND
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPriceOverrideModal(false)}
                className="min-h-[44px] px-4 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-4 bg-emerald-600 text-white rounded-xl text-xs font-bold"
              >
                Valider
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 6: MANAGER PIN / 5.1 ONE-TIME AUTHORIZATION MODAL               */}
      {/* ===================================================================== */}
      {managerAuthModal.open && (
        <div
          role="dialog"
          aria-modal="true"
          data-scanner-lock="true"
          aria-label={t('managerAuthRequired')}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleManagerAuthSubmit(e)}
            className="bg-white dark:bg-slate-900 border border-amber-500/50 rounded-3xl p-6 w-full max-w-sm space-y-4 shadow-2xl text-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-base">{t('managerAuthRequired')}</h3>
              <p className="text-xs text-slate-500 mt-1">{managerAuthModal.reason}</p>
            </div>
            <input
              type="password"
              readOnly
              aria-label="Code PIN Administrateur"
              placeholder="••••"
              value={managerPinInput}
              className="w-full p-3 bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-center text-xl font-mono font-bold tracking-widest"
            />
            <TouchNumpad
              value={managerPinInput}
              onChange={setManagerPinInput}
              allowDecimal={false}
              maxLength={6}
              compact
            />
            {(managerPinError || managerAuthErrorMsg) && (
              <div className="text-xs font-bold text-rose-600">
                {managerAuthErrorMsg || 'Code PIN Administrateur invalide'}
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (managerAuthModal.pendingAuthId) {
                    void denyOneTimeAuthorization(managerAuthModal.pendingAuthId);
                  }
                  setManagerAuthModal({ open: false, reason: '', onApproved: () => {} });
                }}
                className="flex-1 min-h-[48px] bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isSubmittingManagerAuth || managerPinInput.length < 4}
                className="flex-1 min-h-[48px] bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 rounded-xl text-xs font-black"
              >
                {isSubmittingManagerAuth ? 'Validation...' : 'Autoriser'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 7: CASH MOVEMENTS (ENTRÉES / SORTIES D'ESPÈCES)                 */}
      {/* ===================================================================== */}
      {showCashMovementModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('cashMovements')}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setCashMoveError(null);
              const amt = parseFloat(cashMoveAmount) || 0;
              if (amt > 0 && cashMoveReason.trim()) {
                if (cashMoveType === 'out') {
                  setShowCashMovementModal(false);
                  executeWithManagerCheck(
                    'cash_out',
                    0,
                    `Sortie d'espèces tiroir (-${amt.toFixed(3)} TND) · Motif: ${cashMoveReason.trim()}`,
                    () => {
                      const res = recordCashMovement('out', amt, cashMoveReason.trim());
                      if (res.ok) {
                        setCashMoveAmount('');
                      } else {
                        setCashMoveError(res.error || 'Sortie refusée.');
                        setShowCashMovementModal(true);
                      }
                    }
                  );
                } else {
                  const res = recordCashMovement('in', amt, cashMoveReason.trim());
                  if (!res.ok) {
                    setCashMoveError(res.error || 'Impossible d’enregistrer le mouvement.');
                    return;
                  }
                  setCashMoveAmount('');
                  setShowCashMovementModal(false);
                }
              }
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{t('cashMovements')}</h3>
              <button
                type="button"
                onClick={() => {
                  setCashMoveError(null);
                  setShowCashMovementModal(false);
                }}
                className="text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Solde actuel en caisse (C0{currentUser?.posNumber || storeConfig.posNumber || 1})
                </span>
                <span className="font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {currentRegisterCash.toFixed(3)} TND
                </span>
              </div>
              {(parseFloat(cashMoveAmount) || 0) > 0 && (
                <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Nouveau solde calculé
                  </span>
                  <span
                    className={`font-mono text-base font-extrabold tabular-nums ${
                      cashMoveType === 'out' && (parseFloat(cashMoveAmount) || 0) > currentRegisterCash
                        ? 'text-rose-600'
                        : cashMoveType === 'in'
                        ? 'text-emerald-600'
                        : 'text-amber-600'
                    }`}
                  >
                    {(
                      currentRegisterCash +
                      (cashMoveType === 'in'
                        ? parseFloat(cashMoveAmount) || 0
                        : -(parseFloat(cashMoveAmount) || 0))
                    ).toFixed(3)}{' '}
                    TND
                  </span>
                </div>
              )}
            </div>

            {cashMoveError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold">
                {cashMoveError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCashMoveType('in')}
                className={`min-h-[48px] rounded-xl font-bold text-xs ${
                  cashMoveType === 'in'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800'
                }`}
              >
                + Entrée d’espèces (Apport)
              </button>
              <button
                type="button"
                onClick={() => setCashMoveType('out')}
                className={`min-h-[48px] rounded-xl font-bold text-xs ${
                  cashMoveType === 'out'
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800'
                }`}
              >
                - Sortie d’espèces (Dépense/Dépôt)
              </button>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 block mb-1">
                Montant (TND)
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                required
                placeholder="0.000"
                value={cashMoveAmount}
                onChange={(e) => setCashMoveAmount(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-lg text-center"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 block mb-1">
                Motif obligatoire (Sélection tactile rapide)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {[
                  'Achat fournitures / Transport matériel',
                  'Appoint monnaie caisse',
                  'Dépôt coffre sécurisé',
                  'Paiement livreur / coursier',
                ].map((reasonPreset) => (
                  <button
                    key={reasonPreset}
                    type="button"
                    onClick={() => setCashMoveReason(reasonPreset)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border ds-transition ${
                      cashMoveReason === reasonPreset
                        ? 'bg-blue-900 text-white border-blue-900'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {reasonPreset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                value={cashMoveReason}
                onChange={(e) => setCashMoveReason(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
              />
            </div>

            {cashMovements.length > 0 && (
              <div className="max-h-28 overflow-y-auto space-y-1 text-xs border-t border-slate-200 dark:border-slate-800 pt-2">
                {cashMovements.map((m) => (
                  <div key={m.id} className="flex justify-between font-mono">
                    <span className="truncate">{m.reason}</span>
                    <span className={m.type === 'in' ? 'text-emerald-600' : 'text-rose-600'}>
                      {m.type === 'in' ? '+' : '-'}
                      {m.amount.toFixed(3)} TND
                    </span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-bold rounded-xl text-xs uppercase"
            >
              Enregistrer & Ouvrir Tiroir
            </button>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 8: RETURNS / REFUNDS & TRACED TICKET CANCELLATION (CAI-10)      */}
      {/* ===================================================================== */}
      {showRefundModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('returnsExchanges')}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setRefundActionError(null);
              const target = transactions.find((tx) => tx.id === refundTxId);
              if (
                currentUser?.role === 'caissier' &&
                (!target || !isOwnActiveSessionSale(target))
              ) {
                setRefundActionError('Vous n’avez accès qu’aux ventes de la caisse ouverte.');
                return;
              }
              const validation = validateTicketForAction(refundTxId, refundModalMode);
              if (!validation.ok || !target) {
                setRefundActionError(
                  validation.error ||
                    'Sélectionnez un ticket validé éligible (ni remboursé ni annulé).'
                );
                return;
              }

              if (refundModalMode === 'cancel') {
                setShowRefundModal(false);
                if (isOwnActiveSessionSale(target)) {
                  void cancelTransaction(target.id, cancelReason).then((res) => {
                    if (!res.ok) {
                      setRefundActionError(res.error || 'Annulation impossible.');
                      setShowRefundModal(true);
                    } else {
                      setSaleCancelBanner(
                        `Ticket ${target.id} annulé (statut ANNULÉ conservé · stock restauré).`
                      );
                    }
                  });
                  return;
                }
                executeWithManagerCheck(
                  'void_cart',
                  0,
                  `Annulation tracée ticket ${target.id} (${target.totalTTC.toFixed(3)} TND)`,
                  (_mgrApproved, approvedPin, authResult) => {
                    void cancelTransaction(
                      target.id,
                      cancelReason,
                      approvedPin,
                      authResult?.authorizationId
                    ).then((res) => {
                      if (!res.ok) {
                        setRefundActionError(res.error || 'Annulation impossible.');
                        setShowRefundModal(true);
                      } else {
                        setSaleCancelBanner(
                          `Ticket ${target.id} annulé (statut ANNULÉ conservé · stock restauré).`
                        );
                      }
                    });
                  },
                  {
                    action: 'SALE_CANCEL',
                    params: { transactionId: target.id, reason: cancelReason },
                  }
                );
                return;
              }

              if (refundModalMode === 'correct') {
                setShowRefundModal(false);
                if (isOwnActiveSessionSale(target)) {
                  void correctTransaction(target.id, cancelReason).then((res) => {
                    if (!res.ok) {
                      setRefundActionError(res.error || 'Modification impossible.');
                      setShowRefundModal(true);
                    } else {
                      setSaleCancelBanner(
                        `Ticket ${target.id} corrigé : l’ancienne vente est annulée et ses articles sont dans le panier.`
                      );
                    }
                  });
                  return;
                }
                executeWithManagerCheck(
                  'void_cart',
                  0,
                  `Modification tracée (RG-03) ticket ${target.id} (${target.totalTTC.toFixed(3)} TND)`,
                  (_mgrApproved, approvedPin, authResult) => {
                    void correctTransaction(
                      target.id,
                      cancelReason,
                      approvedPin,
                      authResult?.authorizationId
                    ).then((res) => {
                      if (!res.ok) {
                        setRefundActionError(res.error || 'Modification impossible.');
                        setShowRefundModal(true);
                      } else {
                        setSaleCancelBanner(
                          `Ticket ${target.id} annulé (RG-03) et rechargé dans le panier pour modification.`
                        );
                      }
                    });
                  },
                  {
                    action: 'SALE_CANCEL',
                    params: {
                      transactionId: target.id,
                      reason: `Modification tracée (RG-03) : ${
                        cancelReason.trim() || 'Modification / correction de vente'
                      }`,
                    },
                  }
                );
                return;
              }

              const modeLabel =
                refundMode === 'same'
                  ? 'Même mode'
                  : refundMode === 'credit_note'
                  ? 'Avoir'
                  : 'Bon d’achat';
              const refundItemsPayload = target.items.map((i) => ({
                productId: i.productId,
                quantity: i.quantity,
              }));
              const fullRefundReason = `${refundReason} [${modeLabel}]`;
              setShowRefundModal(false);
              executeWithManagerCheck(
                'refund',
                0,
                `Remboursement (${modeLabel}) ticket ${target.id} (${target.totalTTC.toFixed(3)} TND)`,
                (_mgrApproved, approvedPin, authResult) => {
                  void processRefund(
                    target.id,
                    refundItemsPayload,
                    fullRefundReason,
                    refundRestock,
                    approvedPin,
                    authResult?.authorizationId
                  ).then((res) => {
                    if (!res.ok) {
                      setRefundActionError(res.error || 'Retour refusé.');
                      setShowRefundModal(true);
                    }
                  });
                },
                {
                  action: 'SALE_RETURN',
                  params: {
                    transactionId: target.id,
                    itemsToRefund: refundItemsPayload,
                    reason: fullRefundReason,
                    restock: refundRestock,
                  },
                }
              );
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">
                  {refundModalMode === 'cancel'
                    ? t('cancelTicket')
                    : refundModalMode === 'correct'
                    ? 'Modifier une vente déjà passée (RG-03)'
                    : t('returnsExchanges')}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {refundModalMode === 'cancel'
                    ? canManageSelectedSaleWithoutAdmin
                      ? 'Annulation de votre vente de session active · Motif obligatoire · Sans PIN Admin'
                      : 'Annulation tracée (RG-03) : ticket conservé en statut ANNULÉ & remise en stock'
                    : refundModalMode === 'correct'
                    ? canManageSelectedSaleWithoutAdmin
                      ? 'Correction de votre vente de session active · Motif obligatoire · Sans PIN Admin'
                      : 'Annule le ticket d’origine avec traçabilité et recharge ses lignes dans le panier'
                    : 'Contrôle automatique du délai (≤ 14 jours) et anti-double remboursement'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRefundModal(false)}
                className="text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Switch: Retour article vs Annuler ticket vs Modifier (RG-03) */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setRefundModalMode('refund');
                  setRefundActionError(null);
                }}
                className={`min-h-[38px] px-2 rounded-lg text-xs font-bold ds-transition whitespace-nowrap ${
                  refundModalMode === 'refund'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Retour
              </button>
              <button
                type="button"
                onClick={() => {
                  setRefundModalMode('cancel');
                  setRefundActionError(null);
                }}
                className={`min-h-[38px] px-2 rounded-lg text-xs font-bold ds-transition whitespace-nowrap ${
                  refundModalMode === 'cancel'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {t('cancelTicket')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRefundModalMode('correct');
                  setRefundActionError(null);
                }}
                className={`min-h-[38px] px-2 rounded-lg text-xs font-bold ds-transition whitespace-nowrap ${
                  refundModalMode === 'correct'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Modifier (RG-03)
              </button>
            </div>

            {refundActionError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-700 text-xs font-semibold text-rose-700 dark:text-rose-200"
              >
                {refundActionError}
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-slate-500 block mb-1">
                Scanner ou rechercher un N° de Ticket
              </label>
              <input
                type="text"
                placeholder="Ex: TKT-2026-C01..."
                value={refundSearchQuery}
                onChange={(e) => {
                  setRefundSearchQuery(e.target.value);
                  const match = refundTransactions.find(
                    (tx) =>
                      tx.status === 'completed' &&
                      tx.id.toLowerCase().includes(e.target.value.toLowerCase())
                  );
                  if (match) setRefundTxId(match.id);
                }}
                className="w-full p-2.5 mb-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono"
              />
              <select
                value={refundTxId}
                onChange={(e) => setRefundTxId(e.target.value)}
                className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-bold"
              >
                {refundTransactions.map((tx) => (
                  <option key={tx.id} value={tx.id} disabled={tx.status !== 'completed'}>
                    {tx.id} — {tx.totalTTC.toFixed(3)} TND (
                    {tx.status === 'refunded'
                      ? 'DÉJÀ REMBOURSÉ - BLOQUÉ'
                      : tx.status === 'cancelled'
                      ? 'DÉJÀ ANNULÉ - BLOQUÉ'
                      : `${tx.items.length} art. · Valide`}
                    )
                  </option>
                ))}
              </select>
            </div>

            {refundModalMode === 'refund' ? (
              <>
                {/* Refund Mode Selector: Même mode, Avoir, Bon d'achat */}
                <div>
                  <label className="text-xs font-bold text-slate-500 block mb-1">
                    Mode de remboursement
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'same', label: 'Même mode' },
                      { id: 'credit_note', label: 'Avoir' },
                      { id: 'voucher', label: 'Bon d’achat' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setRefundMode(m.id as 'same' | 'credit_note' | 'voucher')}
                        className={`min-h-[42px] rounded-xl text-xs font-bold border ${
                          refundMode === m.id
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-500 block mb-1">Motif du retour</label>
                  <input
                    type="text"
                    required
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={refundRestock}
                    onChange={(e) => setRefundRestock(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>Remettre les articles en stock vendable (décocher si mise au rebut)</span>
                </label>

                <button
                  type="submit"
                  className="w-full min-h-[48px] bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs uppercase"
                >
                  Autorisation Admin & Valider Retour
                </button>
              </>
            ) : (
              <>
                <div>
                  <label className="text-xs font-bold text-slate-500 block mb-1">
                    {refundModalMode === 'correct'
                      ? 'Motif obligatoire de la modification (RG-03)'
                      : 'Motif obligatoire de l’annulation'}
                  </label>
                  <input
                    type="text"
                    required
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
                  />
                </div>

                {refundModalMode === 'correct' && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-3">
                    Le ticket sélectionné sera marqué ANNULÉ (trace Avant/Après + remise en stock), puis ses articles seront rechargés dans votre panier pour émettre le ticket corrigé.
                  </p>
                )}

                <button
                  type="submit"
                  className={`w-full min-h-[48px] text-white font-bold rounded-xl text-xs uppercase ${
                    refundModalMode === 'correct'
                      ? 'bg-amber-600 hover:bg-amber-500'
                      : 'bg-rose-600 hover:bg-rose-500'
                  }`}
                >
                  {refundModalMode === 'correct'
                    ? canManageSelectedSaleWithoutAdmin
                      ? 'Corriger et recharger dans le panier'
                      : 'Autorisation Admin & Modifier le Ticket'
                    : canManageSelectedSaleWithoutAdmin
                    ? 'Annuler cette vente'
                    : 'Autorisation Admin & Annuler le Ticket'}
                </button>
              </>
            )}
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 9: CUSTOMER SELECTION                                           */}
      {/* ===================================================================== */}
      {showCustomerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('customerSelect')}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{t('customerSelect')}</h3>
              <button
                type="button"
                onClick={() => setShowCustomerModal(false)}
                className="text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  setSelectedCustomer(null);
                  setShowCustomerModal(false);
                }}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t('walkInCustomer')} (Vente anonyme)
              </button>
              {customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(c);
                    setShowCustomerModal(false);
                  }}
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 flex items-center justify-between text-start"
                >
                  <div>
                    <div className="font-bold text-sm">{c.name}</div>
                    <div className="text-xs text-slate-500 font-mono">{c.phone}</div>
                  </div>
                  <div className="text-end font-mono text-xs">
                    <div className="font-bold text-amber-600 dark:text-amber-400">
                      Crédit: {c.creditBalance.toFixed(3)} DT
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Plafond: {c.creditLimit.toFixed(0)} DT
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 10: HELD CARTS                                                  */}
      {/* ===================================================================== */}
      {showHeldCartsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Paniers en attente"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-500" /> Paniers en attente
              </h3>
              <button
                type="button"
                onClick={() => setShowHeldCartsModal(false)}
                className="text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {heldCarts.map((h) => {
                const total = h.items.reduce(
                  (s, i) => s + i.appliedPriceTTC * i.quantity,
                  0
                );
                return (
                  <div
                    key={h.id}
                    className="p-3 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-sm">{h.customerName}</div>
                      <div className="text-xs text-slate-500">
                        {new Date(h.heldAt).toLocaleTimeString('fr-TN')} · {h.items.length} lignes
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-bold font-mono text-sm">
                        {formatPrice(total)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          recallHeldCart(h.id);
                          setShowHeldCartsModal(false);
                        }}
                        className="min-h-[40px] px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl"
                      >
                        Reprendre
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteHeldCart(h.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 11: QUICK CREATE PRODUCT FOR UNKNOWN BARCODE                    */}
      {/* ===================================================================== */}
      {showQuickCreateModal && unknownBarcodeCode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('quickCreateProduct')}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleQuickCreateSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl"
          >
            <h3 className="font-bold text-base">
              {t('quickCreateProduct')} ({unknownBarcodeCode})
            </h3>
            <div>
              <label className="text-xs font-bold text-slate-500 block mb-1">
                Désignation de l’article
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Disque Diamant 125mm / Tournevis Pro"
                value={quickProdName}
                onChange={(e) => setQuickProdName(e.target.value)}
                className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  Prix TTC (TND)
                </label>
                <input
                  type="number"
                  step="0.001"
                  required
                  placeholder="0.000"
                  value={quickProdPrice}
                  onChange={(e) => setQuickProdPrice(e.target.value)}
                  className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">Unité</label>
                <select
                  value={quickProdUnit}
                  onChange={(e) => setQuickProdUnit(e.target.value as Product['unit'])}
                  className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-sm"
                >
                  <option value="piece">Pièce (u)</option>
                  <option value="kg">Vrac (kg)</option>
                  <option value="meter">Mètre (m)</option>
                  <option value="liter">Litre (L)</option>
                  <option value="pack">Boîte / Colis</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">TVA (%)</label>
                <select
                  value={quickProdVat}
                  onChange={(e) => setQuickProdVat(Number(e.target.value))}
                  className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-sm"
                >
                  <option value={19}>19% (Standard)</option>
                  <option value={13}>13% (Interm.)</option>
                  <option value={7}>7% (Réduit)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowQuickCreateModal(false)}
                className="min-h-[44px] px-4 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-4 bg-emerald-600 text-white rounded-xl text-xs font-bold"
              >
                Créer & Ajouter au Panier
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 12: CONSOLE LOGIQUE DES CAISSES & MAGASINS                      */}
      {/* ===================================================================== */}
      <StoreAndRegisterModal
        isOpen={showShiftOpenModal}
        onClose={() => setShowShiftOpenModal(false)}
        initialFloatInput={openingFloatInput}
        onFloatInputChange={setOpeningFloatInput}
      />

      {/* ===================================================================== */}
      {/* MODAL 13: MES VENTES DE SESSION (report.view.own_session) */}
      {/* ===================================================================== */}
      {showOwnSalesModal && (() => {
        const ownSessionTxs: Transaction[] = transactions.filter(isOwnActiveSessionSale);
        const ownLastCompleted = ownSessionTxs.find((tx) => tx.status === 'completed');
        const ownSessionTotal = ownSessionTxs
          .filter((tx) => tx.status === 'completed')
          .reduce((sum, tx) => sum + Number(tx.totalTTC || 0), 0);
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mes ventes de la session"
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-xl space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="font-bold text-base flex items-center gap-2">
                    <FileText className="w-5 h-5 text-emerald-600" />
                    <span>Mes ventes — Session active ({currentUser?.name})</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                    {ownSessionTxs.length} ticket(s) · Total encaissé : {ownSessionTotal.toFixed(3)} TND
                    {currentShift ? ` · Session ${currentShift.id}` : ' · Aucune session ouverte'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOwnSalesModal(false)}
                  className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {ownSalesError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-xs font-bold text-rose-700 dark:text-rose-200">
                  {ownSalesError}
                </div>
              )}

              <div className="space-y-2 max-h-80 overflow-y-auto">
                {ownSessionTxs.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Aucune vente enregistrée sur votre session actuelle.
                  </div>
                ) : (
                  ownSessionTxs.map((tx) => {
                    const isOwnLast = ownLastCompleted?.id === tx.id;
                    return (
                      <div
                        key={tx.id}
                        className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-mono font-bold text-slate-900 dark:text-slate-100">
                            <span>{tx.id}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] uppercase ${
                                tx.status === 'completed'
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                  : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                              }`}
                            >
                              {tx.status === 'completed'
                                ? 'Valide'
                                : tx.status === 'cancelled'
                                ? 'Annulé'
                                : 'Remboursé'}
                            </span>
                            {isOwnLast && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 text-[10px]">
                                Dernier ticket
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {new Date(tx.timestamp).toLocaleTimeString('fr-TN')} · {tx.items.length} art.
                            {(tx.reprintCount || 0) > 0 ? ` · ${tx.reprintCount} duplicata(s)` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span className="font-mono font-extrabold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                            {tx.totalTTC.toFixed(3)} TND
                          </span>
                          {tx.status === 'completed' && (
                            <>
                              <button
                                type="button"
                                data-testid={`own-sale-edit-${tx.id}`}
                                aria-label="Modifier le ticket"
                                title="Modifier le ticket"
                                onClick={() => openOwnSaleAction(tx.id, 'correct')}
                                className="min-w-[38px] min-h-[38px] p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 flex items-center justify-center"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                data-testid={`own-sale-cancel-${tx.id}`}
                                aria-label="Annuler le ticket"
                                title="Annuler le ticket"
                                onClick={() => openOwnSaleAction(tx.id, 'cancel')}
                                className="min-w-[38px] min-h-[38px] p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 flex items-center justify-center"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowOwnSalesModal(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

import React, { useState, useEffect, useRef } from 'react';
import { usePOS } from '../../context/POSContext';
import {
  Banknote,
  Store,
  Lock,
  Unlock,
  ShieldAlert,
  CheckCircle2,
  X,
  EyeOff,
  Eye,
  Vault,
  UserCheck,
  AlertTriangle,
  LogOut,
} from 'lucide-react';

interface StoreAndRegisterModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFloatInput: string;
  onFloatInputChange: (val: string) => void;
}

export const StoreAndRegisterModal: React.FC<StoreAndRegisterModalProps> = ({
  isOpen,
  onClose,
  initialFloatInput,
  onFloatInputChange,
}) => {
  const {
    locale,
    formatPrice,
    currentShift,
    sessionState,
    transitionSessionState,
    validateAndCloseShift,
    openShift,
    storeConfig,
    currentUser,
    verifyManagerPin,
    logout,
    recordCashMovement,
    cashMovements,
    activeTerminal,
    cart,
    clearCart,
  } = usePOS();

  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  const [activeTab, setActiveTab] = useState<'open' | 'cash_drop' | 'blind_close'>(
    currentShift ? 'blind_close' : 'open'
  );

  const [managerPin, setManagerPin] = useState('');
  const [pinError, setPinError] = useState(false);

  // Tab 2: Cash In / Safe Drop
  const [moveType, setMoveType] = useState<'safe_drop' | 'cash_in'>('safe_drop');
  const [moveAmount, setMoveAmount] = useState('');
  const [moveReason, setMoveReason] = useState('');

  // Tab 3: Blind Count Close
  const [blindCountInput, setBlindCountInput] = useState('');
  const [discrepancyNote, setDiscrepancyNote] = useState('');
  const [ignoreActiveCart, setIgnoreActiveCart] = useState(false);
  const [managerRevealedExpected, setManagerRevealedExpected] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string; code?: string } | null>(null);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      if (!currentShift) {
        setActiveTab('open');
      }
      setFeedback(null);
      setPinError(false);
    } else if (isOpen && !currentShift && activeTab === 'cash_drop') {
      setActiveTab('open');
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, currentShift, activeTab]);

  useEffect(() => {
    if (!isOpen) return;
    if (activeTab === 'blind_close' && sessionState === 'Open' && currentShift) {
      transitionSessionState('Processing', 'Passage en clôture de caisse');
    }
  }, [isOpen, activeTab, sessionState, currentShift, transitionSessionState]);

  if (!isOpen) return null;

  const isAdmin = currentUser?.role === 'admin';
  const activePosNumber = currentUser?.posNumber || storeConfig.posNumber || 1;
  const shiftCashMovements = currentShift
    ? cashMovements.filter((m) => m.shiftId === currentShift.id)
    : [];

  const expectedCashInDrawer = currentShift
    ? Number(
        (
          currentShift.openingFloat +
          currentShift.cashSalesTotal +
          (currentShift.cashInTotal || 0) -
          (currentShift.cashOutTotal || 0)
        ).toFixed(3)
      )
    : 0;

  const showNotice = (text: string, type: 'ok' | 'err' = 'ok', code?: string) => {
    setFeedback({ type, text, code });
    if (type === 'ok') {
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  const handleModalClose = () => {
    if (sessionState === 'Processing' && currentShift) {
      transitionSessionState('Open', 'Retour à la vente active');
    }
    onClose();
  };

  const handleReturnToPin = () => {
    onClose();
    logout();
  };

  const handleSelectTab = (tab: 'open' | 'cash_drop' | 'blind_close') => {
    setActiveTab(tab);
    setPinError(false);
    setFeedback(null);
    if (tab === 'blind_close' && sessionState === 'Open' && currentShift) {
      transitionSessionState('Processing', 'Ouverture clôture');
    } else if (tab !== 'blind_close' && sessionState === 'Processing' && currentShift) {
      transitionSessionState('Open', 'Retour caisse');
    }
  };

  const isTerminalDeactivated = Boolean(!currentShift && activeTerminal && !activeTerminal.active);

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(false);

    if (isAdmin) {
      showNotice(
        tr('Action réservée aux caissiers (administrateur sans caisse).', 'الإجراء مخصص للقباضين.'),
        'err',
        'ADMIN_HAS_NO_CASH_SESSION'
      );
      return;
    }

    if (isTerminalDeactivated && activeTerminal) {
      showNotice(tr(`Terminal ${activeTerminal.code} désactivé.`, 'الطرفية معطلة.'), 'err', 'TERMINAL_DEACTIVATED');
      return;
    }

    if (currentShift && !isAdmin) {
      if (!verifyManagerPin(managerPin, 'Modification du fond de caisse initial')) {
        setPinError(true);
        return;
      }
    }

    const floatVal = Math.max(0, parseFloat(initialFloatInput) || 0);
    const res = await openShift(floatVal);
    if (!res.ok) {
      showNotice(res.error || tr("Erreur d'ouverture de session.", 'خطأ في فتح الحصة.'), 'err', res.code);
      return;
    }
    onFloatInputChange('');
    setManagerPin('');
    onClose();
  };

  const handleCashDropSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(false);
    const amt = parseFloat(moveAmount) || 0;
    if (amt <= 0) return;

    const isOut = moveType === 'safe_drop';
    const reasonLabel = moveReason.trim() || (isOut ? 'Versement coffre-fort' : 'Apport monnaie');

    const res = recordCashMovement(isOut ? 'out' : 'in', amt, reasonLabel);
    if (!res.ok) {
      showNotice(res.error || tr('Montant supérieur au solde en caisse.', 'المبلغ أكبر من الرصيد.'), 'err', 'INSUFFICIENT_DRAWER_CASH');
      return;
    }

    setMoveAmount('');
    setMoveReason('');
    setManagerPin('');
    showNotice(tr(`Mouvement enregistré : ${isOut ? '-' : '+'}${amt.toFixed(3)} TND`, 'تم تسجيل الحركة بنجاح'));
  };

  const hasEnteredBlindCount = blindCountInput.trim() !== '';
  const countedVal = parseFloat(blindCountInput) || 0;
  const variance = Number((countedVal - expectedCashInDrawer).toFixed(3));
  const hasDiscrepancy = hasEnteredBlindCount && Math.abs(variance) >= 0.05;

  const handleBlindCloseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentShift || !hasEnteredBlindCount) return;
    setPinError(false);

    const validation = validateAndCloseShift({
      actualCashCounted: countedVal,
      justification: discrepancyNote,
      managerPin,
      ignoreActiveCart,
    });

    if (!validation.allowed) {
      if (validation.failureCode === 'MANAGER_PIN_REQUIRED') {
        setPinError(true);
      }
      showNotice(
        isAr ? validation.failureMessageAr || 'خطأ في الغلق' : validation.failureMessageFr || 'Échec de clôture',
        'err',
        validation.failureCode
      );
      return;
    }

    setBlindCountInput('');
    setDiscrepancyNote('');
    setManagerPin('');
    showNotice(tr(`Caisse clôturée avec succès (${validation.zReport?.id})`, 'تم غلق الحصة بنجاح'));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr('Gestion de Caisse', 'إدارة الصندوق')}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 select-none animate-in fade-in duration-200"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col">
        
        {/* Simple & Clean Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-base">
                  {tr('Gestion de Caisse', 'إدارة الصندوق')}
                </h2>
                <span
                  data-testid="session-state-badge"
                  className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-extrabold uppercase ${
                    sessionState === 'Open'
                      ? 'bg-emerald-500 text-slate-950'
                      : sessionState === 'Processing'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-rose-500 text-white'
                  }`}
                >
                  {sessionState}
                </span>
              </div>
              <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {currentUser?.name || 'Caissier'} ({activeTerminal?.code || `C0${activePosNumber}`})
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!currentShift && (
              <button
                type="button"
                onClick={handleReturnToPin}
                title={tr('Retour au Code PIN', 'العودة للرمز السري')}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 text-amber-400" />
                <span>{tr('PIN', 'الرمز')}</span>
              </button>
            )}
            {(currentShift || isAdmin) && (
              <button
                type="button"
                onClick={handleModalClose}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* 3 Clear Tabs */}
        <div className="grid grid-cols-3 gap-1 p-2 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleSelectTab('open')}
            className={`py-2.5 px-2 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'open'
                ? 'bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-900/50'
            }`}
          >
            <Unlock className="w-3.5 h-3.5" />
            <span>{tr('1. Fond Initial', '1. الخميرة')}</span>
          </button>

          <button
            type="button"
            disabled={!currentShift}
            onClick={() => handleSelectTab('cash_drop')}
            className={`py-2.5 px-2 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
              activeTab === 'cash_drop'
                ? 'bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-900/50'
            }`}
          >
            <Vault className="w-3.5 h-3.5" />
            <span>{tr('2. Sortie / Coffre', '2. السحب')}</span>
          </button>

          <button
            type="button"
            disabled={!currentShift}
            onClick={() => handleSelectTab('blind_close')}
            className={`py-2.5 px-2 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
              activeTab === 'blind_close'
                ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-900/50'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>{tr('3. Clôture', '3. الغلق')}</span>
          </button>
        </div>

        {/* Feedback Alert */}
        {feedback && (
          <div
            data-testid="session-validation-alert"
            className={`px-4 py-3 text-xs font-bold flex items-center justify-between gap-2 ${
              feedback.type === 'ok' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
            {feedback.code && (
              <span className="px-1.5 py-0.5 rounded bg-black/25 font-mono text-[10px] shrink-0">
                {feedback.code}
              </span>
            )}
          </div>
        )}

        {/* Tab Content */}
        <div className="p-6">
          {/* TAB 1: INITIAL FLOAT */}
          {activeTab === 'open' && (
            <form onSubmit={handleOpenShift} className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-500 block">
                    {tr('Fond de caisse actuel', 'خميرة الصندوق الحالية')}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {currentShift ? tr('Session déjà ouverte', 'الحصة مفتوحة') : tr('Prêt pour ouverture', 'جاهز للفتح')}
                  </span>
                </div>
                <span className="font-mono text-2xl font-extrabold text-emerald-600 tabular-nums">
                  {(parseFloat(initialFloatInput) || currentShift?.openingFloat || 0).toFixed(3)} TND
                </span>
              </div>

              {currentShift && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {tr('Solde théorique en caisse', 'الرصيد النظري')}
                  </span>
                  <span className="font-mono text-base font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {expectedCashInDrawer.toFixed(3)} TND
                  </span>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1.5">
                  {tr('Saisir le montant du fond de caisse (TND)', 'أدخل مبلغ خميرة الصندوق (د.ت)')}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  required
                  placeholder="0.000"
                  value={initialFloatInput}
                  onChange={(e) => onFloatInputChange(e.target.value)}
                  className="w-full min-h-[52px] px-4 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-2xl font-mono text-2xl font-extrabold text-center tabular-nums focus:outline-none focus:border-blue-900"
                />
              </div>

              {currentShift && !isAdmin && (
                <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{tr('Code PIN Manager requis pour modifier', 'رمز المسؤول إجباري للتعديل')}</span>
                  </div>
                  <input
                    type="password"
                    maxLength={6}
                    placeholder="PIN Manager"
                    value={managerPin}
                    onChange={(e) => setManagerPin(e.target.value)}
                    className="w-full min-h-[42px] px-3 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl font-mono text-sm font-bold text-center tracking-widest"
                  />
                  {pinError && <p className="text-xs font-bold text-rose-600">{tr('PIN incorrect', 'رمز غلط')}</p>}
                </div>
              )}

              <button
                type="submit"
                disabled={isAdmin || isTerminalDeactivated}
                className="w-full min-h-[52px] bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold rounded-2xl text-sm uppercase tracking-wider shadow-md transition-all"
              >
                {currentShift ? tr('Mettre à jour le fond', 'تحديث الخميرة') : tr('Ouvrir la Caisse', 'فتح الصندوق')}
              </button>
            </form>
          )}

          {/* TAB 2: CASH OUT / SAFE DROP */}
          {activeTab === 'cash_drop' && (
            <form onSubmit={handleCashDropSubmit} className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-600 dark:text-slate-300">
                  {tr('Solde actuel disponible', 'الرصيد الحالي المتوفر')}
                </span>
                <span className="font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {expectedCashInDrawer.toFixed(3)} TND
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMoveType('safe_drop')}
                  className={`min-h-[44px] rounded-xl text-xs font-bold border transition-all ${
                    moveType === 'safe_drop'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600'
                  }`}
                >
                  {tr('Sortie / Coffre (-)', 'سحب للخزنة (-)')}
                </button>
                <button
                  type="button"
                  onClick={() => setMoveType('cash_in')}
                  className={`min-h-[44px] rounded-xl text-xs font-bold border transition-all ${
                    moveType === 'cash_in'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600'
                  }`}
                >
                  {tr('Entrée / Apport (+)', 'إضافة صرف (+)')}
                </button>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr('Montant (TND)', 'المبلغ (د.ت)')}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.1"
                  required
                  placeholder="0.000"
                  value={moveAmount}
                  onChange={(e) => setMoveAmount(e.target.value)}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-xl font-extrabold text-center tabular-nums focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr('Motif / Justification', 'السبب الإجباري')}
                </label>
                <input
                  type="text"
                  required
                  placeholder={tr('Ex: Versement coffre #1', 'مثال: تحويل للخزنة')}
                  value={moveReason}
                  onChange={(e) => setMoveReason(e.target.value)}
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full min-h-[50px] bg-blue-900 hover:bg-blue-800 text-white font-bold rounded-2xl text-xs uppercase tracking-wider shadow-md transition-all"
              >
                {tr('Enregistrer le mouvement', 'تسجيل الحركة')}
              </button>
            </form>
          )}

          {/* TAB 3: BLIND CLOSE */}
          {activeTab === 'blind_close' && (
            <form onSubmit={handleBlindCloseSubmit} className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-900 text-white flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-amber-400 font-bold block">
                    {tr('Comptage à l’Aveugle', 'الحساب السري')}
                  </span>
                </div>

                {isAdmin || managerRevealedExpected ? (
                  <span className="font-mono text-sm font-extrabold text-emerald-400">
                    {formatPrice(expectedCashInDrawer)}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (verifyManagerPin(managerPin, 'Voir théorique')) {
                        setManagerRevealedExpected(true);
                      } else {
                        showNotice(tr('PIN Manager requis', 'PIN إجباري'), 'err');
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{tr('Voir', 'عرض')}</span>
                  </button>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1.5">
                  {tr('Montant réel compté (TND)', 'المبلغ الفعلي (د.ت)')}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  required
                  placeholder="0.000"
                  value={blindCountInput}
                  onChange={(e) => setBlindCountInput(e.target.value)}
                  className="w-full min-h-[54px] px-4 bg-slate-50 dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-700 focus:border-rose-600 rounded-2xl font-mono text-2xl font-extrabold text-center tabular-nums focus:outline-none"
                />
              </div>

              {hasEnteredBlindCount && (
                <div
                  className={`p-3.5 rounded-2xl border space-y-2.5 ${
                    !hasDiscrepancy
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-mono font-bold">
                    <span>
                      {!hasDiscrepancy
                        ? tr('Caisse exacte (Aucun écart)', 'الصندوق مطابق')
                        : variance < 0
                        ? tr('Manquant de caisse', 'نقص في الصندوق')
                        : tr('Excédent de caisse', 'زيادة في الصندوق')}
                    </span>
                    <span className="text-base font-extrabold">
                      {variance > 0 ? `+${variance.toFixed(3)}` : variance.toFixed(3)} TND
                    </span>
                  </div>

                  {hasDiscrepancy && (
                    <div className="space-y-2 pt-2 border-t border-rose-200 dark:border-rose-800/60">
                      <input
                        type="text"
                        placeholder={tr('Motif de l’écart (obligatoire)...', 'سبب الفارق (إجباري)...')}
                        value={discrepancyNote}
                        onChange={(e) => setDiscrepancyNote(e.target.value)}
                        className="w-full min-h-[40px] px-3 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 rounded-xl text-xs"
                      />
                      {!isAdmin && (
                        <input
                          type="password"
                          maxLength={6}
                          placeholder={tr('PIN Manager pour valider l’écart', 'PIN المسؤول للموافقة على الفارق')}
                          value={managerPin}
                          onChange={(e) => setManagerPin(e.target.value)}
                          className="w-full min-h-[40px] px-3 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 rounded-xl font-mono text-xs font-bold text-center tracking-widest"
                        />
                      )}
                      {pinError && <p className="text-xs font-bold text-rose-600">{tr('PIN incorrect', 'رمز غلط')}</p>}
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={!currentShift || !hasEnteredBlindCount}
                className="w-full min-h-[52px] bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-bold rounded-2xl text-xs uppercase tracking-wider shadow-md transition-all"
              >
                {tr('Clôturer la Caisse & Émettre Rapport Z', 'غلق الحصة وإصدار تقرير Z')}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

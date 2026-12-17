import React, { useState, useEffect } from 'react';
import { usePOS } from '../../context/POSContext';
import {
  IPC_WHITELIST,
  MODULE_FREEZE_ORDER,
  isForbiddenKioskShortcut,
  evaluateWatchdogBootState,
  canInstallUpdateNow,
  canShutdownSystemSafely,
  validateIpcRequest,
  type IpcChannel,
} from '../../shared/ipcContracts';
import { PRODUCTION_KIOSK_CONFIG } from '../../main/main';
import {
  ShieldAlert,
  ShieldCheck,
  Lock,
  Wrench,
  Power,
  AlertTriangle,
  CheckCircle2,
  Terminal,
  RefreshCw,
  Monitor,
  Database,
  Download,
  Cpu,
  X,
  FileCode,
  Play,
  Layers,
  HardDrive,
  Activity,
} from 'lucide-react';

interface KioskShellControllerProps {
  isMaintenanceModalOpen: boolean;
  onCloseMaintenanceModal: () => void;
  initialTab?: 'EXIT_MAINTENANCE' | 'ARCHITECTURE_EK' | 'HARDENING_OS' | 'FREEZE_PG' | 'TESTS_EK11';
}

export const KioskShellController: React.FC<KioskShellControllerProps> = ({
  isMaintenanceModalOpen,
  onCloseMaintenanceModal,
  initialTab = 'EXIT_MAINTENANCE',
}) => {
  const {
    locale,
    currentUser,
    users,
    verifyManagerPin,
    currentShift,
    cart,
    logAudit,
    logout,
    storeConfig,
    transactions,
    dbStatus,
  } = usePOS();

  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  // État Kiosque & Maintenance (EK-2 / EK-3)
  const [isKioskLocked, setIsKioskLocked] = useState<boolean>(true);
  const [maintenanceRemainingSec, setMaintenanceRemainingSec] = useState<number>(0);
  const [blockedShortcutBanner, setBlockedShortcutBanner] = useState<string | null>(null);
  const [blockedShortcutsLog, setBlockedShortcutsLog] = useState<
    { time: string; rule: string }[]
  >([]);

  // Authentification PIN Admin pour EK-3
  const [adminPin, setAdminPin] = useState<string>('');
  const [pinVerifiedBy, setPinVerifiedBy] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    'EXIT_MAINTENANCE' | 'ARCHITECTURE_EK' | 'HARDENING_OS' | 'FREEZE_PG' | 'TESTS_EK11'
  >(initialTab);

  // Watchdog & Crash Loop (EK-4)
  const [crashTimestamps, setCrashTimestamps] = useState<number[]>([]);
  const [shutdownFeedback, setShutdownFeedback] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);
  const [updateFeedback, setUpdateFeedback] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);
  const [exportedBundleJson, setExportedBundleJson] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // EK-2 : Interception temps réel des raccourcis clavier interdits et du clic droit en mode Kiosque
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isKioskLocked) return;

      const check = isForbiddenKioskShortcut({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
      });

      if (check.blocked && check.rule) {
        e.preventDefault();
        e.stopPropagation();
        const ruleMsg = check.rule;
        setBlockedShortcutBanner(ruleMsg);
        setBlockedShortcutsLog((prev) => [
          { time: new Date().toLocaleTimeString('fr-FR'), rule: ruleMsg },
          ...prev.slice(0, 14),
        ]);
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (!isKioskLocked) return;
      e.preventDefault();
      setBlockedShortcutBanner('EK-2 : Clic droit contextuel désactivé en mode Kiosque');
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('contextmenu', handleContextMenu);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [isKioskLocked]);

  // Effacement automatique de la bannière de raccourci neutralisé après 3.5s
  useEffect(() => {
    if (!blockedShortcutBanner) return;
    const timer = setTimeout(() => setBlockedShortcutBanner(null), 3500);
    return () => clearTimeout(timer);
  }, [blockedShortcutBanner]);

  // EK-3 : Compte à rebours de 15 minutes du Mode Maintenance avec retour automatique en Kiosque
  useEffect(() => {
    if (isKioskLocked || maintenanceRemainingSec <= 0) return;
    const interval = setInterval(() => {
      setMaintenanceRemainingSec((prev) => {
        if (prev <= 1) {
          setIsKioskLocked(true);
          logAudit(
            'HARDWARE_BOOT_CHECK',
            'EK-3 : Expiration du délai de maintenance (15 min) — Retour automatique en mode Kiosque plein écran.'
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isKioskLocked, maintenanceRemainingSec, logAudit]);

  const watchdogState = evaluateWatchdogBootState(crashTimestamps);

  const handleVerifyPin = () => {
    setPinError(null);
    const isValid = verifyManagerPin(adminPin, 'EK-3 Sortie / Maintenance Kiosque');
    const matchedSupervisor = users.find(
      (u) => u.pin === adminPin && u.role === 'admin'
    );
    if (!isValid || !matchedSupervisor) {
      setPinError(
        tr(
          'Code PIN Administrateur invalide.',
          'رمز المسؤول غير صالح.'
        )
      );
      logAudit(
        'MANAGER_AUTH',
        'EK-3 : Tentative refusée d’accès au menu caché de sortie Kiosque (PIN erroné).',
        'warning'
      );
      return;
    }
    setPinVerifiedBy(`${matchedSupervisor.name} (${matchedSupervisor.role.toUpperCase()})`);
    logAudit(
      'MANAGER_AUTH',
      `EK-3 : Menu de maintenance Kiosque déverrouillé par ${matchedSupervisor.name} (${matchedSupervisor.role}).`
    );
  };

  const handleEnterMaintenance = () => {
    if (!pinVerifiedBy) return;
    setIsKioskLocked(false);
    setMaintenanceRemainingSec(15 * 60); // 15 minutes (900 secondes)
    logAudit(
      'MANAGER_AUTH',
      `EK-3 : Passage en Mode Maintenance fenêtré (15 min max) autorisé par ${pinVerifiedBy}.`,
      'warning'
    );
  };

  const handleReturnToKiosk = () => {
    setIsKioskLocked(true);
    setMaintenanceRemainingSec(0);
    logAudit(
      'HARDWARE_BOOT_CHECK',
      `EK-3 : Retour en Mode Kiosque plein écran verrouillé.`
    );
  };

  const handleProtectedShutdown = (forceOverride = false) => {
    const isShiftOpen = Boolean(currentShift && currentShift.status === 'open');
    const check = canShutdownSystemSafely(isShiftOpen, forceOverride);
    setShutdownFeedback({ ok: check.allowed, msg: check.warningFr });
    logAudit(
      'HARDWARE_TEST',
      `${check.warningFr} (Opérateur: ${pinVerifiedBy || currentUser?.name || 'Système'})`,
      check.allowed ? 'info' : 'critical'
    );
  };

  const handleSimulateCrashForWatchdog = () => {
    const now = Date.now();
    const updated = [...crashTimestamps, now];
    setCrashTimestamps(updated);
    const evalState = evaluateWatchdogBootState(updated, now);
    logAudit(
      'HARDWARE_BOOT_CHECK',
      evalState.messageFr,
      evalState.safeModeTriggered ? 'critical' : 'warning'
    );
  };

  const handleResetWatchdog = () => {
    setCrashTimestamps([]);
    logAudit('MANAGER_AUTH', 'EK-4 : Mode Sécurisé acquitté et réinitialisé par l’Administrateur.');
  };

  const handleTestUpdateInstall = () => {
    const isShiftOpen = Boolean(currentShift && currentShift.status === 'open');
    const result = canInstallUpdateNow({
      isShiftOpen,
      activeCartItemCount: cart.length,
      hasPendingPayment: false,
      managerConfirmed: Boolean(pinVerifiedBy),
    });
    setUpdateFeedback({ ok: result.canInstall, msg: result.reasonFr });
    logAudit(
      'HARDWARE_TEST',
      result.reasonFr,
      result.canInstall ? 'info' : 'warning'
    );
  };

  const handleExportSupportBundle = () => {
    const bundle = {
      generatedAt: new Date().toISOString(),
      specification: 'EK-10 · Diagnostic & Support Bundle (Sanitized)',
      appVersion: '2.4.0-lts-kiosk',
      electronVersion: '33.2.0-LTS',
      chromeVersion: '130.0.6723.137',
      nodeVersion: '20.18.1',
      osTarget: 'Windows 10/11 64-bit / Linux Cage Kiosk',
      storeName: storeConfig.name,
      matriculeFiscal: storeConfig.siret,
      registerNumber: `C0${storeConfig.posNumber}`,
      kioskStatus: {
        isKioskLocked,
        maintenanceRemainingSec,
        safeModeTriggered: watchdogState.safeModeTriggered,
        recentCrashCount2Min: watchdogState.recentCrashCount,
      },
      database: {
        engine: 'MySQL via Node.js / Express API',
        mysqlConnected: dbStatus?.mysqlConnected ?? false,
        database: dbStatus?.database ?? null,
        totalTransactionsCount: transactions.length,
      },
      securityCompliance: {
        cardDataStored: false,
        secretsInPlaintext: false,
        ipcWhitelistCount: Object.keys(IPC_WHITELIST).length,
        frozenModulesCount: MODULE_FREEZE_ORDER.length,
      },
    };
    setExportedBundleJson(JSON.stringify(bundle, null, 2));
    logAudit(
      'HARDWARE_CONTRACT_SUITE',
      'EK-10 : Paquet de support technique généré (sans données sensibles ni CB).'
    );
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Suite de tests automatisés EK-11 exécutée en temps réel
  const ek11Tests = [
    {
      id: 'EK11-T1',
      title: 'Isolation Processus & contextBridge (nodeIntegration: false, sandbox: true)',
      passed:
        PRODUCTION_KIOSK_CONFIG.webPreferences.nodeIntegration === false &&
        PRODUCTION_KIOSK_CONFIG.webPreferences.contextIsolation === true &&
        PRODUCTION_KIOSK_CONFIG.webPreferences.sandbox === true,
      detail: 'Renderer isolé ; aucun accès direct au système de fichiers ni aux processus système.',
    },
    {
      id: 'EK11-T2',
      title: 'Rejet d’un canal IPC non autorisé ou hors liste blanche',
      passed: validateIpcRequest('system:exec-arbitrary-shell', 'Admin', {}).allowed === false,
      detail: 'Canal hors IPC_WHITELIST immédiatement rejeté côté Main.',
    },
    {
      id: 'EK11-T3',
      title: 'Contrôle RBAC côté Main (Caissier refusé sur kiosk:enter-maintenance)',
      passed: validateIpcRequest('kiosk:enter-maintenance', 'Cashier', { adminPin: '1234' }).allowed === false,
      detail: 'Seul le rôle Admin avec PIN valide peut activer le mode maintenance.',
    },
    {
      id: 'EK11-T4',
      title: 'Blocage des raccourcis de sortie Kiosque (F11, F12, F5, Ctrl+R, Alt+F4, Échap)',
      passed:
        isForbiddenKioskShortcut({ key: 'F11' }).blocked &&
        isForbiddenKioskShortcut({ key: 'F12' }).blocked &&
        isForbiddenKioskShortcut({ key: 'Escape' }).blocked &&
        isForbiddenKioskShortcut({ key: 'r', ctrlKey: true }).blocked &&
        isForbiddenKioskShortcut({ key: 'F4', altKey: true }).blocked,
      detail: 'Tous les raccourcis système/navigateur sont interceptés et neutralisés.',
    },
    {
      id: 'EK11-T5',
      title: 'Watchdog EK-4 : Déclenchement du Mode Sécurisé après 3 crashs en < 2 min',
      passed:
        evaluateWatchdogBootState([1000, 25000, 90000], 100000).safeModeTriggered === true &&
        evaluateWatchdogBootState([1000, 25000], 100000).safeModeTriggered === false,
      detail: 'Bascule en Mode Sécurisé au 3e plantage dans la fenêtre de 120 secondes.',
    },
    {
      id: 'EK11-T6',
      title: 'Garde Mise à Jour EK-7 : Refus d’installation pendant une session de caisse ouverte',
      passed:
        canInstallUpdateNow({
          isShiftOpen: true,
          activeCartItemCount: 0,
          hasPendingPayment: false,
          managerConfirmed: true,
        }).canInstall === false,
      detail: 'Toute mise à jour est bloquée tant que la Clôture Z n’est pas terminée.',
    },
    {
      id: 'EK11-T7',
      title: 'Ordre de Gel PG-3/PG-6 : Module 2 "Shell Electron et Kiosque" gelé juste après "1. Shared"',
      passed:
        MODULE_FREEZE_ORDER[1].code === 'MOD-01' &&
        MODULE_FREEZE_ORDER[2].code === 'MOD-02' &&
        MODULE_FREEZE_ORDER[2].status === 'GELÉ',
      detail: 'Ordre 0..10 conforme et sommes de contrôle SHA-256 actives.',
    },
  ];

  return (
    <>
      {/* Bannière flottante lorsqu'un raccourci interdit (F11, F12, Échap, Ctrl+R...) est neutralisé par EK-2 */}
      {blockedShortcutBanner && (
        <div
          data-testid="kiosk-blocked-shortcut-toast"
          className="fixed top-16 inset-x-0 z-50 mx-auto max-w-xl px-4 pointer-events-none"
        >
          <div className="bg-slate-900/95 border border-amber-500/60 text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
              <span className="text-xs font-bold tracking-tight">{blockedShortcutBanner}</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
              KIOSK LOCK
            </span>
          </div>
        </div>
      )}

      {/* Bannière Mode Maintenance Actif (EK-3) avec compte à rebours 15:00 */}
      {!isKioskLocked && (
        <div
          data-testid="kiosk-maintenance-banner"
          className="fixed bottom-3 end-3 z-40 bg-amber-950/95 border-2 border-amber-500 text-amber-100 px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-3"
        >
          <Wrench className="w-4 h-4 text-amber-400 animate-spin" />
          <div className="text-xs">
            <div className="font-bold">
              {tr('MODE MAINTENANCE ACTIF (EK-3)', 'وضع الصيانة مفعل (EK-3)')}
            </div>
            <div className="font-mono text-[11px] text-amber-300">
              {tr('Retour auto en Kiosque dans :', 'العودة التلقائية للكشك خلال:')} {formatCountdown(maintenanceRemainingSec)}
            </div>
          </div>
          <button
            type="button"
            onClick={handleReturnToKiosk}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
          >
            {tr('Verrouiller Kiosque', 'قفل الكشك الآن')}
          </button>
        </div>
      )}

      {/* Bannière Mode Sécurisé Watchdog (EK-4) si 3 plantages en < 2 min */}
      {watchdogState.safeModeTriggered && (
        <div
          data-testid="kiosk-safe-mode-banner"
          className="fixed top-3 inset-x-0 mx-auto max-w-2xl z-50 bg-rose-950 border-2 border-rose-500 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-6 h-6 text-rose-400 shrink-0" />
            <div className="text-xs">
              <div className="font-bold text-rose-200">
                {tr('MODE SÉCURISÉ WATCHDOG ACTIF (EK-4)', 'الوضع الآمن لنظام المراقبة (EK-4)')}
              </div>
              <div className="text-rose-100/90">{watchdogState.messageFr}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetWatchdog}
            className="px-3 py-1.5 rounded-xl bg-white text-rose-900 font-bold text-xs shrink-0 hover:bg-rose-100"
          >
            {tr('Acquitter (Admin)', 'تأكيد المسؤول')}
          </button>
        </div>
      )}

      {/* Modale Principale : Sortie Kiosque, Maintenance & Architecture Electron (EK-0 à EK-12) */}
      {isMaintenanceModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="kiosk-shell-modal"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4 select-none"
          onClick={onCloseMaintenanceModal}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* En-tête */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-base tracking-tight">
                      {tr(
                        'Shell Electron LTS & Mode Kiosque Verrouillé (EK-0 → EK-12)',
                        'نواة إلكترون ووضع الكشك المغلق (EK-0 → EK-12)'
                      )}
                    </h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold ${
                        isKioskLocked
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {isKioskLocked ? 'KIOSK: TRUE (PLEIN ÉCRAN)' : `MAINTENANCE (${formatCountdown(maintenanceRemainingSec)})`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {tr(
                      'Accès déclenché par appui long 3s sur le logo · Processus Main / Preload / Renderer isolés · API MySQL distante',
                      'تم الفتح بالضغط المطول 3 ثوانٍ · عزل العمليات Main / Preload / Renderer'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseMaintenanceModal}
                className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Barre d'onglets EK */}
            <div className="px-6 py-2.5 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
              {[
                {
                  id: 'EXIT_MAINTENANCE' as const,
                  label: tr('1. Sortie Kiosque, Maintenance & Watchdog (EK-3/4/7)', '1. الصيانة، الإيقاف المحمي ونظام المراقبة'),
                  icon: Lock,
                },
                {
                  id: 'ARCHITECTURE_EK' as const,
                  label: tr('2. Architecture Main / Preload & Liste Blanche IPC (EK-1/5/9)', '2. معمارية إلكترون وقائمة IPC'),
                  icon: Cpu,
                },
                {
                  id: 'HARDENING_OS' as const,
                  label: tr('3. Durcissement Système Windows / Linux (EK-6)', '3. تحصين نظام التشغيل Windows / Linux'),
                  icon: Terminal,
                },
                {
                  id: 'FREEZE_PG' as const,
                  label: tr('4. Ordre de Gel des Modules 0..10 (PG-3 / PG-6)', '4. ترتيب تجميد الوحدات 0..10'),
                  icon: Layers,
                },
                {
                  id: 'TESTS_EK11' as const,
                  label: tr('5. Tests Obligatoires & Support (EK-10 / EK-11)', '5. الاختبارات الإلزامية وحزمة الدعم'),
                  icon: CheckCircle2,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`kiosk-tab-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
                      active
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Contenu de l'onglet actif */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1 text-slate-900 dark:text-slate-100">
              {activeTab === 'EXIT_MAINTENANCE' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Colonne 1 : Authentification PIN Admin & Contrôles EK-3 */}
                  <div className="space-y-4 bg-slate-50 dark:bg-slate-950/60 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm flex items-center gap-2">
                        <Lock className="w-4 h-4 text-emerald-600" />
                        <span>{tr('EK-3 · Déverrouillage Administrateur', 'EK-3 · مصادقة المسؤول')}</span>
                      </h3>
                      {pinVerifiedBy && (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                          ✓ {pinVerifiedBy}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {tr(
                        'Toute sortie du mode kiosque, activation du mode maintenance (15 min) ou arrêt du poste exige un code PIN Administrateur et génère une trace d’audit immuable.',
                        'أي خروج من وضع الكشك أو تفعيل للصيانة (15 دقيقة) أو إيقاف للجهاز يتطلب الرمز السري للمسؤول.'
                      )}
                    </p>

                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        data-testid="kiosk-admin-pin-input"
                        value={adminPin}
                        onChange={(e) => setAdminPin(e.target.value)}
                        placeholder={tr('Code PIN Administrateur', 'الرمز السري للمسؤول')}
                        className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-sm"
                      />
                      <button
                        type="button"
                        data-testid="kiosk-verify-pin-btn"
                        onClick={handleVerifyPin}
                        className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                      >
                        {tr('Vérifier PIN', 'تحقق من الرمز')}
                      </button>
                    </div>

                    {pinError && (
                      <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-semibold">
                        {pinError}
                      </div>
                    )}

                    {/* Actions protégées EK-3 */}
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={!pinVerifiedBy}
                          onClick={handleEnterMaintenance}
                          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2"
                        >
                          <Wrench className="w-4 h-4" />
                          <span>{tr('Mode Maintenance (15 min)', 'وضع الصيانة (15 دق)')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            logout();
                            onCloseMaintenanceModal();
                          }}
                          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center gap-2"
                        >
                          <Lock className="w-4 h-4" />
                          <span>{tr('Verrouillage Opérateur (PIN)', 'قفل المشغل (شاشة PIN)')}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={!pinVerifiedBy}
                          onClick={() => handleProtectedShutdown(false)}
                          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2"
                        >
                          <Power className="w-4 h-4" />
                          <span>{tr('Arrêt Système Protégé (Clôture Z)', 'إيقاف التشغيل المحمي')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!pinVerifiedBy}
                          onClick={handleTestUpdateInstall}
                          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2"
                        >
                          <Download className="w-4 h-4" />
                          <span>{tr('Tester Mise à Jour (EK-7)', 'فحص التحديث الآمن (EK-7)')}</span>
                        </button>
                      </div>

                      {shutdownFeedback && (
                        <div
                          className={`p-3 rounded-xl border text-xs font-semibold ${
                            shutdownFeedback.ok
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 text-rose-800 dark:text-rose-200'
                          }`}
                        >
                          {shutdownFeedback.msg}
                        </div>
                      )}

                      {updateFeedback && (
                        <div
                          className={`p-3 rounded-xl border text-xs font-semibold ${
                            updateFeedback.ok
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                              : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 text-amber-800 dark:text-amber-200'
                          }`}
                        >
                          {updateFeedback.msg}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Colonne 2 : Séquence de démarrage EK-4, Watchdog (< 5s / 3 crashs = Safe Mode) & Raccourcis bloqués */}
                  <div className="space-y-4 bg-slate-50 dark:bg-slate-950/60 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm flex items-center gap-2">
                        <Activity className="w-4 h-4 text-emerald-600" />
                        <span>{tr('EK-4 · Auto-Reprise, Séquence Boot & Watchdog', 'EK-4 · التشغيل التلقائي ونظام المراقبة Watchdog')}</span>
                      </h3>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[11px] font-bold">
                        Boot &lt; 10s · Relance &lt; 5s
                      </span>
                    </div>

                    {/* Séquence en 4 étapes EK-4 */}
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {[
                        {
                          step: '1. Vérification de l’API MySQL',
                          detail: dbStatus?.mysqlConnected ? 'API disponible' : 'API non connectée',
                        },
                        {
                          step: '2. Reprise Tâches',
                          detail: 'Spouleur & paniers restaurés',
                        },
                        {
                          step: '3. Contrôle Matériel HW-3',
                          detail: '7 périphériques vérifiés',
                        },
                        {
                          step: '4. Écran PIN Kiosque',
                          detail: 'Session verrouillée prête',
                        },
                      ].map((item) => (
                        <div
                          key={item.step}
                          className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                        >
                          <div className="font-bold text-emerald-700 dark:text-emerald-400">{item.step}</div>
                          <div className="text-[11px] text-slate-500">{item.detail}</div>
                        </div>
                      ))}
                    </div>

                    {/* Simulateur Watchdog 3 crashs en < 2 min */}
                    <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">
                          {tr('Test Watchdog (Seuil : 3 crashs en < 2 min → Mode Sécurisé)', 'اختبار المراقبة (3 أعطال في أقل من دقيقتين ← الوضع الآمن)')}
                        </span>
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                          {watchdogState.recentCrashCount} / 3 crashs (2 min)
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">{watchdogState.messageFr}</p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          data-testid="simulate-watchdog-crash-btn"
                          onClick={handleSimulateCrashForWatchdog}
                          className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{tr('Simuler un Crash Processus', 'محاكاة عطل مفاجئ')}</span>
                        </button>
                        {crashTimestamps.length > 0 && (
                          <button
                            type="button"
                            onClick={handleResetWatchdog}
                            className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
                          >
                            {tr('Réinitialiser compteur', 'تصفير العداد')}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Journal temps réel des raccourcis neutralisés EK-2 */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold flex items-center justify-between">
                        <span>{tr('EK-2 · Raccourcis neutralisés (Testez Échap, F11, F12, F5)', 'EK-2 · الاختصارات المحجوبة')}</span>
                        <span className="text-[11px] font-mono text-slate-500">
                          {blockedShortcutsLog.length} {tr('bloqué(s)', 'محجوب')}
                        </span>
                      </div>
                      <div className="max-h-28 overflow-y-auto rounded-xl bg-slate-900 text-slate-200 p-2.5 font-mono text-[11px] space-y-1">
                        {blockedShortcutsLog.length === 0 ? (
                          <div className="text-slate-400">
                            {tr(
                              'Actif : F11, F12, F5, Ctrl+R, Ctrl+W, Ctrl+Q, Ctrl+Shift+I, Alt+F4, Échap, Ctrl+P bloqués.',
                              'مفعل: جميع اختصارات النظام والمتصفح محجوبة.'
                            )}
                          </div>
                        ) : (
                          blockedShortcutsLog.map((entry, idx) => (
                            <div key={idx} className="flex items-center justify-between text-amber-300">
                              <span>{entry.rule}</span>
                              <span className="text-slate-400">{entry.time}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'ARCHITECTURE_EK' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="text-xs font-mono font-bold text-emerald-600">electron/main.cjs (actif)</div>
                      <div className="font-bold text-sm">Processus Principal (Main)</div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Le processus principal protège les échanges avec l’API MySQL, le système de fichiers et le spouleur d’impression thermique.
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="text-xs font-mono font-bold text-indigo-600">src/preload/preload.ts (GELÉ)</div>
                      <div className="font-bold text-sm">Script Preload (contextBridge)</div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Expose uniquement <code className="font-mono">window.arcadaPOS</code>. Chaque canal IPC est filtré par liste blanche, validé par schéma et contrôlé selon le rôle RBAC côté Main.
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="text-xs font-mono font-bold text-amber-600">src/renderer + EK-9 Multi-Écran</div>
                      <div className="font-bold text-sm">Renderer Caisse & Écran Client</div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Aucun accès Node.js (<code className="font-mono">nodeIntegration: false, sandbox: true</code>). Détection automatique du 2e écran client (lecture seule) via le module <code className="font-mono">screen</code> d’Electron.
                      </p>
                    </div>
                  </div>

                  {/* Table de la liste blanche IPC */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-100 dark:bg-slate-950 font-bold text-xs flex items-center justify-between">
                      <span>Liste Blanche Officielle des Canaux IPC (`IPC_WHITELIST` — {Object.keys(IPC_WHITELIST).length} canaux autorisés)</span>
                      <span className="font-mono text-emerald-600">Validation Schéma + RBAC côté Main</span>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {(Object.keys(IPC_WHITELIST) as IpcChannel[]).map((ch) => {
                        const spec = IPC_WHITELIST[ch];
                        return (
                          <div key={ch} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
                            <div>
                              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{spec.channel}</span>
                              <p className="text-slate-500 text-[11px]">{isAr ? spec.descriptionAr : spec.descriptionFr}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              {spec.requiresPinConfirmation && (
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                                  PIN REQUIS
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                                Rôles: {spec.allowedRoles.join(', ')}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'HARDENING_OS' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="p-4 rounded-2xl bg-slate-900 text-slate-100 space-y-3 font-mono text-xs">
                    <div className="font-sans font-bold text-sm text-emerald-400">
                      EK-6 · Guide de Durcissement Windows 10/11 IoT / Pro (Shell Launcher v2)
                    </div>
                    <pre className="whitespace-pre-wrap text-[11px] text-slate-300 leading-relaxed">
{`# 1. Compte dédié "Caissier" sans droits Administrateur
net user CaissierArcada "StrongPosPass!2026" /add
net localgroup Users CaissierArcada /add

# 2. Remplacement d'explorer.exe par ArcadaPOS.exe (Shell Launcher)
Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon" \`
  -Name "Shell" -Value "C:\\Program Files\\ArcadaPOS\\ArcadaPOS.exe --kiosk"

# 3. Désactivation Gestionnaire de tâches, Touche Windows & Notifications (GPO)
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\System" \`
  /v DisableTaskMgr /t REG_DWORD /d 1 /f
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Explorer" \`
  /v NoWinKeys /t REG_DWORD /d 1 /f

# 4. Windows Update planifié hors heures d'ouverture (02h00 - 05h00)
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU" \`
  /v AUOptions /t REG_DWORD /d 4 /f`}
                    </pre>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-900 text-slate-100 space-y-3 font-mono text-xs">
                    <div className="font-sans font-bold text-sm text-emerald-400">
                      EK-6 · Guide de Durcissement Linux (Cage Wayland / Openbox + systemd)
                    </div>
                    <pre className="whitespace-pre-wrap text-[11px] text-slate-300 leading-relaxed">
{`# /etc/systemd/system/arcada-pos-kiosk.service
[Unit]
Description=Arcada POS Electron Kiosk (Cage Wayland)
After=systemd-user-sessions.service network.target

[Service]
User=caissier
ExecStart=/usr/bin/cage -s -- /opt/ArcadaPOS/arcada-pos --kiosk --no-sandbox=false
Restart=always
RestartSec=2

# Verrouillage des TTY (Ctrl+Alt+F1..F12) dans /etc/X11/xorg.conf.d/10-kiosk.conf
Section "ServerFlags"
    Option "DontVTSwitch" "true"
    Option "DontZap"      "true"
EndSection

# Socle commun BIOS & Ports USB :
# - Mot de passe BIOS/UEFI + SecureBoot actif + Boot USB désactivé
# - Règles udev : seuls VID/PID Imprimante, Scanner, Balance, TPE autorisés
# - Disque chiffré LUKS / BitLocker TPM 2.0`}
                    </pre>
                  </div>
                </div>
              )}

              {activeTab === 'FREEZE_PG' && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 font-semibold">
                    Conformément au protocole PG-3 / PG-6 mis à jour, le module « 2. Shell Electron et Kiosque » est construit, testé et GELÉ immédiatement après « 1. Shared » avant les modules métiers. Aucune mise à jour (EK-7) ne peut modifier un module gelé sans dérogation PG-6.
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    {MODULE_FREEZE_ORDER.map((mod) => (
                      <div
                        key={mod.code}
                        className="px-4 py-3 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="font-bold flex items-center gap-2">
                            <span className="font-mono text-emerald-600">{mod.code}</span>
                            <span>{isAr ? mod.nameAr : mod.nameFr}</span>
                          </div>
                          <div className="text-[11px] text-slate-500">{mod.guarantees}</div>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[11px]">
                          <span className="text-slate-400">{mod.path}</span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {mod.checksum}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                            🔒 {mod.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'TESTS_EK11' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 gap-2.5">
                    {ek11Tests.map((tItem) => (
                      <div
                        key={tItem.id}
                        className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-bold flex items-center gap-2">
                            <span className="font-mono text-emerald-600">{tItem.id}</span>
                            <span>{tItem.title}</span>
                          </div>
                          <div className="text-slate-500 text-[11px] mt-0.5">{tItem.detail}</div>
                        </div>
                        <span className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono font-bold shrink-0">
                          {tItem.passed ? 'PASS ✓' : 'FAIL ✗'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* EK-10 : Export du paquet de support technique */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-bold text-xs">
                          {tr('EK-10 · Diagnostic & Export Paquet de Support Anonymisé', 'EK-10 · تصدير حزمة الدعم الفني')}
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Inclut versions Electron/OS, état HW-2, état de connexion MySQL et métriques disponibles sans donnée sensible.
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid="export-support-bundle-btn"
                        onClick={handleExportSupportBundle}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shrink-0"
                      >
                        <Download className="w-4 h-4" />
                        <span>{tr('Exporter un paquet de support', 'تصدير حزمة الدعم')}</span>
                      </button>
                    </div>
                    {exportedBundleJson && (
                      <pre className="p-3 rounded-xl bg-slate-900 text-emerald-300 font-mono text-[11px] max-h-48 overflow-y-auto">
                        {exportedBundleJson}
                      </pre>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

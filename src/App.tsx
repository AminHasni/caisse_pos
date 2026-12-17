import React, { useState, useEffect, useCallback } from 'react';
import { POSProvider, usePOS } from './context/POSContext';
import { Navbar } from './components/Navbar';
import { CashierView } from './components/cashier/CashierView';
import { StockManagement } from './components/stock/StockManagement';
import { SuppliersView } from './components/suppliers/SuppliersView';
import { ClientsView } from './components/clients/ClientsView';
import { ReportsView } from './components/reports/ReportsView';
import { UserManagement } from './components/users/UserManagement';
import { KioskShellController } from './components/kiosk/KioskShellController';
import { WelcomeLockScreen } from './components/auth/WelcomeLockScreen';
import { AdminNotificationCenter } from './components/stock/AdminNotificationCenter';

const MainAppContent: React.FC = () => {
  const {
    activeView,
    setActiveView,
    currentShift,
    currentUser,
    isRestoringSession,
    pendingLoginUserId,
    setPendingLoginUserId,
    loginErrorMessage,
    clearLoginError,
    getServerNowDate,
    activeTerminal,
    terminals,
    loginWithPin,
    addUser,
    users,
    storeConfig,
    updateStoreConfig,
    locale,
    setLocale,
    theme,
    toggleTheme,
    isOffline,
    t,
    isLoadingDb,
  } = usePOS();
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);
  const [showKioskAdminModal, setShowKioskAdminModal] = useState(false);

  // Formulaire de création du premier compte Administrateur si la table pos_users est vide
  const [initAppName, setInitAppName] = useState(storeConfig.appName || 'Système de Caisse POS');
  const [initStoreName, setInitStoreName] = useState(storeConfig.name || 'Magasin Principal');
  const [initAdminName, setInitAdminName] = useState('');
  const [initAdminEmail, setInitAdminEmail] = useState('');
  const [initAdminPin, setInitAdminPin] = useState('');
  const [initAdminError, setInitAdminError] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser?.role === 'caissier' && !currentShift && activeView !== 'cashier') {
      setActiveView('cashier');
    }
  }, [activeView, currentShift, currentUser?.role, setActiveView]);

  const activeUsers = users.filter((u) => u.active !== false);
  const selectedOperator = activeUsers.find((u) => u.id === pendingLoginUserId) || null;
  const resolvedAppName =
    locale === 'ar'
      ? storeConfig.appNameAr || t('appName')
      : storeConfig.appName || t('appName');
  const resolvedStoreName =
    locale === 'ar' && storeConfig.nameAr ? storeConfig.nameAr : storeConfig.name;

  // Écoute de l'événement caché d'ouverture Maintenance Kiosque (EK-3 : appui long 3s sur le logo)
  useEffect(() => {
    const onOpenKiosk = () => {
      setShowKioskAdminModal(true);
    };
    window.addEventListener('open-kiosk-maintenance-modal', onOpenKiosk);
    return () => {
      window.removeEventListener('open-kiosk-maintenance-modal', onOpenKiosk);
    };
  }, []);

  const handleNumpadTap = useCallback(
    (val: string) => {
      if (val === 'C') {
        setPinInput('');
        setPinError(false);
        clearLoginError();
      } else if (val === 'BACK') {
        setPinInput((prev) => prev.slice(0, -1));
        setPinError(false);
        clearLoginError();
      } else if (/^\d$/.test(val)) {
        if (pinInput.length >= 4) return;
        const nextPin = pinInput + val;
        if (nextPin.length === 4) {
          setPinInput('');
          const success = loginWithPin(nextPin, pendingLoginUserId);
          if (!success) {
            setPinError(true);
            setTimeout(() => setPinError(false), 3500);
          }
        } else {
          setPinInput(nextPin);
        }
      }
    },
    [pinInput, loginWithPin, pendingLoginUserId, clearLoginError]
  );

  const handleCreateInitialAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = initAdminName.trim();
    const cleanPin = initAdminPin.trim();
    if (!cleanName) {
      setInitAdminError('Veuillez saisir le nom de l’administrateur.');
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setInitAdminError('Le code PIN doit comporter exactement 4 chiffres.');
      return;
    }
    setInitAdminError(null);
    if (initAppName.trim() || initStoreName.trim()) {
      updateStoreConfig({
        appName: initAppName.trim() || 'Système de Caisse POS',
        name: initStoreName.trim() || 'Magasin Principal',
      });
    }
    const created = addUser({
      name: cleanName,
      email: initAdminEmail.trim() || 'admin@magasin-pos.tn',
      role: 'admin',
      pin: cleanPin,
      badgeCode: 'BDG-ADMIN-01',
      posNumber: 1,
      active: true,
    });
    loginWithPin(cleanPin, created.id);
  };

  // Support du clavier physique / pavé numérique USB sur l'écran de verrouillage PIN
  useEffect(() => {
    if (currentUser || activeUsers.length === 0 || showKioskAdminModal)
      return;
    const onKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select') return;

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleNumpadTap(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleNumpadTap('BACK');
      } else if (e.key === 'Delete') {
        e.preventDefault();
        handleNumpadTap('C');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentUser, activeUsers.length, showKioskAdminModal, handleNumpadTap]);

  return (
    <div
      data-testid="kiosk-root-shell"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className="h-screen w-screen overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans select-none"
    >
      {/* CONTRÔLEUR GLOBAL DU SHELL KIOSQUE (EK-0..EK-12 : Interception silencieuse F11, F12, Échap, Ctrl+R, Clic droit) */}
      <KioskShellController
        isMaintenanceModalOpen={showKioskAdminModal}
        onCloseMaintenanceModal={() => setShowKioskAdminModal(false)}
      />

      {/* CONTENU PLEIN ÉCRAN KIOSQUE (SANS BARRE SYSTÈME SUPÉRIEURE) */}
      {!currentUser ? (
        isRestoringSession ? (
          <div
            role="status"
            className="flex-1 flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300"
          >
            <div className="flex items-center gap-3 px-5 py-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="w-5 h-5 rounded-full border-2 border-current border-e-transparent animate-spin" />
              <span>
                {locale === 'ar'
                  ? 'جارٍ استعادة الجلسة...'
                  : locale === 'en'
                  ? 'Restoring session...'
                  : 'Restauration de la session...'}
              </span>
            </div>
          </div>
        ) : (
          <WelcomeLockScreen
            locale={locale}
            setLocale={setLocale}
            theme={theme}
            toggleTheme={toggleTheme}
            isOffline={isOffline}
            t={t}
            resolvedAppName={resolvedAppName}
            resolvedStoreName={resolvedStoreName}
            storeConfig={storeConfig}
            activeTerminal={
              selectedOperator
                ? terminals.find((t) => t.posNumber === (selectedOperator.posNumber || 1)) ||
                  activeTerminal
                : activeTerminal
            }
            getServerNowDate={getServerNowDate}
            isLoadingDb={isLoadingDb}
            activeUsers={activeUsers}
            selectedOperator={selectedOperator}
            pendingLoginUserId={pendingLoginUserId}
            setPendingLoginUserId={setPendingLoginUserId}
            pinInput={pinInput}
            pinError={pinError}
            loginErrorMessage={loginErrorMessage}
            handleNumpadTap={handleNumpadTap}
            initAppName={initAppName}
            setInitAppName={setInitAppName}
            initStoreName={initStoreName}
            setInitStoreName={setInitStoreName}
            initAdminName={initAdminName}
            setInitAdminName={setInitAdminName}
            initAdminEmail={initAdminEmail}
            setInitAdminEmail={setInitAdminEmail}
            initAdminPin={initAdminPin}
            setInitAdminPin={setInitAdminPin}
            initAdminError={initAdminError}
            handleCreateInitialAdmin={handleCreateInitialAdmin}
          />
        )
      ) : (
        <>
          <Navbar />
          <AdminNotificationCenter />
          <main className="flex-1 flex overflow-hidden w-full min-h-0">
            {(activeView === 'cashier' ||
              (currentUser.role === 'caissier' && !currentShift) ||
              (currentUser.role !== 'admin' &&
                ['stock', 'suppliers', 'users', 'reports'].includes(activeView))) && (
              <CashierView />
            )}
            {activeView === 'clients' && (currentUser.role === 'admin' || currentShift) && (
              <ClientsView />
            )}
            {activeView === 'reports' && currentUser.role === 'admin' && <ReportsView />}
            {activeView === 'stock' && currentUser.role === 'admin' && <StockManagement />}
            {activeView === 'suppliers' && currentUser.role === 'admin' && <SuppliersView />}
            {activeView === 'users' && currentUser.role === 'admin' && <UserManagement />}
          </main>
        </>
      )}
    </div>
  );
};

export default function App() {
  return (
    <POSProvider>
      <MainAppContent />
    </POSProvider>
  );
}

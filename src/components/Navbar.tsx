import React, { useState, useRef } from 'react';
import { usePOS, ActiveViewType } from '../context/POSContext';
import { ArchitectSignature } from './common/ArchitectSignature';
import { AppLogo } from './common/AppLogo';
import {
  ShoppingBag,
  Package,
  BarChart3,
  Users,
  Wifi,
  WifiOff,
  Lock,
  Sun,
  Moon,
  UserCheck,
  LayoutGrid,
  X,
  Globe,
  Truck,
  Bell,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const {
    locale,
    setLocale,
    t,
    theme,
    toggleTheme,
    activeView,
    setActiveView,
    currentUser,
    currentShift,
    logout,
    isOffline,
    toggleOfflineMode,
    pendingOfflineSyncCount,
    cart,
    products,
    storeConfig,
    activeTerminal,
    autoPurchaseOrders,
    notifications,
    unreadNotificationsCount,
  } = usePOS();

  const [showLauncher, setShowLauncher] = useState(false);
  const [longPressProgress, setLongPressProgress] = useState(0);
  const longPressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // EK-3 : Appui long de 3 secondes sur le logo ou le badge Kiosque pour ouvrir le menu caché Admin
  const startLogoLongPress = () => {
    if (longPressTimerRef.current) clearInterval(longPressTimerRef.current);
    const startMs = Date.now();
    longPressTimerRef.current = setInterval(() => {
      const elapsed = Date.now() - startMs;
      const pct = Math.min(100, Math.round((elapsed / 3000) * 100));
      setLongPressProgress(pct);
      if (elapsed >= 3000) {
        if (longPressTimerRef.current) clearInterval(longPressTimerRef.current);
        longPressTimerRef.current = null;
        setLongPressProgress(0);
        setShowLauncher(false);
        window.dispatchEvent(new CustomEvent('open-kiosk-maintenance-modal'));
      }
    }, 60);
  };

  const cancelLogoLongPress = () => {
    if (longPressTimerRef.current) {
      clearInterval(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    setLongPressProgress(0);
  };

  const lowStockCount = products.filter(
    (p) => p.active !== false && p.stockQuantity <= p.minStockAlert
  ).length;

  const isAdmin = currentUser?.role === 'admin';
  const activeAdminNotifCount = isAdmin
    ? notifications.filter((n) => n.status === 'NEW' || n.status === 'READ').length
    : 0;

  const navItems: {
    id: ActiveViewType;
    label: string;
    desc: string;
    icon: React.ElementType;
    meta?: string;
    adminOnly?: boolean;
  }[] = [
    {
      id: 'cashier',
      label: t('navCashier'),
      desc: t('navCashierDesc'),
      icon: ShoppingBag,
      meta: isAdmin
        ? locale === 'ar'
          ? 'للقراءة فقط · البيع محظور'
          : 'Lecture seule · Vente bloquée'
        : cart.length > 0
        ? locale === 'ar'
          ? `${cart.length} سلع`
          : `${cart.length} art.`
        : locale === 'ar'
        ? 'نشط'
        : 'Actif',
    },
    {
      id: 'clients',
      label: t('navClients'),
      desc: t('navClientsDesc'),
      icon: UserCheck,
    },
    {
      id: 'reports',
      label: t('navReports'),
      desc: t('navReportsDesc'),
      icon: BarChart3,
      adminOnly: true,
    },
    {
      id: 'stock',
      label: t('navStock'),
      desc: t('navStockDesc'),
      icon: Package,
      adminOnly: true,
      meta:
        lowStockCount > 0
          ? locale === 'ar'
            ? `${lowStockCount} تنبيه`
            : `${lowStockCount} alerte(s)`
          : undefined,
    },
    {
      id: 'suppliers',
      label: locale === 'ar' ? 'المزوّدين والسلع' : 'Fournisseurs & BL',
      desc:
        locale === 'ar'
          ? 'وصولات التسليم، طلبات التزود والديون'
          : 'Bons de commande auto, BL, CMP & dettes',
      icon: Truck,
      adminOnly: true,
      meta:
        autoPurchaseOrders.length > 0
          ? locale === 'ar'
            ? `${autoPurchaseOrders.length} طلب آلي`
            : `${autoPurchaseOrders.length} BC auto`
          : 'RG-4F · CMP',
    },
    {
      id: 'users',
      label: t('navUsers'),
      desc: t('navUsersDesc'),
      icon: Users,
      adminOnly: true,
    },
  ];

  return (
    <>
      {/* Bouton unique "Modules" positionné en haut à gauche (Zone tactile ≥ 48px) */}
      <button
        type="button"
        data-testid="modules-trigger-btn"
        onClick={() => setShowLauncher(true)}
        aria-label={t('modulesBtn')}
        className="fixed top-3 start-3 z-40 min-h-[48px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center gap-2 ds-card-shadow ds-transition active:scale-[0.98] select-none border border-emerald-700/40 whitespace-nowrap"
      >
        <LayoutGrid className="w-4 h-4 shrink-0" />
        <span>{t('modulesBtn')}</span>
      </button>

      {/* Modale de navigation "Modules" en verre dépoli (Atelier Marine & Craie) */}
      {showLauncher && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Lanceur de Modules POS"
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4 select-none ds-transition"
          onClick={() => setShowLauncher(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-7 w-full max-w-5xl max-h-[92vh] overflow-y-auto ds-modal-shadow space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            {/* En-tête épuré : Magasin Unique & Nom de l'Enseigne */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
              <div
                onMouseDown={startLogoLongPress}
                onMouseUp={cancelLogoLongPress}
                onMouseLeave={cancelLogoLongPress}
                onTouchStart={startLogoLongPress}
                onTouchEnd={cancelLogoLongPress}
                title="EK-3 : Maintenir 3 secondes sur le logo pour la maintenance Kiosque"
                className="flex items-center gap-3.5 cursor-pointer group select-none"
              >
                <div className="relative w-12 h-12 rounded-2xl shadow-md flex items-center justify-center overflow-hidden shrink-0 group-hover:scale-105 ds-transition">
                  <AppLogo className="w-12 h-12 relative z-0" />
                  {longPressProgress > 0 && (
                    <span
                      className="absolute bottom-0 inset-x-0 bg-emerald-400/55 z-10"
                      style={{ height: `${longPressProgress}%` }}
                    />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="font-extrabold text-xl text-slate-900 dark:text-slate-100 tracking-tight">
                      {locale === 'ar' && storeConfig.nameAr ? storeConfig.nameAr : storeConfig.name}
                    </h2>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      {locale === 'ar' ? 'صندوق مخصّص' : 'Caisse dédiée'} ·{' '}
                      {activeTerminal?.code || `C0${currentUser?.posNumber || storeConfig.posNumber || 1}`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2">
                    <span>{t('modulesSubtitle')}</span>
                    {storeConfig.city && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-medium text-slate-600 dark:text-slate-300">{storeConfig.city}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {isAdmin && (
                  <button
                    type="button"
                    data-testid="launcher-admin-notifications-btn"
                    onClick={() => {
                      setShowLauncher(false);
                      window.dispatchEvent(new CustomEvent('open-admin-notifications-modal'));
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 flex items-center gap-2 text-xs font-semibold ds-transition"
                  >
                    <Bell className="w-4 h-4 shrink-0" />
                    <span>{locale === 'ar' ? 'التنبيهات' : 'Notifications'}</span>
                    <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white font-mono text-[11px] font-bold">
                      {unreadNotificationsCount > 0 ? unreadNotificationsCount : activeAdminNotifCount}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="close-modules-modal-btn"
                  aria-label="Fermer les modules"
                  onClick={() => setShowLauncher(false)}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-2 text-xs font-semibold ds-transition"
                >
                  <X className="w-4 h-4 shrink-0" />
                  <span>{locale === 'ar' ? 'إغلاق' : 'Fermer'}</span>
                </button>
              </div>
            </div>

            {/* Grille unifiée des modules (modules restreints masqués pour les caissiers) */}
            {(() => {
              const visibleNavItems = navItems.filter(
                (item) =>
                  isAdmin ||
                  (!item.adminOnly && (Boolean(currentShift) || item.id === 'cashier'))
              );
              return (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        {locale === 'ar' ? 'الوحدات المتاحة' : 'Modules de l’application'}
                      </span>
                    </div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {locale === 'ar'
                        ? `${visibleNavItems.length} وحدات متاحة`
                        : `${visibleNavItems.length} module${visibleNavItems.length > 1 ? 's' : ''}`}
                    </span>
                  </div>

                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 ${
                      visibleNavItems.length >= 3 ? 'lg:grid-cols-3' : ''
                    } gap-3.5`}
                  >
                    {visibleNavItems.map((item) => {
                      const Icon = item.icon;
                      const active = activeView === item.id;
                      const isAlertMeta =
                        item.meta &&
                        (item.meta.includes('alerte') ||
                          item.meta.includes('تنبيه') ||
                          item.meta.includes('BC auto') ||
                          item.meta.includes('طلب آلي'));
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`module-card-${item.id}`}
                          onClick={() => {
                            setActiveView(item.id);
                            setShowLauncher(false);
                          }}
                          className={`p-4 sm:p-4.5 rounded-2xl border text-start flex flex-col justify-between gap-3 min-h-[136px] sm:min-h-[142px] ds-transition group hover:-translate-y-0.5 active:scale-[0.98] ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
                              : 'bg-slate-50/70 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-800/90 border-slate-200/90 dark:border-slate-800 hover:border-emerald-500/50 text-slate-900 dark:text-slate-100 hover:shadow-md'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <div
                              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ds-transition ${
                                active
                                  ? 'bg-white/20 text-white shadow-xs'
                                  : 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/60'
                              }`}
                            >
                              <Icon className="w-5 h-5" />
                            </div>
                            {item.meta && (
                              <span
                                className={`text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full ${
                                  active
                                    ? 'bg-white/20 text-white'
                                    : isAlertMeta
                                    ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-300/40'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                {item.meta}
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-[15px] tracking-tight">{item.label}</div>
                            <div
                              className={`text-xs mt-1 leading-snug line-clamp-2 ${
                                active ? 'text-emerald-100/95 font-normal' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {item.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Barre d'utilitaires système (Langue Français / عربي تونسي, Mode Clair/Sombre, Réseau, Opérateur, PIN) */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              {/* Sélecteur de langue (Français / عربي تونسي RTL) */}
              <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 gap-1">
                <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400 ms-2 me-1 shrink-0" />
                {(
                  [
                    { code: 'fr', label: 'Français (FR)' },
                    { code: 'ar', label: 'عربي تونسي (AR)' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLocale(item.code)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold ds-transition whitespace-nowrap ${
                      locale === item.code
                        ? 'bg-white dark:bg-slate-950 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Bascule Clair/Sombre & Statut Réseau */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="min-h-[48px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-2 ds-transition whitespace-nowrap"
                >
                  {theme === 'light' ? (
                    <>
                      <Moon className="w-4 h-4 text-slate-600" />
                      <span>{t('themeDark')}</span>
                    </>
                  ) : (
                    <>
                      <Sun className="w-4 h-4 text-amber-400" />
                      <span>{t('themeLight')}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={toggleOfflineMode}
                  className={`min-h-[48px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 ds-transition whitespace-nowrap border ${
                    isOffline
                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                      : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {isOffline ? (
                    <WifiOff className="w-4 h-4 text-amber-600" />
                  ) : (
                    <Wifi className="w-4 h-4 text-green-600 dark:text-green-400" />
                  )}
                  <span>
                    {isOffline ? `${t('offline')} (${pendingOfflineSyncCount})` : t('online')}
                  </span>
                </button>
              </div>

              {/* Opérateur & Verrouillage PIN */}
              {currentUser && (
                <div className="flex items-center gap-2">
                  <div
                    data-testid="active-session-operator"
                    className="min-h-[48px] bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center whitespace-nowrap"
                  >
                    <span>
                      {locale === 'ar' && currentUser.nameAr ? currentUser.nameAr : currentUser.name}
                    </span>
                  </div>

                  <button
                    type="button"
                    data-testid="lock-session-btn"
                    onClick={() => {
                      setShowLauncher(false);
                      logout();
                    }}
                    className="min-h-[48px] px-4 py-2 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 ds-transition whitespace-nowrap"
                  >
                    <Lock className="w-4 h-4" />
                    <span>{t('lockPinBtn')}</span>
                  </button>
                </div>
              )}
            </div>

            <div dir="ltr" className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex justify-start">
              <ArchitectSignature locale={locale} />
            </div>
          </div>
        </div>
      )}
    </>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  Package,
  RefreshCw,
  Terminal,
  User as UserIcon,
  X,
} from 'lucide-react';
import { usePOS } from '../../context/POSContext';
import { PosNotification, PosNotificationStatus } from '../../types/pos';

function formatNotifTypeLabel(type: PosNotification['type'], isAr: boolean): string {
  switch (type) {
    case 'OUT_OF_STOCK':
      return isAr ? 'نفاد المخزون' : 'Rupture de stock';
    case 'CRITICAL_STOCK':
      return isAr ? 'مخزون حرج' : 'Stock critique';
    case 'LOW_STOCK':
      return isAr ? 'مخزون منخفض' : 'Stock bas';
    case 'STOCK_INTEGRITY':
      return isAr ? 'خلل توازن المخزون' : 'Intégrité stock';
    case 'CASH_DIFFERENCE':
      return isAr ? 'فارق الصندوق' : 'Écart de caisse';
    case 'INACTIVE_SESSION':
      return isAr ? 'حصة خاملة' : 'Session inactive';
    case 'PRINTER_ERROR':
      return isAr ? 'خطأ الطابعة' : 'Erreur imprimante';
    default:
      return isAr ? 'تنبيه نظام' : 'Notification';
  }
}

function getNotificationPriority(notification: PosNotification): number {
  if (notification.type === 'OUT_OF_STOCK' || notification.type === 'STOCK_INTEGRITY') return 0;
  if (notification.type === 'CRITICAL_STOCK' || notification.level === 'CRITICAL') return 1;
  if (notification.type === 'LOW_STOCK' || notification.level === 'WARNING') return 2;
  return 3;
}

export const AdminNotificationCenter: React.FC = () => {
  const {
    currentUser,
    locale,
    notifications,
    refreshNotifications,
    markNotificationRead,
    markNotificationHandled,
    storeConfig,
    setActiveView,
  } = usePOS();

  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | PosNotificationStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<'priority' | 'recent'>('priority');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Permet d'ouvrir le centre de notifications depuis le menu Modules
  useEffect(() => {
    const onOpen = () => {
      if (currentUser?.role === 'admin') {
        setIsDrawerOpen(true);
      }
    };
    window.addEventListener('open-admin-notifications-modal', onOpen);
    return () => window.removeEventListener('open-admin-notifications-modal', onOpen);
  }, [currentUser?.role]);

  // Accès strictement réservé aux ADMIN (Section 9.4)
  if (currentUser?.role !== 'admin') {
    return null;
  }

  const filteredNotifications = useMemo(() => {
    const normalize = (value: string) =>
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase(isAr ? 'ar-TN' : 'fr-FR');
    const query = normalize(searchQuery.trim());
    return notifications
      .filter((notification) => statusFilter === 'ALL' || notification.status === statusFilter)
      .filter((notification) => {
        if (!query) return true;
        const searchableText = [
          notification.message,
          notification.productName,
          notification.productId,
          notification.terminalId,
          notification.cashierName,
          notification.cashierId,
          notification.level,
          formatNotifTypeLabel(notification.type, isAr),
        ]
          .filter(Boolean)
          .join(' ')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLocaleLowerCase(isAr ? 'ar-TN' : 'fr-FR');
        return searchableText.includes(query);
      })
      .sort((a, b) => {
        if (sortMode === 'priority') {
          const priorityDifference = getNotificationPriority(a) - getNotificationPriority(b);
          if (priorityDifference !== 0) return priorityDifference;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [isAr, notifications, searchQuery, sortMode, statusFilter]);

  const pollingSec = Math.max(
    5,
    Math.min(60, Number(storeConfig.notificationPollingIntervalSec ?? 12) || 12)
  );

  const handleMarkRead = async (id: string) => {
    setBusyId(id);
    setActionError(null);
    try {
      await markNotificationRead(id);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : tr('Impossible de marquer cette notification comme lue.', 'تعذر وضع علامة مقروء على هذا التنبيه.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkHandled = async (id: string) => {
    setBusyId(id);
    setActionError(null);
    try {
      await markNotificationHandled(id);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : tr('Impossible de traiter cette notification.', 'تعذر معالجة هذا التنبيه.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    setActionError(null);
    try {
      const result = await refreshNotifications();
      if (!result.ok) {
        setActionError(result.error || tr('Impossible d’actualiser les notifications.', 'تعذر تحديث التنبيهات.'));
      }
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : tr('Impossible d’actualiser les notifications.', 'تعذر تحديث التنبيهات.')
      );
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <>
      {/* Modale / Centre de Notifications Admin */}
      {isDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tr('Centre de Notifications Admin', 'مركز تنبيهات المدير')}
          data-testid="admin-notification-center-modal"
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setIsDrawerOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden ds-modal-shadow"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-base text-slate-900 dark:text-slate-100">
                    {tr('Centre de Notifications Stock & Système', 'مركز تنبيهات المخزون والنظام')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(
                      `Destinataires : Administrateurs uniquement · Polling ${pollingSec}s · E-mail/SMS désactivés par défaut`,
                      `للمديرين فقط · تحديث كل ${pollingSec} ثانية · البريد والرسائل معطلة افتراضياً`
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsDrawerOpen(false);
                    setActiveView('stock');
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Package className="w-4 h-4" />
                  <span>{tr('Gérer le Stock', 'إدارة المخزون')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleManualRefresh()}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>{tr('Actualiser', 'تحديث')}</span>
                </button>
                <button
                  type="button"
                  aria-label={tr('Fermer', 'إغلاق')}
                  onClick={() => setIsDrawerOpen(false)}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Filtres de statut */}
            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'ALL', label: tr(`Toutes (${notifications.length})`, `الكل (${notifications.length})`) },
                  {
                    id: 'NEW',
                    label: tr(
                      `Nouvelles (${notifications.filter((n) => n.status === 'NEW').length})`,
                      `جديدة (${notifications.filter((n) => n.status === 'NEW').length})`
                    ),
                  },
                  {
                    id: 'READ',
                    label: tr(
                      `Lues (${notifications.filter((n) => n.status === 'READ').length})`,
                      `مقروءة (${notifications.filter((n) => n.status === 'READ').length})`
                    ),
                  },
                  {
                    id: 'HANDLED',
                    label: tr(
                      `Traitées (${notifications.filter((n) => n.status === 'HANDLED').length})`,
                      `معالجة (${notifications.filter((n) => n.status === 'HANDLED').length})`
                    ),
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold ds-transition ${
                    statusFilter === tab.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <input
                type="search"
                data-testid="notification-search-input"
                aria-label={tr('Rechercher une notification', 'البحث عن تنبيه')}
                placeholder={tr('Rechercher…', 'بحث…')}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className="min-h-[36px] flex-1 min-w-[160px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
              />
              <select
                aria-label={tr('Trier les notifications', 'ترتيب التنبيهات')}
                value={sortMode}
                onChange={(event) =>
                  setSortMode(event.target.value === 'recent' ? 'recent' : 'priority')
                }
                className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
              >
                <option value="priority">{tr('Priorité', 'الأولوية')}</option>
                <option value="recent">{tr('Plus récentes', 'الأحدث')}</option>
              </select>
            </div>

            {/* Liste */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {actionError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300"
                >
                  {actionError}
                </div>
              )}
              {filteredNotifications.length === 0 ? (
                <div className="p-8 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  {tr(
                    searchQuery.trim()
                      ? 'Aucune notification ne correspond à la recherche.'
                      : 'Aucune notification dans cette catégorie.',
                    searchQuery.trim()
                      ? 'لا توجد تنبيهات تطابق البحث.'
                      : 'لا توجد تنبيهات في هذا التصنيف.'
                  )}
                </div>
              ) : (
                filteredNotifications.map((n) => {
                  const isHigh =
                    n.type === 'OUT_OF_STOCK' ||
                    n.type === 'STOCK_INTEGRITY' ||
                    n.level === 'CRITICAL';
                  const isWarn = n.type === 'CRITICAL_STOCK' || n.type === 'LOW_STOCK' || n.level === 'WARNING';

                  return (
                    <div
                      key={n.id}
                      data-testid={`notification-row-${n.id}`}
                      className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                        n.status === 'HANDLED'
                          ? 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 opacity-75'
                          : isHigh
                          ? 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
                          : isWarn
                          ? 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-md font-bold text-[10px] uppercase tracking-wider ${
                              isHigh
                                ? 'bg-rose-600 text-white'
                                : isWarn
                                ? 'bg-amber-500 text-white'
                                : 'bg-slate-700 text-white'
                            }`}
                          >
                            {formatNotifTypeLabel(n.type, isAr)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold ${
                              n.status === 'NEW'
                                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                                : n.status === 'READ'
                                ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            }`}
                          >
                            {n.status}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {new Date(n.createdAt).toLocaleString(isAr ? 'ar-TN' : 'fr-FR')}
                          </span>
                        </div>

                        <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                          {n.message}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {n.terminalId && (
                            <span className="inline-flex items-center gap-1">
                              <Terminal className="w-3.5 h-3.5" />
                              <span>{tr('Terminal', 'الصندوق')}: {n.terminalId}</span>
                            </span>
                          )}
                          {(n.cashierName || n.cashierId) && (
                            <span className="inline-flex items-center gap-1">
                              <UserIcon className="w-3.5 h-3.5" />
                              <span>
                                {tr('Caissier', 'القابض')}: {n.cashierName || n.cashierId}
                              </span>
                            </span>
                          )}
                          {n.handledBy && n.handledAt && (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {tr('Traité par', 'عولجت من قبل')} {n.handledBy} ·{' '}
                              {new Date(n.handledAt).toLocaleTimeString(isAr ? 'ar-TN' : 'fr-FR')}
                            </span>
                          )}
                        </div>
                      </div>

                      {n.status !== 'HANDLED' && (
                        <div className="flex items-center gap-2 shrink-0">
                          {n.status === 'NEW' && (
                            <button
                              type="button"
                              disabled={busyId === n.id}
                              onClick={() => void handleMarkRead(n.id)}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold flex items-center gap-1.5"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{tr('Lu', 'مقروء')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => void handleMarkHandled(n.id)}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>{tr('Traiter', 'معالجة')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

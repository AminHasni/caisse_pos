import React, { useMemo, useState } from 'react';
import {
  Search,
  Download,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Link2,
  UserCheck,
  Monitor,
  KeyRound,
} from 'lucide-react';
import { usePOS } from '../../context/POSContext';
import { AuditLogEntry } from '../../types/pos';
import { downloadAuditLogsCsv } from '../../utils/reportsExport';

type AuditCategory =
  | 'all'
  | 'auth'
  | 'discounts'
  | 'sales'
  | 'drawer'
  | 'stock'
  | 'terminals';

const CATEGORY_ACTIONS: Record<Exclude<AuditCategory, 'all'>, string[]> = {
  auth: [
    'LOGIN',
    'LOGOUT',
    'MANAGER_AUTH',
    'AUTHORIZATION_EXPIRED',
    'PIN_BRUTEFORCE_LOCKOUT',
    'ACCOUNT_LOCKED',
    'ACCOUNT_UNLOCKED',
    'SESSION_LOCKED',
    'UNAUTHORIZED_ACTION',
    'USER_CREATED',
    'USER_UPDATED',
    'USER_DEACTIVATED',
  ],
  discounts: ['DISCOUNT_APPLIED', 'PRICE_OVERRIDE', 'PRICE_CHANGED'],
  sales: ['SALE_COMPLETED', 'SALE_CANCELLED', 'SALE_REFUNDED', 'SALE_RETURN', 'VOID_ITEM', 'TICKET_REPRINTED'],
  drawer: [
    'DRAWER_OPENED',
    'CASH_MOVEMENT',
    'SHIFT_OPEN',
    'SHIFT_CLOSE',
    'SHIFT_FORCE_CLOSED',
    'CASH_DISCREPANCY_ALERT',
    'SESSION_STATE_TRANSITION',
    'SESSION_CLOSE_BLOCKED',
  ],
  stock: ['STOCK_ADJUSTED', 'THRESHOLD_CHANGED'],
  terminals: ['TERMINAL_CREATED', 'TERMINAL_UPDATED', 'HARDWARE_TEST', 'HARDWARE_BOOT_CHECK'],
};

function formatJsonCompact(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export const AuditLogExplorer: React.FC = () => {
  const {
    auditLogs,
    fetchServerAuditLogs,
    verifyAuditHashChain,
    storeConfig,
    terminals,
    currentUser,
    locale,
  } = usePOS();

  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);
  const isAdmin = currentUser?.role === 'admin';

  const [serverLogs, setServerLogs] = useState<AuditLogEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<AuditCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [terminalFilter, setTerminalFilter] = useState<string>('all');
  const [correlationFilter, setCorrelationFilter] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const [chainStatus, setChainStatus] = useState<{
    checked: boolean;
    valid: boolean;
    checkedCount: number;
    brokenAtId?: string | null;
    reason?: string;
    error?: string;
  } | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);

  const sourceLogs = serverLogs ?? auditLogs;

  const uniqueActions = useMemo(() => {
    const set = new Set<string>();
    sourceLogs.forEach((l) => {
      if (l.action) set.add(l.action);
    });
    return Array.from(set).sort();
  }, [sourceLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const corrQ = correlationFilter.trim().toLowerCase();
    return sourceLogs.filter((log) => {
      if (severityFilter !== 'all' && log.severity !== severityFilter) return false;
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (terminalFilter !== 'all' && (log.terminalId || '') !== terminalFilter) return false;
      if (categoryFilter !== 'all') {
        const allowed = CATEGORY_ACTIONS[categoryFilter];
        if (!allowed.includes(log.action)) return false;
      }
      if (corrQ && !(log.correlationId || '').toLowerCase().includes(corrQ)) return false;
      if (startDate && log.timestamp && log.timestamp.slice(0, 10) < startDate) return false;
      if (endDate && log.timestamp && log.timestamp.slice(0, 10) > endDate) return false;
      if (q) {
        const haystack = [
          log.action,
          log.userName,
          log.userId,
          log.authorizedBy,
          log.terminalId,
          log.sessionId,
          log.entity,
          log.entityId,
          log.correlationId,
          log.details,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    sourceLogs,
    searchQuery,
    categoryFilter,
    severityFilter,
    actionFilter,
    terminalFilter,
    correlationFilter,
    startDate,
    endDate,
  ]);

  const handleRefreshFromServer = async () => {
    if (!isAdmin) return;
    setLoading(true);
    setFetchError(null);
    const res = await fetchServerAuditLogs({
      action: actionFilter !== 'all' ? actionFilter : undefined,
      severity: severityFilter !== 'all' ? severityFilter : undefined,
      terminalId: terminalFilter !== 'all' ? terminalFilter : undefined,
      correlationId: correlationFilter.trim() || undefined,
      startDate: startDate || undefined,
      endDate: endDate ? `${endDate}T23:59:59.999Z` : undefined,
      limit: 500,
    });
    setLoading(false);
    if (!res.ok) {
      setFetchError(res.error || tr("Erreur de chargement du journal d'audit", 'تعذر تحميل سجل المراقبة'));
      return;
    }
    setServerLogs(res.logs);
  };

  const handleVerifyChain = async () => {
    if (!isAdmin) return;
    setVerifyingChain(true);
    const res = await verifyAuditHashChain();
    setVerifyingChain(false);
    setChainStatus({
      checked: true,
      valid: res.valid,
      checkedCount: res.checkedCount,
      brokenAtId: res.brokenAtId,
      reason: res.reason,
      error: res.error,
    });
  };

  const handleExportCsv = () => {
    const filename = downloadAuditLogsCsv(filteredLogs, storeConfig);
    setExportNotice(
      tr(
        `Export CSV généré : ${filename} (${filteredLogs.length} entrées)`,
        `تم تصدير ملف CSV: ${filename} (${filteredLogs.length})`
      )
    );
    setTimeout(() => setExportNotice(null), 3500);
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-4">
      {/* Barre d'actions & Filtres multicritères */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3 ds-card-shadow">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              data-testid="audit-search-input"
              placeholder={tr(
                'Rechercher (opérateur, action, entité, ID corrélation, détails)...',
                'بحث في سجل المراقبة (عون، عملية، معرف)...'
              )}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[44px] ps-10 pe-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <>
                <button
                  type="button"
                  data-testid="audit-refresh-server-btn"
                  onClick={handleRefreshFromServer}
                  disabled={loading}
                  className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-2 ds-transition disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  <span>{tr('Actualiser Serveur', 'تحديث من الخادم')}</span>
                </button>

                <button
                  type="button"
                  data-testid="audit-verify-chain-btn"
                  onClick={handleVerifyChain}
                  disabled={verifyingChain}
                  className="min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-2 ds-transition disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {verifyingChain
                      ? tr('Vérification...', 'جاري التحقق...')
                      : tr('Vérifier Chaîne SHA-256', 'التحقق من السلسلة SHA-256')}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              data-testid="audit-export-csv-btn"
              onClick={handleExportCsv}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 ds-transition"
            >
              <Download className="w-4 h-4" />
              <span>{tr('Exporter Audit CSV', 'تصدير السجل CSV')}</span>
            </button>
          </div>
        </div>

        {/* Catégories rapides */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: tr('Toutes les traces', 'الكل') },
              { id: 'auth', label: tr('Auth, PIN & Verrouillages', 'الدخول والأمان') },
              { id: 'discounts', label: tr('Remises & Prix', 'التخفيضات والأسعار') },
              { id: 'sales', label: tr('Ventes, Annulations & Duplicata', 'المبيعات والإلغاء') },
              { id: 'drawer', label: tr('Sessions & Tiroir', 'الصندوق والقجر') },
              { id: 'stock', label: tr('Stock & Seuils', 'المخزون والعتبات') },
              { id: 'terminals', label: tr('Terminaux', 'نقاط البيع') },
            ] as Array<{ id: AuditCategory; label: string }>
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border ds-transition ${
                categoryFilter === cat.id
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Filtres structurés : Action, Sévérité, Terminal, Corrélation, Dates */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          <select
            aria-label={tr('Action', 'العملية')}
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="min-h-[40px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-medium"
          >
            <option value="all">{tr('Toutes actions', 'كل العمليات')}</option>
            {uniqueActions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>

          <select
            aria-label={tr('Sévérité', 'المستوى')}
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="min-h-[40px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-medium"
          >
            <option value="all">{tr('Toutes sévérités', 'كل المستويات')}</option>
            <option value="info">{tr('Info', 'معلومة')}</option>
            <option value="warning">{tr('Alerte Admin', 'تنبيه')}</option>
            <option value="critical">{tr('Critique', 'حرج')}</option>
          </select>

          <select
            aria-label={tr('Terminal', 'نقطة البيع')}
            value={terminalFilter}
            onChange={(e) => setTerminalFilter(e.target.value)}
            className="min-h-[40px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-medium"
          >
            <option value="all">{tr('Tous terminaux', 'كل الأجهزة')}</option>
            {terminals.map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} · {t.label}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={correlationFilter}
            onChange={(e) => setCorrelationFilter(e.target.value)}
            placeholder={tr('ID Corrélation (ex: corr_...)', 'معرف الربط')}
            className="min-h-[40px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs"
          />

          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="flex-1 min-h-[40px] px-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-[11px]"
            />
            <span className="text-slate-400">→</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="flex-1 min-h-[40px] px-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-[11px]"
            />
          </div>
        </div>
      </div>

      {/* Bannière intégrité SHA-256 */}
      {chainStatus?.checked && (
        <div
          data-testid="audit-chain-status-banner"
          className={`p-3.5 rounded-2xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
            chainStatus.valid && !chainStatus.error
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {chainStatus.valid && !chainStatus.error ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span>
              {chainStatus.error
                ? chainStatus.error
                : chainStatus.valid
                ? tr(
                    `Chaîne cryptographique SHA-256 intacte : ${chainStatus.checkedCount} entrée(s) vérifiée(s) sans altération.`,
                    `سلسلة التشفير SHA-256 سليمة: تم التحقق من ${chainStatus.checkedCount} سجل بدون أي تعديل.`
                  )
                : tr(
                    `Rupture de chaîne détectée sur l'entrée ${chainStatus.brokenAtId || 'inconnue'} : ${chainStatus.reason || 'altération suspectée'}`,
                    `تم اكتشاف خلل في السلسلة عند السجل ${chainStatus.brokenAtId || ''}`
                  )}
            </span>
          </div>
          <span className="font-mono text-[11px] opacity-80">
            APPEND-ONLY · TRIGGERS + SHA-256
          </span>
        </div>
      )}

      {fetchError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {fetchError}
        </div>
      )}

      {exportNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
          {exportNotice}
        </div>
      )}

      {/* Liste des entrées d'audit */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5 max-h-[600px] overflow-y-auto ds-card-shadow">
        <div className="flex items-center justify-between text-xs text-slate-500 pb-1 border-b border-slate-100 dark:border-slate-800">
          <span>
            {tr(
              `${filteredLogs.length} entrée(s) affichée(s) · Append-only protégé`,
              `${filteredLogs.length} سجل معروض · محمي ضد التعديل`
            )}
          </span>
          {serverLogs !== null && (
            <span className="font-mono text-emerald-600 dark:text-emerald-400">
              {tr('Source : Base serveur', 'المصدر: الخادم')}
            </span>
          )}
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {tr("Aucune trace d'audit ne correspond aux filtres.", 'لا توجد سجلات مطابقة للبحث.')}
          </div>
        ) : (
          filteredLogs.map((log) => {
            const hasDiff =
              (log.oldValue !== undefined && log.oldValue !== null) ||
              (log.newValue !== undefined && log.newValue !== null);
            const isExpanded = Boolean(expandedIds[log.id]);
            return (
              <div
                key={log.id}
                className="p-3.5 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 flex-1 min-w-[240px]">
                    <div className="flex flex-wrap items-center gap-2 font-mono">
                      <span
                        className={`font-bold uppercase ${
                          log.severity === 'critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : log.severity === 'warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        [{log.action}]
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {log.userName}
                      </span>
                      <span className="text-slate-400">({log.userRole})</span>

                      {log.authorizedBy && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-[11px]">
                          <KeyRound className="w-3 h-3" />
                          <span>PIN: {log.authorizedBy}</span>
                        </span>
                      )}

                      {log.terminalId && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px]">
                          <Monitor className="w-3 h-3" />
                          <span>{log.terminalId}</span>
                        </span>
                      )}

                      {log.entity && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-200/50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-[11px]">
                          {log.entity}
                          {log.entityId ? `:${log.entityId}` : ''}
                        </span>
                      )}
                    </div>

                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                      {log.details}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500">
                      {log.sessionId && (
                        <span className="inline-flex items-center gap-1">
                          <UserCheck className="w-3 h-3" />
                          <span>Session: {log.sessionId}</span>
                        </span>
                      )}
                      {log.correlationId && (
                        <button
                          type="button"
                          onClick={() => setCorrelationFilter(log.correlationId || '')}
                          className="inline-flex items-center gap-1 hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-2 hover:underline"
                          title={tr('Filtrer par ce correlation_id', 'تصفية بهذا المعرف')}
                        >
                          <Link2 className="w-3 h-3" />
                          <span>Corr: {log.correlationId}</span>
                        </button>
                      )}
                      {log.entryHash && (
                        <span title={log.entryHash}>
                          SHA256: {log.entryHash.slice(0, 12)}…
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {log.timestamp ? new Date(log.timestamp).toLocaleString('fr-TN') : '—'}
                    </span>
                    {hasDiff && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(log.id)}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        <span>{tr('Diff JSON', 'مقارنة القيم')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {hasDiff && isExpanded && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 font-mono text-[11px]">
                    <div className="p-2.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/50 overflow-x-auto">
                      <div className="font-bold text-rose-700 dark:text-rose-300 mb-1">
                        old_value
                      </div>
                      <pre className="whitespace-pre-wrap break-all text-slate-700 dark:text-slate-300">
                        {formatJsonCompact(log.oldValue) || 'null'}
                      </pre>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 overflow-x-auto">
                      <div className="font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                        new_value
                      </div>
                      <pre className="whitespace-pre-wrap break-all text-slate-700 dark:text-slate-300">
                        {formatJsonCompact(log.newValue) || 'null'}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

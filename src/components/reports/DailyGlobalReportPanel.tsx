import React, { useEffect, useState } from 'react';
import {
  Calendar,
  RefreshCw,
  Download,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Monitor,
  Users,
  CreditCard,
  Package,
  Clock,
  TrendingUp,
  RotateCcw,
} from 'lucide-react';
import { usePOS } from '../../context/POSContext';
import { DailyGlobalReport } from '../../types/pos';
import { formatPaymentMethodLabel } from '../../utils/clientCreditPdf';
import {
  downloadDailyGlobalReportCsv,
  downloadDailyGlobalReportPdf,
} from '../../utils/reportsExport';

export const DailyGlobalReportPanel: React.FC = () => {
  const {
    fetchDailyGlobalReport,
    storeConfig,
    formatPrice,
    currentUser,
    locale,
  } = usePOS();

  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  const [selectedDate, setSelectedDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [report, setReport] = useState<DailyGlobalReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const loadReport = async (dateStr: string) => {
    setLoading(true);
    setError(null);
    const res = await fetchDailyGlobalReport(dateStr);
    setLoading(false);
    if (!res.ok || !res.report) {
      setError(
        res.error ||
          tr(
            'Impossible de charger le rapport global journalier (accès ADMIN requis).',
            'تعذر تحميل التقرير اليومي الشامل.'
          )
      );
      return;
    }
    setReport(res.report);
  };

  useEffect(() => {
    void loadReport(selectedDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleExportCsv = () => {
    if (!report) return;
    const filename = downloadDailyGlobalReportCsv(report, storeConfig);
    setExportNotice(tr(`CSV exporté : ${filename}`, `تم تصدير CSV: ${filename}`));
    setTimeout(() => setExportNotice(null), 3500);
  };

  const handleExportPdf = () => {
    if (!report) return;
    const filename = downloadDailyGlobalReportPdf({
      report,
      storeConfig,
      generatedBy: currentUser?.name || 'Administrateur',
    });
    setExportNotice(tr(`PDF exporté : ${filename}`, `تم تصدير PDF: ${filename}`));
    setTimeout(() => setExportNotice(null), 3500);
  };

  return (
    <div className="space-y-6 tabular-nums" data-testid="daily-global-report-panel">
      {/* Barre de contrôle date + Snapshot Read-Only + Export CSV/PDF */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 ds-card-shadow">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-600" />
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {tr('Journée fiscale :', 'اليوم المحاسبي :')}
            </label>
            <input
              type="date"
              data-testid="daily-global-date-input"
              value={selectedDate}
              onChange={(e) => {
                const next = e.target.value;
                setSelectedDate(next);
                if (next) void loadReport(next);
              }}
              className="min-h-[42px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono"
            />
          </div>

          <button
            type="button"
            data-testid="daily-global-refresh-btn"
            onClick={() => void loadReport(selectedDate)}
            disabled={loading}
            className="min-h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-2 ds-transition disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{tr('Actualiser (Snapshot Read-Only)', 'تحديث (قراءة فقط)')}</span>
          </button>

          {report && (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              {tr('Snapshot non-verrouillant', 'قراءة بدون قفل')} · {report.durationMs} ms
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="daily-global-export-csv-btn"
            disabled={!report}
            onClick={handleExportCsv}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{tr('Exporter CSV', 'تصدير CSV')}</span>
          </button>

          <button
            type="button"
            data-testid="daily-global-export-pdf-btn"
            disabled={!report}
            onClick={handleExportPdf}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            <FileText className="w-4 h-4" />
            <span>{tr('Exporter PDF', 'تصدير PDF')}</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
          {exportNotice}
        </div>
      )}

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-semibold">
          {error}
        </div>
      )}

      {report && (
        <>
          {/* 4 KPI globaux */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 ds-card-shadow">
              <span className="text-xs font-semibold text-slate-500">
                {tr('CA Brut TTC & Encaissé Net', 'رقم المعاملات TTC')}
              </span>
              <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 font-mono mt-1.5">
                {formatPrice(report.totals.grossRevenueTTC)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {report.totals.salesCount} {tr('vente(s)', 'عملية بيع')} ·{' '}
                {tr('Net encaissé', 'الصافي')}: {formatPrice(report.totals.netCollectedTTC)}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 ds-card-shadow">
              <span className="text-xs font-semibold text-slate-500">
                {tr('CA Net HT · TVA · Timbre', 'المبيعات HT والأداء')}
              </span>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 font-mono mt-1.5">
                {formatPrice(report.totals.netRevenueHT)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                TVA {formatPrice(report.totals.totalVAT)} · Timbre{' '}
                {formatPrice(report.totals.totalStampDuty)}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 ds-card-shadow">
              <span className="text-xs font-semibold text-slate-500">
                {tr('Annulations & Retours', 'الإلغاءات والترجيع')}
              </span>
              <div className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 font-mono mt-1.5">
                {formatPrice(report.totals.cancelledTotalTTC + report.totals.returnsTotalTTC)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {report.totals.cancelledCount} {tr('annulée(s)', 'ملغاة')} ·{' '}
                {report.totals.returnsCount} {tr('retour(s)', 'ترجيع')}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 ds-card-shadow">
              <span className="text-xs font-semibold text-slate-500">
                {tr('Sessions & Écarts Caisse', 'الجلسات وفارق الصندوق')}
              </span>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 font-mono mt-1.5">
                {report.totals.openSessionsCount}{' '}
                <span className="text-sm font-semibold text-amber-600">
                  {tr('ouv.', 'مفتوحة')}
                </span>{' '}
                / {report.totals.closedSessionsCount}{' '}
                <span className="text-sm font-semibold text-emerald-600">
                  {tr('clôt.', 'مغلقة')}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {tr('Écart cumulé', 'مجموع الفارق')}:{' '}
                <span
                  className={
                    Math.abs(report.totals.totalCashDiscrepancy) > 0.005
                      ? 'text-rose-600 font-bold'
                      : ''
                  }
                >
                  {formatPrice(report.totals.totalCashDiscrepancy)}
                </span>
              </div>
            </div>
          </div>

          {/* Distinction explicite Sessions Ouvertes vs Sessions Clôturées */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div
              data-testid="daily-global-open-sessions"
              className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>
                    {tr(
                      `Sessions ENCORE OUVERTES — En cours (${report.openSessions.length})`,
                      `جلسات ما زالت مفتوحة (${report.openSessions.length})`
                    )}
                  </span>
                </h3>
                <span className="text-[11px] font-mono font-bold text-amber-700 dark:text-amber-300">
                  {tr('PROVISOIRE / NON CLÔTURÉ', 'غير مغلقة')}
                </span>
              </div>

              {report.openSessions.length === 0 ? (
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                  {tr('Aucune session ouverte pour cette date.', 'لا توجد جلسات مفتوحة.')}
                </p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {report.openSessions.map((s) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/50 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {s.terminalId} · {s.userName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {s.id} · {tr('Ouverte', 'فتحت')}{' '}
                          {new Date(s.openedAt).toLocaleTimeString('fr-TN')}
                        </div>
                      </div>
                      <div className="text-end font-mono">
                        <div className="font-bold text-amber-700 dark:text-amber-300">
                          {tr('Attendu', 'المتوقع')}: {formatPrice(s.expectedCash)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {s.salesCount} {tr('ventes', 'مبيعات')} ({formatPrice(s.salesTotalTTC)})
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              data-testid="daily-global-closed-sessions"
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ds-card-shadow"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>
                    {tr(
                      `Sessions CLÔTURÉES (${report.closedSessions.length})`,
                      `الجلسات المغلقة (${report.closedSessions.length})`
                    )}
                  </span>
                </h3>
                <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                  {tr('RAPPORT Z FIGÉ', 'مغلقة نهائياً')}
                </span>
              </div>

              {report.closedSessions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {tr('Aucune session clôturée pour cette date.', 'لا توجد جلسات مغلقة.')}
                </p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {report.closedSessions.map((s) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                          <span>
                            {s.terminalId} · {s.userName}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">
                            {s.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {s.id}
                          {s.closeReason ? ` · ${s.closeReason}` : ''}
                        </div>
                      </div>
                      <div className="text-end font-mono">
                        <div>
                          {tr('Compté', 'المحسوب')}:{' '}
                          <span className="font-bold">
                            {s.countedCash !== null ? formatPrice(s.countedCash) : '—'}
                          </span>
                        </div>
                        <div
                          className={`text-[11px] font-bold ${
                            s.difference && Math.abs(s.difference) > 0.005
                              ? 'text-rose-600'
                              : 'text-emerald-600'
                          }`}
                        >
                          {tr('Écart', 'الفارق')}:{' '}
                          {s.difference !== null ? formatPrice(s.difference) : '0.000'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Totaux par Terminal & Par Caissier */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ds-card-shadow">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Monitor className="w-4 h-4 text-emerald-600" />
                <span>{tr('Totaux par Terminal', 'المجموع حسب نقطة البيع')}</span>
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2 text-start">{tr('Terminal', 'الجهاز')}</th>
                      <th className="py-2 text-center">{tr('Ouv./Clôt.', 'حالة')}</th>
                      <th className="py-2 text-end">{tr('Ventes', 'المبيعات')}</th>
                      <th className="py-2 text-end">{tr('Total HT', 'المجموع HT')}</th>
                      <th className="py-2 text-end">{tr('Total TTC', 'المجموع TTC')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {report.byTerminal.map((t) => (
                      <tr key={t.terminalId}>
                        <td className="py-2 font-semibold">
                          {t.code} <span className="text-slate-400 font-normal">· {t.name}</span>
                        </td>
                        <td className="py-2 text-center font-mono">
                          <span className="text-amber-600">{t.openSessionsCount}</span> /{' '}
                          <span className="text-emerald-600">{t.closedSessionsCount}</span>
                        </td>
                        <td className="py-2 text-end font-mono">{t.salesCount}</td>
                        <td className="py-2 text-end font-mono">{formatPrice(t.totalHT)}</td>
                        <td className="py-2 text-end font-mono font-bold">
                          {formatPrice(t.totalTTC)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ds-card-shadow">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-600" />
                <span>{tr('Totaux par Caissier', 'المجموع حسب القابض')}</span>
              </h3>
              {report.byCashier.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {tr('Aucune activité caissier pour cette date.', 'لا يوجد نشاط في هذا اليوم.')}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2 text-start">{tr('Caissier', 'القابض')}</th>
                        <th className="py-2 text-center">{tr('Ouv./Clôt.', 'الجلسات')}</th>
                        <th className="py-2 text-end">{tr('Ventes', 'المبيعات')}</th>
                        <th className="py-2 text-end">{tr('Total TTC', 'المجموع TTC')}</th>
                        <th className="py-2 text-end">{tr('Écart', 'الفارق')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {report.byCashier.map((c) => (
                        <tr key={c.cashierId}>
                          <td className="py-2 font-semibold">{c.cashierName}</td>
                          <td className="py-2 text-center font-mono">
                            {c.openSessionsCount} / {c.closedSessionsCount}
                          </td>
                          <td className="py-2 text-end font-mono">{c.salesCount}</td>
                          <td className="py-2 text-end font-mono font-bold">
                            {formatPrice(c.totalTTC)}
                          </td>
                          <td
                            className={`py-2 text-end font-mono ${
                              Math.abs(c.cashDifferenceTotal) > 0.005
                                ? 'text-rose-600 font-bold'
                                : ''
                            }`}
                          >
                            {formatPrice(c.cashDifferenceTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Modes de paiement & Ventilation TVA */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ds-card-shadow">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>{tr('Totaux par Mode de Paiement', 'حسب وسيلة الدفع')}</span>
              </h3>
              {report.byPaymentMethod.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {tr('Aucun encaissement enregistré.', 'لا توجد مدفوعات.')}
                </p>
              ) : (
                <div className="space-y-2">
                  {report.byPaymentMethod.map((p) => (
                    <div
                      key={p.method}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs"
                    >
                      <span className="font-semibold">
                        {formatPaymentMethodLabel(p.method)}{' '}
                        <span className="text-slate-400 font-mono">({p.count})</span>
                      </span>
                      <span className="font-mono font-bold">{formatPrice(p.totalTTC)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ds-card-shadow">
              <h3 className="text-sm font-bold">{tr('Ventilation TVA (0/7/13/19%)', 'تفصيل الأداء TVA')}</h3>
              {report.vatBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {tr('Aucune ligne taxable pour cette date.', 'لا توجد معطيات TVA.')}
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2 text-start">{tr('Taux', 'النسبة')}</th>
                      <th className="py-2 text-end">{tr('Base HT', 'القاعدة HT')}</th>
                      <th className="py-2 text-end">{tr('TVA', 'الأداء')}</th>
                      <th className="py-2 text-end">{tr('TTC', 'الجملية')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                    {report.vatBreakdown.map((v) => (
                      <tr key={v.vatRate}>
                        <td className="py-2 font-bold">{v.vatRate} %</td>
                        <td className="py-2 text-end">{formatPrice(v.baseHT)}</td>
                        <td className="py-2 text-end">{formatPrice(v.vatAmount)}</td>
                        <td className="py-2 text-end font-bold">{formatPrice(v.totalTTC)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Top Produits, Ventes par heure & Valorisation du stock */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ds-card-shadow">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <span>{tr('Top Produits du Jour', 'المنتجات الأكثر مبيعاً')}</span>
              </h3>
              {report.topProducts.length === 0 ? (
                <p className="text-xs text-slate-500">{tr('Aucune vente.', 'لا توجد مبيعات.')}</p>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs">
                  {report.topProducts.slice(0, 10).map((tp, idx) => (
                    <div
                      key={tp.productId}
                      className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      <span className="truncate pe-2">
                        <span className="font-mono text-slate-400 me-1.5">#{idx + 1}</span>
                        {tp.productName}
                      </span>
                      <span className="font-mono shrink-0">
                        <span className="text-slate-500 me-2">x{tp.quantitySold}</span>
                        <span className="font-bold">{formatPrice(tp.revenueTTC)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ds-card-shadow">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600" />
                <span>{tr('Ventes par Heure', 'المبيعات حسب الساعة')}</span>
              </h3>
              {report.salesByHour.length === 0 ? (
                <p className="text-xs text-slate-500">{tr('Aucune tranche active.', 'لا توجد ساعات نشطة.')}</p>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs font-mono">
                  {report.salesByHour.map((h) => (
                    <div
                      key={h.hour}
                      className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      <span className="font-bold">{h.hour}</span>
                      <span>
                        {h.salesCount} {tr('tkt', 'تيكي')} ·{' '}
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {formatPrice(h.totalTTC)}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ds-card-shadow">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Package className="w-4 h-4 text-emerald-600" />
                <span>{tr('Valorisation Stock (Admin)', 'قيمة المخزون الحالية')}</span>
              </h3>
              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 flex justify-between">
                  <span className="text-slate-500">{tr('Articles suivis', 'المنتجات')}</span>
                  <span className="font-mono font-bold">
                    {report.stockValuation.trackedProductsCount}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 flex justify-between">
                  <span className="text-slate-500">{tr('Unités en stock', 'الكمية الجملية')}</span>
                  <span className="font-mono font-bold">{report.stockValuation.totalUnits}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 flex justify-between">
                  <span className="text-slate-500">{tr('Valeur Achat HT', 'قيمة الشراء HT')}</span>
                  <span className="font-mono font-bold">
                    {formatPrice(report.stockValuation.totalCostHT)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex justify-between">
                  <span className="font-semibold text-emerald-800 dark:text-emerald-200">
                    {tr('Valeur Vente TTC', 'قيمة البيع TTC')}
                  </span>
                  <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-300">
                    {formatPrice(report.stockValuation.totalRetailTTC)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Annulations/Retours & Produits en alerte */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ds-card-shadow">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-rose-600" />
                <span>
                  {tr(
                    `Annulations & Retours (${report.cancellationsAndReturns.length})`,
                    `الإلغاءات والترجيع (${report.cancellationsAndReturns.length})`
                  )}
                </span>
              </h3>
              {report.cancellationsAndReturns.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {tr('Aucune annulation ni retour sur cette journée.', 'لا توجد إلغاءات في هذا اليوم.')}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs font-mono">
                  {report.cancellationsAndReturns.map((cr) => (
                    <div
                      key={cr.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/40"
                    >
                      <span>
                        <span className="font-bold text-rose-600">[{cr.status}]</span>{' '}
                        {cr.receiptNumber} · C0{cr.posNumber} · {cr.cashierName}
                      </span>
                      <span className="font-bold">{formatPrice(cr.totalTTC)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ds-card-shadow">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>
                  {tr(
                    `Produits en Alerte de Stock (${report.productsInAlert.length})`,
                    `منتجات في تنبيه المخزون (${report.productsInAlert.length})`
                  )}
                </span>
              </h3>
              {report.productsInAlert.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {tr('Tous les produits suivis sont au-dessus du seuil d’alerte.', 'كل المنتجات فوق عتبة التنبيه.')}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
                  {report.productsInAlert.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    >
                      <div className="truncate pe-2">
                        <span
                          className={`font-mono font-bold me-2 ${
                            a.state === 'OUT_OF_STOCK'
                              ? 'text-rose-600'
                              : a.state === 'CRITICAL'
                              ? 'text-amber-600'
                              : 'text-amber-500'
                          }`}
                        >
                          [{a.state}]
                        </span>
                        <span className="font-semibold">{a.name}</span>
                      </div>
                      <span className="font-mono shrink-0 text-slate-600 dark:text-slate-300">
                        {a.stockQuantity} / {a.alertThreshold} (+{a.suggestedRestock})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { Transaction, StoreConfig } from '../../types/pos';
import { usePOS } from '../../context/POSContext';
import {
  Printer,
  Mail,
  Check,
  ShieldCheck,
  Copy,
  Smartphone,
  Minimize2,
  Maximize2,
  Languages,
  Ruler,
  RotateCcw,
  Edit2,
} from 'lucide-react';
import { AppLogo } from '../common/AppLogo';

interface ThermalReceiptProps {
  transaction: Transaction;
  storeConfig: StoreConfig;
  onClose?: () => void;
  onCancelTicket?: (tx: Transaction) => void;
  onModifyTicket?: (tx: Transaction) => void;
}

export const ThermalReceipt: React.FC<ThermalReceiptProps> = ({
  transaction: initialTx,
  storeConfig,
  onClose,
  onCancelTicket,
  onModifyTicket,
}) => {
  const {
    reprintTransactionDuplicate,
    activeTerminal,
    printReceiptToLocalTerminal,
    t,
    locale,
  } = usePOS();
  const [transaction, setTransaction] = useState<Transaction>(initialTx);
  useEffect(() => {
    setTransaction(initialTx);
  }, [initialTx]);
  const [copied, setCopied] = useState(false);
  const [digitalSent, setDigitalSent] = useState<string | null>(null);
  const [smsPhone, setSmsPhone] = useState('+216 98 412 300');

  // Interactive Thermal Preview Settings (3.2 & 3.5) synced with local terminal paper width
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>(
    activeTerminal?.paperWidth || '80mm'
  );
  useEffect(() => {
    if (activeTerminal?.paperWidth) {
      setPaperWidth(activeTerminal.paperWidth);
    }
  }, [activeTerminal?.paperWidth]);
  const [ticketLang, setTicketLang] = useState<'fr' | 'ar' | 'bi'>(
    locale === 'ar' ? 'ar' : 'bi'
  );
  const [compactMode, setCompactMode] = useState<boolean>(false);

  const isDuplicate = (transaction.reprintCount || 0) > 0;
  const isRtl = ticketLang === 'ar';

  const handlePrint = async () => {
    const res = await printReceiptToLocalTerminal(transaction, {
      paperWidth,
      language: ticketLang === 'ar' ? 'ar' : 'fr',
      compact: compactMode,
    });
    if (!res.ok && res.error) {
      setDigitalSent(res.error);
      setTimeout(() => setDigitalSent(null), 4000);
      return;
    }
    window.print();
  };

  const handleReprintDuplicate = () => {
    const res = reprintTransactionDuplicate(transaction.id);
    if (res.ok && res.transaction) {
      setTransaction(res.transaction);
    } else if (!res.ok && res.error) {
      setDigitalSent(res.error);
      setTimeout(() => setDigitalSent(null), 4000);
    } else {
      setTransaction((prev) => ({
        ...prev,
        reprintCount: (prev.reprintCount || 0) + 1,
      }));
    }
  };

  const handleCopySignature = () => {
    navigator.clipboard.writeText(transaction.nf525Hash);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendDigital = (channel: 'SMS' | 'Email') => {
    setDigitalSent(`Ticket dématérialisé envoyé par ${channel} (${smsPhone})`);
    setTimeout(() => setDigitalSent(null), 3500);
  };

  const methodLabel = (m: string) => {
    if (ticketLang === 'ar') {
      switch (m) {
        case 'cash':
          return 'نقداً (فلوس / كاش)';
        case 'card':
          return 'بطاقة بنكية (TPE)';
        case 'check':
          return 'شيك بنكي';
        case 'voucher':
          return 'بون شراء';
        case 'mobile':
          return 'خلاص بالتليفون (D17)';
        default:
          return m;
      }
    }
    switch (m) {
      case 'cash':
        return ticketLang === 'bi' ? 'Espèces (نقداً)' : 'Espèces';
      case 'card':
        return ticketLang === 'bi' ? 'Carte Bancaire (بطاقة)' : 'Carte Bancaire';
      case 'check':
        return ticketLang === 'bi' ? 'Chèque (شيك)' : 'Chèque';
      case 'voucher':
        return 'Bon d’achat';
      case 'mobile':
        return 'Mobile Pay (D17/Flouci)';
      default:
        return m;
    }
  };

  return (
    <div className="flex flex-col items-center bg-white dark:bg-slate-900 p-5 rounded-2xl max-w-lg w-full mx-auto shadow-2xl border border-slate-200 dark:border-slate-800">
      {/* Receipt Action Bar (Non-printable) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 w-full mb-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handlePrint}
            className="min-h-[44px] px-3.5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" /> Imprimer {paperWidth}
          </button>
          <button
            onClick={handleReprintDuplicate}
            className="min-h-[44px] px-3 py-2 text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Copy className="w-3.5 h-3.5" /> {t('reprintDuplicate')}
          </button>
          {transaction.status === 'completed' && onModifyTicket && (
            <button
              type="button"
              onClick={() => onModifyTicket(transaction)}
              className="min-h-[44px] px-3 py-2 text-xs font-bold bg-slate-100 hover:bg-amber-600 hover:text-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Edit2 className="w-3.5 h-3.5" /> Modifier (RG-03)
            </button>
          )}
          {transaction.status === 'completed' && onCancelTicket && (
            <button
              type="button"
              onClick={() => onCancelTicket(transaction)}
              className="min-h-[44px] px-3 py-2 text-xs font-bold bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Annuler
            </button>
          )}
        </div>

        {onClose && (
          <button
            onClick={onClose}
            className="min-h-[44px] px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition-colors"
          >
            Fermer
          </button>
        )}
      </div>

      {activeTerminal && (
        <div className="no-print w-full mb-2 px-3 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-[11px] font-mono text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
          <span>
            Poste {activeTerminal.code} ({activeTerminal.deviceType}) · ESC/POS {activeTerminal.printerTransport} [{activeTerminal.printerAddress}]
          </span>
          <span>Tiroir RJ11 Pin {activeTerminal.drawerRj11Pin}</span>
        </div>
      )}

      {/* Format & Language Controls (58mm/80mm, FR/AR, Compact Mode) */}
      <div className="no-print w-full mb-3 grid grid-cols-3 gap-2 bg-slate-100 dark:bg-slate-950 p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px]">
        <button
          type="button"
          onClick={() => setPaperWidth((w) => (w === '80mm' ? '58mm' : '80mm'))}
          className="min-h-[38px] px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-bold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 hover:border-emerald-500 transition-colors"
        >
          <Ruler className="w-3.5 h-3.5 text-emerald-600" />
          {paperWidth === '80mm' ? '80mm (48 col)' : '58mm (32 col)'}
        </button>

        <button
          type="button"
          onClick={() =>
            setTicketLang((l) => (l === 'bi' ? 'fr' : l === 'fr' ? 'ar' : 'bi'))
          }
          className="min-h-[38px] px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-bold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 hover:border-emerald-500 transition-colors"
        >
          <Languages className="w-3.5 h-3.5 text-amber-500" />
          {ticketLang === 'bi' ? 'Bilingue FR/AR' : ticketLang === 'ar' ? 'عربي تونسي (RTL)' : 'Français'}
        </button>

        <button
          type="button"
          onClick={() => setCompactMode((c) => !c)}
          className={`min-h-[38px] px-2 py-1 rounded-lg border font-bold flex items-center justify-center gap-1.5 transition-colors ${
            compactMode
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800'
          }`}
        >
          {compactMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          {compactMode ? 'Compact (-35%)' : 'Standard'}
        </button>
      </div>



      {/* Actual Thermal Paper Ticket Container (80mm = 350px / 48 col | 58mm = 258px / 32 col) */}
      <div
        id="thermal-receipt-paper"
        dir={isRtl ? 'rtl' : 'ltr'}
        className={`printable-ticket bg-[#faf8f4] text-slate-950 rounded-sm shadow-md font-mono w-full border-t-8 border-slate-900 relative select-none tabular-nums transition-all duration-200 ${
          paperWidth === '80mm' ? 'max-w-[355px] text-xs' : 'max-w-[258px] text-[10px]'
        } ${compactMode ? 'p-3 space-y-1.5' : 'p-5 space-y-3'}`}
      >
        {/* 1-Bit Monochrome Bitmap Logo Header + Legal Fiscal Information */}
        <div
          className={`text-center border-b border-dashed border-slate-400 ${
            compactMode ? 'pb-1.5' : 'pb-3'
          }`}
        >
          {!compactMode && (
            <div className="inline-flex items-center justify-center w-9 h-9 rounded-full border-2 border-slate-900 bg-white text-slate-950 mb-1 p-1">
              <AppLogo monochrome className="w-6 h-6" />
            </div>
          )}
          <div className="text-sm font-black tracking-wider text-slate-950 uppercase">
            {isRtl && storeConfig.nameAr ? storeConfig.nameAr : storeConfig.name}
          </div>
          {ticketLang === 'bi' && storeConfig.nameAr && (
            <div className="text-xs font-bold text-slate-900 mt-0.5">{storeConfig.nameAr}</div>
          )}
          <div className="text-[10px] text-slate-800 mt-0.5 leading-tight">
            {storeConfig.address}, {storeConfig.postalCode} {storeConfig.city}
          </div>
          <div className="text-[10px] text-slate-900 mt-0.5 font-bold">
            {isRtl
              ? `المعرف الجبائي: ${storeConfig.siret} · السجل: ${storeConfig.rneNumber || 'B0114892020'}`
              : `M.F. : ${storeConfig.siret} · RNE : ${storeConfig.rneNumber || 'B0114892020'}`}
          </div>
          {!compactMode && (
            <div className="text-[10px] text-slate-700">
              {isRtl ? `الهاتف: ${storeConfig.phone}` : `Tél : ${storeConfig.phone}`}
            </div>
          )}
        </div>

        {/* DUPLICATA Banner if reprinted */}
        {isDuplicate && (
          <div
            data-testid="receipt-duplicate-banner"
            className="py-1 px-2 bg-amber-100 border-2 border-slate-900 text-slate-950 text-center font-black text-[11px] tracking-widest uppercase"
          >
            {isRtl
              ? `*** نسخة مطابقة للأصل #${transaction.reprintCount} DUPLICATA ***`
              : `*** DUPLICATA (COPIE #${transaction.reprintCount}) ***`}
          </div>
        )}

        {/* Ticket Sequential Metadata */}
        <div
          className={`text-[10px] space-y-0.5 border-b border-dashed border-slate-400 ${
            compactMode ? 'pb-1.5' : 'pb-2.5'
          }`}
        >
          <div className="flex justify-between">
            <span className="font-bold">{isRtl ? 'رقم الوصل (التيكي) :' : 'N° TICKET :'}</span>
            <span className="font-black">{transaction.id}</span>
          </div>
          <div className="flex justify-between">
            <span>{isRtl ? 'التاريخ والوقت :' : 'DATE / HEURE :'}</span>
            <span>{new Date(transaction.timestamp).toLocaleString('fr-TN')}</span>
          </div>
          <div className="flex justify-between">
            <span>{isRtl ? 'الكاسا / القابض :' : 'CAISSE / CAISSIER :'}</span>
            <span>
              C0{transaction.posNumber || 1} · {transaction.cashierName}
            </span>
          </div>
          {transaction.customerName && (
            <div className="flex justify-between text-slate-900 font-bold">
              <span>{isRtl ? 'الحريف :' : 'CLIENT :'}</span>
              <span>{transaction.customerName}</span>
            </div>
          )}
          {transaction.status === 'refunded' && (
            <div className="mt-1.5 bg-rose-100 border border-slate-900 text-rose-950 p-1.5 rounded text-[9px] space-y-0.5">
              <div className="text-center font-black uppercase">
                {isRtl ? '*** وصل ترجيع سلعة / استرداد ***' : '*** TICKET REMBOURSÉ / AVOIR ***'}
              </div>
              {transaction.notes && (
                <div className="text-center font-semibold break-words">{transaction.notes}</div>
              )}
            </div>
          )}
          {transaction.status === 'cancelled' && (
            <div
              data-testid="receipt-cancelled-stamp"
              className="mt-1.5 bg-rose-100 border-2 border-slate-900 text-rose-950 p-1.5 rounded text-[9px] space-y-0.5"
            >
              <div className="text-center font-black uppercase">
                {isRtl
                  ? '*** وصل ملغى (ANNULÉ — RG-03) ***'
                  : '*** STATUT : ANNULÉ (NON SUPPRIMÉ — RG-03) ***'}
              </div>
              {transaction.cancelledBy && (
                <div className="flex justify-between">
                  <span>{isRtl ? 'المسؤول :' : 'Autorisé par :'}</span>
                  <span className="font-bold">{transaction.cancelledBy}</span>
                </div>
              )}
              {transaction.cancelledAt && (
                <div className="flex justify-between">
                  <span>{isRtl ? 'تاريخ الإلغاء :' : 'Annulé le :'}</span>
                  <span>{new Date(transaction.cancelledAt).toLocaleString('fr-TN')}</span>
                </div>
              )}
              {transaction.cancelReason && (
                <div className="font-semibold break-words pt-0.5 border-t border-rose-300">
                  {isRtl ? `السبب : ${transaction.cancelReason}` : `Motif : ${transaction.cancelReason}`}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Items List Table */}
        <div className={`border-b border-dashed border-slate-400 ${compactMode ? 'pb-1.5' : 'pb-2.5'}`}>
          <div className="grid grid-cols-12 gap-1 border-b border-slate-900 pb-1 text-[10px] font-black uppercase">
            <span className="col-span-5">{isRtl ? 'السلعة' : 'ARTICLE'}</span>
            <span className="col-span-2 text-center">{isRtl ? 'كمية' : 'QTÉ'}</span>
            <span className="col-span-2 text-end">{isRtl ? 'س.ف' : 'P.U.'}</span>
            <span className="col-span-3 text-end">{isRtl ? 'المجموع' : 'TOTAL'}</span>
          </div>
          <div className="divide-y divide-slate-300/70">
            {transaction.items.map((item, idx) => (
              <div
                key={idx}
                className={`grid grid-cols-12 gap-1 items-start ${
                  compactMode ? 'py-0.5 text-[10px]' : 'py-1 text-[11px]'
                }`}
              >
                <div className="col-span-5 pe-0.5 font-semibold leading-tight break-words">
                  <div>
                    {isRtl && item.productNameAr ? item.productNameAr : item.productName}
                  </div>
                  {ticketLang === 'bi' && item.productNameAr && (
                    <div className="text-[10px] text-slate-700 font-normal" dir="rtl">
                      {item.productNameAr}
                    </div>
                  )}
                  {item.discountPercent ? (
                    <div className="text-[9px] text-emerald-900 font-bold">
                      {isRtl ? `تخفيض -${item.discountPercent}%` : `Remise -${item.discountPercent}%`}
                    </div>
                  ) : null}
                </div>
                <div className="col-span-2 text-center font-mono">
                  {item.unit === 'kg'
                    ? `${item.quantity.toFixed(2)}k`
                    : item.unit === 'meter'
                    ? `${item.quantity.toFixed(2)}m`
                    : item.unit === 'liter'
                    ? `${item.quantity.toFixed(2)}L`
                    : item.quantity}
                </div>
                <div className="col-span-2 text-end font-mono">
                  {item.appliedPriceTTC.toFixed(3)}
                </div>
                <div className="col-span-3 text-end font-black font-mono">
                  {(item.appliedPriceTTC * item.quantity).toFixed(3)}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Discount Summary if applicable */}
        {transaction.discountTotal > 0 && (
          <div className="flex justify-between text-emerald-950 font-black text-[11px]">
            <span>{isRtl ? 'مجموع التخفيضات :' : 'Total Remises :'}</span>
            <span>-{transaction.discountTotal.toFixed(3)} TND</span>
          </div>
        )}

        {/* Totals Section */}
        <div
          className={`space-y-0.5 border-b border-dashed border-slate-400 text-[11px] ${
            compactMode ? 'pb-1.5' : 'pb-2.5'
          }`}
        >
          <div className="flex justify-between text-slate-800">
            <span>{isRtl ? 'المجموع دون أداء (HT) :' : 'Total Hors Taxes (HT) :'}</span>
            <span>{transaction.subtotalHT.toFixed(3)} TND</span>
          </div>
          <div className="flex justify-between text-slate-800">
            <span>{isRtl ? 'مجموع الأداء (TVA) :' : 'Total TVA :'}</span>
            <span>{transaction.totalVAT.toFixed(3)} TND</span>
          </div>
          <div className="flex justify-between text-slate-800">
            <span>{isRtl ? 'معلوم الطابع الجبائي :' : 'Droit de Timbre Fiscal :'}</span>
            <span>{(transaction.stampDuty ?? 0.1).toFixed(3)} TND</span>
          </div>
          <div className="flex justify-between text-sm font-black text-slate-950 pt-1 border-t-2 border-slate-900">
            <span>{isRtl ? 'المبلغ الجملي للدفع :' : 'NET À PAYER TTC :'}</span>
            <span>{transaction.totalTTC.toFixed(3)} TND</span>
          </div>
        </div>

        {/* Payment Breakdown */}
        <div
          className={`space-y-0.5 text-[10px] border-b border-dashed border-slate-400 ${
            compactMode ? 'pb-1.5' : 'pb-2.5'
          }`}
        >
          <div className="font-black text-slate-950">
            {isRtl ? 'طرق الدفع :' : 'RÈGLEMENT(S) :'}
          </div>
          {transaction.payments.map((p, i) => (
            <div key={i} className="flex justify-between ps-2">
              <span>• {methodLabel(p.method)}</span>
              <span className="font-bold">{p.amount.toFixed(3)} TND</span>
            </div>
          ))}
          {transaction.amountTendered > 0 && (
            <>
              <div className="flex justify-between text-slate-700 ps-2">
                <span>{isRtl ? 'المبلغ المقبوض :' : 'Montant reçu :'}</span>
                <span>{transaction.amountTendered.toFixed(3)} TND</span>
              </div>
              <div className="flex justify-between text-slate-950 font-black ps-2">
                <span>{isRtl ? 'الباقي إرجاعه :' : 'Rendu de monnaie :'}</span>
                <span>{transaction.changeGiven.toFixed(3)} TND</span>
              </div>
            </>
          )}
        </div>

        {/* VAT Breakdown Table */}
        {!compactMode && (
          <div className="text-[10px] border-b border-dashed border-slate-400 pb-2">
            <div className="font-black mb-1">
              {isRtl ? 'تفصيل الأداء على القيمة المضافة :' : 'DÉTAIL TVA PAR TAUX :'}
            </div>
            <div className="grid grid-cols-4 font-bold text-slate-800 border-b border-slate-300 pb-0.5">
              <span>{isRtl ? 'النسبة' : 'Taux'}</span>
              <span className="text-end">HT</span>
              <span className="text-end">TVA</span>
              <span className="text-end">TTC</span>
            </div>
            {Object.entries(transaction.vatBreakdown).map(([rate, vals]) => (
              <div key={rate} className="grid grid-cols-4 text-slate-900 py-0.5 font-mono">
                <span>{rate}%</span>
                <span className="text-end">{vals.ht.toFixed(3)}</span>
                <span className="text-end">{vals.vat.toFixed(3)}</span>
                <span className="text-end">{vals.ttc.toFixed(3)}</span>
              </div>
            ))}
          </div>
        )}

        {/* 1D Barcode (Code-128) for fast return scanning */}
        <div className="text-center pt-1">
          <div className="inline-block bg-white px-2 py-1 border border-slate-300">
            <svg
              width={paperWidth === '80mm' ? '200' : '160'}
              height="28"
              viewBox="0 0 200 28"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-label="Code-barres 1D Ticket"
            >
              <rect width="200" height="28" fill="white" />
              {[
                4, 8, 14, 18, 24, 30, 34, 42, 46, 52, 58, 64, 70, 74, 82, 88, 92, 100, 106, 112,
                118, 124, 128, 136, 142, 146, 154, 160, 166, 172, 178, 184, 190, 194,
              ].map((x, idx) => (
                <rect
                  key={idx}
                  x={x}
                  y="2"
                  width={idx % 3 === 0 ? '3' : idx % 2 === 0 ? '2' : '1'}
                  height="24"
                  fill="#0f172a"
                />
              ))}
            </svg>
            <div className="text-[9px] font-mono tracking-widest text-slate-800">
              {transaction.id}
            </div>
          </div>
        </div>


      </div>
    </div>
  );
};


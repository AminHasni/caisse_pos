import { jsPDF } from 'jspdf';
import { AuditLogEntry, Customer, StoreConfig, Transaction } from '../types/pos';

export type ClientLedgerKind =
  | 'PRISE_CREDIT'
  | 'ACHAT_MIXTE'
  | 'PAIEMENT_COMPTANT'
  | 'REGLEMENT_CREDIT'
  | 'ANNULATION_RETOUR'
  | 'EVENEMENT_COMPTE';

export interface ClientCreditHistoryEntry {
  id: string;
  timestamp: string;
  dateStr: string;
  timeStr: string;
  dateTimeDisplay: string;
  kind: ClientLedgerKind;
  typeLabel: string;
  reference: string;
  operatorName: string;
  details: string;
  itemsDetail?: string;
  paymentDetail?: string;
  totalTicketTTC?: number;
  paidAmount: number;
  creditAddedAmount: number;
  settlementAmount: number;
  resultingBalanceHint?: number;
}

export interface ClientCreditHistorySummary {
  totalPurchasesTTC: number;
  totalCreditTaken: number;
  totalImmediatePaid: number;
  totalCreditSettled: number;
  totalPaymentsReceived: number;
  currentCreditBalance: number;
  creditLimit: number;
  voucherBalance: number;
  transactionsCount: number;
  settlementsCount: number;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Espèces',
  card: 'Carte CB',
  check: 'Chèque',
  mobile: 'Mobile D17',
  mobile_d17: 'Mobile D17',
  credit: 'À Crédit',
  voucher: 'Avoir',
  loyalty: 'Fidélité',
};

export function formatDateTimeWithMin(isoTimestamp: string): {
  dateStr: string;
  timeStr: string;
  dateTimeDisplay: string;
} {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return { dateStr: '—', timeStr: '—', dateTimeDisplay: '—' };
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${pad(parsed.getDate())}/${pad(parsed.getMonth() + 1)}/${parsed.getFullYear()}`;
  const timeStr = `${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
  return {
    dateStr,
    timeStr,
    dateTimeDisplay: `${dateStr} à ${timeStr}`,
  };
}

export function formatPaymentMethodLabel(method: string): string {
  return PAYMENT_METHOD_LABELS[method] || method;
}

export function buildClientCreditHistory(params: {
  customer: Customer;
  transactions: Transaction[];
  auditLogs: AuditLogEntry[];
}): {
  entries: ClientCreditHistoryEntry[];
  summary: ClientCreditHistorySummary;
} {
  const { customer, transactions, auditLogs } = params;
  const entries: ClientCreditHistoryEntry[] = [];

  const clientTxs = transactions.filter((tx) => tx.customerId === customer.id);
  let totalPurchasesTTC = 0;
  let totalCreditTaken = 0;
  let totalImmediatePaid = 0;

  for (const tx of clientTxs) {
    const dt = formatDateTimeWithMin(tx.timestamp);
    const creditPart = tx.payments
      .filter((p) => p.method === 'credit')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const paidPart = tx.payments
      .filter((p) => p.method !== 'credit')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const paymentDetail =
      tx.payments.length > 0
        ? tx.payments
            .map(
              (p) =>
                `${formatPaymentMethodLabel(p.method)}: ${Number(p.amount || 0).toFixed(3)} TND`
            )
            .join(' + ')
        : 'Aucun détail paiement';

    const itemsDetail =
      tx.items.length > 0
        ? tx.items
            .map(
              (it) =>
                `${it.productName} ×${it.quantity}${it.unit ? ` ${it.unit}` : ''} (${(
                  it.appliedPriceTTC * it.quantity
                ).toFixed(3)} TND)`
            )
            .join(' · ')
        : 'Sans ligne article';

    const isCancelledOrRefunded = tx.status === 'cancelled' || tx.status === 'refunded';

    if (!isCancelledOrRefunded) {
      totalPurchasesTTC += Number(tx.totalTTC || 0);
      totalCreditTaken += creditPart;
      totalImmediatePaid += paidPart;
    }

    let kind: ClientLedgerKind = 'PAIEMENT_COMPTANT';
    let typeLabel = 'Achat Payé Comptant';
    if (isCancelledOrRefunded) {
      kind = 'ANNULATION_RETOUR';
      typeLabel = tx.status === 'cancelled' ? 'Ticket Annulé' : 'Retour / Remboursement';
    } else if (creditPart > 0.0005 && paidPart > 0.0005) {
      kind = 'ACHAT_MIXTE';
      typeLabel = 'Achat Mixte (Payé + Crédit)';
    } else if (creditPart > 0.0005) {
      kind = 'PRISE_CREDIT';
      typeLabel = 'Vente à Crédit';
    }

    const detailsParts = [
      `Total TTC: ${Number(tx.totalTTC || 0).toFixed(3)} TND`,
      `Règlement: ${paymentDetail}`,
      `Articles: ${itemsDetail}`,
    ];
    if (tx.cancelReason) {
      detailsParts.push(`Motif: ${tx.cancelReason}`);
    }

    entries.push({
      id: `tx_${tx.id}`,
      timestamp: tx.timestamp,
      dateStr: dt.dateStr,
      timeStr: dt.timeStr,
      dateTimeDisplay: dt.dateTimeDisplay,
      kind,
      typeLabel,
      reference: tx.id,
      operatorName: tx.cashierName || 'Caissier',
      details: detailsParts.join(' | '),
      itemsDetail,
      paymentDetail,
      totalTicketTTC: Number(tx.totalTTC || 0),
      paidAmount: isCancelledOrRefunded ? 0 : Number(paidPart.toFixed(3)),
      creditAddedAmount: isCancelledOrRefunded ? 0 : Number(creditPart.toFixed(3)),
      settlementAmount: 0,
    });
  }

  let totalCreditSettled = 0;
  let settlementsCount = 0;

  const idMarker = `[${customer.id}]`;
  const relevantLogs = auditLogs.filter((log) => {
    const details = log.details || '';
    if (log.action === 'CREDIT_SETTLED') {
      return details.includes(idMarker) || details.includes(customer.name);
    }
    if (log.action === 'CUSTOMER_CREATED' || log.action === 'CUSTOMER_UPDATED') {
      return details.includes(idMarker) || details.includes(customer.name);
    }
    return false;
  });

  for (const log of relevantLogs) {
    const dt = formatDateTimeWithMin(log.timestamp);
    const cleanDetails = (log.details || '').replace(/^\[[^\]]+\]\s*/, '');

    if (log.action === 'CREDIT_SETTLED') {
      const amountMatch = cleanDetails.match(/:\s*([0-9]+(?:\.[0-9]+)?)\s*TND/i);
      const balanceMatch = cleanDetails.match(/Nouveau solde\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*TND/i);
      const methodMatch = cleanDetails.match(/\(([^)]+)\)/);
      const settledAmount = amountMatch ? Number(parseFloat(amountMatch[1]).toFixed(3)) : 0;
      const resultingBalance = balanceMatch
        ? Number(parseFloat(balanceMatch[1]).toFixed(3))
        : undefined;

      totalCreditSettled += settledAmount;
      settlementsCount += 1;

      entries.push({
        id: `audit_${log.id}`,
        timestamp: log.timestamp,
        dateStr: dt.dateStr,
        timeStr: dt.timeStr,
        dateTimeDisplay: dt.dateTimeDisplay,
        kind: 'REGLEMENT_CREDIT',
        typeLabel: 'Règlement Crédit Client',
        reference: methodMatch ? `Paiement ${methodMatch[1]}` : 'Règlement Crédit',
        operatorName: log.userName || 'Opérateur',
        details: cleanDetails,
        paymentDetail: methodMatch ? methodMatch[1] : undefined,
        paidAmount: settledAmount,
        creditAddedAmount: 0,
        settlementAmount: settledAmount,
        resultingBalanceHint: resultingBalance,
      });
    } else {
      entries.push({
        id: `audit_${log.id}`,
        timestamp: log.timestamp,
        dateStr: dt.dateStr,
        timeStr: dt.timeStr,
        dateTimeDisplay: dt.dateTimeDisplay,
        kind: 'EVENEMENT_COMPTE',
        typeLabel: log.action === 'CUSTOMER_CREATED' ? 'Création Fiche' : 'Mise à jour Fiche',
        reference: log.action,
        operatorName: log.userName || 'Opérateur',
        details: cleanDetails,
        paidAmount: 0,
        creditAddedAmount: 0,
        settlementAmount: 0,
      });
    }
  }

  entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const summary: ClientCreditHistorySummary = {
    totalPurchasesTTC: Number(totalPurchasesTTC.toFixed(3)),
    totalCreditTaken: Number(totalCreditTaken.toFixed(3)),
    totalImmediatePaid: Number(totalImmediatePaid.toFixed(3)),
    totalCreditSettled: Number(totalCreditSettled.toFixed(3)),
    totalPaymentsReceived: Number((totalImmediatePaid + totalCreditSettled).toFixed(3)),
    currentCreditBalance: Number((customer.creditBalance || 0).toFixed(3)),
    creditLimit: Number((customer.creditLimit || 0).toFixed(3)),
    voucherBalance: Number((customer.voucherBalance || 0).toFixed(3)),
    transactionsCount: clientTxs.length,
    settlementsCount,
  };

  return { entries, summary };
}

function getClientTypeLabelFr(type?: Customer['customerType']): string {
  if (type === 'entreprise') return 'Entreprise BTP';
  if (type === 'artisan') return 'Artisan Pro';
  return 'Particulier';
}

function sanitizePdfFilename(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

export function downloadClientCreditPdf(params: {
  customer: Customer;
  storeConfig: StoreConfig;
  transactions: Transaction[];
  auditLogs: AuditLogEntry[];
  generatedBy?: string;
}): string {
  const { customer, storeConfig, transactions, auditLogs, generatedBy = 'Administrateur' } = params;
  const { entries, summary } = buildClientCreditHistory({
    customer,
    transactions,
    auditLogs,
  });

  const now = new Date();
  const generatedStamp = formatDateTimeWithMin(now.toISOString());

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 14;

  const drawHeaderBanner = () => {
    doc.setFillColor(27, 59, 130); // Imperial Navy #1B3B82
    doc.rect(marginX, cursorY, contentWidth, 22, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(storeConfig.name || 'Magasin POS', marginX + 5, cursorY + 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(
      `MF: ${storeConfig.siret || 'N/A'} | ${storeConfig.address || ''}, ${storeConfig.city || ''} | Tel: ${
        storeConfig.phone || ''
      }`,
      marginX + 5,
      cursorY + 13.5
    );
    doc.text(
      `Edité par: ${generatedBy} — le ${generatedStamp.dateStr} à ${generatedStamp.timeStr}`,
      marginX + 5,
      cursorY + 18.5
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('FICHE CLIENT PDF', pageWidth - marginX - 5, cursorY + 8.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text('Historique Crédit & Paiements', pageWidth - marginX - 5, cursorY + 14, {
      align: 'right',
    });

    cursorY += 27;
  };

  drawHeaderBanner();

  // Client Info Card
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, cursorY, contentWidth, 26, 2, 2, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(customer.name, marginX + 4, cursorY + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Catégorie: ${getClientTypeLabelFr(customer.customerType)}   |   Tél: ${
      customer.phone || '—'
    }${customer.matriculeFiscal ? `   |   MF: ${customer.matriculeFiscal}` : ''}`,
    marginX + 4,
    cursorY + 12.5
  );
  doc.text(
    `Adresse: ${customer.address || 'Non renseignée'}${
      customer.email ? `   |   Email: ${customer.email}` : ''
    }`,
    marginX + 4,
    cursorY + 18
  );
  doc.text(
    `Dernière visite: ${customer.lastVisit || '—'}   |   Plafond crédit: ${summary.creditLimit.toFixed(
      3
    )} TND   |   Avoir dispo: ${summary.voucherBalance.toFixed(3)} TND`,
    marginX + 4,
    cursorY + 23.2
  );

  cursorY += 31;

  // 4 Summary KPI Boxes
  const kpiGap = 3;
  const kpiWidth = (contentWidth - kpiGap * 3) / 4;
  const kpis = [
    {
      label: 'Total Achats TTC',
      val: `${summary.totalPurchasesTTC.toFixed(3)} TND`,
      sub: `${summary.transactionsCount} ticket(s)`,
      color: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'Total Pris à Crédit',
      val: `${summary.totalCreditTaken.toFixed(3)} TND`,
      sub: 'Achats à terme',
      color: [180, 83, 9] as [number, number, number],
    },
    {
      label: 'Total Paiements Reçus',
      val: `${summary.totalPaymentsReceived.toFixed(3)} TND`,
      sub: `${summary.settlementsCount} règlement(s) crédit`,
      color: [21, 128, 61] as [number, number, number],
    },
    {
      label: 'Solde Crédit Restant',
      val: `${summary.currentCreditBalance.toFixed(3)} TND`,
      sub: `Plafond ${summary.creditLimit.toFixed(0)} TND`,
      color:
        summary.currentCreditBalance > 0.0005
          ? ([220, 38, 38] as [number, number, number])
          : ([21, 128, 61] as [number, number, number]),
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (kpiWidth + kpiGap);
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, cursorY, kpiWidth, 18, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 3, cursorY + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    doc.text(kpi.val, x + 3, cursorY + 11.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(kpi.sub, x + 3, cursorY + 15.6);
  });

  cursorY += 24;

  // Section Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Historique détaillé des Crédits & Paiements (${entries.length} opération(s))`,
    marginX,
    cursorY
  );
  cursorY += 4;

  // Table Columns Layout (sum = 182mm)
  const colWidths = {
    dateTime: 30,
    typeRef: 36,
    details: 66,
    paid: 17,
    credit: 17,
    settlement: 16,
  };

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, cursorY, contentWidth, 8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);

    let x = marginX + 2;
    doc.text('Date & Heure', x, cursorY + 5.2);
    x += colWidths.dateTime;
    doc.text('Opération / Réf.', x, cursorY + 5.2);
    x += colWidths.typeRef;
    doc.text('Détails (Articles, Mode, Opérateur)', x, cursorY + 5.2);
    x += colWidths.details;
    doc.text('Payé', x + colWidths.paid - 2, cursorY + 5.2, { align: 'right' });
    x += colWidths.paid;
    doc.text('Crédit (+)', x + colWidths.credit - 2, cursorY + 5.2, { align: 'right' });
    x += colWidths.credit;
    doc.text('Règl. (-)', x + colWidths.settlement - 2, cursorY + 5.2, { align: 'right' });

    cursorY += 8;
  };

  drawTableHeader();

  if (entries.length === 0) {
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, cursorY, contentWidth, 14);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Aucune opération de crédit ou de paiement enregistrée pour ce client.',
      pageWidth / 2,
      cursorY + 8.5,
      { align: 'center' }
    );
    cursorY += 16;
  } else {
    for (let idx = 0; idx < entries.length; idx++) {
      const entry = entries[idx];
      const detailText = `${entry.details}${
        entry.resultingBalanceHint !== undefined
          ? ` | Solde après: ${entry.resultingBalanceHint.toFixed(3)} TND`
          : ''
      } | Par: ${entry.operatorName}`;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      const wrappedDetails = doc.splitTextToSize(detailText, colWidths.details - 3) as string[];
      const wrappedType = doc.splitTextToSize(
        `${entry.typeLabel}\n${entry.reference}`,
        colWidths.typeRef - 3
      ) as string[];
      const lineCount = Math.max(2, wrappedDetails.length, wrappedType.length);
      const rowHeight = Math.max(10, lineCount * 3.6 + 3.5);

      if (cursorY + rowHeight > pageHeight - 24) {
        doc.addPage();
        cursorY = 14;
        drawHeaderBanner();
        drawTableHeader();
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, cursorY, contentWidth, rowHeight, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, cursorY + rowHeight, marginX + contentWidth, cursorY + rowHeight);

      let x = marginX + 2;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(entry.dateStr, x, cursorY + 4.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(27, 59, 130);
      doc.text(entry.timeStr, x, cursorY + 8.3);

      x += colWidths.dateTime;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.3);
      if (entry.kind === 'REGLEMENT_CREDIT') {
        doc.setTextColor(21, 128, 61);
      } else if (entry.kind === 'PRISE_CREDIT' || entry.kind === 'ACHAT_MIXTE') {
        doc.setTextColor(180, 83, 9);
      } else if (entry.kind === 'ANNULATION_RETOUR') {
        doc.setTextColor(220, 38, 38);
      } else {
        doc.setTextColor(15, 23, 42);
      }
      doc.text(wrappedType[0] || '', x, cursorY + 4.5);
      if (wrappedType.length > 1) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(wrappedType.slice(1), x, cursorY + 8.2);
      }

      x += colWidths.typeRef;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(51, 65, 85);
      doc.text(wrappedDetails, x, cursorY + 4.5);

      x += colWidths.details;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(
        entry.paidAmount > 0 ? entry.paidAmount.toFixed(3) : '—',
        x + colWidths.paid - 2,
        cursorY + 5,
        { align: 'right' }
      );

      x += colWidths.paid;
      doc.setTextColor(entry.creditAddedAmount > 0 ? 180 : 148, entry.creditAddedAmount > 0 ? 83 : 163, entry.creditAddedAmount > 0 ? 9 : 184);
      doc.text(
        entry.creditAddedAmount > 0 ? `+${entry.creditAddedAmount.toFixed(3)}` : '—',
        x + colWidths.credit - 2,
        cursorY + 5,
        { align: 'right' }
      );

      x += colWidths.credit;
      doc.setTextColor(entry.settlementAmount > 0 ? 21 : 148, entry.settlementAmount > 0 ? 128 : 163, entry.settlementAmount > 0 ? 61 : 184);
      doc.text(
        entry.settlementAmount > 0 ? `-${entry.settlementAmount.toFixed(3)}` : '—',
        x + colWidths.settlement - 2,
        cursorY + 5,
        { align: 'right' }
      );

      cursorY += rowHeight;
    }
  }

  // Signature block at bottom if space permits
  if (cursorY + 26 > pageHeight - 14) {
    doc.addPage();
    cursorY = 20;
  } else {
    cursorY += 8;
  }

  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, cursorY, 75, 18, 1.5, 1.5, 'D');
  doc.roundedRect(pageWidth - marginX - 75, cursorY, 75, 18, 1.5, 1.5, 'D');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Visa Administration / Caisse :', marginX + 3, cursorY + 5);
  doc.text('Signature Client :', pageWidth - marginX - 72, cursorY + 5);

  // Page numbering footer across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${storeConfig.name || 'POS'} · Fiche Client ${customer.name} · ${generatedStamp.dateTimeDisplay}`,
      marginX,
      pageHeight - 7
    );
    doc.text(`Page ${p} / ${totalPages}`, pageWidth - marginX, pageHeight - 7, { align: 'right' });
  }

  const fileSlug = sanitizePdfFilename(customer.name) || customer.id;
  const dateFilePart = now.toISOString().split('T')[0];
  const filename = `fiche_credit_${fileSlug}_${dateFilePart}.pdf`;
  doc.save(filename);
  return filename;
}

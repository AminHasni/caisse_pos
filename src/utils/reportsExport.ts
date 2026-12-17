import { jsPDF } from 'jspdf';
import {
  AuditLogEntry,
  CashMovement,
  CashShift,
  Customer,
  DailyGlobalReport,
  StoreConfig,
  Transaction,
  ZReport,
} from '../types/pos';
import { DetailedSaleLine, StoreControlReport, TimeFilterState } from './reportsEngine';
import { formatDateTimeWithMin, formatPaymentMethodLabel } from './clientCreditPdf';

type RGB = [number, number, number];

// Executive Obsidian + Emerald Palette
const PALETTE = {
  obsidian: [15, 23, 42] as RGB,
  slate900: [15, 23, 42] as RGB,
  slate800: [30, 41, 59] as RGB,
  slate700: [51, 65, 85] as RGB,
  slate600: [71, 85, 105] as RGB,
  slate500: [100, 116, 139] as RGB,
  slate400: [148, 163, 184] as RGB,
  slate200: [226, 232, 240] as RGB,
  slate100: [241, 245, 249] as RGB,
  slate50: [248, 250, 252] as RGB,
  white: [255, 255, 255] as RGB,
  emerald700: [4, 120, 87] as RGB,
  emerald600: [5, 150, 105] as RGB,
  emerald500: [16, 185, 129] as RGB,
  emerald50: [236, 253, 245] as RGB,
  indigo600: [79, 70, 229] as RGB,
  sky600: [2, 132, 199] as RGB,
  amber600: [217, 119, 6] as RGB,
  amber50: [255, 251, 235] as RGB,
  rose600: [225, 29, 72] as RGB,
  rose50: [255, 241, 242] as RGB,
};

function sanitizeFilenamePart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
}

function pdfSafeText(text: string): string {
  return String(text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u2022/g, '-');
}

function getStoreMonogram(name: string): string {
  const words = pdfSafeText(name || 'POS')
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w));
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (words[0] || 'POS').slice(0, 2).toUpperCase();
}

function formatPaymentSummaryFr(tx: Transaction): string {
  if (!tx.payments || tx.payments.length === 0) return '—';
  return tx.payments
    .map((p) => `${formatPaymentMethodLabel(p.method)} ${Number(p.amount || 0).toFixed(3)}`)
    .join(' + ');
}

function drawPillBadge(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  bg: RGB,
  fg: RGB,
  fontSize = 6.3
): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fontSize);
  const padX = 2.2;
  const textW = doc.getTextWidth(text);
  const w = textW + padX * 2;
  const h = 4.3;
  doc.setFillColor(bg[0], bg[1], bg[2]);
  doc.roundedRect(x, y, w, h, 1, 1, 'F');
  doc.setTextColor(fg[0], fg[1], fg[2]);
  doc.text(text, x + padX, y + 3.05);
  return w;
}

export interface PeriodReportPdfParams {
  report: StoreControlReport;
  filter: TimeFilterState;
  storeConfig: StoreConfig;
  generatedBy?: string;
  includeTicketJournal?: boolean;
  activeFilterLabels?: string[];
}

export function buildPeriodReportPdfDoc(params: PeriodReportPdfParams): {
  doc: jsPDF;
  filename: string;
} {
  const {
    report,
    filter,
    storeConfig,
    generatedBy = 'Administrateur',
    includeTicketJournal = true,
    activeFilterLabels = [],
  } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 13;
  const contentWidth = pageWidth - marginX * 2;
  const nowStamp = formatDateTimeWithMin(new Date().toISOString());
  const storeName = storeConfig.name || 'Quincaillerie POS';
  const monogram = getStoreMonogram(storeName);
  const footerLimitY = pageHeight - 16;

  let cursorY = 10;

  // Top full-bleed emerald trim on page 1
  doc.setFillColor(PALETTE.emerald600[0], PALETTE.emerald600[1], PALETTE.emerald600[2]);
  doc.rect(0, 0, pageWidth, 2.5, 'F');

  const drawExecutiveFirstHeader = () => {
    const headerH = 29;
    // Main obsidian banner
    doc.setFillColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
    doc.roundedRect(marginX, cursorY, contentWidth, headerH, 2.5, 2.5, 'F');

    // Left emerald accent stripe
    doc.setFillColor(PALETTE.emerald500[0], PALETTE.emerald500[1], PALETTE.emerald500[2]);
    doc.roundedRect(marginX, cursorY, 2.8, headerH, 1.5, 1.5, 'F');
    doc.rect(marginX + 1.5, cursorY, 1.3, headerH, 'F');

    // Monogram emblem
    doc.setFillColor(PALETTE.emerald600[0], PALETTE.emerald600[1], PALETTE.emerald600[2]);
    doc.roundedRect(marginX + 6.5, cursorY + 5, 11.5, 11.5, 2.2, 2.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(monogram, marginX + 12.25, cursorY + 12.2, { align: 'center' });

    // Store details
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text(pdfSafeText(storeName), marginX + 21, cursorY + 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(203, 213, 225);
    const legalLine = `MF : ${storeConfig.siret || 'N/A'}  |  ${storeConfig.address || ''}${
      storeConfig.city ? `, ${storeConfig.city}` : ''
    }`;
    doc.text(pdfSafeText(legalLine).slice(0, 68), marginX + 21, cursorY + 14.8);
    doc.text(
      pdfSafeText(`Tél : ${storeConfig.phone || '—'}  |  Devise : ${storeConfig.currencySymbol || 'TND'}`),
      marginX + 21,
      cursorY + 19.3
    );

    // Period line inside footer of banner
    doc.setTextColor(110, 231, 183); // soft emerald
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.text(pdfSafeText(`Période analysée : ${report.periodLabel}`).slice(0, 74), marginX + 6.5, cursorY + 25.2);

    // Right metadata card inside banner
    const metaW = 63;
    const metaX = marginX + contentWidth - metaW - 3.5;
    doc.setFillColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
    doc.setDrawColor(51, 65, 85);
    doc.roundedRect(metaX, cursorY + 3.5, metaW, 22, 1.8, 1.8, 'FD');

    doc.setTextColor(16, 185, 129);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.text('DOSSIER DE CONTRÔLE & AUDIT', metaX + metaW - 3, cursorY + 8, { align: 'right' });

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('RAPPORT DE VENTES', metaX + metaW - 3, cursorY + 13.2, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(203, 213, 225);
    doc.text(pdfSafeText(`Édité par : ${generatedBy}`).slice(0, 34), metaX + metaW - 3, cursorY + 18.2, {
      align: 'right',
    });
    doc.text(pdfSafeText(`Le ${nowStamp.dateTimeDisplay}`), metaX + metaW - 3, cursorY + 22.3, {
      align: 'right',
    });

    cursorY += headerH + 3.5;

    // Context & Active Filters Strip
    const filterSummaryParts: string[] = [
      `Caisse : ${filter.registerFilter === 'all' ? 'Toutes' : `C0${filter.registerFilter}`}`,
      `Tri : ${
        filter.sortBy === 'amount_desc'
          ? 'Montant décroissant'
          : filter.sortBy === 'amount_asc'
          ? 'Montant croissant'
          : filter.sortBy === 'date_asc'
          ? 'Plus ancien'
          : filter.sortBy === 'items_desc'
          ? 'Plus d’articles'
          : 'Plus récent'
      }`,
      ...activeFilterLabels,
    ];
    const filterLine = pdfSafeText(`Périmètre & Filtres appliqués : ${filterSummaryParts.join('  ·  ')}`);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    const wrappedFilter = doc.splitTextToSize(filterLine, contentWidth - 8) as string[];
    const filterBoxH = Math.max(7.5, wrappedFilter.length * 3.5 + 3.2);

    doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.roundedRect(marginX, cursorY, contentWidth, filterBoxH, 1.5, 1.5, 'FD');

    doc.setTextColor(PALETTE.slate600[0], PALETTE.slate600[1], PALETTE.slate600[2]);
    doc.text(wrappedFilter, marginX + 3.5, cursorY + 4.6);

    cursorY += filterBoxH + 4.5;
  };

  const drawContinuationHeader = (subtitle: string) => {
    doc.setFillColor(PALETTE.emerald600[0], PALETTE.emerald600[1], PALETTE.emerald600[2]);
    doc.rect(0, 0, pageWidth, 2, 'F');

    doc.setFillColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
    doc.roundedRect(marginX, cursorY, contentWidth, 12.5, 2, 2, 'F');

    doc.setFillColor(PALETTE.emerald500[0], PALETTE.emerald500[1], PALETTE.emerald500[2]);
    doc.roundedRect(marginX, cursorY, 2.2, 12.5, 1, 1, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(pdfSafeText(storeName), marginX + 5, cursorY + 5.3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(203, 213, 225);
    doc.text(pdfSafeText(report.periodLabel).slice(0, 62), marginX + 5, cursorY + 9.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(110, 231, 183);
    doc.text(pdfSafeText(subtitle), marginX + contentWidth - 4, cursorY + 7.5, { align: 'right' });

    cursorY += 17;
  };

  const ensureSpace = (neededMm: number, continuationSubtitle = 'Suite du Rapport de Contrôle') => {
    if (cursorY + neededMm > footerLimitY) {
      doc.addPage();
      cursorY = 9.5;
      drawContinuationHeader(continuationSubtitle);
    }
  };

  const drawSectionTitle = (numBadge: string, title: string, rightHint?: string) => {
    ensureSpace(14, title);
    // Pill index badge
    doc.setFillColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
    doc.roundedRect(marginX, cursorY - 0.5, 6.2, 5.2, 1.2, 1.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(numBadge, marginX + 3.1, cursorY + 3.2, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
    doc.text(pdfSafeText(title), marginX + 8.5, cursorY + 3.3);

    if (rightHint) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
      doc.text(pdfSafeText(rightHint), marginX + contentWidth, cursorY + 3.3, { align: 'right' });
    }

    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.line(marginX, cursorY + 5.8, marginX + contentWidth, cursorY + 5.8);
    cursorY += 8.8;
  };

  // =========================================================================
  // PAGE 1 — SYNTHÈSE EXÉCUTIVE & ANALYTIQUE VISUELLE
  // =========================================================================
  drawExecutiveFirstHeader();

  // 1. 4 Executive KPI Cards with colored top accent
  const kpiGap = 3.2;
  const kpiWidth = (contentWidth - kpiGap * 3) / 4;
  const kpiHeight = 22.5;
  const kpis: Array<{
    label: string;
    value: string;
    sub: string;
    accent: RGB;
    valColor: RGB;
  }> = [
    {
      label: "CHIFFRE D'AFFAIRES TTC",
      value: `${report.totalRevenueTTC.toFixed(3)} TND`,
      sub: `${report.completedCount} ticket(s) validé(s)`,
      accent: PALETTE.emerald600,
      valColor: PALETTE.emerald700,
    },
    {
      label: "CHIFFRE D'AFFAIRES HT",
      value: `${report.totalRevenueHT.toFixed(3)} TND`,
      sub: `TVA collectée : ${report.totalVAT.toFixed(3)} TND`,
      accent: PALETTE.obsidian,
      valColor: PALETTE.slate900,
    },
    {
      label: 'MARGE BRUTE EST. HT',
      value: `${report.grossMarginHT.toFixed(3)} TND`,
      sub: `Taux : ${report.grossMarginPercent.toFixed(1)}% · CMP ${report.estimatedCostHT.toFixed(0)}`,
      accent: report.grossMarginHT >= 0 ? PALETTE.emerald500 : PALETTE.rose600,
      valColor: report.grossMarginHT >= 0 ? PALETTE.emerald700 : PALETTE.rose600,
    },
    {
      label: 'PANIER MOYEN TTC',
      value: `${report.avgBasketTTC.toFixed(3)} TND`,
      sub: `Annulés : ${report.cancelledCount} (${report.cancelledTotalTTC.toFixed(3)})`,
      accent: PALETTE.indigo600,
      valColor: PALETTE.slate800,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (kpiWidth + kpiGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.roundedRect(x, cursorY, kpiWidth, kpiHeight, 2, 2, 'FD');

    // Top colored stripe
    doc.setFillColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
    doc.roundedRect(x, cursorY, kpiWidth, 1.8, 1.5, 1.5, 'F');
    doc.rect(x, cursorY + 1, kpiWidth, 0.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(pdfSafeText(kpi.label), x + 3, cursorY + 6.3);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(kpi.valColor[0], kpi.valColor[1], kpi.valColor[2]);
    doc.text(pdfSafeText(kpi.value), x + 3, cursorY + 13.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(pdfSafeText(kpi.sub).slice(0, 30), x + 3, cursorY + 19.2);
  });

  cursorY += kpiHeight + 3.2;

  // Secondary 5-column operational strip
  const miniStats = [
    { label: 'Encaissé Direct', value: `${report.collectedNowTTC.toFixed(3)} TND` },
    { label: 'Ventes Crédit', value: `${report.creditSalesTTC.toFixed(3)} TND` },
    { label: 'Règlements Reçus', value: `${report.creditSettledInPeriod.toFixed(3)} TND` },
    { label: 'Remises Accordées', value: `${report.totalDiscount.toFixed(3)} TND` },
    { label: 'Timbre Fiscal', value: `${report.totalStampDuty.toFixed(3)} TND` },
  ];
  const miniCellW = contentWidth / miniStats.length;
  doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.roundedRect(marginX, cursorY, contentWidth, 12, 1.5, 1.5, 'FD');

  miniStats.forEach((ms, i) => {
    const cx = marginX + i * miniCellW;
    if (i > 0) {
      doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
      doc.line(cx, cursorY + 2, cx, cursorY + 10);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(pdfSafeText(ms.label), cx + 3, cursorY + 4.6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
    doc.text(ms.value, cx + 3, cursorY + 9.2);
  });

  cursorY += 16;

  // =========================================================================
  // 2. VECTOR DATA VISUALIZATION BLOCK (Revenue Chart + Payment Mix Bar)
  // =========================================================================
  ensureSpace(46, 'Synthèse Visuelle & Encaissements');
  const chartBoxW = contentWidth * 0.62 - 2;
  const mixBoxW = contentWidth * 0.38 - 2;
  const mixBoxX = marginX + chartBoxW + 4;
  const vizH = 42;

  // Left card: Revenue Bar Chart
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.roundedRect(marginX, cursorY, chartBoxW, vizH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text('Courbe d’Activité & Chiffre d’Affaires', marginX + 4, cursorY + 5.5);

  if (report.peakBucket && report.peakBucket.revenueTTC > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(PALETTE.emerald700[0], PALETTE.emerald700[1], PALETTE.emerald700[2]);
    doc.text(
      pdfSafeText(`Pic : ${report.peakBucket.label} (${report.peakBucket.revenueTTC.toFixed(3)} TND)`),
      marginX + chartBoxW - 4,
      cursorY + 5.5,
      { align: 'right' }
    );
  }

  const plotX = marginX + 5;
  const plotY = cursorY + 10;
  const plotW = chartBoxW - 10;
  const plotH = 22.5;

  // Subtle horizontal gridlines
  doc.setDrawColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
  for (let g = 0; g <= 2; g++) {
    const gy = plotY + (plotH / 2) * g;
    doc.line(plotX, gy, plotX + plotW, gy);
  }

  const buckets = report.chartSeries;
  const maxRev = Math.max(1, ...buckets.map((b) => b.revenueTTC));
  if (buckets.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
    doc.text('Aucune donnée graphique sur cette plage', plotX + plotW / 2, plotY + plotH / 2, {
      align: 'center',
    });
  } else {
    const slotW = plotW / buckets.length;
    const barW = Math.min(7.5, Math.max(1.8, slotW * 0.62));
    const labelStep = buckets.length > 16 ? 3 : buckets.length > 10 ? 2 : 1;

    buckets.forEach((b, idx) => {
      const bx = plotX + idx * slotW + (slotW - barW) / 2;
      const ratio = b.revenueTTC / maxRev;
      const bh = b.revenueTTC > 0 ? Math.max(1.2, ratio * plotH) : 0.4;
      const by = plotY + plotH - bh;
      const isPeak = report.peakBucket?.key === b.key && b.revenueTTC > 0;

      if (b.revenueTTC <= 0) {
        doc.setFillColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
      } else if (isPeak) {
        doc.setFillColor(PALETTE.emerald600[0], PALETTE.emerald600[1], PALETTE.emerald600[2]);
      } else {
        doc.setFillColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
      }
      doc.roundedRect(bx, by, barW, bh, 0.7, 0.7, 'F');

      if (idx % labelStep === 0 || idx === buckets.length - 1) {
        doc.setFont('helvetica', isPeak ? 'bold' : 'normal');
        doc.setFontSize(5.7);
        doc.setTextColor(
          isPeak ? PALETTE.emerald700[0] : PALETTE.slate500[0],
          isPeak ? PALETTE.emerald700[1] : PALETTE.slate500[1],
          isPeak ? PALETTE.emerald700[2] : PALETTE.slate500[2]
        );
        doc.text(pdfSafeText(b.label), bx + barW / 2, plotY + plotH + 4.3, { align: 'center' });
      }
    });
  }

  // Right card: Payment Mix Stacked Bar + Legend
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.roundedRect(mixBoxX, cursorY, mixBoxW, vizH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text('Mix Encaissements', mixBoxX + 4, cursorY + 5.5);

  const mixItems: Array<{ label: string; amount: number; color: RGB }> = [
    { label: 'Espèces', amount: report.payments.cash, color: PALETTE.emerald600 },
    { label: 'Carte CB', amount: report.payments.card, color: PALETTE.indigo600 },
    {
      label: 'D17 / Chèque',
      amount: report.payments.mobile + report.payments.check,
      color: PALETTE.sky600,
    },
    { label: 'Crédit', amount: report.payments.credit, color: PALETTE.amber600 },
    { label: 'Avoirs / Autres', amount: report.payments.other, color: PALETTE.slate500 },
  ];
  const mixTotal = mixItems.reduce((s, m) => s + Math.max(0, m.amount), 0);

  const barX = mixBoxX + 4;
  const barY = cursorY + 9.5;
  const fullBarW = mixBoxW - 8;
  const barHeight = 4.2;

  doc.setFillColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
  doc.roundedRect(barX, barY, fullBarW, barHeight, 1.2, 1.2, 'F');

  if (mixTotal > 0) {
    let segX = barX;
    mixItems.forEach((m) => {
      if (m.amount <= 0) return;
      const segW = Math.max(1, (m.amount / mixTotal) * fullBarW);
      doc.setFillColor(m.color[0], m.color[1], m.color[2]);
      doc.rect(segX, barY, Math.min(segW, barX + fullBarW - segX), barHeight, 'F');
      segX += segW;
    });
  }

  mixItems.forEach((m, idx) => {
    const ly = cursorY + 18 + idx * 4.5;
    const pct = mixTotal > 0 ? (m.amount / mixTotal) * 100 : 0;
    doc.setFillColor(m.color[0], m.color[1], m.color[2]);
    doc.roundedRect(barX, ly - 2.3, 2.5, 2.5, 0.5, 0.5, 'F');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
    doc.text(m.label, barX + 4, ly);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
    doc.text(`${m.amount.toFixed(3)} (${pct.toFixed(0)}%)`, mixBoxX + mixBoxW - 4, ly, {
      align: 'right',
    });
  });

  cursorY += vizH + 6;

  // =========================================================================
  // SECTION 1: TRÉSORERIE & VENTILATION TVA + SANTÉ MAGASIN
  // =========================================================================
  drawSectionTitle('1', 'Contrôle Trésorerie, Ventilation Fiscale TVA & Santé Magasin');
  ensureSpace(48, 'Trésorerie & Ventilation Fiscale');

  const halfW = (contentWidth - 4) / 2;
  const blockY = cursorY;
  const blockH = 45;

  // Left card: Cash flow & Treasury
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.roundedRect(marginX, blockY, halfW, blockH, 2, 2, 'FD');

  doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
  doc.roundedRect(marginX, blockY, halfW, 7.5, 2, 2, 'F');
  doc.rect(marginX, blockY + 4.5, halfW, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text('Mouvements de Caisse & Flux Tiroir', marginX + 3.5, blockY + 5);

  const cashRows: Array<[string, string, boolean?]> = [
    ['Ventes réglées en Espèces', `${report.payments.cash.toFixed(3)} TND`],
    ['Entrées manuelles de caisse', `+${report.cashInTotal.toFixed(3)} TND`],
    ['Sorties / Dépenses caisse', `-${report.cashOutTotal.toFixed(3)} TND`],
    ['Règlements Crédits Clients reçus', `${report.creditSettledInPeriod.toFixed(3)} TND`],
    ['Flux Net Espèces Tiroir', `${report.netDrawerCashFlow.toFixed(3)} TND`, true],
  ];

  cashRows.forEach(([lbl, val, isTotal], idx) => {
    const ry = blockY + 12.8 + idx * 6.3;
    if (isTotal) {
      doc.setFillColor(PALETTE.emerald50[0], PALETTE.emerald50[1], PALETTE.emerald50[2]);
      doc.roundedRect(marginX + 2, ry - 4, halfW - 4, 6.2, 1, 1, 'F');
    } else if (idx > 0) {
      doc.setDrawColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
      doc.line(marginX + 3.5, ry - 4.2, marginX + halfW - 3.5, ry - 4.2);
    }
    doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(
      isTotal ? PALETTE.emerald700[0] : PALETTE.slate700[0],
      isTotal ? PALETTE.emerald700[1] : PALETTE.slate700[1],
      isTotal ? PALETTE.emerald700[2] : PALETTE.slate700[2]
    );
    doc.text(pdfSafeText(lbl), marginX + 3.5, ry);
    doc.setTextColor(
      isTotal ? PALETTE.emerald700[0] : PALETTE.slate900[0],
      isTotal ? PALETTE.emerald700[1] : PALETTE.slate900[1],
      isTotal ? PALETTE.emerald700[2] : PALETTE.slate900[2]
    );
    doc.text(val, marginX + halfW - 3.5, ry, { align: 'right' });
  });

  // Right card: TVA Breakdown + Store Snapshot
  const rightCardX = marginX + halfW + 4;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.roundedRect(rightCardX, blockY, halfW, blockH, 2, 2, 'FD');

  doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
  doc.roundedRect(rightCardX, blockY, halfW, 7.5, 2, 2, 'F');
  doc.rect(rightCardX, blockY + 4.5, halfW, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text('Ventilation Fiscale TVA & Santé Magasin', rightCardX + 3.5, blockY + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
  doc.text('Taux', rightCardX + 3.5, blockY + 12);
  doc.text('Base HT', rightCardX + 39, blockY + 12, { align: 'right' });
  doc.text('TVA', rightCardX + 61, blockY + 12, { align: 'right' });
  doc.text('Total TTC', rightCardX + halfW - 3.5, blockY + 12, { align: 'right' });

  report.vatByRate.slice(0, 3).forEach((v, idx) => {
    const vy = blockY + 16.5 + idx * 4.7;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
    doc.text(`TVA ${v.rate}%`, rightCardX + 3.5, vy);
    doc.text(v.ht.toFixed(3), rightCardX + 39, vy, { align: 'right' });
    doc.text(v.vat.toFixed(3), rightCardX + 61, vy, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(v.ttc.toFixed(3), rightCardX + halfW - 3.5, vy, { align: 'right' });
  });

  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.line(rightCardX + 3.5, blockY + 29, rightCardX + halfW - 3.5, blockY + 29);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(PALETTE.slate600[0], PALETTE.slate600[1], PALETTE.slate600[2]);
  doc.text(
    pdfSafeText(`Valorisation Stock (CMP) : ${report.stockValuationCostHT.toFixed(3)} TND HT`),
    rightCardX + 3.5,
    blockY + 33.8
  );
  doc.text(
    pdfSafeText(
      `Crédits Clients dus : ${report.totalCustomerCreditDue.toFixed(3)} TND (${report.customersWithCreditCount} comptes)`
    ),
    rightCardX + 3.5,
    blockY + 38.2
  );
  doc.text(
    pdfSafeText(
      `Dettes Fournisseurs : ${report.totalSupplierDebtDue.toFixed(3)} TND  |  Alertes stock : ${report.lowStockProducts.length}`
    ),
    rightCardX + 3.5,
    blockY + 42.6
  );

  cursorY = blockY + blockH + 7;

  // =========================================================================
  // SECTION 2: PERFORMANCE PAR CAISSIER & CAISSE
  // =========================================================================
  let sectionIdx = 2;
  if (report.cashierPerformance.length > 0) {
    drawSectionTitle(
      String(sectionIdx++),
      `Performance par Caissier & Caisse (${report.cashierPerformance.length})`
    );

    const drawCashierHeader = () => {
      doc.setFillColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
      doc.rect(marginX, cursorY, contentWidth, 6.8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(255, 255, 255);
      doc.text('Caisse', marginX + 2.5, cursorY + 4.6);
      doc.text('Caissier', marginX + 18, cursorY + 4.6);
      doc.text('Validés', marginX + 74, cursorY + 4.6, { align: 'right' });
      doc.text('Annulés', marginX + 90, cursorY + 4.6, { align: 'right' });
      doc.text('Espèces', marginX + 115, cursorY + 4.6, { align: 'right' });
      doc.text('Carte CB', marginX + 139, cursorY + 4.6, { align: 'right' });
      doc.text('Crédit', marginX + 160, cursorY + 4.6, { align: 'right' });
      doc.text('Total TTC', marginX + contentWidth - 2.5, cursorY + 4.6, { align: 'right' });
      cursorY += 6.8;
    };

    ensureSpace(16, 'Suite - Performance par Caissier');
    drawCashierHeader();

    report.cashierPerformance.forEach((cp, idx) => {
      if (cursorY + 6.5 > footerLimitY) {
        doc.addPage();
        cursorY = 9.5;
        drawContinuationHeader('Suite - Performance par Caissier');
        drawCashierHeader();
      }
      if (idx % 2 === 1) {
        doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
        doc.rect(marginX, cursorY, contentWidth, 6.3, 'F');
      }
      doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
      doc.line(marginX, cursorY + 6.3, marginX + contentWidth, cursorY + 6.3);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(PALETTE.emerald700[0], PALETTE.emerald700[1], PALETTE.emerald700[2]);
      doc.text(`C0${cp.posNumber}`, marginX + 2.5, cursorY + 4.3);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
      doc.text(pdfSafeText(cp.cashierName).slice(0, 28), marginX + 18, cursorY + 4.3);
      doc.text(String(cp.ticketCount), marginX + 74, cursorY + 4.3, { align: 'right' });
      doc.setTextColor(
        cp.cancelledCount > 0 ? PALETTE.rose600[0] : PALETTE.slate500[0],
        cp.cancelledCount > 0 ? PALETTE.rose600[1] : PALETTE.slate500[1],
        cp.cancelledCount > 0 ? PALETTE.rose600[2] : PALETTE.slate500[2]
      );
      doc.text(String(cp.cancelledCount), marginX + 90, cursorY + 4.3, { align: 'right' });

      doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
      doc.text(cp.cashTTC.toFixed(3), marginX + 115, cursorY + 4.3, { align: 'right' });
      doc.text(cp.cardTTC.toFixed(3), marginX + 139, cursorY + 4.3, { align: 'right' });
      doc.text(cp.creditTTC.toFixed(3), marginX + 160, cursorY + 4.3, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
      doc.text(`${cp.revenueTTC.toFixed(3)}`, marginX + contentWidth - 2.5, cursorY + 4.3, {
        align: 'right',
      });
      cursorY += 6.3;
    });
    cursorY += 6;
  }

  // =========================================================================
  // SECTION 3: RÉPARTITION PAR RAYON QUINCAILLERIE (AVEC BARRES VISUELLES)
  // =========================================================================
  if (report.categoryPerformance.length > 0) {
    drawSectionTitle(
      String(sectionIdx++),
      `Chiffre d’Affaires par Rayon (${report.categoryPerformance.length})`
    );
    ensureSpace(14, 'Suite - Répartition par Rayon');

    report.categoryPerformance.slice(0, 10).forEach((cat, idx) => {
      if (cursorY + 6.8 > footerLimitY) {
        doc.addPage();
        cursorY = 9.5;
        drawContinuationHeader('Suite - Répartition par Rayon');
      }
      if (idx % 2 === 1) {
        doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
        doc.rect(marginX, cursorY, contentWidth, 6.6, 'F');
      }
      doc.setDrawColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
      doc.line(marginX, cursorY + 6.6, marginX + contentWidth, cursorY + 6.6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
      doc.text(pdfSafeText(cat.categoryName).slice(0, 32), marginX + 2.5, cursorY + 4.5);

      // Visual Share Bar
      const barTrackX = marginX + 64;
      const barTrackW = 54;
      doc.setFillColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
      doc.roundedRect(barTrackX, cursorY + 2.3, barTrackW, 2.2, 0.8, 0.8, 'F');
      const fillW = Math.max(1.2, (Math.min(100, cat.sharePercent) / 100) * barTrackW);
      doc.setFillColor(PALETTE.emerald600[0], PALETTE.emerald600[1], PALETTE.emerald600[2]);
      doc.roundedRect(barTrackX, cursorY + 2.3, fillW, 2.2, 0.8, 0.8, 'F');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(PALETTE.slate600[0], PALETTE.slate600[1], PALETTE.slate600[2]);
      doc.text(`${cat.itemsSold} art.`, marginX + 135, cursorY + 4.5, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
      doc.text(`${cat.revenueTTC.toFixed(3)} TND`, marginX + 166, cursorY + 4.5, { align: 'right' });

      doc.setTextColor(PALETTE.emerald700[0], PALETTE.emerald700[1], PALETTE.emerald700[2]);
      doc.text(`${cat.sharePercent.toFixed(1)}%`, marginX + contentWidth - 2.5, cursorY + 4.5, {
        align: 'right',
      });
      cursorY += 6.6;
    });
    cursorY += 6;
  }

  // =========================================================================
  // SECTION 4: MEILLEURES VENTES & ANALYSE DE MARGE PAR ARTICLE
  // =========================================================================
  drawSectionTitle(
    String(sectionIdx++),
    `Meilleures Ventes & Marge par Article (${report.topProducts.length})`
  );
  if (report.topProducts.length === 0) {
    ensureSpace(12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text('Aucune vente validée sur cette période.', marginX, cursorY + 4);
    cursorY += 10;
  } else {
    const drawProdHeader = () => {
      doc.setFillColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
      doc.rect(marginX, cursorY, contentWidth, 6.8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(255, 255, 255);
      doc.text('Article / Réf.', marginX + 2.5, cursorY + 4.6);
      doc.text('Qté', marginX + 94, cursorY + 4.6, { align: 'right' });
      doc.text('CA TTC', marginX + 121, cursorY + 4.6, { align: 'right' });
      doc.text('Coût CMP', marginX + 143, cursorY + 4.6, { align: 'right' });
      doc.text('Marge HT', marginX + 163, cursorY + 4.6, { align: 'right' });
      doc.text('Marge %', marginX + contentWidth - 13, cursorY + 4.6, { align: 'right' });
      doc.text('Stock', marginX + contentWidth - 2.5, cursorY + 4.6, { align: 'right' });
      cursorY += 6.8;
    };

    ensureSpace(16, 'Suite - Meilleures Ventes Articles');
    drawProdHeader();

    report.topProducts.slice(0, 12).forEach((p, idx) => {
      if (cursorY + 6.5 > footerLimitY) {
        doc.addPage();
        cursorY = 9.5;
        drawContinuationHeader('Suite - Meilleures Ventes Articles');
        drawProdHeader();
      }
      if (idx % 2 === 1) {
        doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
        doc.rect(marginX, cursorY, contentWidth, 6.4, 'F');
      }
      doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
      doc.line(marginX, cursorY + 6.4, marginX + contentWidth, cursorY + 6.4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
      const label = pdfSafeText(`${p.productName}${p.barcode ? ` (${p.barcode})` : ''}`).slice(0, 44);
      doc.text(label, marginX + 2.5, cursorY + 4.3);
      doc.text(`${p.quantitySold} ${p.unit}`, marginX + 94, cursorY + 4.3, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(p.revenueTTC.toFixed(3), marginX + 121, cursorY + 4.3, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(PALETTE.slate600[0], PALETTE.slate600[1], PALETTE.slate600[2]);
      doc.text(p.estimatedCostHT.toFixed(3), marginX + 143, cursorY + 4.3, { align: 'right' });
      doc.setTextColor(
        p.marginHT >= 0 ? PALETTE.emerald700[0] : PALETTE.rose600[0],
        p.marginHT >= 0 ? PALETTE.emerald700[1] : PALETTE.rose600[1],
        p.marginHT >= 0 ? PALETTE.emerald700[2] : PALETTE.rose600[2]
      );
      doc.setFont('helvetica', 'bold');
      doc.text(p.marginHT.toFixed(3), marginX + 163, cursorY + 4.3, { align: 'right' });
      doc.text(`${p.marginPercent.toFixed(1)}%`, marginX + contentWidth - 13, cursorY + 4.3, {
        align: 'right',
      });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
      doc.text(p.currentStock !== null ? String(p.currentStock) : '—', marginX + contentWidth - 2.5, cursorY + 4.3, {
        align: 'right',
      });
      cursorY += 6.4;
    });
    cursorY += 6;
  }

  // =========================================================================
  // SECTION 5: ALERTES STOCK & RUPTURES
  // =========================================================================
  if (report.lowStockProducts.length > 0) {
    drawSectionTitle(
      String(sectionIdx++),
      `Alertes Stock & Ruptures Actuelles (${report.lowStockProducts.length})`
    );
    ensureSpace(14, 'Suite - Alertes Stock');

    report.lowStockProducts.slice(0, 12).forEach((p, idx) => {
      if (cursorY + 6.4 > footerLimitY) {
        doc.addPage();
        cursorY = 9.5;
        drawContinuationHeader('Suite - Alertes Stock');
      }
      const isOut = p.stockQuantity <= 0;
      if (idx % 2 === 1) {
        doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
        doc.rect(marginX, cursorY, contentWidth, 6.2, 'F');
      }
      doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
      doc.line(marginX, cursorY + 6.2, marginX + contentWidth, cursorY + 6.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
      doc.text(pdfSafeText(`${p.name} (${p.barcode})`).slice(0, 58), marginX + 2.5, cursorY + 4.2);

      drawPillBadge(
        doc,
        isOut ? 'RUPTURE' : 'SEUIL BAS',
        marginX + 118,
        cursorY + 0.9,
        isOut ? PALETTE.rose50 : PALETTE.amber50,
        isOut ? PALETTE.rose600 : PALETTE.amber600
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(
        isOut ? PALETTE.rose600[0] : PALETTE.amber600[0],
        isOut ? PALETTE.rose600[1] : PALETTE.amber600[1],
        isOut ? PALETTE.rose600[2] : PALETTE.amber600[2]
      );
      doc.text(
        pdfSafeText(`${p.stockQuantity} ${p.unit} (Seuil: ${p.minStockAlert})`),
        marginX + contentWidth - 2.5,
        cursorY + 4.2,
        { align: 'right' }
      );
      cursorY += 6.2;
    });
    cursorY += 6;
  }

  // =========================================================================
  // SECTION 6: JOURNAL DÉTAILLÉ DES VENTES (DATE + HEURE:MIN + CAISSIER + ARTICLES)
  // =========================================================================
  if (includeTicketJournal && report.filteredTransactions.length > 0) {
    const maxTicketsInPdf = 150;
    const shownTxs = report.filteredTransactions.slice(0, maxTicketsInPdf);

    drawSectionTitle(
      String(sectionIdx++),
      `Journal Détaillé des Ventes (${report.filteredTransactions.length} ticket(s))`,
      report.filteredTransactions.length > maxTicketsInPdf
        ? `Affichage des ${maxTicketsInPdf} premiers tickets (export CSV pour l’intégralité)`
        : 'Date, Heure:Min, Caissier & Détail Articles'
    );

    const drawTxHeader = () => {
      doc.setFillColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
      doc.rect(marginX, cursorY, contentWidth, 6.8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(255, 255, 255);
      doc.text('N° Ticket / Client', marginX + 2.5, cursorY + 4.6);
      doc.text('Date', marginX + 46, cursorY + 4.6);
      doc.text('Heure:Min', marginX + 66, cursorY + 4.6);
      doc.text('Caisse / Caissier', marginX + 85, cursorY + 4.6);
      doc.text('Règlement', marginX + 123, cursorY + 4.6);
      doc.text('Statut', marginX + 153, cursorY + 4.6);
      doc.text('Total TTC', marginX + contentWidth - 2.5, cursorY + 4.6, { align: 'right' });
      cursorY += 6.8;
    };

    ensureSpace(18, 'Suite - Journal Détaillé des Ventes');
    drawTxHeader();

    shownTxs.forEach((tx, idx) => {
      const itemsText = tx.items
        .map(
          (it) =>
            `${it.productName} x${it.quantity} ${it.unit || 'pce'} (${(
              it.appliedPriceTTC * it.quantity
            ).toFixed(3)} TND)`
        )
        .join('  ·  ');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      const wrappedItems = itemsText
        ? (doc.splitTextToSize(pdfSafeText(`Articles : ${itemsText}`), contentWidth - 6) as string[]).slice(0, 3)
        : [];
      const rowHeight = 6.2 + (wrappedItems.length > 0 ? wrappedItems.length * 3.1 + 1.4 : 0);

      if (cursorY + rowHeight > footerLimitY) {
        doc.addPage();
        cursorY = 9.5;
        drawContinuationHeader('Suite - Journal Détaillé des Ventes');
        drawTxHeader();
      }

      if (idx % 2 === 1) {
        doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
        doc.rect(marginX, cursorY, contentWidth, rowHeight, 'F');
      }
      doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
      doc.line(marginX, cursorY + rowHeight, marginX + contentWidth, cursorY + rowHeight);

      const stamp = formatDateTimeWithMin(tx.timestamp);
      const paySummary = formatPaymentSummaryFr(tx);
      const customerText = tx.customerName ? ` (${tx.customerName})` : '';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
      doc.text(pdfSafeText(`${tx.id}${customerText}`).slice(0, 27), marginX + 2.5, cursorY + 4.3);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
      doc.text(stamp.dateStr, marginX + 46, cursorY + 4.3);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(PALETTE.emerald700[0], PALETTE.emerald700[1], PALETTE.emerald700[2]);
      doc.text(stamp.timeStr, marginX + 66, cursorY + 4.3);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
      doc.text(
        pdfSafeText(`C0${tx.posNumber || 1} · ${tx.cashierName}`).slice(0, 23),
        marginX + 85,
        cursorY + 4.3
      );

      doc.setTextColor(PALETTE.slate600[0], PALETTE.slate600[1], PALETTE.slate600[2]);
      doc.text(pdfSafeText(paySummary).slice(0, 19), marginX + 123, cursorY + 4.3);

      const isCompleted = tx.status === 'completed';
      drawPillBadge(
        doc,
        isCompleted ? 'VALIDÉ' : tx.status === 'refunded' ? 'AVOIR' : 'ANNULÉ',
        marginX + 151.5,
        cursorY + 1.1,
        isCompleted ? PALETTE.emerald50 : PALETTE.rose50,
        isCompleted ? PALETTE.emerald700 : PALETTE.rose600,
        5.8
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
      doc.text(`${tx.totalTTC.toFixed(3)}`, marginX + contentWidth - 2.5, cursorY + 4.3, {
        align: 'right',
      });

      if (wrappedItems.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.3);
        doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
        doc.text(wrappedItems, marginX + 3.5, cursorY + 7.9);
      }

      cursorY += rowHeight;
    });

    // Totals summary bar for Journal
    ensureSpace(12, 'Total Journal des Ventes');
    doc.setFillColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
    doc.roundedRect(marginX, cursorY + 1.5, contentWidth, 8, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(255, 255, 255);
    doc.text(
      pdfSafeText(
        `TOTAL JOURNAL FILTRÉ : ${report.filteredSummary.ticketCount} ticket(s) · ${report.filteredSummary.itemsCount} art.`
      ),
      marginX + 3.5,
      cursorY + 6.5
    );
    doc.setTextColor(110, 231, 183);
    doc.text(
      `HT : ${report.filteredSummary.subtotalHT.toFixed(3)}  |  TVA : ${report.filteredSummary.totalVAT.toFixed(
        3
      )}  |  TTC : ${report.filteredSummary.totalTTC.toFixed(3)} TND`,
      marginX + contentWidth - 3.5,
      cursorY + 6.5,
      { align: 'right' }
    );
    cursorY += 12;
  }

  // =========================================================================
  // EXECUTIVE SIGNATURE & VISA BLOCK
  // =========================================================================
  ensureSpace(24, 'Validation & Signatures');
  cursorY += 3;
  const sigW = (contentWidth - 6) / 2;
  const sigBoxes = [
    { title: 'VISA DIRECTION / GÉRANT', sub: 'Nom, Date & Cachet Magasin :' },
    { title: 'VISA CONTRÔLE CAISSE / COMPTABILITÉ', sub: 'Vérification & Archivage :' },
  ];
  sigBoxes.forEach((sb, i) => {
    const sx = marginX + i * (sigW + 6);
    doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.roundedRect(sx, cursorY, sigW, 18, 1.8, 1.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
    doc.text(pdfSafeText(sb.title), sx + 3.5, cursorY + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
    doc.text(pdfSafeText(sb.sub), sx + 3.5, cursorY + 9);
  });

  // =========================================================================
  // RUNNING FOOTER ACROSS ALL PAGES
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.line(marginX, pageHeight - 11.5, marginX + contentWidth, pageHeight - 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(
      pdfSafeText(`${storeName}  ·  Rapport de Contrôle & Audit des Ventes  ·  ${nowStamp.dateTimeDisplay}`),
      marginX,
      pageHeight - 6.8
    );

    // Page pill on bottom right
    doc.setFillColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
    doc.roundedRect(pageWidth - marginX - 20, pageHeight - 9.8, 20, 4.8, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
    doc.text(`Page ${p} / ${totalPages}`, pageWidth - marginX - 10, pageHeight - 6.6, {
      align: 'center',
    });
  }

  const slug = sanitizeFilenamePart(storeConfig.name || 'magasin') || 'magasin';
  const datePart = filter.startDate || new Date().toISOString().split('T')[0];
  const filename = `rapport_controle_${slug}_${datePart}.pdf`;
  return { doc, filename };
}

export function downloadPeriodReportPdf(params: PeriodReportPdfParams): string {
  const { doc, filename } = buildPeriodReportPdfDoc(params);
  doc.save(filename);
  return filename;
}

export function buildZReportPdfDoc(params: {
  zReport: ZReport;
  storeConfig: StoreConfig;
  generatedBy?: string;
}): { doc: jsPDF; filename: string } {
  const { zReport, storeConfig, generatedBy = 'Administrateur' } = params;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const stamp = formatDateTimeWithMin(zReport.timestamp);
  const storeName = storeConfig.name || 'Magasin POS';
  const monogram = getStoreMonogram(storeName);
  let cursorY = 10;

  // Top emerald trim
  doc.setFillColor(PALETTE.emerald600[0], PALETTE.emerald600[1], PALETTE.emerald600[2]);
  doc.rect(0, 0, pageWidth, 2.5, 'F');

  // Obsidian Header Banner
  doc.setFillColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
  doc.roundedRect(marginX, cursorY, contentWidth, 28, 2.5, 2.5, 'F');
  doc.setFillColor(PALETTE.emerald500[0], PALETTE.emerald500[1], PALETTE.emerald500[2]);
  doc.roundedRect(marginX, cursorY, 2.8, 28, 1.5, 1.5, 'F');

  doc.setFillColor(PALETTE.emerald600[0], PALETTE.emerald600[1], PALETTE.emerald600[2]);
  doc.roundedRect(marginX + 6.5, cursorY + 5, 11.5, 11.5, 2.2, 2.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(monogram, marginX + 12.25, cursorY + 12.2, { align: 'center' });

  doc.setFontSize(13);
  doc.text(pdfSafeText(storeName), marginX + 21, cursorY + 9.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(203, 213, 225);
  doc.text(
    pdfSafeText(`MF : ${storeConfig.siret || 'N/A'}  |  ${storeConfig.address || ''}, ${storeConfig.city || ''}`),
    marginX + 21,
    cursorY + 15
  );
  doc.setTextColor(110, 231, 183);
  doc.setFont('helvetica', 'bold');
  doc.text(
    pdfSafeText(`Caisse C0${zReport.posNumber || 1} · Caissier : ${zReport.cashierName} · Clôture le ${stamp.dateTimeDisplay}`),
    marginX + 6.5,
    cursorY + 24
  );

  // Right Z badge
  const metaW = 58;
  const metaX = marginX + contentWidth - metaW - 3.5;
  doc.setFillColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
  doc.roundedRect(metaX, cursorY + 3.5, metaW, 20.5, 1.8, 1.8, 'F');
  doc.setTextColor(16, 185, 129);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.text('CLÔTURE FISCALE OFFICIELLE', metaX + metaW - 3, cursorY + 8, { align: 'right' });
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10.5);
  doc.text(pdfSafeText(`RAPPORT Z`), metaX + metaW - 3, cursorY + 13.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(203, 213, 225);
  doc.text(pdfSafeText(zReport.id), metaX + metaW - 3, cursorY + 19.5, { align: 'right' });

  cursorY += 33;

  // 4 Z-KPI Cards
  const kpiGap = 3.2;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const isVariance = Math.abs(zReport.discrepancy) > 0.0005;
  const zKpis: Array<{ label: string; val: string; sub: string; accent: RGB; color: RGB }> = [
    {
      label: 'CA TOTAL TTC',
      val: `${zReport.totalRevenueTTC.toFixed(3)} TND`,
      sub: `${zReport.transactionCount} ticket(s) validé(s)`,
      accent: PALETTE.emerald600,
      color: PALETTE.emerald700,
    },
    {
      label: 'CA HT & TVA',
      val: `${zReport.totalRevenueHT.toFixed(3)} TND`,
      sub: `TVA : ${zReport.totalVAT.toFixed(3)} TND`,
      accent: PALETTE.obsidian,
      color: PALETTE.slate900,
    },
    {
      label: 'ESPÈCES COMPTÉES',
      val: `${zReport.closingCashCounted.toFixed(3)} TND`,
      sub: `Attendu : ${zReport.expectedCash.toFixed(3)} TND`,
      accent: PALETTE.indigo600,
      color: PALETTE.slate900,
    },
    {
      label: 'ÉCART DE CAISSE',
      val: `${zReport.discrepancy >= 0 ? '+' : ''}${zReport.discrepancy.toFixed(3)} TND`,
      sub: isVariance ? 'Écart détecté' : 'Caisse équilibrée',
      accent: isVariance ? PALETTE.rose600 : PALETTE.emerald500,
      color: isVariance ? PALETTE.rose600 : PALETTE.emerald700,
    },
  ];

  zKpis.forEach((k, i) => {
    const x = marginX + i * (kpiW + kpiGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.roundedRect(x, cursorY, kpiW, 21, 2, 2, 'FD');
    doc.setFillColor(k.accent[0], k.accent[1], k.accent[2]);
    doc.roundedRect(x, cursorY, kpiW, 1.8, 1.5, 1.5, 'F');
    doc.rect(x, cursorY + 1, kpiW, 0.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(k.label, x + 3, cursorY + 6.2);

    doc.setFontSize(10);
    doc.setTextColor(k.color[0], k.color[1], k.color[2]);
    doc.text(k.val, x + 3, cursorY + 12.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(pdfSafeText(k.sub), x + 3, cursorY + 18.2);
  });

  cursorY += 27;

  // Detailed Z Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text('1. Contrôle Tiroir-Caisse & Synthèse Fiscale', marginX, cursorY);
  cursorY += 3.5;

  const rows: Array<[string, string, boolean?]> = [
    ['Session Shift ID', zReport.shiftId],
    ['Caisse & Caissier', `C0${zReport.posNumber || 1} · ${zReport.cashierName}`],
    ['Fond de caisse initial', `${zReport.openingFloat.toFixed(3)} TND`],
    ['Entrées / Sorties tiroir', `+${(zReport.cashInTotal || 0).toFixed(3)} / -${(zReport.cashOutTotal || 0).toFixed(3)} TND`],
    ['Espèces théoriques attendues', `${zReport.expectedCash.toFixed(3)} TND`],
    ['Espèces physiques comptées', `${zReport.closingCashCounted.toFixed(3)} TND`, true],
    ['Écart de caisse constaté', `${zReport.discrepancy.toFixed(3)} TND`, true],
    ['Nombre de tickets validés / Retours', `${zReport.transactionCount} ticket(s) / ${zReport.returnsCount} retour(s)`],
    ['Chiffre d’Affaires HT', `${zReport.totalRevenueHT.toFixed(3)} TND`],
    ['Total TVA Collectée', `${zReport.totalVAT.toFixed(3)} TND`],
    ['Timbre Fiscal', `${(zReport.totalStampDuty || 0).toFixed(3)} TND`],
    ['Chiffre d’Affaires Total TTC', `${zReport.totalRevenueTTC.toFixed(3)} TND`, true],
  ];

  rows.forEach(([label, val, isBold], idx) => {
    if (isBold) {
      doc.setFillColor(PALETTE.emerald50[0], PALETTE.emerald50[1], PALETTE.emerald50[2]);
      doc.rect(marginX, cursorY, contentWidth, 7.6, 'F');
    } else if (idx % 2 === 0) {
      doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
      doc.rect(marginX, cursorY, contentWidth, 7.6, 'F');
    }
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.line(marginX, cursorY + 7.6, marginX + contentWidth, cursorY + 7.6);
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(
      isBold ? PALETTE.emerald700[0] : PALETTE.slate600[0],
      isBold ? PALETTE.emerald700[1] : PALETTE.slate600[1],
      isBold ? PALETTE.emerald700[2] : PALETTE.slate600[2]
    );
    doc.text(pdfSafeText(label), marginX + 3, cursorY + 5.2);
    doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
    doc.text(pdfSafeText(val), marginX + contentWidth - 3, cursorY + 5.2, { align: 'right' });
    cursorY += 7.6;
  });

  cursorY += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text('2. Ventilation Encaissements', marginX, cursorY);
  cursorY += 4;

  const payLines: Array<[string, number, RGB]> = [
    ['Espèces', zReport.paymentBreakdown.cash, PALETTE.emerald600],
    ['Carte Bancaire TPE', zReport.paymentBreakdown.card, PALETTE.indigo600],
    ['Chèques', zReport.paymentBreakdown.check, PALETTE.sky600],
    ['Autres (D17 / Avoirs / Crédit)', zReport.paymentBreakdown.other || 0, PALETTE.amber600],
  ];

  const payCardH = payLines.length * 6.5 + 4;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.roundedRect(marginX, cursorY, contentWidth, payCardH, 2, 2, 'FD');

  payLines.forEach(([l, amt, c], idx) => {
    const py = cursorY + 5.5 + idx * 6.2;
    doc.setFillColor(c[0], c[1], c[2]);
    doc.roundedRect(marginX + 3.5, py - 2.3, 2.6, 2.6, 0.5, 0.5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
    doc.text(l, marginX + 8.5, py);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
    doc.text(`${amt.toFixed(3)} TND`, marginX + contentWidth - 4, py, { align: 'right' });
  });

  cursorY += payCardH + 8;

  // Cryptographic Seal Box
  doc.setFillColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
  doc.roundedRect(marginX, cursorY, contentWidth, 16, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(110, 231, 183);
  doc.text('SCELLEMENT CRYPTOGRAPHIQUE CHAÎNÉ (SHA-256) :', marginX + 4, cursorY + 5.5);
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(255, 255, 255);
  doc.text(zReport.nf525Hash, marginX + 4, cursorY + 11.5);

  cursorY += 23;
  const sigW = (contentWidth - 6) / 2;
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
  doc.roundedRect(marginX, cursorY, sigW, 18, 1.8, 1.8, 'FD');
  doc.roundedRect(marginX + sigW + 6, cursorY, sigW, 18, 1.8, 1.8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(PALETTE.slate600[0], PALETTE.slate600[1], PALETTE.slate600[2]);
  doc.text(`Édité par ${generatedBy} — Visa Caissier :`, marginX + 3.5, cursorY + 5);
  doc.text('Visa Direction / Gérant :', marginX + sigW + 9.5, cursorY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
  doc.text(
    pdfSafeText(`${storeName} · Clôture Z ${zReport.id} · ${stamp.dateTimeDisplay}`),
    marginX,
    pageHeight - 7
  );
  doc.text('Page 1 / 1', pageWidth - marginX, pageHeight - 7, { align: 'right' });

  const filename = `${zReport.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  return { doc, filename };
}

export function downloadZReportPdf(params: {
  zReport: ZReport;
  storeConfig: StoreConfig;
  generatedBy?: string;
}): string {
  const { doc, filename } = buildZReportPdfDoc(params);
  doc.save(filename);
  return filename;
}

export function downloadTransactionsCsv(params: {
  transactions: Transaction[];
  storeConfig: StoreConfig;
  filter: TimeFilterState;
}): string {
  const { transactions, storeConfig, filter } = params;
  const headers = [
    'N_Ticket',
    'Date',
    'Heure_Min',
    'Caisse',
    'Caissier',
    'Client',
    'Statut',
    'Nb_Articles',
    'Detail_Articles',
    'Total_HT_TND',
    'Total_TVA_TND',
    'Timbre_TND',
    'Remise_TND',
    'Total_TTC_TND',
    'Mode_Paiement',
    'Signature_Fiscale',
  ];
  const escapeCsv = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = transactions.map((t) => {
    const dt = formatDateTimeWithMin(t.timestamp);
    const itemsSummary = t.items
      .map(
        (it) =>
          `${it.productName} x${it.quantity} ${it.unit || 'pce'} (${(it.appliedPriceTTC * it.quantity).toFixed(3)} TND)`
      )
      .join(' | ');
    return [
      t.id,
      dt.dateStr,
      dt.timeStr,
      `C0${t.posNumber || 1}`,
      t.cashierName,
      t.customerName || 'Client de passage',
      t.status,
      t.items.reduce((s, it) => s + Number(it.quantity || 0), 0),
      itemsSummary,
      t.subtotalHT.toFixed(3),
      t.totalVAT.toFixed(3),
      (t.stampDuty || 0).toFixed(3),
      (t.discountTotal || 0).toFixed(3),
      t.totalTTC.toFixed(3),
      t.payments.map((p) => `${p.method}:${p.amount.toFixed(3)}`).join(' + '),
      t.nf525Hash,
    ]
      .map(escapeCsv)
      .join(';');
  });

  const csvBody = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = sanitizeFilenamePart(storeConfig.name || 'magasin') || 'magasin';
  const datePart = filter.startDate || new Date().toISOString().split('T')[0];
  const filename = `journal_ventes_${slug}_${datePart}.csv`;
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}

export function downloadAuditLogsCsv(
  logs: AuditLogEntry[],
  storeConfig: StoreConfig
): string {
  const headers = [
    'ID',
    'Timestamp',
    'Correlation_ID',
    'Action',
    'Severity',
    'User_ID',
    'User_Name',
    'Role',
    'Authorized_By',
    'Session_ID',
    'Terminal_ID',
    'Entity',
    'Entity_ID',
    'Old_Value',
    'New_Value',
    'Entry_Hash',
    'Details',
  ];
  const escapeCsv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = logs.map((l) =>
    [
      l.id,
      l.timestamp,
      l.correlationId || '',
      l.action,
      l.severity,
      l.userId,
      l.userName,
      l.userRole,
      l.authorizedBy || '',
      l.sessionId || '',
      l.terminalId || '',
      l.entity || '',
      l.entityId || '',
      l.oldValue !== undefined && l.oldValue !== null ? JSON.stringify(l.oldValue) : '',
      l.newValue !== undefined && l.newValue !== null ? JSON.stringify(l.newValue) : '',
      l.entryHash || '',
      l.details,
    ]
      .map(escapeCsv)
      .join(';')
  );

  const csvBody = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = sanitizeFilenamePart(storeConfig.name || 'magasin') || 'magasin';
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `journal_audit_${slug}_${datePart}.csv`;
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}

export function downloadDailyGlobalReportCsv(
  report: DailyGlobalReport,
  storeConfig: StoreConfig
): string {
  const escapeCsv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const row = (...cols: unknown[]) => cols.map(escapeCsv).join(';');
  const lines: string[] = [];

  lines.push(row('SECTION', 'CLE', 'VALEUR_1', 'VALEUR_2', 'VALEUR_3', 'VALEUR_4', 'VALEUR_5'));
  lines.push(row('SYNTHESE_GLOBALE', 'Date', report.date, 'Genere_le', report.generatedAt, 'Mode', report.readOnlySnapshot ? 'SNAPSHOT_READ_ONLY' : 'STANDARD'));
  lines.push(row('SYNTHESE_GLOBALE', 'Ventes_Valides', report.totals.salesCount, 'CA_Brut_TTC', report.totals.grossRevenueTTC.toFixed(3), 'CA_Net_HT', report.totals.netRevenueHT.toFixed(3)));
  lines.push(row('SYNTHESE_GLOBALE', 'TVA_Totale', report.totals.totalVAT.toFixed(3), 'Timbre_Fiscal', report.totals.totalStampDuty.toFixed(3), 'Encaisse_Net_TTC', report.totals.netCollectedTTC.toFixed(3)));
  lines.push(row('SYNTHESE_GLOBALE', 'Annulations', report.totals.cancelledCount, report.totals.cancelledTotalTTC.toFixed(3), 'Retours', report.totals.returnsCount, report.totals.returnsTotalTTC.toFixed(3)));
  lines.push(row('SYNTHESE_GLOBALE', 'Sessions_Ouvertes', report.totals.openSessionsCount, 'Sessions_Cloturees', report.totals.closedSessionsCount, 'Ecart_Caisse_Total', report.totals.totalCashDiscrepancy.toFixed(3)));

  lines.push('');
  lines.push(row('SESSIONS_OUVERTES_EN_COURS', 'Session_ID', 'Terminal', 'Caissier', 'Ouverture', 'Fond_Initial', 'Attendu_Actuel', 'Ventes_TTC'));
  for (const s of report.openSessions) {
    lines.push(row('SESSION_OUVERTE', s.id, s.terminalId, s.userName, s.openedAt, s.openingFloat.toFixed(3), s.expectedCash.toFixed(3), s.salesTotalTTC.toFixed(3)));
  }

  lines.push('');
  lines.push(row('SESSIONS_CLOTUREES', 'Session_ID', 'Terminal', 'Caissier', 'Statut', 'Attendu', 'Compte', 'Ecart'));
  for (const s of report.closedSessions) {
    lines.push(row('SESSION_CLOTUREE', s.id, s.terminalId, s.userName, s.status, s.expectedCash.toFixed(3), s.countedCash !== null ? s.countedCash.toFixed(3) : '', s.difference !== null ? s.difference.toFixed(3) : ''));
  }

  lines.push('');
  lines.push(row('PAR_TERMINAL', 'Terminal', 'Nom', 'Sessions_Ouvertes', 'Sessions_Cloturees', 'Nb_Ventes', 'Total_HT', 'Total_TTC'));
  for (const t of report.byTerminal) {
    lines.push(row('TERMINAL', t.code, t.name, t.openSessionsCount, t.closedSessionsCount, t.salesCount, t.totalHT.toFixed(3), t.totalTTC.toFixed(3)));
  }

  lines.push('');
  lines.push(row('PAR_CAISSIER', 'Caissier_ID', 'Caissier', 'Sessions_Ouvertes', 'Sessions_Cloturees', 'Nb_Ventes', 'Total_TTC', 'Ecart_Cumule'));
  for (const c of report.byCashier) {
    lines.push(row('CAISSIER', c.cashierId, c.cashierName, c.openSessionsCount, c.closedSessionsCount, c.salesCount, c.totalTTC.toFixed(3), c.cashDifferenceTotal.toFixed(3)));
  }

  lines.push('');
  lines.push(row('MODES_PAIEMENT', 'Mode', 'Nb_Operations', 'Montant_TTC'));
  for (const p of report.byPaymentMethod) {
    lines.push(row('PAIEMENT', p.method, p.count, p.totalTTC.toFixed(3)));
  }

  lines.push('');
  lines.push(row('VENTILATION_TVA', 'Taux_Pct', 'Base_HT', 'Montant_TVA', 'Total_TTC'));
  for (const v of report.vatBreakdown) {
    lines.push(row('TVA', `${v.vatRate}%`, v.baseHT.toFixed(3), v.vatAmount.toFixed(3), v.totalTTC.toFixed(3)));
  }

  lines.push('');
  lines.push(row('PRODUITS_ALERTE_STOCK', 'ID', 'Produit', 'Code_Barres', 'Stock', 'Seuil_Alerte', 'Etat', 'Reappro_Suggere'));
  for (const a of report.productsInAlert) {
    lines.push(row('ALERTE_STOCK', a.id, a.name, a.barcode, a.stockQuantity, a.alertThreshold, a.state, a.suggestedRestock));
  }

  lines.push('');
  lines.push(row('TOP_PRODUITS', 'Produit_ID', 'Nom', 'Quantite_Vendue', 'CA_TTC'));
  for (const tp of report.topProducts) {
    lines.push(row('TOP_PRODUIT', tp.productId, tp.productName, tp.quantitySold, tp.revenueTTC.toFixed(3)));
  }

  lines.push('');
  lines.push(row('VENTES_PAR_HEURE', 'Heure', 'Nb_Ventes', 'Total_TTC'));
  for (const h of report.salesByHour) {
    lines.push(row('HEURE', h.hour, h.salesCount, h.totalTTC.toFixed(3)));
  }

  lines.push('');
  lines.push(row('VALORISATION_STOCK', 'Articles_Suivis', report.stockValuation.trackedProductsCount, 'Unites_Totales', report.stockValuation.totalUnits, 'Valeur_Achat_HT', report.stockValuation.totalCostHT.toFixed(3), 'Valeur_Vente_TTC', report.stockValuation.totalRetailTTC.toFixed(3)));

  const csvBody = '\uFEFF' + lines.join('\n');
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = sanitizeFilenamePart(storeConfig.name || 'magasin') || 'magasin';
  const filename = `rapport_global_journalier_${slug}_${report.date}.csv`;
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}

export function downloadDailyGlobalReportPdf(params: {
  report: DailyGlobalReport;
  storeConfig: StoreConfig;
  generatedBy?: string;
}): string {
  const { report, storeConfig, generatedBy = 'Administrateur' } = params;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 13;
  const contentWidth = pageWidth - marginX * 2;
  const footerLimitY = pageHeight - 16;
  const storeName = storeConfig.name || 'Arcada POS';
  const monogram = getStoreMonogram(storeName);
  let cursorY = 10;

  doc.setFillColor(PALETTE.emerald600[0], PALETTE.emerald600[1], PALETTE.emerald600[2]);
  doc.rect(0, 0, pageWidth, 2.5, 'F');

  const ensureSpace = (needed: number) => {
    if (cursorY + needed <= footerLimitY) return;
    doc.addPage();
    doc.setFillColor(PALETTE.emerald600[0], PALETTE.emerald600[1], PALETTE.emerald600[2]);
    doc.rect(0, 0, pageWidth, 2.5, 'F');
    cursorY = 12;
  };

  const drawSectionTitle = (title: string, badge?: string) => {
    ensureSpace(14);
    doc.setFillColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
    doc.roundedRect(marginX, cursorY, contentWidth, 7, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
    doc.text(pdfSafeText(title), marginX + 3, cursorY + 4.8);
    if (badge) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(PALETTE.slate600[0], PALETTE.slate600[1], PALETTE.slate600[2]);
      doc.text(pdfSafeText(badge), marginX + contentWidth - 3, cursorY + 4.8, { align: 'right' });
    }
    cursorY += 9.5;
  };

  // Header Banner
  const headerH = 26;
  doc.setFillColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
  doc.roundedRect(marginX, cursorY, contentWidth, headerH, 2.5, 2.5, 'F');

  doc.setFillColor(PALETTE.emerald600[0], PALETTE.emerald600[1], PALETTE.emerald600[2]);
  doc.roundedRect(marginX + 4, cursorY + 4.5, 13, 13, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(monogram, marginX + 10.5, cursorY + 12.5, { align: 'center' });

  doc.setFontSize(12);
  doc.text(
    pdfSafeText(`RAPPORT GLOBAL JOURNALIER — ${report.date}`),
    marginX + 21,
    cursorY + 9.5
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.text(
    pdfSafeText(`${storeName} · MF: ${storeConfig.siret || 'N/A'} · Par: ${generatedBy}`),
    marginX + 21,
    cursorY + 14.8
  );
  doc.text(
    pdfSafeText(
      `Snapshot Read-Only (${report.durationMs} ms) · Genere le ${formatDateTimeWithMin(report.generatedAt).dateStr} ${formatDateTimeWithMin(report.generatedAt).timeStr}`
    ),
    marginX + 21,
    cursorY + 19.8
  );
  cursorY += headerH + 5;

  // KPI Grid (4 boxes)
  const kpiW = (contentWidth - 6) / 4;
  const kpis = [
    {
      label: 'CA Brut TTC',
      val: `${report.totals.grossRevenueTTC.toFixed(3)} TND`,
      sub: `${report.totals.salesCount} ticket(s)`,
      accent: PALETTE.emerald600,
    },
    {
      label: 'CA Net HT / TVA',
      val: `${report.totals.netRevenueHT.toFixed(3)} TND`,
      sub: `TVA: ${report.totals.totalVAT.toFixed(3)} TND`,
      accent: PALETTE.sky600,
    },
    {
      label: 'Annul. & Retours',
      val: `${(report.totals.cancelledTotalTTC + report.totals.returnsTotalTTC).toFixed(3)} TND`,
      sub: `${report.totals.cancelledCount} annul. / ${report.totals.returnsCount} ret.`,
      accent: PALETTE.rose600,
    },
    {
      label: 'Sessions (Ouv./Clot.)',
      val: `${report.totals.openSessionsCount} OUV. / ${report.totals.closedSessionsCount} CLOT.`,
      sub: `Ecart: ${report.totals.totalCashDiscrepancy.toFixed(3)} TND`,
      accent: report.totals.openSessionsCount > 0 ? PALETTE.amber600 : PALETTE.emerald600,
    },
  ];
  kpis.forEach((k, idx) => {
    const x = marginX + idx * (kpiW + 2);
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.setFillColor(PALETTE.slate50[0], PALETTE.slate50[1], PALETTE.slate50[2]);
    doc.roundedRect(x, cursorY, kpiW, 18, 1.5, 1.5, 'FD');
    doc.setFillColor(k.accent[0], k.accent[1], k.accent[2]);
    doc.rect(x, cursorY, kpiW, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(pdfSafeText(k.label), x + 2.5, cursorY + 5.2);
    doc.setFontSize(9.2);
    doc.setTextColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
    doc.text(pdfSafeText(k.val), x + 2.5, cursorY + 10.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(PALETTE.slate600[0], PALETTE.slate600[1], PALETTE.slate600[2]);
    doc.text(pdfSafeText(k.sub), x + 2.5, cursorY + 15.2);
  });
  cursorY += 23;

  // Sessions Ouvertes vs Cloturees
  drawSectionTitle(
    '1. DISTINCTION SESSIONS EN COURS (OUVERTES) VS CLOTUREES',
    `${report.openSessions.length} ouverte(s) · ${report.closedSessions.length} cloturee(s)`
  );
  const allSessions = [
    ...report.openSessions.map((s) => ({ ...s, groupLabel: 'OUVERTE (EN COURS)' })),
    ...report.closedSessions.map((s) => ({ ...s, groupLabel: s.status })),
  ];
  if (allSessions.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text('Aucune session enregistree pour cette date.', marginX + 2, cursorY + 3);
    cursorY += 8;
  } else {
    for (const s of allSessions) {
      ensureSpace(7);
      const isOpen = s.status === 'OPEN';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(
        isOpen ? PALETTE.amber600[0] : PALETTE.emerald700[0],
        isOpen ? PALETTE.amber600[1] : PALETTE.emerald700[1],
        isOpen ? PALETTE.amber600[2] : PALETTE.emerald700[2]
      );
      doc.text(pdfSafeText(`[${s.groupLabel}]`), marginX + 2, cursorY + 3.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
      doc.text(
        pdfSafeText(
          `${s.terminalId} · ${s.userName} · Fond ${s.openingFloat.toFixed(3)} · Attendu ${s.expectedCash.toFixed(3)} · Ventes ${s.salesTotalTTC.toFixed(3)} TND`
        ),
        marginX + 38,
        cursorY + 3.5
      );
      doc.text(
        pdfSafeText(
          s.difference !== null ? `Ecart: ${s.difference.toFixed(3)} TND` : 'Non cloturee'
        ),
        marginX + contentWidth - 2,
        cursorY + 3.5,
        { align: 'right' }
      );
      cursorY += 5.5;
    }
    cursorY += 3;
  }

  // Par Terminal & Par Caissier
  drawSectionTitle('2. TOTAUX PAR TERMINAL & PAR CAISSIER');
  for (const t of report.byTerminal) {
    ensureSpace(6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
    doc.text(pdfSafeText(`Terminal ${t.code} (${t.name})`), marginX + 2, cursorY + 3.5);
    doc.setFont('helvetica', 'normal');
    doc.text(
      pdfSafeText(
        `${t.salesCount} vente(s) · Ouv:${t.openSessionsCount} Clot:${t.closedSessionsCount} · HT ${t.totalHT.toFixed(3)} · TTC ${t.totalTTC.toFixed(3)} TND`
      ),
      marginX + contentWidth - 2,
      cursorY + 3.5,
      { align: 'right' }
    );
    cursorY += 5.5;
  }
  for (const c of report.byCashier) {
    ensureSpace(6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
    doc.text(pdfSafeText(`Caissier: ${c.cashierName}`), marginX + 4, cursorY + 3.5);
    doc.text(
      pdfSafeText(
        `${c.salesCount} vente(s) · TTC ${c.totalTTC.toFixed(3)} TND · Ecart ${c.cashDifferenceTotal.toFixed(3)} TND`
      ),
      marginX + contentWidth - 2,
      cursorY + 3.5,
      { align: 'right' }
    );
    cursorY += 5.2;
  }
  cursorY += 3;

  // Modes de Paiement & TVA
  drawSectionTitle('3. MODES DE PAIEMENT & VENTILATION TVA');
  for (const p of report.byPaymentMethod) {
    ensureSpace(6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
    doc.text(pdfSafeText(`Paiement ${formatPaymentMethodLabel(p.method)} (${p.count} op.)`), marginX + 2, cursorY + 3.5);
    doc.text(`${p.totalTTC.toFixed(3)} TND`, marginX + contentWidth - 2, cursorY + 3.5, { align: 'right' });
    cursorY += 5;
  }
  for (const v of report.vatBreakdown) {
    ensureSpace(6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
    doc.text(`TVA ${v.vatRate}%`, marginX + 2, cursorY + 3.5);
    doc.text(
      `Base HT: ${v.baseHT.toFixed(3)} | TVA: ${v.vatAmount.toFixed(3)} | TTC: ${v.totalTTC.toFixed(3)} TND`,
      marginX + contentWidth - 2,
      cursorY + 3.5,
      { align: 'right' }
    );
    cursorY += 5;
  }
  cursorY += 3;

  // Top Produits & Valorisation Stock
  drawSectionTitle(
    '4. TOP PRODUITS, ALERTES STOCK & VALORISATION',
    `Stock HT: ${report.stockValuation.totalCostHT.toFixed(3)} TND · Stock TTC: ${report.stockValuation.totalRetailTTC.toFixed(3)} TND`
  );
  for (const tp of report.topProducts.slice(0, 12)) {
    ensureSpace(6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
    doc.text(pdfSafeText(tp.productName), marginX + 2, cursorY + 3.5);
    doc.text(
      `Qte: ${tp.quantitySold} | CA TTC: ${tp.revenueTTC.toFixed(3)} TND`,
      marginX + contentWidth - 2,
      cursorY + 3.5,
      { align: 'right' }
    );
    cursorY += 4.8;
  }
  if (report.productsInAlert.length > 0) {
    ensureSpace(8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(PALETTE.rose600[0], PALETTE.rose600[1], PALETTE.rose600[2]);
    doc.text(
      pdfSafeText(`Produits en alerte de stock (${report.productsInAlert.length}) :`),
      marginX + 2,
      cursorY + 4
    );
    cursorY += 5.5;
    for (const a of report.productsInAlert.slice(0, 15)) {
      ensureSpace(5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
      doc.text(
        pdfSafeText(`[${a.state}] ${a.name} (${a.barcode}) — Stock: ${a.stockQuantity} / Seuil: ${a.alertThreshold}`),
        marginX + 4,
        cursorY + 3.2
      );
      cursorY += 4.6;
    }
  }

  // Page footers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.line(marginX, pageHeight - 11, marginX + contentWidth, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(
      pdfSafeText(`${storeName} — Rapport Global Journalier ${report.date} (Read-Only Snapshot)`),
      marginX,
      pageHeight - 6.5
    );
    doc.text(`Page ${p} / ${totalPages}`, marginX + contentWidth, pageHeight - 6.5, {
      align: 'right',
    });
  }

  const slug = sanitizeFilenamePart(storeConfig.name || 'magasin') || 'magasin';
  const filename = `rapport_global_journalier_${slug}_${report.date}.pdf`;
  doc.save(filename);
  return filename;
}


export function downloadDetailedSaleLinesCsv(params: {
  lines: DetailedSaleLine[];
  storeConfig: StoreConfig;
  filter: TimeFilterState;
}): string {
  const { lines, storeConfig, filter } = params;
  const headers = [
    'Date',
    'Heure_Min',
    'N_Ticket',
    'Caisse',
    'Caissier',
    'Client',
    'Statut',
    'Article',
    'Code_Barres',
    'Categorie',
    'Quantite',
    'Unite',
    'PU_TTC_TND',
    'Remise_Pct',
    'TVA_Pct',
    'Total_TTC_TND',
    'Marge_Est_HT_TND',
    'Paiement',
  ];
  const escapeCsv = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = lines.map((line) =>
    [
      line.dateStr,
      line.timeStr,
      line.transactionId,
      `C0${line.posNumber}`,
      line.cashierName,
      line.customerName,
      line.status,
      line.productName,
      line.barcode,
      line.categoryName,
      line.quantity,
      line.unit,
      line.appliedPriceTTC.toFixed(3),
      line.discountPercent,
      line.vatRate,
      line.lineTotalTTC.toFixed(3),
      line.estimatedMarginHT.toFixed(3),
      line.paymentSummary,
    ]
      .map(escapeCsv)
      .join(';')
  );

  const csvBody = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = sanitizeFilenamePart(storeConfig.name || 'magasin') || 'magasin';
  const datePart = filter.startDate || new Date().toISOString().split('T')[0];
  const filename = `details_lignes_ventes_${slug}_${datePart}.csv`;
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}

function createSectorPdf(title: string, storeConfig: StoreConfig, generatedBy: string, period: string) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(...PALETTE.obsidian);
  doc.rect(0, 0, 297, 30, 'F');
  doc.setTextColor(...PALETTE.white);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(pdfSafeText(title), 14, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(pdfSafeText(storeConfig.name || 'Magasin'), 14, 21);
  doc.text(pdfSafeText(`Période : ${period} · Généré par : ${generatedBy}`), 14, 26);
  doc.setTextColor(...PALETTE.slate900);
  return doc;
}

function addSectorPdfSection(doc: jsPDF, title: string, lines: string[], startY = 40): number {
  let y = startY;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...PALETTE.emerald700);
  doc.text(pdfSafeText(title), 14, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...PALETTE.slate900);
  for (const line of lines) {
    const wrapped = doc.splitTextToSize(pdfSafeText(line), 267) as string[];
    if (y + wrapped.length * 4.5 > 195) {
      doc.addPage();
      y = 18;
    }
    doc.text(wrapped, 14, y);
    y += wrapped.length * 4.5;
  }
  return y + 5;
}

function saveSectorPdf(doc: jsPDF, prefix: string, storeConfig: StoreConfig, datePart?: string): string {
  const slug = sanitizeFilenamePart(storeConfig.name || 'magasin') || 'magasin';
  const filename = `${prefix}_${slug}_${datePart || new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadFinanceSectorPdf(params: {
  report: StoreControlReport;
  storeConfig: StoreConfig;
  generatedBy: string;
}): string {
  const { report, storeConfig, generatedBy } = params;
  const doc = createSectorPdf('RAPPORT FINANCIER', storeConfig, generatedBy, report.periodLabel);
  let y = addSectorPdfSection(doc, 'Synthèse financière', [
    `Chiffre d'affaires TTC : ${report.totalRevenueTTC.toFixed(3)} TND`,
    `Ventes HT : ${report.totalRevenueHT.toFixed(3)} TND · TVA : ${report.totalVAT.toFixed(3)} TND · Timbre : ${report.totalStampDuty.toFixed(3)} TND`,
    `Coût estimé HT : ${report.estimatedCostHT.toFixed(3)} TND · Marge brute HT : ${report.grossMarginHT.toFixed(3)} TND (${report.grossMarginPercent.toFixed(1)} %)`,
    `Tickets validés : ${report.completedCount} · Panier moyen : ${report.avgBasketTTC.toFixed(3)} TND · Annulations : ${report.cancelledCount} (${report.cancelledTotalTTC.toFixed(3)} TND)`,
    `Flux tiroir : entrées ${report.cashInTotal.toFixed(3)} TND · sorties ${report.cashOutTotal.toFixed(3)} TND · net ${report.netDrawerCashFlow.toFixed(3)} TND`,
    `Crédit vendu : ${report.creditSalesTTC.toFixed(3)} TND · règlements reçus : ${report.creditSettledInPeriod.toFixed(3)} TND · encours clients : ${report.totalCustomerCreditDue.toFixed(3)} TND`,
    `Dettes fournisseurs : ${report.totalSupplierDebtDue.toFixed(3)} TND`,
  ]);
  y = addSectorPdfSection(
    doc,
    'Encaissements par mode',
    [
      `Espèces : ${report.payments.cash.toFixed(3)} TND · Carte : ${report.payments.card.toFixed(3)} TND · Mobile : ${report.payments.mobile.toFixed(3)} TND`,
      `Chèques : ${report.payments.check.toFixed(3)} TND · Avoirs : ${report.payments.voucher.toFixed(3)} TND · Fidélité : ${report.payments.loyalty.toFixed(3)} TND · Autres : ${report.payments.other.toFixed(3)} TND`,
    ],
    y
  );
  addSectorPdfSection(
    doc,
    'Ventilation TVA',
    report.vatByRate.map(
      (row) => `TVA ${row.rate}% · Base HT ${row.ht.toFixed(3)} TND · TVA ${row.vat.toFixed(3)} TND · TTC ${row.ttc.toFixed(3)} TND`
    ),
    y
  );
  return saveSectorPdf(doc, 'rapport_financier', storeConfig, report.periodLabel.replace(/[^0-9-]/g, '').slice(0, 10));
}

export function downloadRegisterSessionsPdf(params: {
  sessions: CashShift[];
  transactions: Transaction[];
  cashMovements: CashMovement[];
  storeConfig: StoreConfig;
  generatedBy: string;
  period: string;
}): string {
  const { sessions, transactions, cashMovements, storeConfig, generatedBy, period } = params;
  const doc = createSectorPdf('RAPPORT DES CAISSES · OUVERTURES ET CLÔTURES', storeConfig, generatedBy, period);
  const lines = sessions.map((shift) => {
    const txs = transactions.filter(
      (tx) => tx.sessionId === shift.id || (!tx.sessionId && tx.cashierId === shift.cashierId && (tx.posNumber || 1) === (shift.posNumber || 1) && tx.timestamp >= shift.openedAt && (!shift.closedAt || tx.timestamp <= shift.closedAt))
    );
    const completed = txs.filter((tx) => tx.status === 'completed');
    const salesTTC = completed.reduce((sum, tx) => sum + tx.totalTTC, 0);
    const movements = cashMovements.filter((movement) => movement.shiftId === shift.id);
    const cashIn = movements.filter((movement) => movement.type === 'in').reduce((sum, movement) => sum + movement.amount, 0);
    const cashOut = movements.filter((movement) => movement.type === 'out').reduce((sum, movement) => sum + movement.amount, 0);
    const expected = shift.expectedCash ?? shift.openingFloat + shift.cashSalesTotal + (shift.cashInTotal || 0) - (shift.cashOutTotal || 0);
    return [
      `${shift.registerCode || `C0${shift.posNumber || 1}`} · ${shift.cashierName} · Session ${shift.id}`,
      `Ouverture : ${formatDateTimeWithMin(shift.openedAt).dateTimeDisplay} · Clôture : ${shift.closedAt ? formatDateTimeWithMin(shift.closedAt).dateTimeDisplay : 'En cours'}`,
      `Fond initial : ${shift.openingFloat.toFixed(3)} TND · Ventes : ${completed.length} ticket(s), ${salesTTC.toFixed(3)} TND · Espèces attendues : ${expected.toFixed(3)} TND`,
      `Espèces comptées : ${shift.actualCashCounted === undefined ? '—' : `${shift.actualCashCounted.toFixed(3)} TND`} · Écart : ${shift.discrepancy === undefined ? '—' : `${shift.discrepancy.toFixed(3)} TND`} · Mouvements tiroir : +${cashIn.toFixed(3)} / -${cashOut.toFixed(3)} TND`,
    ].join('\n');
  });
  addSectorPdfSection(doc, `Sessions de caisse (${sessions.length})`, lines.length ? lines : ['Aucune session pour les filtres sélectionnés.']);
  return saveSectorPdf(doc, 'rapport_caisses', storeConfig);
}

export function downloadCreditSectorPdf(params: {
  customers: Customer[];
  transactions: Transaction[];
  report: StoreControlReport;
  storeConfig: StoreConfig;
  generatedBy: string;
}): string {
  const { customers, transactions, report, storeConfig, generatedBy } = params;
  const doc = createSectorPdf('RAPPORT DES CRÉDITS CLIENTS', storeConfig, generatedBy, report.periodLabel);
  let y = addSectorPdfSection(doc, 'Synthèse', [
    `Crédit vendu sur la période : ${report.creditSalesTTC.toFixed(3)} TND · Règlements reçus : ${report.creditSettledInPeriod.toFixed(3)} TND · Encours actuel : ${report.totalCustomerCreditDue.toFixed(3)} TND`,
  ]);
  const debtors = customers.filter((customer) => customer.creditBalance > 0.0005).sort((a, b) => b.creditBalance - a.creditBalance);
  y = addSectorPdfSection(doc, `Clients débiteurs (${debtors.length})`, debtors.length
    ? debtors.map((customer) => `${customer.name} · ${customer.phone || 'Sans téléphone'} · Solde dû ${customer.creditBalance.toFixed(3)} TND · Plafond ${customer.creditLimit.toFixed(3)} TND`)
    : ['Aucun crédit client en cours.'], y);
  const creditSales = transactions.filter((tx) => tx.payments.some((payment) => payment.method === 'credit'));
  addSectorPdfSection(doc, `Tickets avec crédit (${creditSales.length})`, creditSales.length
    ? creditSales.map((tx) => {
        const amount = tx.payments.filter((payment) => payment.method === 'credit').reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
        return `${formatDateTimeWithMin(tx.timestamp).dateTimeDisplay} · ${tx.id} · ${tx.customerName || 'Client de passage'} · ${tx.cashierName} C0${tx.posNumber || 1} · Crédit ${amount.toFixed(3)} TND`;
      })
    : ['Aucune vente à crédit pour les filtres sélectionnés.'], y);
  return saveSectorPdf(doc, 'rapport_credits', storeConfig, report.periodLabel.replace(/[^0-9-]/g, '').slice(0, 10));
}

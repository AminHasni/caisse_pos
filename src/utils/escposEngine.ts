import { Transaction, StoreConfig } from '../types/pos';

export interface EscPosCompileOptions {
  paperWidth: '80mm' | '58mm';
  language: 'fr' | 'ar';
  compact: boolean;
  isDuplicate?: boolean;
  duplicateNumber?: number;
  openCashDrawer?: boolean;
  drawerPin?: 2 | 5;
  drawerPulseOnMs?: number;
  drawerPulseOffMs?: number;
  cutPaper?: boolean;
}

export interface CompiledEscPosPayload {
  bytes: Uint8Array;
  hexLines: string[];
  textPreview: string;
  columns: 48 | 32;
  printableDots: 576 | 384;
  byteLength: number;
  estimatedPrintTimeMs: number;
  drawerPulseIncluded: boolean;
}

/**
 * Standard ESC/POS Command Byte Sequences
 */
export const ESC_POS_COMMANDS = {
  INIT: [0x1b, 0x40], // ESC @
  CODEPAGE_CP858_FR: [0x1b, 0x74, 0x13], // ESC t 19 (PC858 Multilingual + Euro)
  CODEPAGE_CP864_AR: [0x1b, 0x74, 0x10], // ESC t 16 (WPC1256 / CP864 Arabic)
  ALIGN_LEFT: [0x1b, 0x61, 0x00], // ESC a 0
  ALIGN_CENTER: [0x1b, 0x61, 0x01], // ESC a 1
  ALIGN_RIGHT: [0x1b, 0x61, 0x02], // ESC a 2
  BOLD_ON: [0x1b, 0x45, 0x01], // ESC E 1
  BOLD_OFF: [0x1b, 0x45, 0x00], // ESC E 0
  DOUBLE_HW_ON: [0x1b, 0x21, 0x38], // ESC ! 0x38 (Double Height + Double Width + Bold)
  NORMAL_TEXT: [0x1b, 0x21, 0x00], // ESC ! 0x00
  DRAWER_PULSE_PIN2: [0x1b, 0x70, 0x00, 0x19, 0xfa], // ESC p 0 25 250 (50ms ON, 500ms OFF)
  DRAWER_PULSE_PIN5: [0x1b, 0x70, 0x01, 0x19, 0xfa], // ESC p 1 25 250
  CUT_PARTIAL: [0x1d, 0x56, 0x42, 0x00], // GS V 66 0 (Feed & Partial Cut)
  LF: [0x0a],
} as const;

/**
 * Builds an ESC/POS RJ11 cash drawer kick pulse (`ESC p m t1 t2`) sent via the terminal printer.
 * t1/t2 units are 2ms increments (min 10, max 250).
 */
export function buildDrawerPulseBytes(
  pin: 2 | 5 = 2,
  onMs: number = 100,
  offMs: number = 100
): number[] {
  const m = pin === 5 ? 0x01 : 0x00;
  const t1 = Math.min(250, Math.max(10, Math.round(onMs / 2)));
  const t2 = Math.min(250, Math.max(10, Math.round(offMs / 2)));
  return [0x1b, 0x70, m, t1, t2];
}

export function compileDrawerPulseEscPos(params: {
  terminalCode: string;
  printerAddress: string;
  pin?: 2 | 5;
  onMs?: number;
  offMs?: number;
}): CompiledEscPosPayload {
  const pulse = buildDrawerPulseBytes(params.pin ?? 2, params.onMs ?? 100, params.offMs ?? 100);
  const bytes = new Uint8Array([...ESC_POS_COMMANDS.INIT, ...pulse]);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
  return {
    bytes,
    hexLines: [`0000 | ${hex}`],
    textPreview: `[ESC/POS RJ11 PULSE] ${params.terminalCode} -> ${params.printerAddress} (PIN ${
      params.pin ?? 2
    })`,
    columns: 48,
    printableDots: 576,
    byteLength: bytes.length,
    estimatedPrintTimeMs: 40,
    drawerPulseIncluded: true,
  };
}

export function compilePrinterSelfTestEscPos(params: {
  terminalCode: string;
  terminalLabel: string;
  deviceType: string;
  printerTransport: string;
  printerAddress: string;
  paperWidth: '80mm' | '58mm';
  storeName: string;
}): CompiledEscPosPayload {
  const cols: 48 | 32 = params.paperWidth === '80mm' ? 48 : 32;
  const printableDots: 576 | 384 = params.paperWidth === '80mm' ? 576 : 384;
  const sep = '-'.repeat(cols);
  const encoder = new TextEncoder();
  const byteBuffer: number[] = [
    ...ESC_POS_COMMANDS.INIT,
    ...ESC_POS_COMMANDS.CODEPAGE_CP858_FR,
    ...ESC_POS_COMMANDS.ALIGN_CENTER,
    ...ESC_POS_COMMANDS.BOLD_ON,
  ];
  const textLines: string[] = [];
  const pushLine = (line: string) => {
    textLines.push(line);
    for (const b of encoder.encode(line + '\n')) byteBuffer.push(b);
  };

  pushLine(params.storeName.slice(0, cols));
  byteBuffer.push(...ESC_POS_COMMANDS.BOLD_OFF);
  pushLine('TEST IMPRIMANTE ESC/POS'.slice(0, cols));
  pushLine(sep);
  byteBuffer.push(...ESC_POS_COMMANDS.ALIGN_LEFT);
  pushLine(`TERMINAL : ${params.terminalCode} (${params.deviceType})`.slice(0, cols));
  pushLine(`POSTE    : ${params.terminalLabel}`.slice(0, cols));
  pushLine(`PORT     : ${params.printerTransport} ${params.printerAddress}`.slice(0, cols));
  pushLine(`PAPIER   : ${params.paperWidth} (${cols} col)`.slice(0, cols));
  pushLine(`TIROIR   : RJ11 VIA IMPRIMANTE`.slice(0, cols));
  pushLine(`SCANNER  : USB HID (+ENTER)`.slice(0, cols));
  pushLine(`DATE     : ${new Date().toLocaleString('fr-TN')}`.slice(0, cols));
  pushLine(sep);
  byteBuffer.push(...ESC_POS_COMMANDS.ALIGN_CENTER);
  pushLine('ISOLATION TERMINAUX: OK');
  byteBuffer.push(...ESC_POS_COMMANDS.CUT_PARTIAL);

  const hexLines: string[] = [];
  for (let i = 0; i < Math.min(byteBuffer.length, 160); i += 16) {
    const slice = byteBuffer.slice(i, i + 16);
    const hexPart = slice.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const asciiPart = slice.map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('');
    hexLines.push(
      `${i.toString(16).padStart(4, '0').toUpperCase()} | ${hexPart.padEnd(47, ' ')} | ${asciiPart}`
    );
  }

  return {
    bytes: new Uint8Array(byteBuffer),
    hexLines,
    textPreview: textLines.join('\n'),
    columns: cols,
    printableDots,
    byteLength: byteBuffer.length,
    estimatedPrintTimeMs: Math.round(45 + textLines.length * 4.5),
    drawerPulseIncluded: false,
  };
}

/**
 * Formats a two-column key/value line to exact character width (48 for 80mm, 32 for 58mm)
 */
export function formatTwoColumnLine(
  left: string,
  right: string,
  widthCols: 48 | 32,
  rtl: boolean = false
): string {
  const cleanLeft = left.trim();
  const cleanRight = right.trim();
  const totalLen = cleanLeft.length + cleanRight.length;

  if (totalLen >= widthCols) {
    const maxLeft = Math.max(4, widthCols - cleanRight.length - 1);
    const truncatedLeft = cleanLeft.slice(0, maxLeft);
    const spaces = ' '.repeat(Math.max(1, widthCols - truncatedLeft.length - cleanRight.length));
    return rtl
      ? `${cleanRight}${spaces}${truncatedLeft}`
      : `${truncatedLeft}${spaces}${cleanRight}`;
  }

  const spaces = ' '.repeat(widthCols - totalLen);
  return rtl ? `${cleanRight}${spaces}${cleanLeft}` : `${cleanLeft}${spaces}${cleanRight}`;
}

/**
 * Formats an item line with automatic multi-line designation wrapping so 3-decimal TND prices never truncate
 */
export function formatReceiptItemLines(
  name: string,
  qtyStr: string,
  unitPriceStr: string,
  totalPriceStr: string,
  widthCols: 48 | 32,
  discountPercent?: number
): string[] {
  const lines: string[] = [];
  // Numeric columns block on the right: " 1  18.500  18.500"
  const numericTail =
    widthCols === 48
      ? `${qtyStr.padStart(5)} ${unitPriceStr.padStart(8)} ${totalPriceStr.padStart(9)}`
      : `${qtyStr.padStart(4)} ${unitPriceStr.padStart(7)} ${totalPriceStr.padStart(7)}`;

  const maxNameCols = widthCols - numericTail.length - 1;

  if (name.length <= maxNameCols) {
    lines.push(`${name.padEnd(maxNameCols)} ${numericTail}`);
  } else {
    // Wrap long product name on line 1, and place remainder + numbers on line 2
    const firstLine = name.slice(0, widthCols);
    const secondPart = name.slice(widthCols, widthCols + maxNameCols);
    lines.push(firstLine);
    lines.push(`${secondPart.padEnd(maxNameCols)} ${numericTail}`);
  }

  if (discountPercent && discountPercent > 0) {
    lines.push(`  Remise ligne -${discountPercent}%`);
  }

  return lines;
}

/**
 * Builds native ESC/POS GS ( k sequence for a 2D QR Code
 */
export function buildQrCodeEscPosBytes(payload: string, moduleSize: number = 6): number[] {
  const encoder = new TextEncoder();
  const dataBytes = Array.from(encoder.encode(payload));
  const storeLen = dataBytes.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;

  return [
    // 1. Select QR model 2: GS ( k 04 00 31 41 32 00
    0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00,
    // 2. Set module size: GS ( k 03 00 31 43 n
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, moduleSize,
    // 3. Set error correction level M (49): GS ( k 03 00 31 45 31
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31,
    // 4. Store QR data in symbol storage area: GS ( k pL pH 31 50 30 d1..dk
    0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30,
    ...dataBytes,
    // 5. Print QR symbol: GS ( k 03 00 31 51 30
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30,
  ];
}

/**
 * Builds native ESC/POS GS k 73 sequence for 1D Code-128 Barcode (for fast return scanning)
 */
export function buildCode128EscPosBytes(ticketId: string): number[] {
  const encoder = new TextEncoder();
  // "{B" selects Code-128 subset B
  const content = `{B${ticketId}`;
  const dataBytes = Array.from(encoder.encode(content));
  return [
    0x1d, 0x68, 0x38, // GS h 56 (Barcode height = 56 dots)
    0x1d, 0x77, 0x02, // GS w 2 (Barcode width = 2)
    0x1d, 0x48, 0x02, // GS H 2 (Print HRI text below barcode)
    0x1d, 0x6b, 0x49, dataBytes.length, // GS k 73 n
    ...dataBytes,
  ];
}

/**
 * Compiles a POS Transaction and StoreConfig into a complete ESC/POS binary buffer + text preview
 */
export function compileTransactionToEscPos(
  transaction: Transaction,
  storeConfig: StoreConfig,
  options: EscPosCompileOptions
): CompiledEscPosPayload {
  const cols: 48 | 32 = options.paperWidth === '80mm' ? 48 : 32;
  const printableDots: 576 | 384 = options.paperWidth === '80mm' ? 576 : 384;
  const isRtl = options.language === 'ar';
  const sepDash = '-'.repeat(cols);
  const sepDouble = '='.repeat(cols);

  const encoder = new TextEncoder();
  const byteBuffer: number[] = [];
  const textLines: string[] = [];

  const pushBytes = (arr: readonly number[]) => {
    for (const b of arr) byteBuffer.push(b);
  };

  const pushTextLine = (line: string) => {
    textLines.push(line);
    const encoded = encoder.encode(line + '\n');
    for (const b of encoded) byteBuffer.push(b);
  };

  // 1. Initialize Printer & Select Codepage
  pushBytes(ESC_POS_COMMANDS.INIT);
  pushBytes(
    isRtl ? ESC_POS_COMMANDS.CODEPAGE_CP864_AR : ESC_POS_COMMANDS.CODEPAGE_CP858_FR
  );

  // 2. Check if Cash Drawer RJ11 pulse is required (Cash payment or explicit override)
  const hasCashPayment = transaction.payments.some((p) => p.method === 'cash');
  const shouldOpenDrawer = options.openCashDrawer ?? hasCashPayment;
  if (shouldOpenDrawer) {
    pushBytes(
      buildDrawerPulseBytes(
        options.drawerPin ?? 2,
        options.drawerPulseOnMs ?? 100,
        options.drawerPulseOffMs ?? 100
      )
    );
  }

  // 3. Header (Centered)
  pushBytes(ESC_POS_COMMANDS.ALIGN_CENTER);
  pushBytes(ESC_POS_COMMANDS.BOLD_ON);
  pushTextLine(
    (isRtl && storeConfig.nameAr ? storeConfig.nameAr : storeConfig.name).slice(0, cols)
  );
  pushBytes(ESC_POS_COMMANDS.BOLD_OFF);

  if (!options.compact) {
    pushTextLine(`${storeConfig.address}, ${storeConfig.city}`.slice(0, cols));
  }
  pushTextLine(`M.F:${storeConfig.siret} RNE:${storeConfig.rneNumber || 'B0114892020'}`.slice(0, cols));
  if (!options.compact) {
    pushTextLine(`Tel: ${storeConfig.phone}`);
  }
  pushTextLine(sepDash);

  // 4. Optional DUPLICATA Banner
  const isDup = options.isDuplicate || (transaction.reprintCount || 0) > 0;
  if (isDup) {
    const copyNum = options.duplicateNumber || transaction.reprintCount || 1;
    pushBytes(ESC_POS_COMMANDS.BOLD_ON);
    pushTextLine(
      isRtl
        ? `*** DUPLICATA #${copyNum} نسخة مطابقة ***`
        : `*** DUPLICATA (COPIE #${copyNum}) ***`
    );
    pushBytes(ESC_POS_COMMANDS.BOLD_OFF);
    pushTextLine(sepDash);
  }

  // 5. Sequential Metadata (Left-aligned)
  pushBytes(ESC_POS_COMMANDS.ALIGN_LEFT);
  pushTextLine(
    formatTwoColumnLine(
      isRtl ? 'TICKET :' : 'N° TICKET :',
      transaction.id,
      cols,
      isRtl
    )
  );
  pushTextLine(
    formatTwoColumnLine(
      isRtl ? 'DATE :' : 'DATE / HEURE :',
      new Date(transaction.timestamp).toLocaleString('fr-TN'),
      cols,
      isRtl
    )
  );
  pushTextLine(
    formatTwoColumnLine(
      isRtl ? 'CAISSE :' : 'CAISSE / OPÉRATEUR :',
      `C0${transaction.posNumber || 1} - ${transaction.cashierName}`,
      cols,
      isRtl
    )
  );
  pushTextLine(sepDash);

  // 6. Line Items Table
  const headerRow =
    cols === 48
      ? 'ARTICLE                   QTE     P.U.     TOTAL'
      : 'ARTICLE        QTE    P.U.   TOT';
  pushBytes(ESC_POS_COMMANDS.BOLD_ON);
  pushTextLine(headerRow);
  pushBytes(ESC_POS_COMMANDS.BOLD_OFF);
  pushTextLine(sepDash);

  for (const item of transaction.items) {
    const qtyStr =
      item.unit === 'kg'
        ? `${item.quantity.toFixed(2)}k`
        : item.unit === 'meter'
        ? `${item.quantity.toFixed(2)}m`
        : item.unit === 'liter'
        ? `${item.quantity.toFixed(2)}L`
        : `${item.quantity}`;
    const puStr = item.appliedPriceTTC.toFixed(3);
    const totStr = (item.appliedPriceTTC * item.quantity).toFixed(3);
    const itemLines = formatReceiptItemLines(
      item.productName,
      qtyStr,
      puStr,
      totStr,
      cols,
      item.discountPercent
    );
    for (const l of itemLines) {
      pushTextLine(l);
    }
  }
  pushTextLine(sepDash);

  // 7. Totals & Tunisian Fiscal Stamp (0.100 TND)
  if (transaction.discountTotal > 0) {
    pushTextLine(
      formatTwoColumnLine(
        'Total Remises :',
        `-${transaction.discountTotal.toFixed(3)} TND`,
        cols,
        isRtl
      )
    );
  }
  pushTextLine(
    formatTwoColumnLine(
      'Total HT :',
      `${transaction.subtotalHT.toFixed(3)} TND`,
      cols,
      isRtl
    )
  );
  pushTextLine(
    formatTwoColumnLine(
      'Total TVA :',
      `${transaction.totalVAT.toFixed(3)} TND`,
      cols,
      isRtl
    )
  );
  pushTextLine(
    formatTwoColumnLine(
      'Timbre Fiscal :',
      `${(transaction.stampDuty ?? 0.1).toFixed(3)} TND`,
      cols,
      isRtl
    )
  );
  pushTextLine(sepDouble);

  // Grand Total in Double Height/Width
  pushBytes(ESC_POS_COMMANDS.DOUBLE_HW_ON);
  pushTextLine(
    formatTwoColumnLine(
      'NET TTC :',
      `${transaction.totalTTC.toFixed(3)} TND`,
      cols,
      isRtl
    )
  );
  pushBytes(ESC_POS_COMMANDS.NORMAL_TEXT);
  pushTextLine(sepDouble);

  // 8. Payments & Change
  for (const p of transaction.payments) {
    pushTextLine(
      formatTwoColumnLine(
        `Reglement (${p.method.toUpperCase()}) :`,
        `${p.amount.toFixed(3)} TND`,
        cols,
        isRtl
      )
    );
  }
  if (transaction.changeGiven > 0) {
    pushTextLine(
      formatTwoColumnLine(
        'Rendu monnaie :',
        `${transaction.changeGiven.toFixed(3)} TND`,
        cols,
        isRtl
      )
    );
  }
  pushTextLine(sepDash);

  // 9. 1D Barcode (Code-128) & 2D Fiscal QR Code
  pushBytes(ESC_POS_COMMANDS.ALIGN_CENTER);
  pushBytes(buildCode128EscPosBytes(transaction.id));
  const qrPayload = `TN|MF:${storeConfig.siret}|TKT:${transaction.id}|TTC:${transaction.totalTTC.toFixed(3)}|HASH:${transaction.nf525Hash}`;
  pushBytes(buildQrCodeEscPosBytes(qrPayload, 6));
  pushTextLine(`HASH: ${transaction.nf525Hash}`);

  if (!options.compact && storeConfig.receiptFooter) {
    pushTextLine(sepDash);
    pushTextLine(storeConfig.receiptFooter.slice(0, cols));
  }

  // 10. Partial Paper Cut
  if (options.cutPaper !== false) {
    pushBytes(ESC_POS_COMMANDS.CUT_PARTIAL);
  }

  // Format Hex Dump (16 bytes per row)
  const hexLines: string[] = [];
  for (let i = 0; i < Math.min(byteBuffer.length, 160); i += 16) {
    const slice = byteBuffer.slice(i, i + 16);
    const hexPart = slice.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const asciiPart = slice
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');
    hexLines.push(
      `${i.toString(16).padStart(4, '0').toUpperCase()} | ${hexPart.padEnd(47, ' ')} | ${asciiPart}`
    );
  }

  // At 250 mm/s thermal speed (~80 lines/sec), estimate print duration in ms
  const estimatedPrintTimeMs = Math.round(45 + textLines.length * 4.5);

  return {
    bytes: new Uint8Array(byteBuffer),
    hexLines,
    textPreview: textLines.join('\n'),
    columns: cols,
    printableDots,
    byteLength: byteBuffer.length,
    estimatedPrintTimeMs,
    drawerPulseIncluded: shouldOpenDrawer,
  };
}

import type {
  PosTerminal,
  PrinterPaperWidth,
  PrinterTransport,
  TerminalDeviceType,
} from '../types/pos';

export function buildTerminalId(posNumber: number): string {
  const n = Math.max(1, Math.min(99, Math.trunc(Number(posNumber || 1))));
  return `TERM-C${String(n).padStart(2, '0')}`;
}

export function buildTerminalCode(posNumber: number): string {
  const n = Math.max(1, Math.min(99, Math.trunc(Number(posNumber || 1))));
  return `C${String(n).padStart(2, '0')}`;
}

export interface TerminalIsolationCheckResult {
  allowed: boolean;
  code?: 'TERMINAL_IDENTITY_REQUIRED' | 'TERMINAL_PERIPHERAL_ISOLATION_VIOLATION';
  error?: string;
}

/**
 * Enforces strict per-terminal hardware isolation in business logic:
 * A checkout terminal must NEVER control the printer or RJ11 cash drawer of another terminal.
 */
export function assertTerminalPeripheralIsolation(params: {
  sourceTerminalId?: string | null;
  sourcePosNumber?: number | null;
  targetTerminal: Pick<PosTerminal, 'id' | 'posNumber' | 'code'>;
}): TerminalIsolationCheckResult {
  const { sourceTerminalId, sourcePosNumber, targetTerminal } = params;

  const cleanSourceId = String(sourceTerminalId || '').trim().toUpperCase();
  const hasSourcePos =
    sourcePosNumber !== undefined &&
    sourcePosNumber !== null &&
    Number.isFinite(Number(sourcePosNumber)) &&
    Number(sourcePosNumber) >= 1;

  if (!cleanSourceId && !hasSourcePos) {
    return {
      allowed: false,
      code: 'TERMINAL_IDENTITY_REQUIRED',
      error:
        'Identification du terminal émetteur (X-Terminal-Id / C0x) obligatoire pour piloter un périphérique.',
    };
  }

  const effectiveSourceId = cleanSourceId || buildTerminalId(Number(sourcePosNumber));
  const targetId = targetTerminal.id.trim().toUpperCase();

  if (effectiveSourceId !== targetId) {
    return {
      allowed: false,
      code: 'TERMINAL_PERIPHERAL_ISOLATION_VIOLATION',
      error: `Accès matériel refusé : le terminal ${effectiveSourceId} ne peut jamais piloter l'imprimante ou le tiroir-caisse du terminal ${targetTerminal.code} (${targetId}).`,
    };
  }

  if (hasSourcePos && Number(sourcePosNumber) !== Number(targetTerminal.posNumber)) {
    return {
      allowed: false,
      code: 'TERMINAL_PERIPHERAL_ISOLATION_VIOLATION',
      error: `Isolation matérielle violée : poste émetteur C0${sourcePosNumber} != terminal cible ${targetTerminal.code}.`,
    };
  }

  return { allowed: true };
}

export interface TerminalConfigValidationResult {
  valid: boolean;
  code?: string;
  error?: string;
  normalized?: {
    deviceType: TerminalDeviceType;
    touchscreenEnabled: boolean;
    scannerMode: 'USB_HID_KEYBOARD';
    scannerSuffix: 'ENTER';
    scannerMaxInterKeyMs: number;
    printerEnabled: boolean;
    printerModel: string;
    printerTransport: PrinterTransport;
    printerAddress: string;
    paperWidth: PrinterPaperWidth;
    printerBaudRate: number;
    printerAutoCut: boolean;
    drawerConnection: 'PRINTER_RJ11';
    drawerRj11Pin: 2 | 5;
    drawerPulseOnMs: number;
    drawerPulseOffMs: number;
    drawerAutoOpenCash: boolean;
  };
}

/**
 * Validates hardware configuration rules per terminal:
 * - Main unit: PC / MINI_PC / TABLET
 * - Scanner: strictly USB_HID_KEYBOARD + ENTER suffix
 * - Printer: USB / SERIAL / NETWORK, 58mm or 80mm paper, unique printerAddress across terminals
 * - Cash drawer: strictly PRINTER_RJ11 (no direct PC connection allowed)
 */
export function validateTerminalHardwarePayload(
  payload: Record<string, unknown>,
  existingTerminal: PosTerminal,
  allTerminals: PosTerminal[]
): TerminalConfigValidationResult {
  const deviceTypeRaw = String(payload.deviceType ?? existingTerminal.deviceType).toUpperCase();
  if (!['PC', 'MINI_PC', 'TABLET'].includes(deviceTypeRaw)) {
    return {
      valid: false,
      code: 'INVALID_DEVICE_TYPE',
      error: 'Unité centrale invalide : doit être PC, MINI_PC ou TABLET.',
    };
  }

  const scannerModeRaw = String(payload.scannerMode ?? existingTerminal.scannerMode).toUpperCase();
  if (scannerModeRaw !== 'USB_HID_KEYBOARD') {
    return {
      valid: false,
      code: 'INVALID_SCANNER_MODE',
      error: 'Douchette code-barres : seul le mode clavier USB HID (USB_HID_KEYBOARD) est autorisé.',
    };
  }

  const scannerSuffixRaw = String(payload.scannerSuffix ?? existingTerminal.scannerSuffix).toUpperCase();
  if (scannerSuffixRaw !== 'ENTER') {
    return {
      valid: false,
      code: 'INVALID_SCANNER_SUFFIX',
      error: 'Douchette code-barres : le suffixe de validation doit être ENTER.',
    };
  }

  const drawerConnRaw = String(
    payload.drawerConnection ?? existingTerminal.drawerConnection
  ).toUpperCase();
  if (drawerConnRaw !== 'PRINTER_RJ11') {
    return {
      valid: false,
      code: 'INVALID_DRAWER_CONNECTION',
      error:
        'Tiroir-caisse refusé : connexion directe au PC interdite. Le tiroir doit être relié en RJ11 à l’imprimante ESC/POS (PRINTER_RJ11).',
    };
  }

  const printerTransportRaw = String(
    payload.printerTransport ?? existingTerminal.printerTransport
  ).toUpperCase();
  if (!['USB', 'SERIAL', 'NETWORK'].includes(printerTransportRaw)) {
    return {
      valid: false,
      code: 'INVALID_PRINTER_TRANSPORT',
      error: 'Port imprimante invalide : doit être USB, SERIAL ou NETWORK.',
    };
  }

  const paperWidthRaw = String(payload.paperWidth ?? existingTerminal.paperWidth);
  if (paperWidthRaw !== '58mm' && paperWidthRaw !== '80mm') {
    return {
      valid: false,
      code: 'INVALID_PAPER_WIDTH',
      error: 'Largeur papier thermique invalide : uniquement 58mm ou 80mm.',
    };
  }

  const printerModel = String(
    payload.printerModel ?? existingTerminal.printerModel ?? 'EPSON TM-T20III'
  ).trim().slice(0, 120);
  if (!printerModel) {
    return {
      valid: false,
      code: 'MISSING_PRINTER_MODEL',
      error: 'Modèle d’imprimante ESC/POS obligatoire (ex: EPSON TM-T20III, Star TSP143).',
    };
  }

  const printerAddress = String(
    payload.printerAddress ?? existingTerminal.printerAddress
  ).trim();
  if (!printerAddress) {
    return {
      valid: false,
      code: 'MISSING_PRINTER_ADDRESS',
      error: 'Adresse/Port de l’imprimante thermique obligatoire (ex: USB://..., COM3, 192.168.1.201:9100).',
    };
  }

  if (printerTransportRaw === 'NETWORK' && !/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(printerAddress)) {
    return {
      valid: false,
      code: 'INVALID_NETWORK_PRINTER_ADDRESS',
      error: 'Adresse réseau imprimante invalide (format attendu : IP:9100, ex: 192.168.1.201:9100).',
    };
  }

  // Enforce peripheral exclusivity across terminals in business logic (+ DB UNIQUE index)
  const conflict = allTerminals.find(
    (t) =>
      t.id !== existingTerminal.id &&
      t.printerAddress.trim().toLowerCase() === printerAddress.toLowerCase()
  );
  if (conflict) {
    return {
      valid: false,
      code: 'DUPLICATE_PRINTER_ADDRESS',
      error: `Périphérique déjà attribué : l'adresse "${printerAddress}" appartient déjà au terminal ${conflict.code}. Chaque terminal doit avoir sa propre imprimante.`,
    };
  }

  const baudRaw = Number(payload.printerBaudRate ?? existingTerminal.printerBaudRate ?? 9600);
  const allowedBauds = [9600, 19200, 38400, 57600, 115200];
  if (!allowedBauds.includes(baudRaw)) {
    return {
      valid: false,
      code: 'INVALID_BAUD_RATE',
      error: 'Vitesse port série invalide (9600, 19200, 38400, 57600 ou 115200).',
    };
  }

  const rj11PinRaw = Number(payload.drawerRj11Pin ?? existingTerminal.drawerRj11Pin ?? 2);
  if (rj11PinRaw !== 2 && rj11PinRaw !== 5) {
    return {
      valid: false,
      code: 'INVALID_RJ11_PIN',
      error: 'Broche RJ11 invalide : uniquement Pin 2 ou Pin 5.',
    };
  }

  const pulseOnMs = Math.min(
    500,
    Math.max(20, Math.round(Number(payload.drawerPulseOnMs ?? existingTerminal.drawerPulseOnMs ?? 100)))
  );
  const pulseOffMs = Math.min(
    500,
    Math.max(20, Math.round(Number(payload.drawerPulseOffMs ?? existingTerminal.drawerPulseOffMs ?? 100)))
  );
  const scannerMaxInterKeyMs = Math.min(
    200,
    Math.max(10, Math.round(Number(payload.scannerMaxInterKeyMs ?? existingTerminal.scannerMaxInterKeyMs ?? 50)))
  );

  return {
    valid: true,
    normalized: {
      deviceType: deviceTypeRaw as TerminalDeviceType,
      touchscreenEnabled:
        payload.touchscreenEnabled !== undefined
          ? Boolean(payload.touchscreenEnabled)
          : existingTerminal.touchscreenEnabled,
      scannerMode: 'USB_HID_KEYBOARD',
      scannerSuffix: 'ENTER',
      scannerMaxInterKeyMs,
      printerEnabled:
        payload.printerEnabled !== undefined
          ? Boolean(payload.printerEnabled)
          : existingTerminal.printerEnabled,
      printerModel,
      printerTransport: printerTransportRaw as PrinterTransport,
      printerAddress,
      paperWidth: paperWidthRaw as PrinterPaperWidth,
      printerBaudRate: baudRaw,
      printerAutoCut:
        payload.printerAutoCut !== undefined
          ? Boolean(payload.printerAutoCut)
          : existingTerminal.printerAutoCut,
      drawerConnection: 'PRINTER_RJ11',
      drawerRj11Pin: rj11PinRaw as 2 | 5,
      drawerPulseOnMs: pulseOnMs,
      drawerPulseOffMs: pulseOffMs,
      drawerAutoOpenCash:
        payload.drawerAutoOpenCash !== undefined
          ? Boolean(payload.drawerAutoOpenCash)
          : existingTerminal.drawerAutoOpenCash,
    },
  };
}

export function validateNewTerminalPayload(
  payload: Record<string, unknown>,
  allTerminals: PosTerminal[]
): {
  valid: boolean;
  code?: string;
  error?: string;
  terminal?: Omit<PosTerminal, 'updatedAt' | 'lastConnectionAt'>;
} {
  const rawCode = String(payload.code || '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,30}$/.test(rawCode)) {
    return {
      valid: false,
      code: 'INVALID_TERMINAL_CODE',
      error:
        'Code terminal invalide (2-31 caractères alphanumériques/tirets, ex: REGISTER-01 ou C04).',
    };
  }

  if (allTerminals.some((t) => t.code.trim().toUpperCase() === rawCode)) {
    return {
      valid: false,
      code: 'DUPLICATE_TERMINAL_CODE',
      error: `Le code terminal "${rawCode}" existe déjà sur le réseau.`,
    };
  }

  const usedPosNumbers = new Set(allTerminals.map((t) => Number(t.posNumber)));
  let posNumber = payload.posNumber !== undefined ? Math.trunc(Number(payload.posNumber)) : 0;
  if (!posNumber) {
    posNumber = 1;
    while (usedPosNumbers.has(posNumber) && posNumber <= 99) {
      posNumber += 1;
    }
  }
  if (!Number.isFinite(posNumber) || posNumber < 1 || posNumber > 99) {
    return {
      valid: false,
      code: 'INVALID_POS_NUMBER',
      error: 'Numéro de poste invalide (1 à 99) ou capacité maximale atteinte.',
    };
  }
  if (usedPosNumbers.has(posNumber)) {
    return {
      valid: false,
      code: 'DUPLICATE_POS_NUMBER',
      error: `Le numéro de poste ${posNumber} est déjà utilisé par un autre terminal.`,
    };
  }

  const label = String(payload.name ?? payload.label ?? `Terminal ${rawCode}`).trim().slice(0, 120);
  if (!label) {
    return {
      valid: false,
      code: 'MISSING_TERMINAL_NAME',
      error: 'Nom du terminal obligatoire.',
    };
  }

  const candidateId = `TERM-${rawCode}`;
  if (allTerminals.some((t) => t.id.toUpperCase() === candidateId)) {
    return {
      valid: false,
      code: 'DUPLICATE_TERMINAL_ID',
      error: `L'identifiant ${candidateId} existe déjà.`,
    };
  }

  const defaultPrinterAddress =
    String(payload.printerAddress || '').trim() || `USB://ESCPOS/${rawCode}`;
  const template: PosTerminal = {
    id: candidateId,
    posNumber,
    code: rawCode,
    label,
    deviceType: 'PC',
    touchscreenEnabled: true,
    scannerMode: 'USB_HID_KEYBOARD',
    scannerSuffix: 'ENTER',
    scannerMaxInterKeyMs: 50,
    printerEnabled: true,
    printerModel: 'EPSON TM-T20III',
    printerTransport: 'USB',
    printerAddress: defaultPrinterAddress,
    paperWidth: '80mm',
    printerBaudRate: 9600,
    printerAutoCut: true,
    drawerConnection: 'PRINTER_RJ11',
    drawerRj11Pin: 2,
    drawerPulseOnMs: 100,
    drawerPulseOffMs: 100,
    drawerAutoOpenCash: true,
    active: payload.active !== undefined ? Boolean(payload.active) : true,
    lastConnectionAt: null,
    updatedAt: '',
  };

  const hwValidation = validateTerminalHardwarePayload(
    { ...payload, printerAddress: defaultPrinterAddress },
    template,
    allTerminals
  );
  if (!hwValidation.valid || !hwValidation.normalized) {
    return {
      valid: false,
      code: hwValidation.code,
      error: hwValidation.error,
    };
  }

  return {
    valid: true,
    terminal: {
      id: candidateId,
      posNumber,
      code: rawCode,
      label,
      ...hwValidation.normalized,
      active: payload.active !== undefined ? Boolean(payload.active) : true,
    },
  };
}


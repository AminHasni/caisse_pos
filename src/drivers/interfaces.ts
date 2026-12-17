/**
 * COUCHE 4 — INTERFACES ABSTRAITES DES PILOTES PÉRIPHÉRIQUES
 * ---------------------------------------------------------------------------
 * Modules séparés et interchangeables (ScannerDriver, PrinterDriver, CashDrawerDriver)
 * derrière des interfaces abstraites, avec implémentations réelles et simulées (Mock).
 *
 * Règle matérielle stricte :
 * - Chaque instance est liée à un unique terminal (`terminalId` / `posNumber`).
 * - `CashDrawerDriver` ne possède AUCUN port PC direct : il doit obligatoirement
 *   émettre l'impulsion ESC/POS RJ11 à travers le `PrinterDriver` du même terminal.
 */

import type {
  PosTerminal,
  PrinterPaperWidth,
  PrinterTransport,
  StoreConfig,
  Transaction,
} from '../types/pos';
import type { CompiledEscPosPayload } from '../utils/escposEngine';

export type DriverImplementationMode = 'REAL' | 'MOCK';

export type PeripheralConnectionState =
  | 'DISCONNECTED'
  | 'READY'
  | 'BUSY'
  | 'PAPER_OUT'
  | 'ERROR';

export interface PeripheralDriverStatus {
  driverName: string;
  driverMode: DriverImplementationMode;
  terminalId: string;
  terminalCode: string;
  posNumber: number;
  connectionState: PeripheralConnectionState;
  lastError?: string | null;
  lastActivityAt?: string | null;
}

export interface ScannerScanEvent {
  rawCode: string;
  normalizedCode: string;
  terminalId: string;
  timestamp: string;
  avgInterKeyMs: number;
  source: 'USB_HID_KEYBOARD' | 'MOCK_SCANNER';
}

export interface ScannerDriver {
  readonly kind: 'scanner';
  readonly mode: DriverImplementationMode;
  readonly terminalId: string;
  connect(): Promise<boolean>;
  disconnect(): Promise<void>;
  getStatus(): PeripheralDriverStatus;
  onScan(listener: (event: ScannerScanEvent) => void): () => void;
  setModalLocked(locked: boolean): void;
  simulateScan(rawBarcode: string): ScannerScanEvent | null;
  test(): Promise<{ ok: boolean; latencyMs: number; message: string }>;
}

export interface PrinterPrintRequest {
  jobId: string;
  terminal: PosTerminal;
  payload: CompiledEscPosPayload;
  kind: 'RECEIPT' | 'DUPLICATE' | 'SELF_TEST' | 'Z_REPORT' | 'DRAWER_KICK';
}

export interface PrinterPrintResult {
  ok: boolean;
  jobId: string;
  terminalId: string;
  transport: PrinterTransport;
  address: string;
  paperWidth: PrinterPaperWidth;
  byteLength: number;
  dispatchedMode: DriverImplementationMode;
  status: 'DISPATCHED' | 'QUEUED_OFFLINE' | 'REJECTED';
  error?: string;
}

export interface PrinterDriver {
  readonly kind: 'printer';
  readonly mode: DriverImplementationMode;
  readonly terminalId: string;
  readonly transport: PrinterTransport;
  readonly address: string;
  readonly paperWidth: PrinterPaperWidth;
  connect(): Promise<boolean>;
  disconnect(): Promise<void>;
  getStatus(): PeripheralDriverStatus;
  printRawEscPos(request: PrinterPrintRequest): Promise<PrinterPrintResult>;
  printTransaction(params: {
    jobId: string;
    terminal: PosTerminal;
    transaction: Transaction;
    storeConfig: StoreConfig;
    paperWidth?: PrinterPaperWidth;
    language?: 'fr' | 'ar';
    compact?: boolean;
    isDuplicate?: boolean;
  }): Promise<{ result: PrinterPrintResult; compiled: CompiledEscPosPayload }>;
  printSelfTest(params: {
    jobId: string;
    terminal: PosTerminal;
    storeName: string;
  }): Promise<{ result: PrinterPrintResult; compiled: CompiledEscPosPayload }>;
  test(): Promise<{ ok: boolean; latencyMs: number; message: string }>;
}

export interface CashDrawerOpenRequest {
  jobId: string;
  terminal: PosTerminal;
  reason: 'CASH_SALE' | 'MANAGER_MANUAL';
  pin?: 2 | 5;
  pulseOnMs?: number;
  pulseOffMs?: number;
}

export interface CashDrawerOpenResult {
  ok: boolean;
  jobId: string;
  terminalId: string;
  connection: 'PRINTER_RJ11';
  viaPrinterAddress: string;
  pin: 2 | 5;
  pulseHex: string;
  byteLength: number;
  dispatchedMode: DriverImplementationMode;
  status: 'DISPATCHED' | 'QUEUED_OFFLINE' | 'REJECTED';
  error?: string;
}

export interface CashDrawerDriver {
  readonly kind: 'drawer';
  readonly mode: DriverImplementationMode;
  readonly terminalId: string;
  readonly connection: 'PRINTER_RJ11';
  connect(): Promise<boolean>;
  disconnect(): Promise<void>;
  getStatus(): PeripheralDriverStatus & { drawerOpen: boolean };
  openViaPrinter(request: CashDrawerOpenRequest): Promise<CashDrawerOpenResult>;
  test(terminal: PosTerminal): Promise<{ ok: boolean; latencyMs: number; message: string }>;
}

export interface TerminalPeripheralDriverSet {
  terminal: PosTerminal;
  mode: DriverImplementationMode;
  scanner: ScannerDriver;
  printer: PrinterDriver;
  cashDrawer: CashDrawerDriver;
  disconnectAll(): Promise<void>;
}

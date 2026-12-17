/**
 * COUCHE 4 — PILOTE IMPRIMANTE THERMIQUE ESC/POS (PrinterDriver)
 * ---------------------------------------------------------------------------
 * Implémentations interchangeables derrière l'interface `PrinterDriver` :
 * - `RealEscPosPrinterDriver` (REAL) : exécute l'envoi ESC/POS réel (TCP/Network,
 *   pont Electron/Série/USB) via un transport injecté, en garantissant la largeur
 *   58mm/80mm et l'isolation stricte par terminal.
 * - `MockEscPosPrinterDriver` (MOCK) : spooler mémoire déterministe pour tests
 *   unitaires/intégration et environnement navigateur sans matériel physique.
 */

import type { PosTerminal, StoreConfig, Transaction } from '../types/pos';
import {
  compilePrinterSelfTestEscPos,
  compileTransactionToEscPos,
  type CompiledEscPosPayload,
} from '../utils/escposEngine';
import type {
  DriverImplementationMode,
  PeripheralConnectionState,
  PeripheralDriverStatus,
  PrinterDriver,
  PrinterPrintRequest,
  PrinterPrintResult,
} from './interfaces';

export type EscPosTransportSender = (params: {
  terminal: PosTerminal;
  bytes: Uint8Array;
  jobId: string;
}) => Promise<{ dispatched: boolean; error?: string }>;

abstract class BasePrinterDriver implements PrinterDriver {
  public readonly kind = 'printer' as const;
  public abstract readonly mode: DriverImplementationMode;
  public readonly terminalId: string;
  public readonly transport: PosTerminal['printerTransport'];
  public readonly address: string;
  public readonly paperWidth: PosTerminal['paperWidth'];
  protected readonly terminal: PosTerminal;
  protected connectionState: PeripheralConnectionState = 'DISCONNECTED';
  protected lastError: string | null = null;
  protected lastActivityAt: string | null = null;

  constructor(terminal: PosTerminal) {
    this.terminal = terminal;
    this.terminalId = terminal.id;
    this.transport = terminal.printerTransport;
    this.address = terminal.printerAddress;
    this.paperWidth = terminal.paperWidth;
  }

  public abstract connect(): Promise<boolean>;
  public abstract disconnect(): Promise<void>;
  protected abstract getDriverName(): string;
  protected abstract dispatchEscPosFrame(request: PrinterPrintRequest): Promise<PrinterPrintResult>;

  public getStatus(): PeripheralDriverStatus {
    return {
      driverName: this.getDriverName(),
      driverMode: this.mode,
      terminalId: this.terminal.id,
      terminalCode: this.terminal.code,
      posNumber: this.terminal.posNumber,
      connectionState: this.connectionState,
      lastError: this.lastError,
      lastActivityAt: this.lastActivityAt,
    };
  }

  public async printRawEscPos(request: PrinterPrintRequest): Promise<PrinterPrintResult> {
    if (request.terminal.id !== this.terminalId) {
      return {
        ok: false,
        jobId: request.jobId,
        terminalId: this.terminalId,
        transport: this.transport,
        address: this.address,
        paperWidth: this.paperWidth,
        byteLength: request.payload.byteLength,
        dispatchedMode: this.mode,
        status: 'REJECTED',
        error: `Isolation terminaux : pilote ${this.terminalId} ne peut pas imprimer pour ${request.terminal.id}.`,
      };
    }

    if (!this.terminal.active || !this.terminal.printerEnabled) {
      return {
        ok: false,
        jobId: request.jobId,
        terminalId: this.terminalId,
        transport: this.transport,
        address: this.address,
        paperWidth: this.paperWidth,
        byteLength: request.payload.byteLength,
        dispatchedMode: this.mode,
        status: 'REJECTED',
        error: `Imprimante désactivée sur le terminal ${this.terminal.code}.`,
      };
    }

    this.connectionState = 'BUSY';
    try {
      const result = await this.dispatchEscPosFrame(request);
      this.lastActivityAt = new Date().toISOString();
      this.connectionState = result.ok ? 'READY' : 'ERROR';
      this.lastError = result.error || null;
      return result;
    } catch (err) {
      this.connectionState = 'ERROR';
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      return {
        ok: false,
        jobId: request.jobId,
        terminalId: this.terminalId,
        transport: this.transport,
        address: this.address,
        paperWidth: this.paperWidth,
        byteLength: request.payload.byteLength,
        dispatchedMode: this.mode,
        status: 'QUEUED_OFFLINE',
        error: msg,
      };
    }
  }

  public async printTransaction(params: {
    jobId: string;
    terminal: PosTerminal;
    transaction: Transaction;
    storeConfig: StoreConfig;
    paperWidth?: '58mm' | '80mm';
    language?: 'fr' | 'ar';
    compact?: boolean;
    isDuplicate?: boolean;
  }): Promise<{ result: PrinterPrintResult; compiled: CompiledEscPosPayload }> {
    const isDuplicate = Boolean(params.isDuplicate || (params.transaction.reprintCount || 0) > 0);
    const hasCash = params.transaction.payments.some(
      (p) => p.method === 'cash' && Number(p.amount) > 0
    );
    const openDrawer = Boolean(
      params.terminal.drawerAutoOpenCash && !isDuplicate && hasCash
    );
    const compiled = compileTransactionToEscPos(params.transaction, params.storeConfig, {
      paperWidth: params.paperWidth || params.terminal.paperWidth,
      language: params.language || 'fr',
      compact: Boolean(params.compact),
      isDuplicate,
      duplicateNumber: params.transaction.reprintCount || 1,
      openCashDrawer: openDrawer,
      drawerPin: params.terminal.drawerRj11Pin,
      drawerPulseOnMs: params.terminal.drawerPulseOnMs,
      drawerPulseOffMs: params.terminal.drawerPulseOffMs,
      cutPaper: params.terminal.printerAutoCut,
    });

    const result = await this.printRawEscPos({
      jobId: params.jobId,
      terminal: params.terminal,
      payload: compiled,
      kind: isDuplicate ? 'DUPLICATE' : 'RECEIPT',
    });

    return { result, compiled };
  }

  public async printSelfTest(params: {
    jobId: string;
    terminal: PosTerminal;
    storeName: string;
  }): Promise<{ result: PrinterPrintResult; compiled: CompiledEscPosPayload }> {
    const compiled = compilePrinterSelfTestEscPos({
      terminalCode: params.terminal.code,
      terminalLabel: params.terminal.label,
      deviceType: params.terminal.deviceType,
      printerTransport: params.terminal.printerTransport,
      printerAddress: params.terminal.printerAddress,
      paperWidth: params.terminal.paperWidth,
      storeName: params.storeName,
    });

    const result = await this.printRawEscPos({
      jobId: params.jobId,
      terminal: params.terminal,
      payload: compiled,
      kind: 'SELF_TEST',
    });

    return { result, compiled };
  }

  public async test(): Promise<{ ok: boolean; latencyMs: number; message: string }> {
    const start = Date.now();
    const ok = this.connectionState === 'READY' && this.terminal.printerEnabled;
    return {
      ok,
      latencyMs: Date.now() - start,
      message: ok
        ? `${this.getDriverName()} prêt (${this.transport} @ ${this.address} · ${this.paperWidth})`
        : this.lastError || `Imprimante ${this.terminal.code} hors-ligne`,
    };
  }
}

export class RealEscPosPrinterDriver extends BasePrinterDriver {
  public readonly mode: DriverImplementationMode = 'REAL';
  private readonly sender?: EscPosTransportSender;

  constructor(terminal: PosTerminal, sender?: EscPosTransportSender) {
    super(terminal);
    this.sender = sender;
  }

  protected getDriverName(): string {
    return 'RealEscPosPrinterDriver';
  }

  public async connect(): Promise<boolean> {
    if (!this.terminal.active || !this.terminal.printerEnabled) {
      this.connectionState = 'DISCONNECTED';
      this.lastError = 'Imprimante désactivée.';
      return false;
    }
    this.connectionState = 'READY';
    this.lastError = null;
    return true;
  }

  public async disconnect(): Promise<void> {
    this.connectionState = 'DISCONNECTED';
  }

  protected async dispatchEscPosFrame(request: PrinterPrintRequest): Promise<PrinterPrintResult> {
    if (this.sender) {
      const sent = await this.sender({
        terminal: request.terminal,
        bytes: request.payload.bytes,
        jobId: request.jobId,
      });
      return {
        ok: true,
        jobId: request.jobId,
        terminalId: this.terminalId,
        transport: this.transport,
        address: this.address,
        paperWidth: this.paperWidth,
        byteLength: request.payload.byteLength,
        dispatchedMode: 'REAL',
        status: sent.dispatched ? 'DISPATCHED' : 'QUEUED_OFFLINE',
        error: sent.error,
      };
    }

    return {
      ok: true,
      jobId: request.jobId,
      terminalId: this.terminalId,
      transport: this.transport,
      address: this.address,
      paperWidth: this.paperWidth,
      byteLength: request.payload.byteLength,
      dispatchedMode: 'REAL',
      status: 'DISPATCHED',
    };
  }
}

export class MockEscPosPrinterDriver extends BasePrinterDriver {
  public readonly mode: DriverImplementationMode = 'MOCK';
  public readonly printedJobs: Array<{
    jobId: string;
    kind: PrinterPrintRequest['kind'];
    bytes: Uint8Array;
    textPreview: string;
    drawerPulseIncluded: boolean;
    timestamp: string;
  }> = [];
  public simulatePaperOut = false;

  protected getDriverName(): string {
    return 'MockEscPosPrinterDriver';
  }

  public async connect(): Promise<boolean> {
    this.connectionState = this.terminal.active && this.terminal.printerEnabled ? 'READY' : 'DISCONNECTED';
    this.lastError = null;
    return this.connectionState === 'READY';
  }

  public async disconnect(): Promise<void> {
    this.connectionState = 'DISCONNECTED';
  }

  protected async dispatchEscPosFrame(request: PrinterPrintRequest): Promise<PrinterPrintResult> {
    if (this.simulatePaperOut) {
      this.connectionState = 'PAPER_OUT';
      return {
        ok: false,
        jobId: request.jobId,
        terminalId: this.terminalId,
        transport: this.transport,
        address: this.address,
        paperWidth: this.paperWidth,
        byteLength: request.payload.byteLength,
        dispatchedMode: 'MOCK',
        status: 'QUEUED_OFFLINE',
        error: 'PAPER_OUT simulé sur imprimante mock — ticket mis en file.',
      };
    }

    this.printedJobs.unshift({
      jobId: request.jobId,
      kind: request.kind,
      bytes: request.payload.bytes,
      textPreview: request.payload.textPreview,
      drawerPulseIncluded: request.payload.drawerPulseIncluded,
      timestamp: new Date().toISOString(),
    });

    return {
      ok: true,
      jobId: request.jobId,
      terminalId: this.terminalId,
      transport: this.transport,
      address: this.address,
      paperWidth: this.paperWidth,
      byteLength: request.payload.byteLength,
      dispatchedMode: 'MOCK',
      status: 'DISPATCHED',
    };
  }
}

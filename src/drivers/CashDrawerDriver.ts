/**
 * COUCHE 4 — PILOTE TIROIR-CAISSE RJ11 (CashDrawerDriver)
 * ---------------------------------------------------------------------------
 * Règle matérielle absolue :
 * - Aucun tiroir-caisse n'est connecté directement au PC/Tablette.
 * - Le tiroir-caisse est exclusivement relié par câble RJ11 à l'imprimante ESC/POS
 *   du MÊME terminal (`PRINTER_RJ11`), et s'ouvre uniquement par impulsion `ESC p` (0x1B 0x70).
 */

import type { PosTerminal } from '../types/pos';
import { compileDrawerPulseEscPos } from '../utils/escposEngine';
import type {
  CashDrawerDriver,
  CashDrawerOpenRequest,
  CashDrawerOpenResult,
  DriverImplementationMode,
  PeripheralConnectionState,
  PeripheralDriverStatus,
  PrinterDriver,
} from './interfaces';

abstract class BaseRj11CashDrawerDriver implements CashDrawerDriver {
  public readonly kind = 'drawer' as const;
  public abstract readonly mode: DriverImplementationMode;
  public readonly terminalId: string;
  public readonly connection = 'PRINTER_RJ11' as const;
  protected readonly terminal: PosTerminal;
  protected readonly boundPrinter: PrinterDriver;
  protected connectionState: PeripheralConnectionState = 'DISCONNECTED';
  protected drawerOpen = false;
  protected lastError: string | null = null;
  protected lastActivityAt: string | null = null;

  constructor(terminal: PosTerminal, boundPrinter: PrinterDriver) {
    if (boundPrinter.terminalId !== terminal.id) {
      throw new Error(
        `ISOLATION TERMINAUX : le tiroir ${terminal.id} ne peut pas être relié à l'imprimante de ${boundPrinter.terminalId}.`
      );
    }
    this.terminal = terminal;
    this.terminalId = terminal.id;
    this.boundPrinter = boundPrinter;
  }

  protected abstract getDriverName(): string;

  public async connect(): Promise<boolean> {
    if (this.terminal.drawerConnection !== 'PRINTER_RJ11') {
      this.connectionState = 'ERROR';
      this.lastError = 'Connexion directe PC interdite : RJ11 via imprimante obligatoire.';
      return false;
    }
    const printerReady = await this.boundPrinter.connect();
    this.connectionState = printerReady ? 'READY' : 'DISCONNECTED';
    this.lastError = printerReady ? null : 'Imprimante RJ11 hôte déconnectée.';
    return printerReady;
  }

  public async disconnect(): Promise<void> {
    this.connectionState = 'DISCONNECTED';
    this.drawerOpen = false;
  }

  public getStatus(): PeripheralDriverStatus & { drawerOpen: boolean } {
    return {
      driverName: this.getDriverName(),
      driverMode: this.mode,
      terminalId: this.terminal.id,
      terminalCode: this.terminal.code,
      posNumber: this.terminal.posNumber,
      connectionState: this.connectionState,
      lastError: this.lastError,
      lastActivityAt: this.lastActivityAt,
      drawerOpen: this.drawerOpen,
    };
  }

  public async openViaPrinter(request: CashDrawerOpenRequest): Promise<CashDrawerOpenResult> {
    if (request.terminal.id !== this.terminalId || this.boundPrinter.terminalId !== this.terminalId) {
      return {
        ok: false,
        jobId: request.jobId,
        terminalId: this.terminalId,
        connection: 'PRINTER_RJ11',
        viaPrinterAddress: this.boundPrinter.address,
        pin: request.pin ?? this.terminal.drawerRj11Pin,
        pulseHex: '',
        byteLength: 0,
        dispatchedMode: this.mode,
        status: 'REJECTED',
        error: `Isolation terminaux violée : le terminal ${request.terminal.id} ne peut pas piloter le tiroir ${this.terminalId}.`,
      };
    }

    if (request.terminal.drawerConnection !== 'PRINTER_RJ11') {
      return {
        ok: false,
        jobId: request.jobId,
        terminalId: this.terminalId,
        connection: 'PRINTER_RJ11',
        viaPrinterAddress: this.boundPrinter.address,
        pin: request.pin ?? this.terminal.drawerRj11Pin,
        pulseHex: '',
        byteLength: 0,
        dispatchedMode: this.mode,
        status: 'REJECTED',
        error: 'Connexion PC directe interdite : ouverture tiroir uniquement par impulsion RJ11 imprimante.',
      };
    }

    const pin = request.pin ?? request.terminal.drawerRj11Pin;
    const compiled = compileDrawerPulseEscPos({
      terminalCode: request.terminal.code,
      printerAddress: request.terminal.printerAddress,
      pin,
      onMs: request.pulseOnMs ?? request.terminal.drawerPulseOnMs,
      offMs: request.pulseOffMs ?? request.terminal.drawerPulseOffMs,
    });

    const printResult = await this.boundPrinter.printRawEscPos({
      jobId: request.jobId,
      terminal: request.terminal,
      payload: compiled,
      kind: 'DRAWER_KICK',
    });

    const pulseHex = compiled.hexLines[0] || '';
    if (printResult.ok) {
      this.drawerOpen = true;
      this.lastActivityAt = new Date().toISOString();
      this.lastError = null;
    } else {
      this.lastError = printResult.error || 'Échec envoi impulsion RJ11';
    }

    return {
      ok: printResult.ok,
      jobId: request.jobId,
      terminalId: this.terminalId,
      connection: 'PRINTER_RJ11',
      viaPrinterAddress: printResult.address,
      pin,
      pulseHex,
      byteLength: compiled.byteLength,
      dispatchedMode: this.mode,
      status: printResult.status,
      error: printResult.error,
    };
  }

  public async test(terminal: PosTerminal): Promise<{ ok: boolean; latencyMs: number; message: string }> {
    const start = Date.now();
    const ok =
      terminal.id === this.terminalId &&
      terminal.drawerConnection === 'PRINTER_RJ11' &&
      this.boundPrinter.getStatus().connectionState === 'READY';
    return {
      ok,
      latencyMs: Date.now() - start,
      message: ok
        ? `${this.getDriverName()} prêt (RJ11 Pin ${terminal.drawerRj11Pin} via ${this.boundPrinter.address})`
        : this.lastError || `Tiroir RJ11 ${terminal.code} indisponible`,
    };
  }
}

export class PrinterRj11CashDrawerDriver extends BaseRj11CashDrawerDriver {
  public readonly mode: DriverImplementationMode = 'REAL';

  protected getDriverName(): string {
    return 'PrinterRj11CashDrawerDriver';
  }
}

export class MockCashDrawerDriver extends BaseRj11CashDrawerDriver {
  public readonly mode: DriverImplementationMode = 'MOCK';
  public pulseCount = 0;

  protected getDriverName(): string {
    return 'MockCashDrawerDriver';
  }

  public override async openViaPrinter(
    request: CashDrawerOpenRequest
  ): Promise<CashDrawerOpenResult> {
    const res = await super.openViaPrinter(request);
    if (res.ok) {
      this.pulseCount += 1;
    }
    return res;
  }

  public simulatePhysicalClose(): void {
    this.drawerOpen = false;
  }
}

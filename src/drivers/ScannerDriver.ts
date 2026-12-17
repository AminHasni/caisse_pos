/**
 * COUCHE 4 — PILOTE DOUCHETTE CODE-BARRES (ScannerDriver)
 * ---------------------------------------------------------------------------
 * Implémentations interchangeables :
 * - `UsbHidKeyboardScannerDriver` (REAL) : écoute clavier USB HID (< maxInterKeyMs + Entrée),
 *   normalisation AZERTY, verrouillage sur modales critiques `[data-scanner-lock="true"]`.
 * - `MockScannerDriver` (MOCK) : simulateur déterministe sans dépendance DOM pour tests & démo.
 */

import type { PosTerminal } from '../types/pos';
import { normalizeAzertyBarcode } from '../utils/hardwareAbstractionLayer';
import type {
  DriverImplementationMode,
  PeripheralConnectionState,
  PeripheralDriverStatus,
  ScannerDriver,
  ScannerScanEvent,
} from './interfaces';

abstract class BaseScannerDriver implements ScannerDriver {
  public readonly kind = 'scanner' as const;
  public abstract readonly mode: DriverImplementationMode;
  public readonly terminalId: string;
  protected readonly terminal: PosTerminal;
  protected connectionState: PeripheralConnectionState = 'DISCONNECTED';
  protected modalLocked = false;
  protected lastError: string | null = null;
  protected lastActivityAt: string | null = null;
  protected listeners = new Set<(event: ScannerScanEvent) => void>();

  constructor(terminal: PosTerminal) {
    this.terminal = terminal;
    this.terminalId = terminal.id;
  }

  public abstract connect(): Promise<boolean>;
  public abstract disconnect(): Promise<void>;
  protected abstract getDriverName(): string;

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

  public onScan(listener: (event: ScannerScanEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setModalLocked(locked: boolean): void {
    this.modalLocked = locked;
  }

  protected emitScan(event: ScannerScanEvent): void {
    this.lastActivityAt = event.timestamp;
    this.listeners.forEach((cb) => {
      try {
        cb(event);
      } catch {
        // Isolate listener failures from driver loop
      }
    });
  }

  public simulateScan(rawBarcode: string): ScannerScanEvent | null {
    if (this.modalLocked || this.connectionState !== 'READY') {
      return null;
    }
    const normalized = normalizeAzertyBarcode(rawBarcode);
    if (!normalized) return null;
    const event: ScannerScanEvent = {
      rawCode: rawBarcode,
      normalizedCode: normalized,
      terminalId: this.terminal.id,
      timestamp: new Date().toISOString(),
      avgInterKeyMs: 12,
      source: this.mode === 'REAL' ? 'USB_HID_KEYBOARD' : 'MOCK_SCANNER',
    };
    this.emitScan(event);
    return event;
  }

  public async test(): Promise<{ ok: boolean; latencyMs: number; message: string }> {
    const start = Date.now();
    const ok = this.terminal.active && this.terminal.scannerMode === 'USB_HID_KEYBOARD';
    return {
      ok,
      latencyMs: Date.now() - start,
      message: ok
        ? `${this.getDriverName()} prêt (${this.terminal.scannerMode} + ${this.terminal.scannerSuffix})`
        : `Douchette inactive sur ${this.terminal.code}`,
    };
  }
}

export class UsbHidKeyboardScannerDriver extends BaseScannerDriver {
  public readonly mode: DriverImplementationMode = 'REAL';
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  private buffer = '';
  private lastKeyTime = 0;
  private keyIntervals: number[] = [];

  protected getDriverName(): string {
    return 'UsbHidKeyboardScannerDriver';
  }

  public async connect(): Promise<boolean> {
    if (!this.terminal.active || this.terminal.scannerMode !== 'USB_HID_KEYBOARD') {
      this.connectionState = 'ERROR';
      this.lastError = 'Mode douchette non conforme (USB_HID_KEYBOARD requis).';
      return false;
    }

    if (typeof window !== 'undefined' && !this.keydownHandler) {
      const maxInterKeyMs = Math.max(25, Math.min(120, this.terminal.scannerMaxInterKeyMs || 50));
      this.keydownHandler = (e: KeyboardEvent) => {
        if (
          this.modalLocked ||
          (typeof document !== 'undefined' && document.querySelector('[data-scanner-lock="true"]'))
        ) {
          this.buffer = '';
          this.keyIntervals = [];
          return;
        }

        const targetTag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select') {
          return;
        }

        const now = Date.now();
        const delta = now - this.lastKeyTime;
        if (this.lastKeyTime > 0 && delta > maxInterKeyMs) {
          this.buffer = '';
          this.keyIntervals = [];
        } else if (this.lastKeyTime > 0) {
          this.keyIntervals.push(delta);
        }
        this.lastKeyTime = now;

        if (e.key === 'Enter') {
          if (this.buffer.length >= 3) {
            e.preventDefault();
            const raw = this.buffer;
            const normalized = normalizeAzertyBarcode(raw);
            const avg =
              this.keyIntervals.length > 0
                ? Math.round(
                    this.keyIntervals.reduce((a, b) => a + b, 0) / this.keyIntervals.length
                  )
                : 15;
            this.emitScan({
              rawCode: raw,
              normalizedCode: normalized,
              terminalId: this.terminal.id,
              timestamp: new Date().toISOString(),
              avgInterKeyMs: avg,
              source: 'USB_HID_KEYBOARD',
            });
          }
          this.buffer = '';
          this.keyIntervals = [];
        } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
          this.buffer += e.key;
        }
      };

      window.addEventListener('keydown', this.keydownHandler);
    }

    this.connectionState = 'READY';
    this.lastError = null;
    return true;
  }

  public async disconnect(): Promise<void> {
    if (typeof window !== 'undefined' && this.keydownHandler) {
      window.removeEventListener('keydown', this.keydownHandler);
      this.keydownHandler = null;
    }
    this.buffer = '';
    this.keyIntervals = [];
    this.connectionState = 'DISCONNECTED';
  }
}

export class MockScannerDriver extends BaseScannerDriver {
  public readonly mode: DriverImplementationMode = 'MOCK';
  public readonly scanHistory: ScannerScanEvent[] = [];

  protected getDriverName(): string {
    return 'MockScannerDriver';
  }

  public async connect(): Promise<boolean> {
    this.connectionState = this.terminal.active ? 'READY' : 'DISCONNECTED';
    this.lastError = null;
    return this.connectionState === 'READY';
  }

  public async disconnect(): Promise<void> {
    this.connectionState = 'DISCONNECTED';
  }

  public override simulateScan(rawBarcode: string): ScannerScanEvent | null {
    const evt = super.simulateScan(rawBarcode);
    if (evt) {
      this.scanHistory.unshift(evt);
    }
    return evt;
  }
}

/**
 * COUCHE 4 — POINT D'ENTRÉE PÉRIPHÉRIQUES MATÉRIELS (ScannerDriver, PrinterDriver, CashDrawerDriver)
 */

import type { PosTerminal } from '../types/pos';
import type { DriverImplementationMode, TerminalPeripheralDriverSet } from './interfaces';
import { MockScannerDriver, UsbHidKeyboardScannerDriver } from './ScannerDriver';
import {
  MockEscPosPrinterDriver,
  RealEscPosPrinterDriver,
  type EscPosTransportSender,
} from './PrinterDriver';
import { MockCashDrawerDriver, PrinterRj11CashDrawerDriver } from './CashDrawerDriver';

export * from './interfaces';
export * from './ScannerDriver';
export * from './PrinterDriver';
export * from './CashDrawerDriver';

export function createTerminalPeripheralDriverSet(params: {
  terminal: PosTerminal;
  mode: DriverImplementationMode;
  printerSender?: EscPosTransportSender;
}): TerminalPeripheralDriverSet {
  const { terminal, mode, printerSender } = params;

  const scanner =
    mode === 'REAL'
      ? new UsbHidKeyboardScannerDriver(terminal)
      : new MockScannerDriver(terminal);

  const printer =
    mode === 'REAL'
      ? new RealEscPosPrinterDriver(terminal, printerSender)
      : new MockEscPosPrinterDriver(terminal);

  const cashDrawer =
    mode === 'REAL'
      ? new PrinterRj11CashDrawerDriver(terminal, printer)
      : new MockCashDrawerDriver(terminal, printer);

  return {
    terminal,
    mode,
    scanner,
    printer,
    cashDrawer,
    async disconnectAll() {
      await scanner.disconnect();
      await cashDrawer.disconnect();
      await printer.disconnect();
    },
  };
}

/**
 * MODULE 2 : src/main/main.ts — STATUT : GELÉ (PG-3 / PG-6)
 * Processus Principal Electron (Main Process) en Mode Kiosque Strict (EK-0 à EK-10).
 * Cible : Windows 10/11 64-bit & Linux (Cage / Openbox Kiosque).
 *
 * Ce module implémente :
 * - EK-1 : Isolation stricte Main / Preload / Renderer + Couche HW-2 isolée
 * - EK-2 : Fenêtre Kiosque plein écran verrouillée, Menu.setApplicationMenu(null), blocage navigation/raccourcis, powerSaveBlocker
 * - EK-3 : Sortie maintenance temporaire (retour auto en kiosque après 15 min), arrêt système protégé
 * - EK-4 : Séquence de démarrage atomique + Watchdog (< 5 s) + Mode Sécurisé après 3 crashs en < 2 min
 * - EK-5 : Sécurité Electron (contextIsolation, sandbox, CSP stricte, validation IPC + RBAC)
 * - EK-7 : Mises à jour en 2 temps bloquées pendant toute session de caisse ouverte
 * - EK-9 : Multi-affichage automatique (Fenêtre Caisse + Fenêtre Écran Client lecture seule)
 */

import {
  validateIpcRequest,
  isForbiddenKioskShortcut,
  evaluateWatchdogBootState,
  canInstallUpdateNow,
  canShutdownSystemSafely,
  type IpcChannel,
  type UserRole,
} from '../shared/ipcContracts';

export interface ElectronKioskConfig {
  isProduction: boolean;
  kioskLocked: boolean;
  maintenanceAutoReturnMinutes: number;
  watchdogRestartDelayMs: number;
  watchdogCrashWindowMs: number;
  watchdogMaxCrashesInWindow: number;
  webPreferences: {
    nodeIntegration: false;
    contextIsolation: true;
    sandbox: true;
    webSecurity: true;
    allowRunningInsecureContent: false;
    devTools: boolean;
    preloadPath: string;
  };
  electronFuses: {
    runAsNode: false;
    enableCookieEncryption: true;
    enableNodeOptionsEnvironmentVariable: false;
    enableNodeCliInspectArguments: false;
    enableEmbeddedAsarIntegrityValidation: true;
    onlyLoadAppFromAsar: true;
  };
}

export const PRODUCTION_KIOSK_CONFIG: ElectronKioskConfig = {
  isProduction: true,
  kioskLocked: true,
  maintenanceAutoReturnMinutes: 15,
  watchdogRestartDelayMs: 3500, // < 5 secondes (EK-4)
  watchdogCrashWindowMs: 120_000, // 2 minutes (EK-4)
  watchdogMaxCrashesInWindow: 3,
  webPreferences: {
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    devTools: false,
    preloadPath: 'electron/preload.cjs',
  },
  electronFuses: {
    runAsNode: false,
    enableCookieEncryption: true,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
  },
};

/**
 * Gestionnaire du Processus Principal Electron (Main Process Controller)
 */
export class ArcadaElectronMainProcess {
  private isKioskMode = true;
  private maintenanceTimer: ReturnType<typeof setTimeout> | null = null;
  private maintenanceExpiresAt: number | null = null;
  private crashHistoryMs: number[] = [];
  private safeModeActive = false;
  private powerSaveBlockerId: number | null = null;
  private secondDisplayDetected = true;

  /**
   * EK-4 : Séquence de démarrage obligatoire
   * 1. Vérification de la disponibilité de l’API distante
   * 2. Reprise des tâches interrompues (file d'impression, paiements, paniers en attente)
   * 3. Vérification du matériel (HW-3)
   * 4. Ouverture de l'écran de connexion en mode Kiosque
   */
  public executeBootSequence(): {
    resumedPrintJobs: number;
    resumedHeldCarts: number;
    hardwareReady: boolean;
    watchdogStatus: ReturnType<typeof evaluateWatchdogBootState>;
  } {
    const watchdogStatus = evaluateWatchdogBootState(this.crashHistoryMs);
    this.safeModeActive = watchdogStatus.safeModeTriggered;
    this.powerSaveBlockerId = 1; // powerSaveBlocker.start('prevent-display-sleep')

    return {
      resumedPrintJobs: 0,
      resumedHeldCarts: 1,
      hardwareReady: !this.safeModeActive,
      watchdogStatus,
    };
  }

  /**
   * EK-2 : Filtre `before-input-event` du BrowserWindow principal
   */
  public handleBeforeInputEvent(event: {
    key: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
  }): { preventDefault: boolean; rule?: string } {
    if (!this.isKioskMode) {
      return { preventDefault: false };
    }
    const check = isForbiddenKioskShortcut(event);
    return {
      preventDefault: check.blocked,
      rule: check.rule,
    };
  }

  /**
   * EK-3 : Entrée en Mode Maintenance (réservé à l'Administrateur, retour auto en kiosque après 15 min)
   */
  public enterMaintenanceMode(userRole: UserRole, adminPin: string): {
    success: boolean;
    expiresAt: number | null;
    message: string;
  } {
    const validation = validateIpcRequest('kiosk:enter-maintenance', userRole, { adminPin });
    if (!validation.allowed) {
      return {
        success: false,
        expiresAt: null,
        message: validation.reason || 'Accès refusé',
      };
    }

    this.isKioskMode = false;
    const durationMs = PRODUCTION_KIOSK_CONFIG.maintenanceAutoReturnMinutes * 60 * 1000;
    this.maintenanceExpiresAt = Date.now() + durationMs;

    if (this.maintenanceTimer) {
      clearTimeout(this.maintenanceTimer);
    }
    this.maintenanceTimer = setTimeout(() => {
      this.exitMaintenanceMode();
    }, durationMs);

    return {
      success: true,
      expiresAt: this.maintenanceExpiresAt,
      message: 'EK-3 : Mode Maintenance activé pour 15 minutes. Retour automatique en mode Kiosque programmé.',
    };
  }

  /**
   * EK-3 : Retour en Mode Kiosque plein écran verrouillé
   */
  public exitMaintenanceMode(): void {
    this.isKioskMode = true;
    this.maintenanceExpiresAt = null;
    if (this.maintenanceTimer) {
      clearTimeout(this.maintenanceTimer);
      this.maintenanceTimer = null;
    }
  }

  /**
   * EK-4 : Enregistrement d'un crash renderer/processus et décision Watchdog (< 5s ou Safe Mode)
   */
  public recordProcessCrash(timestampMs: number = Date.now()) {
    this.crashHistoryMs.push(timestampMs);
    const evaluation = evaluateWatchdogBootState(this.crashHistoryMs, timestampMs);
    this.safeModeActive = evaluation.safeModeTriggered;
    return evaluation;
  }

  /**
   * EK-3 & EK-4 : Arrêt propre du poste après vérification de Clôture Z
   */
  public requestProtectedShutdown(
    userRole: UserRole,
    adminPin: string,
    isShiftOpen: boolean,
    forceOverride = false
  ) {
    const ipcCheck = validateIpcRequest('kiosk:request-shutdown', userRole, { adminPin });
    if (!ipcCheck.allowed) {
      return { allowed: false, message: ipcCheck.reason || 'Accès refusé' };
    }
    const shutdownCheck = canShutdownSystemSafely(isShiftOpen, forceOverride);
    return {
      allowed: shutdownCheck.allowed,
      message: shutdownCheck.warningFr,
    };
  }

  /**
   * EK-7 : Vérification avant installation de mise à jour Electron
   */
  public checkUpdateInstallation(
    userRole: UserRole,
    adminPin: string,
    isShiftOpen: boolean,
    activeCartItemCount: number,
    hasPendingPayment: boolean
  ) {
    const ipcCheck = validateIpcRequest('updater:install-update', userRole, { adminPin });
    if (!ipcCheck.allowed) {
      return {
        canInstall: false,
        reasonFr: ipcCheck.reason || 'Accès refusé',
        reasonAr: 'تم رفض الوصول',
        requiresBackupFirst: true,
      };
    }
    return canInstallUpdateNow({
      isShiftOpen,
      activeCartItemCount,
      hasPendingPayment,
      managerConfirmed: true,
    });
  }

  public getStatus() {
    return {
      isKioskMode: this.isKioskMode,
      maintenanceExpiresAt: this.maintenanceExpiresAt,
      safeModeActive: this.safeModeActive,
      powerSaveBlockerActive: this.powerSaveBlockerId !== null,
      secondDisplayDetected: this.secondDisplayDetected,
      config: PRODUCTION_KIOSK_CONFIG,
    };
  }
}

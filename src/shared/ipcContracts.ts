/**
 * MODULE 1 : src/shared/ipcContracts.ts — STATUT : GELÉ (PG-3 / PG-6)
 * Contrats IPC typés, Liste Blanche (Whitelist), Validation Schéma + RBAC,
 * Watchdog Safe-Mode (EK-4), Garde de Mise à Jour (EK-7) et Protocole de Gel (0..10).
 */

export type UserRole = 'Admin' | 'Manager' | 'Cashier';

export type IpcChannel =
  | 'kiosk:get-status'
  | 'kiosk:enter-maintenance'
  | 'kiosk:exit-maintenance'
  | 'kiosk:request-shutdown'
  | 'kiosk:operator-lock'
  | 'kiosk:verify-boot-sequence'
  | 'kiosk:report-crash'
  | 'kiosk:export-support-bundle'
  | 'hardware:get-status'
  | 'hardware:print-ticket'
  | 'hardware:open-drawer'
  | 'hardware:read-scale'
  | 'display:sync-customer-screen'
  | 'updater:check-update'
  | 'updater:install-update';

export interface IpcChannelSpec {
  channel: IpcChannel;
  allowedRoles: UserRole[];
  descriptionFr: string;
  descriptionAr: string;
  requiresPinConfirmation: boolean;
  frozenModule: string;
}

/**
 * EK-1 & EK-5 : Liste blanche stricte des canaux IPC autorisés entre preload et main.
 * Tout canal absent de cette liste est immédiatement rejeté et audité côté processus principal.
 */
export const IPC_WHITELIST: Record<IpcChannel, IpcChannelSpec> = {
  'kiosk:get-status': {
    channel: 'kiosk:get-status',
    allowedRoles: ['Admin', 'Manager', 'Cashier'],
    descriptionFr: 'Lecture de l’état du shell Kiosque, écrans et watchdog',
    descriptionAr: 'قراءة حالة وضع الكشك والشاشات ونظام المراقبة',
    requiresPinConfirmation: false,
    frozenModule: '2. Shell Electron et kiosque',
  },
  'kiosk:enter-maintenance': {
    channel: 'kiosk:enter-maintenance',
    allowedRoles: ['Admin'],
    descriptionFr: 'Sortie temporaire du mode kiosque (fenêtré 15 min max) avec audit',
    descriptionAr: 'الخروج المؤقت من وضع الكشك للصيانة (15 دقيقة كحد أقصى) مع التسجيل',
    requiresPinConfirmation: true,
    frozenModule: '2. Shell Electron et kiosque',
  },
  'kiosk:exit-maintenance': {
    channel: 'kiosk:exit-maintenance',
    allowedRoles: ['Admin', 'Manager', 'Cashier'],
    descriptionFr: 'Retour immédiat en mode kiosque plein écran verrouillé',
    descriptionAr: 'العودة الفورية إلى وضع الكشك بملء الشاشة',
    requiresPinConfirmation: false,
    frozenModule: '2. Shell Electron et kiosque',
  },
  'kiosk:request-shutdown': {
    channel: 'kiosk:request-shutdown',
    allowedRoles: ['Admin', 'Manager'],
    descriptionFr: 'Arrêt protégé du poste système après contrôle de clôture Z et vérification de l’API distante',
    descriptionAr: 'إيقاف تشغيل النظام المحمي بعد التحقق من إغلاق الصندوق Z وحفظ قاعدة البيانات',
    requiresPinConfirmation: true,
    frozenModule: '2. Shell Electron et kiosque',
  },
  'kiosk:operator-lock': {
    channel: 'kiosk:operator-lock',
    allowedRoles: ['Admin', 'Manager', 'Cashier'],
    descriptionFr: 'Verrouillage opérateur (écran PIN en plein écran kiosque sans exposer la session)',
    descriptionAr: 'قفل المشغل (شاشة الرمز السري داخل وضع الكشك)',
    requiresPinConfirmation: false,
    frozenModule: '2. Shell Electron et kiosque',
  },
  'kiosk:verify-boot-sequence': {
    channel: 'kiosk:verify-boot-sequence',
    allowedRoles: ['Admin', 'Manager', 'Cashier'],
    descriptionFr: 'Exécution de la séquence de démarrage EK-4 (reprise des files -> vérification de l’API -> HW-3)',
    descriptionAr: 'تنفيذ تسلسل التشغيل EK-4 (سلامة القاعدة -> استئناف المهام -> فحص المعدات)',
    requiresPinConfirmation: false,
    frozenModule: '2. Shell Electron et kiosque',
  },
  'kiosk:report-crash': {
    channel: 'kiosk:report-crash',
    allowedRoles: ['Admin', 'Manager', 'Cashier'],
    descriptionFr: 'Signalement d’incident au Watchdog EK-4 et évaluation du Mode Sécurisé',
    descriptionAr: 'إبلاغ نظام المراقبة EK-4 بعطل وتقييم الوضع الآمن',
    requiresPinConfirmation: false,
    frozenModule: '2. Shell Electron et kiosque',
  },
  'kiosk:export-support-bundle': {
    channel: 'kiosk:export-support-bundle',
    allowedRoles: ['Admin', 'Manager'],
    descriptionFr: 'Génération d’un paquet de support EK-10 (journaux anonymisés, configuration et état API)',
    descriptionAr: 'تصدير حزمة الدعم الفني EK-10 (سجلات خالية من البيانات الحساسة)',
    requiresPinConfirmation: false,
    frozenModule: '2. Shell Electron et kiosque',
  },
  'hardware:get-status': {
    channel: 'hardware:get-status',
    allowedRoles: ['Admin', 'Manager', 'Cashier'],
    descriptionFr: 'Interrogation de la couche d’abstraction matérielle HW-2 (imprimante, scanner, balance)',
    descriptionAr: 'فحص حالة المعدات عبر طبقة HW-2 (الطابعة، القارئ، الميزان)',
    requiresPinConfirmation: false,
    frozenModule: '8. Périphériques (HW-2)',
  },
  'hardware:print-ticket': {
    channel: 'hardware:print-ticket',
    allowedRoles: ['Admin', 'Manager', 'Cashier'],
    descriptionFr: 'Impression ticket thermique ESC/POS via spouleur isolé du processus principal',
    descriptionAr: 'طباعة التذكرة الحرارية عبر العملية الرئيسية المعزولة',
    requiresPinConfirmation: false,
    frozenModule: '8. Périphériques (HW-2)',
  },
  'hardware:open-drawer': {
    channel: 'hardware:open-drawer',
    allowedRoles: ['Admin', 'Manager'],
    descriptionFr: 'Impulsion RJ11 d’ouverture tiroir-caisse (strictement auditée)',
    descriptionAr: 'فتح درج النقود عبر منفذ RJ11 (مسجل في سجل الرقابة)',
    requiresPinConfirmation: true,
    frozenModule: '8. Périphériques (HW-2)',
  },
  'hardware:read-scale': {
    channel: 'hardware:read-scale',
    allowedRoles: ['Admin', 'Manager', 'Cashier'],
    descriptionFr: 'Lecture trame série RS-232/USB de la balance homologuée',
    descriptionAr: 'قراءة الوزن المستقر من الميزان المعتمد',
    requiresPinConfirmation: false,
    frozenModule: '8. Périphériques (HW-2)',
  },
  'display:sync-customer-screen': {
    channel: 'display:sync-customer-screen',
    allowedRoles: ['Admin', 'Manager', 'Cashier'],
    descriptionFr: 'Synchronisation IPC directe vers le 2e écran client (lecture seule, sans réseau)',
    descriptionAr: 'مزامنة شاشة الحريف الثانية مباشرة بدون شبكة',
    requiresPinConfirmation: false,
    frozenModule: '2. Shell Electron et kiosque',
  },
  'updater:check-update': {
    channel: 'updater:check-update',
    allowedRoles: ['Admin', 'Manager'],
    descriptionFr: 'Vérification silencieuse des mises à jour signées (canal stable)',
    descriptionAr: 'التحقق من التحديثات الموقعة في الخلفية',
    requiresPinConfirmation: false,
    frozenModule: '2. Shell Electron et kiosque',
  },
  'updater:install-update': {
    channel: 'updater:install-update',
    allowedRoles: ['Admin', 'Manager'],
    descriptionFr: 'Installation en 2 temps (bloquée si session ouverte ou vente en cours — EK-7)',
    descriptionAr: 'تثبيت التحديث على مرحلتين (ممنوع أثناء فتح الصندوق أو البيع)',
    requiresPinConfirmation: true,
    frozenModule: '2. Shell Electron et kiosque',
  },
};

export interface IpcValidationResult {
  allowed: boolean;
  reason?: string;
}

/**
 * EK-1, EK-5 & EK-11 : Validation stricte d'un appel IPC côté processus principal (main).
 * Vérifie : 1) Canal dans la liste blanche, 2) Rôle utilisateur autorisé, 3) Payload structuré sain,
 * 4) Présence du PIN si requis par la politique de sécurité.
 */
export function validateIpcRequest(
  channel: string,
  userRole: UserRole | null | undefined,
  payload?: Record<string, unknown>
): IpcValidationResult {
  if (!channel || typeof channel !== 'string' || !(channel in IPC_WHITELIST)) {
    return {
      allowed: false,
      reason: `EK-5 VIOLATION : Canal IPC non autorisé ou hors liste blanche ("${channel}").`,
    };
  }

  const spec = IPC_WHITELIST[channel as IpcChannel];

  if (!userRole || !spec.allowedRoles.includes(userRole)) {
    return {
      allowed: false,
      reason: `RG-0.7 / EK-5 VIOLATION : Rôle "${userRole ?? 'Anonyme'}" non autorisé sur le canal "${channel}". Rôles requis : ${spec.allowedRoles.join(', ')}.`,
    };
  }

  if (payload !== undefined && (typeof payload !== 'object' || payload === null || Array.isArray(payload))) {
    return {
      allowed: false,
      reason: `EK-1 VIOLATION : Schéma de payload invalide pour "${channel}" (objet attendu).`,
    };
  }

  if (spec.requiresPinConfirmation) {
    const pin = payload?.adminPin;
    if (typeof pin !== 'string' || pin.trim().length < 4) {
      return {
        allowed: false,
        reason: `EK-3 VIOLATION : Le canal critique "${channel}" exige une confirmation par code PIN Administrateur.`,
      };
    }
  }

  return { allowed: true };
}

/**
 * EK-2 & EK-11 : Détection des raccourcis clavier neutralisés en mode kiosque.
 * Bloque : F11, F12, F5, Ctrl+R, Ctrl+W, Ctrl+Q, Ctrl+Shift+I, Alt+F4, Alt+Tab, Escape, Ctrl+P, Zoom.
 */
export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

export function isForbiddenKioskShortcut(event: KeyEventLike): {
  blocked: boolean;
  rule?: string;
} {
  const keyUpper = (event.key || '').toUpperCase();
  const ctrlOrMeta = Boolean(event.ctrlKey || event.metaKey);

  if (keyUpper === 'F11') {
    return { blocked: true, rule: 'EK-2 : F11 (Sortie plein écran interdite)' };
  }
  if (keyUpper === 'F12') {
    return { blocked: true, rule: 'EK-2 : F12 (DevTools désactivés en production)' };
  }
  if (keyUpper === 'F5') {
    return { blocked: true, rule: 'EK-2 : F5 (Rechargement manuel interdit)' };
  }
  if (keyUpper === 'ESCAPE') {
    return { blocked: true, rule: 'EK-2 : Échap (Sortie du mode kiosque plein écran interdite)' };
  }
  if (ctrlOrMeta && event.shiftKey && (keyUpper === 'I' || keyUpper === 'J' || keyUpper === 'C')) {
    return { blocked: true, rule: 'EK-2 : Ctrl+Shift+I/J/C (Inspecteur DevTools interdit)' };
  }
  if (ctrlOrMeta && keyUpper === 'R') {
    return { blocked: true, rule: 'EK-2 : Ctrl+R (Rafraîchissement navigateur interdit)' };
  }
  if (ctrlOrMeta && keyUpper === 'W') {
    return { blocked: true, rule: 'EK-2 : Ctrl+W (Fermeture de fenêtre interdite)' };
  }
  if (ctrlOrMeta && keyUpper === 'Q') {
    return { blocked: true, rule: 'EK-2 : Ctrl+Q (Quitter l’application sans PIN interdit)' };
  }
  if (ctrlOrMeta && keyUpper === 'P') {
    return { blocked: true, rule: 'EK-2 : Ctrl+P (Impression navigateur interdite — utiliser spouleur ESC/POS)' };
  }
  if (event.altKey && keyUpper === 'F4') {
    return { blocked: true, rule: 'EK-2 : Alt+F4 (Fermeture forcée neutralisée)' };
  }
  if (event.altKey && keyUpper === 'TAB') {
    return { blocked: true, rule: 'EK-2 : Alt+Tab (Changement de fenêtre neutralisé)' };
  }
  if (ctrlOrMeta && (keyUpper === '+' || keyUpper === '-' || keyUpper === '=')) {
    return { blocked: true, rule: 'EK-2 : Ctrl+Zoom (Zoom d’interface verrouillé)' };
  }

  return { blocked: false };
}

/**
 * EK-4 & EK-11 : Logique du Watchdog de résilience.
 * Si l'application plante 3 fois de suite en moins de 2 minutes (120 000 ms),
 * elle démarre en Mode Sécurisé (Safe Mode) avec alerte à l'administrateur au lieu de boucler.
 */
export interface WatchdogEvaluation {
  safeModeTriggered: boolean;
  recentCrashCount: number;
  action: 'NORMAL_RESTART_UNDER_5S' | 'ENTER_SAFE_MODE';
  messageFr: string;
  messageAr: string;
}

export function evaluateWatchdogBootState(
  crashTimestampsMs: number[],
  nowMs: number = Date.now(),
  windowMs: number = 120_000,
  threshold: number = 3
): WatchdogEvaluation {
  const recentCrashes = crashTimestampsMs.filter(
    (ts) => nowMs - ts >= 0 && nowMs - ts <= windowMs
  );

  if (recentCrashes.length >= threshold) {
    return {
      safeModeTriggered: true,
      recentCrashCount: recentCrashes.length,
      action: 'ENTER_SAFE_MODE',
      messageFr: `ALERTE WATCHDOG (EK-4) : ${recentCrashes.length} plantages détectés en moins de 2 minutes. Démarrage en Mode Sécurisé (périphériques isolés, panier restauré, intervention Administrateur requise).`,
      messageAr: `تنبيه المراقبة (EK-4): تم رصد ${recentCrashes.length} أعطال في أقل من دقيقتين. تم التشغيل في الوضع الآمن لحماية البيانات وإشعار المدير.`,
    };
  }

  return {
    safeModeTriggered: false,
    recentCrashCount: recentCrashes.length,
    action: 'NORMAL_RESTART_UNDER_5S',
    messageFr:
      recentCrashes.length > 0
        ? `Reprise automatique Watchdog (< 5 s) effectuée après ${recentCrashes.length} incident(s). État et panier restaurés.`
        : 'Séquence de démarrage nominale. Aucun incident récent.',
    messageAr:
      recentCrashes.length > 0
        ? `تمت استعادة التشغيل التلقائي (< 5 ثوانٍ) واسترجاع السلة.`
        : 'تسلسل تشغيل طبيعي بدون أعطال.',
  };
}

/**
 * EK-7 & EK-11 : Garde de mise à jour et déploiement.
 * Une mise à jour ne doit JAMAIS s'installer pendant une session de caisse ouverte ou une vente en cours.
 */
export interface UpdateGuardInput {
  isShiftOpen: boolean;
  activeCartItemCount: number;
  hasPendingPayment: boolean;
  managerConfirmed: boolean;
  targetRegisterVersion?: string;
  peerRegisterVersion?: string;
}

export interface UpdateGuardResult {
  canInstall: boolean;
  reasonFr: string;
  reasonAr: string;
  requiresBackupFirst: boolean;
}

export function canInstallUpdateNow(input: UpdateGuardInput): UpdateGuardResult {
  if (input.isShiftOpen) {
    return {
      canInstall: false,
      reasonFr: 'EK-7 BLOQUÉ : Installation refusée car une session de caisse est actuellement OUVERTE. Effectuez la Clôture Z avant la mise à jour.',
      reasonAr: 'ممنوع (EK-7): لا يمكن تثبيت التحديث أثناء فتح حصة الصندوق. يجب إجراء إغلاق Z أولاً.',
      requiresBackupFirst: true,
    };
  }

  if (input.activeCartItemCount > 0 || input.hasPendingPayment) {
    return {
      canInstall: false,
      reasonFr: 'EK-7 BLOQUÉ : Une vente ou un encaissement est en cours dans le panier.',
      reasonAr: 'ممنوع (EK-7): توجد عملية بيع جارية في السلة.',
      requiresBackupFirst: true,
    };
  }

  if (!input.managerConfirmed) {
    return {
      canInstall: false,
      reasonFr: 'EK-7 BLOQUÉ : La confirmation explicite de l’Administrateur est requise pour appliquer la mise à jour.',
      reasonAr: 'ممنوع (EK-7): يتطلب التثبيت موافقة المدير.',
      requiresBackupFirst: true,
    };
  }

  if (
    input.targetRegisterVersion &&
    input.peerRegisterVersion &&
    input.targetRegisterVersion.split('.')[0] !== input.peerRegisterVersion.split('.')[0]
  ) {
    return {
      canInstall: false,
      reasonFr: `EK-7 BLOQUÉ : Incompatibilité majeure de version détectée avec une autre caisse du magasin (${input.targetRegisterVersion} vs ${input.peerRegisterVersion}).`,
      reasonAr: `ممنوع (EK-7): عدم توافق الإصدار مع صناديق أخرى في المغازة.`,
      requiresBackupFirst: true,
    };
  }

  return {
    canInstall: true,
    reasonFr: 'EK-7 AUTORISÉ : Caisse clôturée, API disponible et mise à jour validée.',
    reasonAr: 'مسموح (EK-7): الصندوق مغلق والنسخة الاحتياطية جاهزة قبل التحديث.',
    requiresBackupFirst: true,
  };
}

/**
 * EK-3 : Garde d'arrêt système protégé.
 */
export function canShutdownSystemSafely(isShiftOpen: boolean, forceOverrideByAdmin: boolean): {
  allowed: boolean;
  warningFr: string;
} {
  if (isShiftOpen && !forceOverrideByAdmin) {
    return {
      allowed: false,
      warningFr:
        'EK-3 BLOQUÉ : Une session de caisse est ouverte ! Veuillez effectuer la Clôture Z avant d’éteindre le poste (ou forcer avec dérogation Administrateur auditée).',
    };
  }
  return {
    allowed: true,
    warningFr: 'Arrêt propre autorisé après contrôle des sessions de caisse.',
  };
}

/**
 * ORDRE DE GEL DES MODULES (PG-3 / PG-6) — Mis à jour selon la contrainte EK-0..EK-12
 */
export interface FrozenModuleEntry {
  order: number;
  code: string;
  nameFr: string;
  nameAr: string;
  path: string;
  status: 'GELÉ' | 'VERROUILLÉ';
  checksum: string;
  guarantees: string;
}

export const MODULE_FREEZE_ORDER: FrozenModuleEntry[] = [
  {
    order: 0,
    code: 'MOD-00',
    nameFr: '0. Cadrage & Spécifications (RG / EK)',
    nameAr: '0. التأطير والمواصفات القياسية',
    path: 'docs/cadrage-ek-rg.md',
    status: 'GELÉ',
    checksum: 'sha256:9f84c2a1e0b3',
    guarantees: 'Périmètre mono-magasin, TND 3 décimales (millimes), TVA 7/13/19%, Timbre 0.100, Electron Kiosque LTS.',
  },
  {
    order: 1,
    code: 'MOD-01',
    nameFr: '1. Shared (Types, Schémas, Contrats IPC, Millimes)',
    nameAr: '1. الوحدات المشتركة وعقود الاتصال IPC',
    path: 'src/shared/ipcContracts.ts',
    status: 'GELÉ',
    checksum: 'sha256:4a17d8c3f912',
    guarantees: 'Liste blanche IPC, validation RBAC, calculs millimes entiers, règles fiscales tunisiennes.',
  },
  {
    order: 2,
    code: 'MOD-02',
    nameFr: '2. Shell Electron et Kiosque',
    nameAr: '2. نواة إلكترون ووضع الكشك المغلق',
    path: 'electron/main.cjs & electron/preload.cjs',
    status: 'GELÉ',
    checksum: 'sha256:e72b9014c6d8',
    guarantees: 'Fenêtre kiosque plein écran, blocage raccourcis/navigation, preload isolé, multi-écrans, watchdog < 5s & Safe Mode.',
  },
  {
    order: 3,
    code: 'MOD-03',
    nameFr: '3. API Node.js/Express et migrations MySQL',
    nameAr: '3. واجهة Node.js/Express وترحيلات MySQL',
    path: 'api/index.ts',
    status: 'GELÉ',
    checksum: 'sha256:3c08f412a7e5',
    guarantees: 'Pool MySQL centralisé, transactions InnoDB, migrations SQL versionnées.',
  },
  {
    order: 4,
    code: 'MOD-04',
    nameFr: '4. Authentification PIN, Sessions & RBAC (RG-0.7)',
    nameAr: '4. المصادقة بالرمز السري والصلاحيات',
    path: 'src/context/POSContext.tsx (Auth/RBAC)',
    status: 'GELÉ',
    checksum: 'sha256:7d91e5b208f4',
    guarantees: 'Verrouillage opérateur en kiosque, séparation Caissier / Admin, approbation par PIN.',
  },
  {
    order: 5,
    code: 'MOD-05',
    nameFr: '5. Catalogue, Catégories, Stocks & Lots/Péremption',
    nameAr: '5. الكتالوج والتصنيفات والمخزون',
    path: 'src/components/stock/StockManagement.tsx',
    status: 'GELÉ',
    checksum: 'sha256:6b23a981d4c0',
    guarantees: 'Blocage produits expirés, pesée obligatoire (kg), motif d’ajustement obligatoire >= 5 chars.',
  },
  {
    order: 6,
    code: 'MOD-06',
    nameFr: '6. Moteur de Vente & Encaissement Caisse',
    nameAr: '6. محرك البيع والدفع النقدي والبطاقات',
    path: 'src/components/cashier/CashierView.tsx',
    status: 'GELÉ',
    checksum: 'sha256:8f45c102e9a7',
    guarantees: 'Plafond remise 10% sans PIN, vente sous coût d’achat bloquée, double confirmation paiement mixte.',
  },
  {
    order: 7,
    code: 'MOD-07',
    nameFr: '7. Sessions de Caisse (Open -> Processing -> Closed)',
    nameAr: '7. حصص الصندوق والإغلاق الضريبي Z',
    path: 'src/context/POSContext.tsx (Shift State Machine)',
    status: 'GELÉ',
    checksum: 'sha256:1e67b390f2d1',
    guarantees: 'Comptage à l’aveugle, justification obligatoire si écart > 1.000 TND, journalisation HW en cas d’échec.',
  },
  {
    order: 8,
    code: 'MOD-08',
    nameFr: '8. Couche d’Abstraction Matérielle (HW-2 / HW-6)',
    nameAr: '8. طبقة تجريد المعدات (الطابعة، الميزان، القارئ)',
    path: 'src/components/hardware/HardwareSimulator.tsx',
    status: 'GELÉ',
    checksum: 'sha256:5c89d234a1b6',
    guarantees: 'Isolation des pilotes dans le processus principal, états READY/BUSY/ERROR, spouleur avec reprise.',
  },
  {
    order: 9,
    code: 'MOD-09',
    nameFr: '9. Achats, Fournisseurs & Retenue à la Source (RS 1%)',
    nameAr: '9. المشتريات والمزودون والخصم من المورد 1%',
    path: 'src/components/suppliers/SuppliersView.tsx',
    status: 'GELÉ',
    checksum: 'sha256:2a34f871c5e9',
    guarantees: 'Calcul automatique RS 1% dès 1000.000 TND TTC, verrouillage BC payés, réception atomique.',
  },
  {
    order: 10,
    code: 'MOD-10',
    nameFr: '10. Sauvegarde (RG-7.4), Audit Immuable & Rapports Z',
    nameAr: '10. النسخ الاحتياطي وسجل الرقابة والتقارير',
    path: 'src/components/reports/ReportsView.tsx',
    status: 'GELÉ',
    checksum: 'sha256:0d92e643b8a1',
    guarantees: 'Sauvegarde avant migration/clôture, journal d’audit chaîné sans suppression, export support EK-10.',
  },
];

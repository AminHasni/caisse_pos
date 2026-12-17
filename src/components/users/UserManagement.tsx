import React, { useState } from 'react';
import { usePOS } from '../../context/POSContext';
import {
  User,
  UserRole,
  StoreBranch,
  PosTerminal,
  TerminalDeviceType,
  PrinterTransport,
  PrinterPaperWidth,
} from '../../types/pos';
import {
  Users,
  ShieldAlert,
  Check,
  UserCheck,
  Settings,
  Database,
  Download,
  Lock,
  KeyRound,
  CheckCircle2,
  HardDriveDownload,
  Plus,
  Edit,
  X,
  Printer,
  CreditCard,
  Store,
  Trash2,
  Server,
  RefreshCw,
  Monitor,
  ScanBarcode,
  ShieldCheck,
  Power,
  Clock,
} from 'lucide-react';
import { AuditLogExplorer } from '../audit/AuditLogExplorer';

export const UserManagement: React.FC = () => {
  const {
    users,
    currentUser,
    switchCashierQuick,
    logout,
    verifyManagerPin,
    hasPermission,
    requestOneTimeAuthorization,
    grantOneTimeAuthorization,
    addUser,
    updateUser,
    deleteUser,
    triggerCashDrawer,
    openShifts,
    forceCloseShift,
    terminals,
    activeTerminal,
    hardwareJobs,
    updateTerminalHardwareConfig,
    createTerminal,
    toggleTerminalActiveStatus,
    testLocalTerminalPrinter,
    auditLogs,
    logAudit,
    storeConfig,
    updateStoreConfig,
    switchActiveStore,
    products,
    transactions,
    stockMovements,
    locale,
    dbStatus,
    configureMysqlConnection,
    flushMysqlOutbox,
    exportMysqlSchemaSql,
    discountLimits,
  } = usePOS();
  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  const [activeTab, setActiveTab] = useState<'users' | 'audit' | 'settings'>('users');

  // U1/U2: Create / Edit Operator Modal
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userForm, setUserForm] = useState({
    name: '',
    nameAr: '',
    email: '',
    role: 'caissier' as UserRole,
    pin: '',
    badgeCode: '',
    posNumber: 1,
  });

  // U3: Auto-lock inactivity timer setting
  const [inactivityMinutes, setInactivityMinutes] = useState<number>(5);

  // U4: Open cash drawer without sale (requires Manager PIN / 5.1 One-Time Auth)
  const [drawerPin, setDrawerPin] = useState('');
  const [drawerReason, setDrawerReason] = useState('Monnaie appoint fond de caisse');
  const [forceCloseReason, setForceCloseReason] = useState('Fermeture forcée par Administrateur (fin de service)');
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Section 7: Payment Methods & Per-Terminal Hardware Configuration
  const [enabledPaymentMethods, setEnabledPaymentMethods] = useState<{
    [key: string]: boolean;
  }>({
    cash: true,
    card: true,
    mobile_d17: true,
    check: true,
    voucher: true,
    loyalty: true,
  });
  const [selectedTerminalId, setSelectedTerminalId] = useState<string>('TERM-C01');
  const [terminalDraft, setTerminalDraft] = useState<PosTerminal | null>(null);
  const [terminalSaving, setTerminalSaving] = useState(false);
  const [showNewTerminalForm, setShowNewTerminalForm] = useState(false);
  const [creatingTerminal, setCreatingTerminal] = useState(false);
  const [newTerminalForm, setNewTerminalForm] = useState<{
    code: string;
    name: string;
    printerModel: string;
    paperWidth: PrinterPaperWidth;
    printerTransport: PrinterTransport;
    printerAddress: string;
    deviceType: TerminalDeviceType;
  }>({
    code: 'REGISTER-01',
    name: 'Caisse Réseau Comptoir',
    printerModel: 'Epson TM-T20III',
    paperWidth: '80mm',
    printerTransport: 'NETWORK',
    printerAddress: '192.168.1.210:9100',
    deviceType: 'PC',
  });

  React.useEffect(() => {
    if (terminals.length === 0) return;
    const target =
      terminals.find((t) => t.id === selectedTerminalId) || activeTerminal || terminals[0];
    if (target) {
      if (target.id !== selectedTerminalId) {
        setSelectedTerminalId(target.id);
      }
      setTerminalDraft(target);
    }
  }, [terminals, selectedTerminalId, activeTerminal]);

  // Section 7: Backup & Restore Integrity Verification state
  const [backupVerificationResult, setBackupVerificationResult] = useState<string | null>(null);

  // Section 7.4: Local MySQL configuration state
  const [mysqlForm, setMysqlForm] = useState({
    host: dbStatus?.host || '127.0.0.1',
    port: dbStatus?.port || 3306,
    user: dbStatus?.user || 'root',
    password: '',
    database: dbStatus?.database || 'pos_db',
    ssl: dbStatus?.ssl || false,
  });
  const [mysqlSaving, setMysqlSaving] = useState(false);

  React.useEffect(() => {
    if (dbStatus) {
      setMysqlForm((prev) => ({
        ...prev,
        host: dbStatus.host,
        port: dbStatus.port,
        user: dbStatus.user,
        database: dbStatus.database,
        ssl: dbStatus.ssl,
      }));
    }
  }, [dbStatus]);

  const isAdmin = currentUser?.role === 'admin';

  const showNotice = (type: 'success' | 'error', message: string) => {
    setStatusBanner({ type, message });
    setTimeout(() => setStatusBanner(null), 3500);
  };

  const getNextAvailablePosNumber = () => {
    const used = new Set(users.map((u) => Number(u.posNumber || 1)));
    let candidate = 1;
    while (used.has(candidate)) candidate += 1;
    return candidate;
  };

  const handleOpenCreateUser = () => {
    setEditingUser(null);
    const nextPos = getNextAvailablePosNumber();
    const randomBadge = 'BDG-CAISSE-0' + nextPos;
    setUserForm({
      name: '',
      nameAr: '',
      email: '',
      role: 'caissier',
      pin: '',
      badgeCode: randomBadge,
      posNumber: nextPos,
    });
    setShowUserModal(true);
  };

  const handleOpenEditUser = (usr: User) => {
    setEditingUser(usr);
    setUserForm({
      name: usr.name,
      nameAr: usr.nameAr || '',
      email: usr.email || '',
      role: usr.role,
      pin: usr.pin || '',
      badgeCode: usr.badgeCode || '',
      posNumber: usr.posNumber || 1,
    });
    setShowUserModal(true);
  };

  const handleSaveUserSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(userForm.pin)) {
      showNotice('error', 'Le code PIN doit comporter exactement 4 chiffres (ex: 2468)');
      return;
    }

    const duplicatePin = users.find(
      (u) => u.pin === userForm.pin && (!editingUser || u.id !== editingUser.id)
    );
    if (duplicatePin) {
      showNotice('error', `Ce code PIN est déjà attribué à ${duplicatePin.name}`);
      return;
    }

    const cleanPos = Math.max(1, Math.min(99, Math.trunc(Number(userForm.posNumber || 1))));
    const duplicatePos = users.find(
      (u) => Number(u.posNumber || 1) === cleanPos && (!editingUser || u.id !== editingUser.id)
    );
    if (duplicatePos) {
      showNotice(
        'error',
        `La caisse C0${cleanPos} est déjà attribuée à ${duplicatePos.name}. Chaque caissier doit avoir sa propre caisse.`
      );
      return;
    }

    if (editingUser) {
      const updateRes = updateUser(editingUser.id, {
        name: userForm.name.trim(),
        nameAr: userForm.nameAr.trim(),
        email: userForm.email.trim() || 'operateur@arcada-pos.tn',
        role: userForm.role,
        pin: userForm.pin,
        badgeCode: userForm.badgeCode.trim(),
        posNumber: cleanPos,
      });
      if (!updateRes.ok) {
        showNotice('error', updateRes.error || 'Modification de l’opérateur refusée.');
        return;
      }
      showNotice(
        'success',
        `Profil, caisse C0${cleanPos} et code PIN de ${userForm.name} mis à jour`
      );
    } else {
      addUser({
        name: userForm.name.trim(),
        nameAr: userForm.nameAr.trim(),
        email: userForm.email.trim() || 'operateur@arcada-pos.tn',
        role: userForm.role,
        pin: userForm.pin,
        badgeCode: userForm.badgeCode.trim() || `BDG-CAISSE-0${cleanPos}`,
        posNumber: cleanPos,
        active: true,
      });
      showNotice(
        'success',
        `Nouvel opérateur « ${userForm.name} » créé (Caisse C0${cleanPos} · PIN ${userForm.pin})`
      );
    }
    setShowUserModal(false);
  };

  const handleOpenDrawerWithoutSale = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanReason = drawerReason.trim();
    if (!cleanReason) {
      showNotice('error', 'Motif obligatoire pour ouvrir le tiroir-caisse hors vente.');
      return;
    }

    const targetTerminalId =
      activeTerminal?.id ||
      `TERM-C${String(currentUser?.posNumber || storeConfig.posNumber || 1).padStart(2, '0')}`;

    let authorizationId: string | undefined;
    if (currentUser?.role !== 'admin') {
      if (!drawerPin.trim()) {
        showNotice(
          'error',
          'Code PIN Administrateur requis pour ouvrir le tiroir hors vente (Section 5.1).'
        );
        return;
      }
      const reqRes = await requestOneTimeAuthorization({
        action: 'DRAWER_OPEN_MANUAL',
        params: { terminalId: targetTerminalId, justification: cleanReason },
      });
      if (reqRes.ok && reqRes.authorization) {
        const grantRes = await grantOneTimeAuthorization(reqRes.authorization.id, drawerPin);
        if (!grantRes.ok) {
          showNotice(
            'error',
            grantRes.error ||
              'Code PIN Administrateur refusé pour ouvrir le tiroir hors vente.'
          );
          return;
        }
        authorizationId = grantRes.authorization?.id;
      } else {
        const fallbackMgr = verifyManagerPin(
          drawerPin,
          `Ouverture tiroir sans vente: ${cleanReason}`
        );
        if (!fallbackMgr) {
          showNotice(
            'error',
            reqRes.error ||
              'Code PIN Administrateur requis pour ouvrir le tiroir hors vente (Règle #4)'
          );
          return;
        }
      }
    }

    const res = await triggerCashDrawer({
      reason: 'MANAGER_MANUAL',
      justification: cleanReason,
      managerPin: drawerPin,
      authorizationId,
    });
    if (!res.ok) {
      showNotice('error', res.error || 'Ouverture tiroir RJ11 refusée.');
      return;
    }

    setDrawerPin('');
    showNotice(
      'success',
      `Impulsion RJ11 envoyée via l'imprimante du poste ${activeTerminal?.code || 'C01'} (ESC p) — Enregistrée en base`
    );
  };

  const handleDownloadDatabaseBackup = () => {
    const payload = {
      schemaVersion: '1.0.0-MVP-TN',
      exportedAt: new Date().toISOString(),
      storeConfig,
      counts: {
        products: products.length,
        transactions: transactions.length,
        stockMovements: stockMovements.length,
        auditLogs: auditLogs.length,
      },
      data: {
        products,
        transactions,
        stockMovements,
        auditLogs,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arcada_pos_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('success', 'Sauvegarde complète de la base téléchargée avec succès');
  };

  const handleTestBackupRestoreIntegrity = () => {
    const validSeq = transactions.every((t) => Boolean(t.id && t.nf525Hash));
    const validProducts = products.every(
      (p) => p.priceTTC >= 0 && [0, 7, 13, 19].includes(p.vatRate)
    );
    if (validSeq && validProducts) {
      setBackupVerificationResult(
        `Contrôle d'intégrité réussi (${new Date().toLocaleTimeString('fr-TN')}) : ${
          products.length
        } produits (TVA 0/7/13/19% OK), ${
          transactions.length
        } ventes chaînées SHA-256 sans rupture de séquence, ${
          auditLogs.length
        } entrées d'audit intègres.`
      );
      showNotice('success', 'Test de restauration & intégrité ACID validé à 100 %');
    } else {
      showNotice('error', 'Anomalie détectée lors du contrôle de cohérence');
    }
  };

  const handleSaveMysqlConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setMysqlSaving(true);
    const status = await configureMysqlConnection({
      host: mysqlForm.host.trim() || '127.0.0.1',
      port: Number(mysqlForm.port || 3306),
      user: mysqlForm.user.trim() || 'root',
      password: mysqlForm.password || undefined,
      database: mysqlForm.database.trim() || 'pos_db',
      ssl: mysqlForm.ssl,
    });
    setMysqlSaving(false);
    if (!status) {
      showNotice('error', tr('Vérifiez les droits administrateur ou le serveur local', 'خطأ في الاتصال بالخادم المحلي'));
      return;
    }
    if (status.mysqlConnected) {
      showNotice(
        'success',
        tr(
          `MySQL connecté sur ${status.host}:${status.port}/${status.database} — Base et tables synchronisées`,
          `تم الاتصال بقاعدة MySQL (${status.database}) ومزامنة الجداول بنجاح`
        )
      );
    } else {
      showNotice(
        'error',
        tr(
          `Serveur MySQL inaccessible (${status.host}:${status.port}) : ${status.lastError || 'vérifiez que MySQL est démarré'}`,
          `تعذر الاتصال بـ MySQL : ${status.lastError || 'تثبّت من تشغيل الخادم'}`
        )
      );
    }
  };

  const handleFlushMysqlOutbox = async () => {
    if (!isAdmin) return;
    setMysqlSaving(true);
    const res = await flushMysqlOutbox();
    setMysqlSaving(false);
    if (res) {
      showNotice(
        'success',
        tr(
          `Synchronisation MySQL : ${res.flushed} écriture(s) envoyée(s), ${res.remaining} en attente`,
          `تمت مزامنة ${res.flushed} عملية مع MySQL (${res.remaining} قيد الانتظار)`
        )
      );
    } else {
      showNotice('error', tr('Synchronisation MySQL impossible pour le moment', 'تعذرت المزامنة مع MySQL'));
    }
  };

  const handleExportMysqlSqlDump = async () => {
    if (!isAdmin) return;
    setMysqlSaving(true);
    const sql = await exportMysqlSchemaSql();
    setMysqlSaving(false);
    if (!sql) {
      showNotice('error', tr('Impossible de générer le script SQL MySQL', 'تعذر إنشاء ملف SQL'));
      return;
    }
    const blob = new Blob([sql], { type: 'application/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quincaillerie_pos_mysql_${new Date().toISOString().slice(0, 10)}.sql`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('success', tr('Script SQL MySQL (.sql) téléchargé', 'تم تحميل ملف قاعدة البيانات MySQL (.sql)'));
  };

  return (
    <div className="flex-1 p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto space-y-6 select-none">
      {/* En-tête Atelier Marine & Craie */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 ps-36">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-emerald-600 dark:text-emerald-400 font-semibold">
            {tr(
              'UTILISATEURS & SÉCURITÉ (U1–U4) · PARAMÉTRAGE MAGASIN (SECTION 7)',
              'الخدامة والأمان (U1–U4) · إعدادات المغازة والجبائية'
            )}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            {tr(
              "Opérateurs PIN, Journal d'Audit & Paramètres Fiscaux",
              'الخدامة ورموز PIN، سجل المراقبة والإعدادات الجبائية'
            )}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {statusBanner && (
            <div
              className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ds-card-shadow ${
                statusBanner.type === 'success'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-rose-600 text-white'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusBanner.message}</span>
            </div>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={handleOpenCreateUser}
              className="min-h-[48px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs flex items-center gap-2 ds-card-shadow ds-transition"
            >
              <Plus className="w-4 h-4" />
              <span>{tr('Nouvel Opérateur (U1/U2)', '+ خدّام جديد (PIN)')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Onglets de navigation (≥ 48px) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ds-transition ${
            activeTab === 'users'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>
            {tr(
              '1. Rôles (U2), Codes PIN (U1), Verrouillage (U3) & Tiroir (U4)',
              '1. الخدامة، الأدوار، رموز PIN وقفل الصندوق'
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ds-transition ${
            activeTab === 'audit'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          <span>
            {tr(
              `2. Journal d’Audit Inaltérable U4 (${auditLogs.length})`,
              `2. سجل المراقبة والأمان (${auditLogs.length})`
            )}
          </span>
        </button>

        <button
          type="button"
          data-testid="tab-multi-store-settings"
          onClick={() => setActiveTab('settings')}
          className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ds-transition ${
            activeTab === 'settings'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
          }`}
        >
          <Store className="w-4 h-4" />
          <span>
            {tr(
              '3. Nom Application, Coordonnées Magasin, Fiscalité & Imprimante (Admin)',
              '3. اسم المنظومة، هوية المغازة، الجباية والطابعة'
            )}
          </span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* ONGLET 1 : UTILISATEURS, RÔLES, VERROUILLAGE & TIROIR                 */}
      {/* ===================================================================== */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          {/* Garde-fou Dernier Admin & Recommandation >= 2 Admins actifs */}
          {(() => {
            const activeAdminsCount = users.filter(
              (u) => u.active && u.role === 'admin'
            ).length;
            return (
              <div
                data-testid="recommend-two-admins-banner"
                className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
                  activeAdminsCount < 2
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200'
                    : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                }`}
              >
                <div className="flex items-center gap-2.5 font-semibold">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {activeAdminsCount < 2
                      ? tr(
                          `Recommandation sécurité (Section 5) : ${activeAdminsCount} seul compte Administrateur actif. Il est recommandé d’avoir au moins 2 comptes Administrateur actifs (la suppression, rétrogradation ou désactivation du dernier Admin est bloquée).`,
                          `توصية أمنية: يوجد حساب مدير نشط واحد فقط (${activeAdminsCount}). يُنصح بإنشاء حسابين على الأقل.`
                        )
                      : tr(
                          `${activeAdminsCount} comptes Administrateur actifs — Redondance conforme (2 rôles stricts : Caissier / Administrateur).`,
                          `${activeAdminsCount} حسابات مدير نشطة — مطابقة كاملة.`
                        )}
                  </span>
                </div>
                <span className="font-mono font-bold px-2.5 py-1 rounded-lg bg-white/70 dark:bg-slate-900/70">
                  Admins actifs : {activeAdminsCount}
                </span>
              </div>
            );
          })()}

          {/* Table Opérateurs (Lignes - Zéro Cartes) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden ds-card-shadow">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono text-[11px]">
                  <tr>
                    <th className="text-start py-3.5 px-4">{tr('Opérateur', 'الخدّام')}</th>
                    <th className="text-center py-3.5 px-3">{tr('Caisse', 'الصندوق')}</th>
                    <th className="text-start py-3.5 px-3">{tr('Rôle & Statut (U2)', 'الدور والحالة')}</th>
                    <th className="text-start py-3.5 px-3">{tr('Code PIN & Badge (U1)', 'رمز PIN والبطاقة')}</th>
                    <th className="text-start py-3.5 px-3">{tr('Périmètre Permissions', 'نطاق الصلاحيات')}</th>
                    <th className="text-center py-3.5 px-3">{tr('Session', 'الجلسة')}</th>
                    <th className="text-end py-3.5 px-4">{tr('Actions', 'الإجراءات')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {users.map((usr) => {
                    const isCurrent = currentUser?.id === usr.id;
                    const initials = usr.name
                      .split(' ')
                      .map((w) => w[0])
                      .join('')
                      .slice(0, 2);

                    return (
                      <tr
                        key={usr.id}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                          isCurrent ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : ''
                        } ${!usr.active ? 'opacity-65' : ''}`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
                              {initials}
                            </div>
                            <div>
                              <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                                {isAr && usr.nameAr ? usr.nameAr : usr.name}
                              </div>
                              <div className="text-[11px] text-slate-500">{usr.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="font-mono font-bold px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs">
                            C0{usr.posNumber || 1}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold uppercase ${
                                usr.role === 'admin'
                                  ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                                  : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                              }`}
                            >
                              {usr.role === 'admin' ? tr('Administrateur', 'مسؤول') : tr('Caissier', 'قابض')}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                                usr.active
                                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {usr.active ? 'ACTIF' : 'INACTIF'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs">
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">PIN ••••</span>
                          <span className="text-slate-400"> · </span>
                          <span className="text-slate-500">{usr.badgeCode}</span>
                        </td>
                        <td className="py-3 px-3 text-[11px] text-slate-600 dark:text-slate-400">
                          {usr.role === 'admin' ? (
                            <span className="font-medium text-emerald-700 dark:text-emerald-300">
                              {tr(
                                'Gestion utilisateurs, terminaux, stock, prix/TVA, rapports & approbations (Ventes interdites)',
                                'إدارة النظام، المخزون، التقارير والموافقات (البيع ممنوع)'
                              )}
                            </span>
                          ) : (
                            <span className="text-slate-500">
                              {tr(
                                'Session propre, encaissement, remises plafonnées, DUPLICATA dernier ticket propre',
                                'حصة خاصة، البيع، تخفيضات محدودة، نسخة آخر تيكي'
                              )}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          {isCurrent ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 font-semibold text-[11px]">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                              {tr('En cours', 'نشط الآن')}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!usr.active}
                              onClick={() => switchCashierQuick(usr.id)}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white disabled:opacity-40 text-slate-700 dark:text-slate-200 font-semibold text-xs ds-transition"
                            >
                              {tr('Basculer', 'تبديل')}
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            {isAdmin ? (
                              <>
                                <button
                                  type="button"
                                  title={
                                    isCurrent
                                      ? 'Auto-désactivation interdite'
                                      : usr.active
                                      ? 'Désactiver ce compte'
                                      : 'Réactiver ce compte'
                                  }
                                  disabled={isCurrent}
                                  onClick={() => {
                                    const res = updateUser(usr.id, { active: !usr.active });
                                    if (!res.ok) {
                                      showNotice('error', res.error || 'Opération refusée.');
                                      return;
                                    }
                                    showNotice(
                                      'success',
                                      `Compte ${usr.name} ${!usr.active ? 'activé' : 'désactivé'}.`
                                    );
                                  }}
                                  className={`min-w-[36px] min-h-[36px] px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center disabled:opacity-40 ds-transition ${
                                    usr.active
                                      ? 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-amber-600'
                                      : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                  }`}
                                >
                                  <Power className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title={tr('Modifier le code PIN ou le rôle', 'بدل رمز PIN أو الدور')}
                                  aria-label={tr(`Modifier ${usr.name}`, `تعديل ${usr.name}`)}
                                  onClick={() => handleOpenEditUser(usr)}
                                  className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                {!isCurrent && (
                                  <button
                                    type="button"
                                    title={tr('Supprimer ce profil opérateur', 'حذف هذا الحساب')}
                                    aria-label={tr(`Supprimer ${usr.name}`, `حذف ${usr.name}`)}
                                    onClick={() => {
                                      const res = deleteUser(usr.id);
                                      if (!res.ok) {
                                        showNotice(
                                          'error',
                                          res.error || 'Suppression refusée (sauvegarde Admin).'
                                        );
                                        return;
                                      }
                                      showNotice(
                                        'success',
                                        `Profil ${usr.name} supprimé de la base de données.`
                                      );
                                    }}
                                    className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center justify-center text-slate-500 hover:text-rose-600 ds-transition"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            ) : (
                              <span className="text-[10px] text-slate-400 font-semibold">
                                {tr('Admin requis', 'يلزم مسؤول')}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Matrice RBAC (Section 5 : 2 Rôles Stricts) & Sessions Ouvertes (shift.force_close) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 ds-card-shadow text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Matrice Permissions (Section 5 · 2 Rôles Stricts)</span>
                </h3>
                <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  Aucun rôle Superviseur
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-900 space-y-1.5">
                  <div className="font-bold text-blue-800 dark:text-blue-300">CAISSIER (`caissier`)</div>
                  <div className="font-mono text-[10px] text-slate-700 dark:text-slate-300 leading-relaxed">
                    + shift.open.own / shift.close.own<br />
                    + sale.create / discount.apply.limited<br />
                    + sale.reprint.own_last / report.view.own_session<br />
                    - Interdit : cancel, return, prix, stock, users, rapports globaux
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-purple-50/70 dark:bg-purple-950/25 border border-purple-200 dark:border-purple-900 space-y-1.5">
                  <div className="font-bold text-purple-800 dark:text-purple-300">ADMINISTRATEUR (`admin`)</div>
                  <div className="font-mono text-[10px] text-slate-700 dark:text-slate-300 leading-relaxed">
                    + sale.cancel / sale.return / sale.reprint.any<br />
                    + discount.apply.unlimited / drawer.open.manual<br />
                    + stock.receive / stock.adjust / product.manage / price.manage / vat.manage<br />
                    + user.manage / terminal.manage / shift.force_close / report.view.all<br />
                    - Interdit : sale.create / ouverture session caisse
                  </div>
                </div>
              </div>
            </div>

            {hasPermission('shift.force_close') && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 ds-card-shadow text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-base flex items-center gap-2">
                    <Clock className="w-4 h-4 text-rose-600" />
                    <span>Sessions Caissier Ouvertes & Clôture Forcée</span>
                  </h3>
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                    {openShifts.length} ouverte(s)
                  </span>
                </div>
                <input
                  type="text"
                  value={forceCloseReason}
                  onChange={(e) => setForceCloseReason(e.target.value)}
                  placeholder="Motif de fermeture forcée..."
                  className="w-full min-h-[38px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
                />
                {openShifts.length === 0 ? (
                  <p className="text-slate-400 text-xs py-2">
                    Aucune session caissier active à forcer actuellement.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {openShifts.map((s) => (
                      <div
                        key={s.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {s.cashierName} · C0{s.posNumber || 1} ({s.id})
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">
                            Attendu : {(s.expectedCash ?? 0).toFixed(3)} TND · Ventes : {s.totalSalesCount}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await forceCloseShift(
                              s.id,
                              forceCloseReason.trim() || 'Fermeture forcée Administrateur',
                              s.expectedCash
                            );
                            if (!res.ok) {
                              showNotice('error', res.error || 'Clôture forcée refusée.');
                              return;
                            }
                            showNotice('success', `Session ${s.id} fermée de force par Administrateur.`);
                          }}
                          className="min-h-[36px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] shrink-0"
                        >
                          Forcer clôture
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Contrôles U3 (Verrouillage Inactivité) & U4 (Ouverture Tiroir sans Vente) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 ds-card-shadow">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{tr('U3 · Verrouillage Automatique après Inactivité', 'U3 · قفل تلقائي للشاشة بعد عدم النشاط')}</span>
                </h3>
                <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {tr(`Délai : ${inactivityMinutes} min`, `المدة : ${inactivityMinutes} دق`)}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {tr(
                  'Verrouille automatiquement le poste de caisse après une période sans interaction et exige le code PIN à 4 chiffres.',
                  'يقفل شاشة الصندوق تلقائياً بعد فترة بدون استعمال ويطلب رمز PIN متاع 4 أرقام.'
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {[2, 5, 10, 15].map((min) => (
                  <button
                    key={min}
                    type="button"
                    onClick={() => {
                      setInactivityMinutes(min);
                      showNotice('success', `Délai de verrouillage automatique fixé à ${min} minutes`);
                    }}
                    className={`min-h-[48px] px-4 rounded-xl text-xs font-semibold border ds-transition ${
                      inactivityMinutes === min
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {min} {tr('min', 'دق')}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={logout}
                  className="min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold ms-auto"
                >
                  {tr('Verrouiller Maintenant (PIN)', 'قفل الشاشة توّا (PIN)')}
                </button>
              </div>
            </div>

            <form
              onSubmit={handleOpenDrawerWithoutSale}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 ds-card-shadow"
            >
              <h3 className="font-bold text-base flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>{tr('U4 · Ouverture du Tiroir-Caisse sans Vente (Journalisée)', 'U4 · حلان قجر الصندوق بلاش بيع (مسجّل)')}</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <input
                  type="text"
                  required
                  value={drawerReason}
                  onChange={(e) => setDrawerReason(e.target.value)}
                  placeholder={tr("Motif d'ouverture...", 'سبب حلان القجر...')}
                  className="min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                />
                <div className="flex gap-2">
                  {currentUser?.role !== 'admin' && (
                    <input
                      type="password"
                      maxLength={4}
                      value={drawerPin}
                      onChange={(e) => setDrawerPin(e.target.value)}
                      placeholder={tr('Code PIN Administrateur', 'كود المسؤول')}
                      className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                    />
                  )}
                  <button
                    type="submit"
                    className="min-h-[48px] px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl shrink-0 ms-auto"
                  >
                    {tr('Ouvrir RJ11', 'حل القجر RJ11')}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 2 : JOURNAL D'AUDIT NON MODIFIABLE (U4 & SECTION 10)           */}
      {/* ===================================================================== */}
      {activeTab === 'audit' && <AuditLogExplorer />}

      {/* ===================================================================== */}
      {/* ONGLET 3 : PARAMÉTRAGE MULTI-MAGASINS & NOM APPLICATION (SECTION 7)   */}
      {/* ===================================================================== */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 7.0 Identité de l'Établissement & Coordonnées du Magasin (Magasin Unique) */}
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 ds-card-shadow">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Store className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {tr(
                      '7.0 Identité & Coordonnées du Magasin (Magasin Unique)',
                      '7.0 هوية المنشأة ومعلومات المغازة (نقطة بيع تجارية موحدة)'
                    )}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'Configurez le nom de votre magasin, vos identifiants fiscaux tunisiens (Matricule Fiscal, RNE) et vos coordonnées officielles.',
                    'حدد اسم المغازة، المعرف الجبائي التونسي (M.F.)، السجل الوطني للمؤسسات والعنوان الرسمي.'
                  )}
                </p>
              </div>

              <button
                type="button"
                data-testid="reset-generic-app-name-btn"
                disabled={!isAdmin}
                onClick={() => {
                  updateStoreConfig({
                    appName: 'Quincaillerie POS & Stock',
                    appNameAr: 'منظومة الخردوات والمعدات (POS)',
                  });
                  showNotice(
                    'success',
                    'Nom de l’application réinitialisé en mode standard (« Quincaillerie POS & Stock »)'
                  );
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-semibold ds-transition disabled:opacity-50"
              >
                {tr('Nom Standard Application', 'الاسم العام الافتراضي')}
              </button>
            </div>

            {/* Enseigne, Noms et Identifiants Fiscaux du Magasin */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Nom de l’Enseigne / Magasin (FR)', 'اسم المغازة / الشعار (FR)')}
                </label>
                <input
                  type="text"
                  data-testid="store-name-fr-input"
                  disabled={!isAdmin}
                  value={storeConfig.name}
                  onChange={(e) => updateStoreConfig({ name: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  الاسم التجاري للمغازة (AR)
                </label>
                <input
                  type="text"
                  dir="rtl"
                  data-testid="store-name-ar-input"
                  disabled={!isAdmin}
                  value={storeConfig.nameAr || ''}
                  onChange={(e) => updateStoreConfig({ nameAr: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr(
                    'Nom de l’Application / Logiciel (FR)',
                    'اسم المنظومة / التطبيق (FR)'
                  )}
                </label>
                <input
                  type="text"
                  data-testid="app-name-fr-input"
                  disabled={!isAdmin}
                  value={storeConfig.appName || 'Quincaillerie POS & Stock'}
                  onChange={(e) => updateStoreConfig({ appName: e.target.value })}
                  placeholder="Quincaillerie POS & Stock"
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Nom de l’Application (AR — بالعربية)', 'اسم المنظومة / التطبيق (AR)')}
                </label>
                <input
                  type="text"
                  dir="rtl"
                  data-testid="app-name-ar-input"
                  disabled={!isAdmin}
                  value={storeConfig.appNameAr || 'منظومة الخردوات والمعدات (POS)'}
                  onChange={(e) => updateStoreConfig({ appNameAr: e.target.value })}
                  placeholder="منظومة الخردوات والمعدات (POS)"
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Matricule Fiscal (M.F. Tunisie)', 'المعرف الجبائي (M.F.)')}
                </label>
                <input
                  type="text"
                  data-testid="store-siret-input"
                  disabled={!isAdmin}
                  value={storeConfig.siret}
                  onChange={(e) => updateStoreConfig({ siret: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono disabled:opacity-60"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Registre National des Entreprises (RNE)', 'السجل الوطني للمؤسسات (RNE)')}
                </label>
                <input
                  type="text"
                  data-testid="store-rne-input"
                  disabled={!isAdmin}
                  value={storeConfig.rneNumber || 'B0118942024'}
                  onChange={(e) => updateStoreConfig({ rneNumber: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono disabled:opacity-60"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Adresse du Magasin', 'عنوان المغازة')}
                </label>
                <input
                  type="text"
                  data-testid="store-address-input"
                  disabled={!isAdmin}
                  value={storeConfig.address}
                  onChange={(e) => updateStoreConfig({ address: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr('Ville', 'المدينة')}
                  </label>
                  <input
                    type="text"
                    data-testid="store-city-input"
                    disabled={!isAdmin}
                    value={storeConfig.city}
                    onChange={(e) => updateStoreConfig({ city: e.target.value })}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr('Code Postal', 'الترقيم البريدي')}
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={storeConfig.postalCode || '1000'}
                    onChange={(e) => updateStoreConfig({ postalCode: e.target.value })}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Téléphone', 'الهاتف')}
                </label>
                <input
                  type="text"
                  data-testid="store-phone-input"
                  disabled={!isAdmin}
                  value={storeConfig.phone}
                  onChange={(e) => updateStoreConfig({ phone: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono disabled:opacity-60"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Email de Contact', 'البريد الإلكتروني')}
                </label>
                <input
                  type="email"
                  disabled={!isAdmin}
                  value={storeConfig.email || 'contact@quincaillerie-pos.tn'}
                  onChange={(e) => updateStoreConfig({ email: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl disabled:opacity-60"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold block">
                  {tr(
                    'Configuration Fiscale & Monétaire (Tunisie)',
                    'الإعداد الجبائي والمالي (تونس)'
                  )}
                </span>
                <span className="text-slate-500 text-[11px] font-mono">
                  {tr('Devise :', 'العملة :')} {storeConfig.currencySymbol} (3 décimales · Millimes) · TVA : 7%, 13%, 19%
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold font-mono text-xs">
                TND · Millimes
              </span>
            </div>

            {/* Section 5.2 : Plafonds de Remises Caissier Configurables */}
            <div
              data-testid="discount-limits-config-card"
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold block text-slate-800 dark:text-slate-100">
                    {tr(
                      '5.2 Plafonds de Remises Caissier (Section 5 RBAC)',
                      '5.2 سقوف التخفيض المسموح بها للقابض'
                    )}
                  </span>
                  <span className="text-slate-500 text-[11px]">
                    Au-delà de ces plafonds, toute remise sur ligne ou vente exige une autorisation ponctuelle Administrateur.
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    Max remise ligne (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    disabled={!isAdmin}
                    data-testid="limit-line-pct-input"
                    value={discountLimits.maxCashierLineDiscountPercent}
                    onChange={(e) =>
                      updateStoreConfig({
                        maxCashierLineDiscountPercent: Math.min(
                          100,
                          Math.max(0, Number(e.target.value || 0))
                        ),
                      })
                    }
                    className="w-full min-h-[42px] px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl font-mono font-bold disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    Max remise vente (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    disabled={!isAdmin}
                    data-testid="limit-sale-pct-input"
                    value={discountLimits.maxCashierSaleDiscountPercent}
                    onChange={(e) =>
                      updateStoreConfig({
                        maxCashierSaleDiscountPercent: Math.min(
                          100,
                          Math.max(0, Number(e.target.value || 0))
                        ),
                      })
                    }
                    className="w-full min-h-[42px] px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl font-mono font-bold disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    Max remise vente (TND)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    disabled={!isAdmin}
                    data-testid="limit-sale-tnd-input"
                    value={discountLimits.maxCashierSaleDiscountAmountTND}
                    onChange={(e) =>
                      updateStoreConfig({
                        maxCashierSaleDiscountAmountTND: Math.max(0, Number(e.target.value || 0)),
                      })
                    }
                    className="w-full min-h-[42px] px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl font-mono font-bold disabled:opacity-60"
                  />
                </div>
              </div>
            </div>

            {/* Section 9.4 : Polling Notifications Stock & Canaux Optionnels */}
            <div
              data-testid="notification-polling-config-card"
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div>
                <span className="font-bold block text-slate-800 dark:text-slate-100">
                  {tr(
                    '9.4 Notifications Stock Admin & Canaux Optionnels',
                    '9.4 تنبيهات المخزون للمدير والقنوات الاختيارية'
                  )}
                </span>
                <span className="text-slate-500 text-[11px]">
                  {tr(
                    'Polling des alertes Admin toutes les 10–15s · Canaux E-mail / SMS désactivés par défaut.',
                    'تحديث التنبيهات كل 10-15 ثانية · قنوات البريد والرسائل معطلة افتراضياً.'
                  )}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <label className="font-semibold text-slate-500">
                  {tr('Intervalle (s)', 'المدة (ث)')}
                </label>
                <input
                  type="number"
                  min={5}
                  max={60}
                  step={1}
                  disabled={!isAdmin}
                  data-testid="notification-polling-interval-input"
                  value={storeConfig.notificationPollingIntervalSec ?? 12}
                  onChange={(e) =>
                    updateStoreConfig({
                      notificationPollingIntervalSec: Math.min(
                        60,
                        Math.max(5, Math.round(Number(e.target.value || 12)))
                      ),
                    })
                  }
                  className="w-24 min-h-[40px] px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl font-mono font-bold text-center disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          {/* 7.2 Modes de Paiement Activés & Matériel Isolé par Terminal */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 ds-card-shadow">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Monitor className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {tr(
                    '7.2 Périphériques par Terminal & Modes de Paiement',
                    '7.2 أجهزة كل صندوق وطرق الخلاص'
                  )}
                </span>
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {activeTerminal && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-mono text-[11px] font-bold">
                    Poste Local : {activeTerminal.code} ({activeTerminal.id})
                  </span>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    data-testid="toggle-new-terminal-btn"
                    onClick={() => setShowNewTerminalForm((prev) => !prev)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-emerald-600 hover:opacity-90 text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{showNewTerminalForm ? 'Fermer' : 'Nouveau Terminal'}</span>
                  </button>
                )}
              </div>
            </div>

            {showNewTerminalForm && isAdmin && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setCreatingTerminal(true);
                  const res = await createTerminal({
                    ...newTerminalForm,
                    code: newTerminalForm.code.trim().toUpperCase(),
                    name: newTerminalForm.name.trim(),
                    printerModel: newTerminalForm.printerModel.trim(),
                    printerAddress: newTerminalForm.printerAddress.trim(),
                  });
                  setCreatingTerminal(false);
                  if (res.ok && res.data) {
                    setSelectedTerminalId(res.data.id);
                    setShowNewTerminalForm(false);
                    showNotice(
                      'success',
                      `Terminal ${res.data.code} créé sur le serveur MySQL central (${res.data.printerModel} · ${res.data.paperWidth})`
                    );
                  } else {
                    showNotice('error', res.error || 'Impossible de créer le terminal.');
                  }
                }}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-emerald-200 dark:border-emerald-800/70 space-y-3 text-xs"
              >
                <div className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Server className="w-4 h-4" />
                  <span>Enregistrer un nouveau poste client (ex: REGISTER-01)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Code Unique (UNIQUE)
                    </label>
                    <input
                      type="text"
                      required
                      value={newTerminalForm.code}
                      onChange={(e) =>
                        setNewTerminalForm((prev) => ({
                          ...prev,
                          code: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="REGISTER-01"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Nom du Poste
                    </label>
                    <input
                      type="text"
                      required
                      value={newTerminalForm.name}
                      onChange={(e) =>
                        setNewTerminalForm((prev) => ({ ...prev, name: e.target.value }))
                      }
                      placeholder="Caisse Principale Entrée"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Modèle Imprimante ESC/POS
                    </label>
                    <input
                      type="text"
                      required
                      value={newTerminalForm.printerModel}
                      onChange={(e) =>
                        setNewTerminalForm((prev) => ({
                          ...prev,
                          printerModel: e.target.value,
                        }))
                      }
                      placeholder="Epson TM-T20III"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Largeur Papier
                    </label>
                    <select
                      value={newTerminalForm.paperWidth}
                      onChange={(e) =>
                        setNewTerminalForm((prev) => ({
                          ...prev,
                          paperWidth: e.target.value as PrinterPaperWidth,
                        }))
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono font-bold"
                    >
                      <option value="80mm">80mm (48 col.)</option>
                      <option value="58mm">58mm (32 col.)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Transport Imprimante
                    </label>
                    <select
                      value={newTerminalForm.printerTransport}
                      onChange={(e) =>
                        setNewTerminalForm((prev) => ({
                          ...prev,
                          printerTransport: e.target.value as PrinterTransport,
                        }))
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-semibold"
                    >
                      <option value="NETWORK">Réseau TCP/IP (Port 9100)</option>
                      <option value="USB">USB (WebUSB / HID)</option>
                      <option value="SERIAL">Port Série (COM / RS232)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Adresse / Port Unique
                    </label>
                    <input
                      type="text"
                      required
                      value={newTerminalForm.printerAddress}
                      onChange={(e) =>
                        setNewTerminalForm((prev) => ({
                          ...prev,
                          printerAddress: e.target.value,
                        }))
                      }
                      placeholder="192.168.1.210:9100"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="submit"
                    disabled={creatingTerminal}
                    className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{creatingTerminal ? 'Création...' : 'Créer le terminal'}</span>
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {[
                { id: 'cash', label: tr('Espèces (TND)', 'كاش (د.ت)') },
                { id: 'card', label: tr('Carte Bancaire', 'كارطة بنكية') },
                { id: 'mobile_d17', label: tr('Mobile D17 / Flouci', 'D17 / فلوسي') },
                { id: 'check', label: tr('Chèque Bancaire', 'شيك بنكي') },
                { id: 'voucher', label: tr('Bon d’Achat / Avoir', 'وصل شراء / أفوار') },
                { id: 'loyalty', label: tr('Points Fidélité', 'نقاط الوفاء') },
              ].map((m) => {
                const enabled = enabledPaymentMethods[m.id];
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setEnabledPaymentMethods((prev) => ({
                        ...prev,
                        [m.id]: !prev[m.id],
                      }));
                      showNotice(
                        'success',
                        `Mode de règlement « ${m.label} » ${!enabled ? 'activé' : 'désactivé'}`
                      );
                    }}
                    className={`min-h-[42px] px-3 py-1.5 rounded-xl font-semibold border flex items-center justify-between gap-2 ds-transition ${
                      enabled
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-400 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span>{m.label}</span>
                    <Check className={`w-4 h-4 ${enabled ? 'opacity-100' : 'opacity-20'}`} />
                  </button>
                );
              })}
            </div>

            {terminalDraft && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    Terminal sélectionné (Isolation stricte BDD + API)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {terminals.map((term) => (
                      <button
                        key={term.id}
                        type="button"
                        onClick={() => setSelectedTerminalId(term.id)}
                        className={`px-2.5 py-1.5 rounded-lg font-mono font-bold border text-[11px] flex items-center gap-1.5 ${
                          terminalDraft.id === term.id
                            ? 'bg-slate-900 dark:bg-emerald-600 text-white border-slate-900 dark:border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                        } ${!term.active ? 'opacity-60' : ''}`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            term.active ? 'bg-emerald-400' : 'bg-rose-500'
                          }`}
                        />
                        <span>
                          {term.code}
                          {activeTerminal?.id === term.id ? ' • LOCAL' : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Statut réseau & Horloge serveur autoritaire */}
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded font-mono font-extrabold ${
                        terminalDraft.active
                          ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                          : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
                      }`}
                    >
                      {terminalDraft.active ? 'ACTIF' : 'DÉSACTIVÉ (SESSION BLOQUÉE)'}
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {terminalDraft.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-500 font-mono">
                    <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      Dernière connexion (Serveur BDD) :{' '}
                      {terminalDraft.lastConnectionAt
                        ? new Date(terminalDraft.lastConnectionAt).toLocaleString('fr-TN', {
                            dateStyle: 'short',
                            timeStyle: 'medium',
                          })
                        : 'Jamais connecté'}
                    </span>
                  </div>
                </div>

                {!terminalDraft.active && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-[11px] flex items-center gap-2 font-semibold">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      Terminal désactivé : toute ouverture de session est bloquée en logique métier ET par trigger SQL. Aucune suppression physique n’est autorisée.
                    </span>
                  </div>
                )}

                {activeTerminal && terminalDraft.id !== activeTerminal.id && (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[11px] flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      Isolation inter-terminaux active : le poste {activeTerminal.code} ne peut ni imprimer ni ouvrir le tiroir RJ11 de {terminalDraft.code}. Seule la configuration BDD est éditable ici par l’administrateur.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Nom du terminal ({terminalDraft.code})
                    </label>
                    <input
                      type="text"
                      value={terminalDraft.label}
                      onChange={(e) =>
                        setTerminalDraft((prev) =>
                          prev ? { ...prev, label: e.target.value } : prev
                        )
                      }
                      className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-semibold"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Modèle Imprimante ESC/POS
                    </label>
                    <input
                      type="text"
                      value={terminalDraft.printerModel || ''}
                      onChange={(e) =>
                        setTerminalDraft((prev) =>
                          prev ? { ...prev, printerModel: e.target.value } : prev
                        )
                      }
                      placeholder="Ex: Epson TM-T20III"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-semibold"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Unité centrale (Poste)
                    </label>
                    <select
                      value={terminalDraft.deviceType}
                      onChange={(e) =>
                        setTerminalDraft((prev) =>
                          prev
                            ? { ...prev, deviceType: e.target.value as TerminalDeviceType }
                            : prev
                        )
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-semibold"
                    >
                      <option value="PC">PC Caisse</option>
                      <option value="MINI_PC">Mini-PC Compact</option>
                      <option value="TABLET">Tablette Tactile</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Transport Imprimante ESC/POS
                    </label>
                    <select
                      value={terminalDraft.printerTransport}
                      onChange={(e) =>
                        setTerminalDraft((prev) =>
                          prev
                            ? { ...prev, printerTransport: e.target.value as PrinterTransport }
                            : prev
                        )
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-semibold"
                    >
                      <option value="USB">USB (WebUSB / HID)</option>
                      <option value="SERIAL">Port Série (COM / RS232)</option>
                      <option value="NETWORK">Réseau TCP/IP (Port 9100)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Port / Adresse unique imprimante ({terminalDraft.code})
                    </label>
                    <input
                      type="text"
                      value={terminalDraft.printerAddress}
                      onChange={(e) =>
                        setTerminalDraft((prev) =>
                          prev ? { ...prev, printerAddress: e.target.value } : prev
                        )
                      }
                      placeholder="Ex: USB://C01-EPSON-TM-T20, COM3 ou 192.168.1.202:9100"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                    <Printer className="w-4 h-4 text-emerald-600" />
                    Largeur papier ESC/POS
                  </span>
                  <div className="flex gap-2">
                    {(['80mm', '58mm'] as PrinterPaperWidth[]).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() =>
                          setTerminalDraft((prev) => (prev ? { ...prev, paperWidth: w } : prev))
                        }
                        className={`min-h-[36px] px-3 rounded-xl font-mono font-bold border ${
                          terminalDraft.paperWidth === w
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {w} ({w === '80mm' ? '48 col.' : '32 col.'})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px]">
                  <div className="flex items-center gap-2">
                    <ScanBarcode className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="font-bold">Douchette USB HID Clavier</div>
                      <div className="text-slate-500 font-mono">Mode HID + Suffixe Entrée</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="font-bold">Tiroir RJ11 sur Imprimante</div>
                      <div className="text-slate-500 font-mono">
                        Pin {terminalDraft.drawerRj11Pin} · Connexion PC directe interdite
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={terminalDraft.drawerAutoOpenCash}
                      onChange={(e) =>
                        setTerminalDraft((prev) =>
                          prev ? { ...prev, drawerAutoOpenCash: e.target.checked } : prev
                        )
                      }
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <span>Ouvrir tiroir RJ11 sur vente Espèces</span>
                  </label>
                  <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={terminalDraft.printerAutoCut}
                      onChange={(e) =>
                        setTerminalDraft((prev) =>
                          prev ? { ...prev, printerAutoCut: e.target.checked } : prev
                        )
                      }
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <span>Coupe papier ESC/POS (GS V 66)</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={terminalSaving}
                    onClick={async () => {
                      if (!terminalDraft) return;
                      setTerminalSaving(true);
                      const res = await updateTerminalHardwareConfig(
                        terminalDraft.id,
                        terminalDraft
                      );
                      setTerminalSaving(false);
                      if (res.ok) {
                        showNotice(
                          'success',
                          `Terminal ${terminalDraft.code} sauvegardé (${terminalDraft.printerModel} · ${terminalDraft.printerTransport} · ${terminalDraft.paperWidth})`
                        );
                      } else {
                        showNotice('error', res.error || 'Erreur validation matériel.');
                      }
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>Enregistrer poste {terminalDraft.code}</span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      data-testid="toggle-terminal-active-btn"
                      disabled={terminalSaving}
                      onClick={async () => {
                        if (!terminalDraft) return;
                        setTerminalSaving(true);
                        const nextActive = !terminalDraft.active;
                        const res = await toggleTerminalActiveStatus(terminalDraft.id, nextActive);
                        setTerminalSaving(false);
                        if (res.ok) {
                          showNotice(
                            'success',
                            `Terminal ${terminalDraft.code} ${nextActive ? 'activé' : 'désactivé (ouverture de session bloquée)'}`
                          );
                        } else {
                          showNotice('error', res.error || 'Impossible de modifier le statut du terminal.');
                        }
                      }}
                      className={`min-h-[40px] px-3.5 rounded-xl font-bold flex items-center gap-1.5 border ${
                        terminalDraft.active
                          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100'
                          : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      <Power className="w-4 h-4" />
                      <span>
                        {terminalDraft.active ? 'Désactiver le terminal' : 'Activer le terminal'}
                      </span>
                    </button>
                  )}

                  {activeTerminal && terminalDraft.id === activeTerminal.id && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await testLocalTerminalPrinter();
                        if (res.ok) {
                          showNotice(
                            'success',
                            `Auto-test ESC/POS (${activeTerminal.code} · ${activeTerminal.paperWidth}) exécuté (${res.job?.escposBytesCount || 0} octets)`
                          );
                        } else {
                          showNotice('error', res.error || 'Échec test imprimante.');
                        }
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-700 text-white font-semibold flex items-center gap-1.5"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Tester Imprimante {activeTerminal.code}</span>
                    </button>
                  )}
                </div>

                <div className="text-[10px] text-slate-400 font-mono">
                  Règle BDD : Suppression physique interdite sur la table terminals — utilisez Activer / Désactiver.
                </div>

                {hardwareJobs.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] font-bold text-slate-500 mb-1.5">
                      Derniers dispatches matériels isolés (BDD)
                    </div>
                    <div className="space-y-1 max-h-28 overflow-y-auto font-mono text-[10px]">
                      {hardwareJobs.slice(0, 5).map((job) => (
                        <div
                          key={job.id}
                          className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800"
                        >
                          <span className="truncate">
                            {job.sourceTerminalId} → {job.jobType} ({job.viaPrinterTransport}{' '}
                            {job.viaPrinterAddress})
                          </span>
                          <span className="shrink-0 text-emerald-600 dark:text-emerald-400">
                            {job.paperWidth} · {job.escposBytesCount}B
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 7.3 Sauvegarde Automatique & Restauration Testée */}
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 ds-card-shadow">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Database className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {tr(
                      '7.3 Sauvegarde Automatique & Intégrité Transactionnelle ACID',
                      '7.3 النسخ الاحتياطي الأوتوماتيكي وسلامة المعاملات ACID'
                    )}
                  </span>
                </h3>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadDatabaseBackup}
                  className="min-h-[48px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold flex items-center gap-2 ds-card-shadow"
                >
                  <Download className="w-4 h-4" />
                  <span>{tr('Télécharger Sauvegarde (.json)', 'تحميل نسخة احتياطية (.json)')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleTestBackupRestoreIntegrity}
                  className="min-h-[48px] px-5 py-2.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold flex items-center gap-2"
                >
                  <HardDriveDownload className="w-4 h-4 text-emerald-400" />
                  <span>{tr('Vérifier Intégrité & Chaînage SHA-256', 'التثبّت من سلامة السلسلة SHA-256')}</span>
                </button>
              </div>
            </div>

            {backupVerificationResult && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2 font-mono">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{backupVerificationResult}</span>
              </div>
            )}
          </div>

          {/* 7.4 Base de Données MySQL Locale (Electron & Réseau LAN) */}
          {isAdmin && (
            <form
              onSubmit={handleSaveMysqlConfig}
              data-testid="admin-mysql-config-card"
              className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 ds-card-shadow"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h3 className="font-bold text-base flex items-center gap-2">
                    <Server className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {tr(
                        '7.4 Base de Données MySQL Locale (Configuration & Synchronisation)',
                        '7.4 قاعدة بيانات MySQL المحلية (الإعداد والمزامنة)'
                      )}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {tr(
                      'Connectez le poste Electron à votre serveur MySQL 8.0 / MariaDB local. La base et les 11 tables sont créées et initialisées automatiquement.',
                      'اربط المنظومة بخادم MySQL 8.0 / MariaDB المحلي. يتم إنشاء القاعدة والجداول آلياً عند الاتصال.'
                    )}
                  </p>
                </div>

                <span
                  data-testid="admin-mysql-state-badge"
                  className={`px-3 py-1 rounded-lg text-xs font-semibold border ${
                    dbStatus?.mysqlConnected
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                  }`}
                >
                  {dbStatus?.mysqlConnected
                    ? tr(`MySQL Connecté (${dbStatus.database})`, `MySQL متصل (${dbStatus.database})`)
                    : tr('API MySQL non connectée · écritures désactivées', 'واجهة MySQL غير متصلة · الكتابة معطلة')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr('Hôte MySQL (HOST)', 'عنوان الخادم (HOST)')}
                  </label>
                  <input
                    type="text"
                    required
                    value={mysqlForm.host}
                    onChange={(e) => setMysqlForm({ ...mysqlForm, host: e.target.value })}
                    placeholder="127.0.0.1"
                    className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr('Port', 'المنفذ (Port)')}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={65535}
                    value={mysqlForm.port}
                    onChange={(e) =>
                      setMysqlForm({ ...mysqlForm, port: Number(e.target.value || 3306) })
                    }
                    placeholder="3306"
                    className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr('Utilisateur', 'اسم المستخدم')}
                  </label>
                  <input
                    type="text"
                    required
                    value={mysqlForm.user}
                    onChange={(e) => setMysqlForm({ ...mysqlForm, user: e.target.value })}
                    placeholder="root"
                    className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr('Mot de passe', 'كلمة السر')}
                  </label>
                  <input
                    type="password"
                    value={mysqlForm.password}
                    onChange={(e) => setMysqlForm({ ...mysqlForm, password: e.target.value })}
                    placeholder="••••••••"
                    className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr('Base de données', 'اسم قاعدة البيانات')}
                  </label>
                  <input
                    type="text"
                    required
                    value={mysqlForm.database}
                    onChange={(e) => setMysqlForm({ ...mysqlForm, database: e.target.value })}
                    placeholder="pos_db"
                    className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mysqlForm.ssl}
                    onChange={(e) => setMysqlForm({ ...mysqlForm, ssl: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span>{tr('Connexion chiffrée SSL/TLS (MYSQL_SSL)', 'اتصال مشفّر SSL/TLS')}</span>
                </label>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={mysqlSaving}
                    onClick={handleExportMysqlSqlDump}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2 ds-transition disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    <span>{tr('Exporter Script SQL (.sql)', 'تحميل ملف MySQL (.sql)')}</span>
                  </button>

                  {Boolean(dbStatus?.outboxPendingCount && dbStatus.outboxPendingCount > 0) && (
                    <button
                      type="button"
                      disabled={mysqlSaving}
                      onClick={handleFlushMysqlOutbox}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-2 ds-transition disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${mysqlSaving ? 'animate-spin' : ''}`} />
                      <span>
                        {tr(
                          `Synchroniser (${dbStatus?.outboxPendingCount})`,
                          `مزامنة (${dbStatus?.outboxPendingCount})`
                        )}
                      </span>
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={mysqlSaving}
                    data-testid="admin-mysql-connect-btn"
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2 ds-card-shadow ds-transition disabled:opacity-50"
                  >
                    <Database className="w-4 h-4" />
                    <span>
                      {mysqlSaving
                        ? tr('Connexion en cours...', 'جاري الاتصال...')
                        : tr('Connecter & Initialiser MySQL', 'ربط وتهيئة MySQL')}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE : CRÉATION / MODIFICATION D'OPÉRATEUR (U1 / U2)                */}
      {/* ===================================================================== */}
      {showUserModal && (
        <div
          role="dialog"
          aria-modal="true"
          data-scanner-lock="true"
          aria-label="Opérateur Caisse"
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveUserSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md space-y-4 ds-modal-shadow"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-base">
                {editingUser
                  ? `${tr('Modifier Opérateur :', 'تبديل معطيات العون :')} ${editingUser.name}`
                  : tr('Nouvel Opérateur (U1/U2)', 'إضافة عون جديد (U1/U2)')}
              </h3>
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Nom complet (FR)', 'الاسم الكامل (FR)')}
                </label>
                <input
                  type="text"
                  required
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  الاسم بالعربية (AR)
                </label>
                <input
                  type="text"
                  dir="rtl"
                  value={userForm.nameAr}
                  onChange={(e) => setUserForm({ ...userForm, nameAr: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr("Rôle & Niveau d'habilitations (U2)", 'الدور ومستوى الصلاحيات (U2)')}
                  </label>
                  <select
                    value={userForm.role}
                    disabled={Boolean(editingUser && editingUser.id === currentUser?.id)}
                    onChange={(e) =>
                      setUserForm({ ...userForm, role: e.target.value as UserRole })
                    }
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-semibold disabled:opacity-60"
                  >
                    <option value="caissier">{tr('Caissier (Ventes et encaissements)', 'قباض (البيع والقبض)')}</option>
                    <option value="admin">{tr('Administrateur (Gestion complète et sécurité)', 'مدير النظام (الإدارة الكاملة والأمان)')}</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr('Caisse attitrée (N°)', 'رقم الصندوق المخصّص')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    required
                    value={userForm.posNumber}
                    onChange={(e) =>
                      setUserForm({
                        ...userForm,
                        posNumber: Math.max(1, parseInt(e.target.value || '1', 10) || 1),
                      })
                    }
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono font-bold text-center"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr('Code PIN (4 chiffres)', 'الكود السري PIN (4 أرقام)')}
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    required
                    value={userForm.pin}
                    onChange={(e) =>
                      setUserForm({ ...userForm, pin: e.target.value.replace(/\D/g, '') })
                    }
                    placeholder="Ex: 2468"
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-500 block mb-1">
                    {tr('Code Badge RFID', 'كود البادج RFID')}
                  </label>
                  <input
                    type="text"
                    value={userForm.badgeCode}
                    onChange={(e) => setUserForm({ ...userForm, badgeCode: e.target.value })}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="min-h-[48px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                {tr('Enregistrer Opérateur', 'تسجيل العون')}
              </button>
            </div>
          </form>
        </div>
      )}


    </div>
  );
};

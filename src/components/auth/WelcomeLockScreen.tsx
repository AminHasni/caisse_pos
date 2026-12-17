import React, { useEffect, useState } from 'react';
import {
  Lock,
  Delete,
  Globe,
  UserPlus,
  Sun,
  Moon,
} from 'lucide-react';
import { AppLogo } from '../common/AppLogo';
import { User, StoreConfig, PosTerminal } from '../../types/pos';
import { Locale } from '../../utils/i18n';
import { ArchitectSignature } from '../common/ArchitectSignature';

interface WelcomeLockScreenProps {
  locale: Locale;
  setLocale: (loc: Locale) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  isOffline: boolean;
  t: (key: string) => string;
  resolvedAppName: string;
  resolvedStoreName: string;
  storeConfig: StoreConfig;
  activeTerminal?: PosTerminal | null;
  getServerNowDate: () => Date;
  isLoadingDb: boolean;
  activeUsers: User[];
  selectedOperator: User | null;
  pendingLoginUserId: string | null;
  setPendingLoginUserId: (id: string | null) => void;
  pinInput: string;
  pinError: boolean;
  loginErrorMessage?: string | null;
  handleNumpadTap: (val: string) => void;
  initAppName: string;
  setInitAppName: (val: string) => void;
  initStoreName: string;
  setInitStoreName: (val: string) => void;
  initAdminName: string;
  setInitAdminName: (val: string) => void;
  initAdminEmail: string;
  setInitAdminEmail: (val: string) => void;
  initAdminPin: string;
  setInitAdminPin: (val: string) => void;
  initAdminError: string | null;
  handleCreateInitialAdmin: (e: React.FormEvent) => void;
}

export const WelcomeLockScreen: React.FC<WelcomeLockScreenProps> = ({
  locale,
  setLocale,
  theme,
  toggleTheme,
  t,
  resolvedAppName,
  resolvedStoreName,
  storeConfig,
  activeTerminal,
  getServerNowDate,
  isLoadingDb,
  activeUsers,
  selectedOperator,
  setPendingLoginUserId,
  pinInput,
  pinError,
  loginErrorMessage,
  handleNumpadTap,
  initAppName,
  setInitAppName,
  initStoreName,
  setInitStoreName,
  initAdminName,
  setInitAdminName,
  initAdminEmail,
  setInitAdminEmail,
  initAdminPin,
  setInitAdminPin,
  initAdminError,
  handleCreateInitialAdmin,
}) => {
  const [now, setNow] = useState(() => getServerNowDate());

  useEffect(() => {
    setNow(getServerNowDate());
    const timer = window.setInterval(() => setNow(getServerNowDate()), 15000);
    return () => window.clearInterval(timer);
  }, [getServerNowDate]);

  const isAr = locale === 'ar';
  const dateLocale = isAr ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN';
  const formattedTime = now.toLocaleTimeString(dateLocale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const formattedDate = now.toLocaleDateString(dateLocale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const posCode =
    activeTerminal?.code || `C0${selectedOperator?.posNumber || storeConfig.posNumber || 1}`;
  const isTerminalDeactivated = activeTerminal?.active === false;

  return (
    <div
      data-testid="pin-lock-screen"
      className="relative flex-1 w-full h-full overflow-y-auto lg:overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 grid grid-cols-1 lg:grid-cols-12 select-none"
    >
      {/* Panneau gauche : Identité magasin, Horloge & Repères métier */}
      <section className="lg:col-span-5 bg-gradient-to-br from-[#08122e] via-[#132c6b] to-[#0b183b] text-white p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6 relative overflow-hidden lg:h-full">
        {/* Géométrie architecturale discrète en arrière-plan */}
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.06] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div
          aria-hidden="true"
          className="absolute -right-24 -top-24 w-80 h-80 rounded-full border border-white/10 pointer-events-none"
        />

        {/* Bloc supérieur : Identité de l'établissement */}
        <div className="relative flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl overflow-hidden shadow-md ring-1 ring-white/15 flex items-center justify-center shrink-0">
            <AppLogo className="w-12 h-12" />
          </div>
          <div className="text-start min-w-0 leading-tight">
            <div className="text-base font-extrabold tracking-tight text-white truncate">
              {resolvedAppName}
            </div>
            <div className="text-xs font-medium text-sky-200/85 truncate tabular-nums mt-0.5">
              {resolvedStoreName} · {posCode}
            </div>
          </div>
        </div>

        {/* Bloc central : Horloge temps réel, Titre métier & Repères caisse */}
        <div className="relative space-y-7 my-auto py-2">
          {/* Horloge & Date */}
          <div className="border-y border-white/15 py-5 space-y-1.5">
            <div
              dir="ltr"
              className="text-5xl sm:text-6xl font-extrabold font-mono tabular-nums tracking-tight text-white leading-none text-start"
            >
              {formattedTime}
            </div>
            <div className="text-sm font-medium text-sky-200/90 capitalize text-start">
              {formattedDate}
            </div>
          </div>

          {/* Présentation métier */}
          <div className="space-y-3 text-start">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-snug max-w-md [text-wrap:balance]">
              {isAr
                ? 'منظومة البيع وإدارة الخردوات'
                : 'Caisse & Gestion de Quincaillerie'}
            </h1>
            <p className="text-sm text-sky-100/80 leading-relaxed max-w-md">
              {isAr
                ? 'إدارة سريعة للمبيعات، البيع بالميزان وبالمتر، ومتابعة المخزون بدقة المليم التونسي.'
                : 'Encaissement tactile rapide en dinar tunisien, outillage, visserie au poids, coupe au mètre et suivi des comptes clients.'}
            </p>
          </div>

          {/* Repères opérationnels sobres (sans pilules ni cartes imbriquées) */}
          <div className="grid grid-cols-3 gap-4 pt-5 border-t border-white/15 text-start">
            <div>
              <div className="text-[11px] font-medium text-sky-200/70">
                {isAr ? 'العملة' : 'Devise'}
              </div>
              <div className="text-sm font-bold font-mono tabular-nums text-white mt-0.5">
                TND · 0.000
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-sky-200/70">
                {isAr ? 'الصندوق' : 'Poste'}
              </div>
              <div className="text-sm font-bold font-mono tabular-nums text-white mt-0.5">
                {posCode}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-sky-200/70">
                {isAr ? 'الدخول' : 'Accès'}
              </div>
              <div className="text-sm font-bold font-mono tabular-nums text-white mt-0.5">
                {isAr ? '4 أرقام' : 'PIN · 4 chiffres'}
              </div>
            </div>
          </div>
        </div>

        {/* Bas de panneau : Signature */}
        <div className="relative">
          <div dir="ltr" className="hidden lg:flex justify-start pt-1">
            <ArchitectSignature locale={locale} />
          </div>
        </div>
      </section>

      {/* Panneau droit : Barre utilitaires + Authentification PIN tactile */}
      <section className="lg:col-span-7 bg-slate-50 dark:bg-slate-950 p-6 sm:p-8 lg:px-12 lg:py-8 flex flex-col justify-between gap-4 lg:h-full lg:overflow-hidden">
        {/* Utilitaires en haut à droite : Thème & Langue */}
        <header className="w-full flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? t('themeDark') : t('themeLight')}
            className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center ds-transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            {theme === 'light' ? (
              <Moon className="w-4 h-4 text-slate-600" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400" />
            )}
          </button>

          <div className="flex items-center bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 gap-1">
            <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 ms-2 me-0.5 shrink-0" />
            <button
              type="button"
              onClick={() => setLocale('fr')}
              className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ds-transition ${
                locale === 'fr'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Français
            </button>
            <button
              type="button"
              onClick={() => setLocale('ar')}
              className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ds-transition ${
                locale === 'ar'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              عربي تونسي
            </button>
          </div>
        </header>

        {/* Zone centrale de saisie PIN (un seul niveau d'élévation, zéro troncature) */}
        <div className="w-full max-w-[440px] mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 ds-modal-shadow space-y-5 my-auto">
          {/* En-tête d'authentification */}
          <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="text-start min-w-0 flex-1">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t('lockScreenTitle')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {resolvedStoreName} · {isAr ? 'الدخول برمز PIN من 4 أرقام' : 'Authentification par code PIN'}
              </p>
            </div>
          </div>

          {!isLoadingDb && activeUsers.length === 0 ? (
            <form onSubmit={handleCreateInitialAdmin} className="space-y-3">
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>
                  {isAr
                    ? 'إعداد المتجر : أنشئ اسم المنظومة، اسم المغازة وحساب المسؤول الأول.'
                    : 'Initialisation du Magasin : définissez le nom de l’application, du magasin et le compte Administrateur.'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {isAr ? 'اسم التطبيق / المنظومة' : 'Nom de l’application'}
                  </label>
                  <input
                    type="text"
                    value={initAppName}
                    onChange={(e) => setInitAppName(e.target.value)}
                    placeholder="Quincaillerie POS & Stock"
                    className="w-full min-h-[42px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {isAr ? 'اسم المغازة / نقطة البيع' : 'Nom du magasin'}
                  </label>
                  <input
                    type="text"
                    value={initStoreName}
                    onChange={(e) => setInitStoreName(e.target.value)}
                    placeholder="Quincaillerie Centrale"
                    className="w-full min-h-[42px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {isAr ? 'الاسم الكامل' : 'Nom complet'}
                  </label>
                  <input
                    type="text"
                    required
                    value={initAdminName}
                    onChange={(e) => setInitAdminName(e.target.value)}
                    placeholder={isAr ? 'الاسم واللقب' : 'Nom et prénom'}
                    className="w-full min-h-[42px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {isAr ? 'رمز PIN السري (4 أرقام)' : 'Code PIN (4 chiffres)'}
                  </label>
                  <input
                    type="password"
                    required
                    maxLength={4}
                    pattern="\d{4}"
                    value={initAdminPin}
                    onChange={(e) =>
                      setInitAdminPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="••••"
                    className="w-full min-h-[42px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-center text-lg tracking-widest"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                  {isAr ? 'البريد الإلكتروني (اختياري)' : 'E-mail professionnel (optionnel)'}
                </label>
                <input
                  type="email"
                  value={initAdminEmail}
                  onChange={(e) => setInitAdminEmail(e.target.value)}
                  placeholder="contact@etablissement.tn"
                  className="w-full min-h-[42px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm"
                />
              </div>
              {initAdminError && (
                <div className="text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-2.5 rounded-xl text-center">
                  {initAdminError}
                </div>
              )}
              <button
                type="submit"
                className="w-full min-h-[48px] bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-sm ds-transition"
              >
                {isAr
                  ? 'إنشاء الحساب وفتح الصندوق'
                  : 'Créer le compte Administrateur & Déverrouiller'}
              </button>
            </form>
          ) : (
            <>
              {selectedOperator && (
                <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {isAr
                      ? `المستعمل : ${selectedOperator.nameAr || selectedOperator.name} · صندوق C0${selectedOperator.posNumber || 1}`
                      : `Opérateur : ${selectedOperator.name} (${selectedOperator.role.toUpperCase()}) · Caisse C0${selectedOperator.posNumber || 1}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingLoginUserId(null);
                      handleNumpadTap('C');
                    }}
                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    {isAr ? 'تغيير' : 'Changer'}
                  </button>
                </div>
              )}

              {/* Indicateur de saisie PIN (intégré sans double bordure) */}
              <div className="py-3 flex flex-col items-center justify-center gap-3">
                <div
                  data-testid="pin-dots-indicator"
                  data-pin-length={pinInput.length}
                  aria-label={
                    selectedOperator
                      ? isAr
                        ? `الرمز السري لـ ${selectedOperator.nameAr || selectedOperator.name}`
                        : `Code PIN de ${selectedOperator.name}`
                      : isAr
                      ? 'الرمز السري للمشغل'
                      : 'Code PIN opérateur'
                  }
                  className="flex items-center justify-center gap-4 py-1"
                  dir="ltr"
                >
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className={`w-4 h-4 rounded-full border-2 ds-transition ${
                        pinInput.length > idx
                          ? 'bg-emerald-600 border-emerald-600 scale-110'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-600'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {(isTerminalDeactivated || pinError || loginErrorMessage) && (
                <div
                  role="alert"
                  data-testid="pin-error-alert"
                  className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 py-2.5 px-3 rounded-xl text-center"
                >
                  {loginErrorMessage
                    ? loginErrorMessage
                    : isTerminalDeactivated
                    ? `Terminal ${posCode} désactivé. Ouverture de session impossible sur ce poste.`
                    : selectedOperator
                    ? `Code PIN incorrect pour ${selectedOperator.name}. Veuillez réessayer.`
                    : t('lockScreenError')}
                </div>
              )}

              {/* Pavé numérique tactile */}
              <div className="grid grid-cols-3 gap-2.5" dir="ltr">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'BACK'].map((key) => {
                  const isControl = key === 'C' || key === 'BACK';
                  return (
                    <button
                      key={key}
                      type="button"
                      data-testid={`pin-key-${key}`}
                      aria-label={
                        key === 'BACK'
                          ? 'Corriger chiffre'
                          : key === 'C'
                          ? t('clearKey')
                          : `Chiffre ${key}`
                      }
                      onClick={() => handleNumpadTap(key)}
                      className={`min-h-[58px] rounded-xl font-bold flex items-center justify-center ds-transition active:scale-[0.97] border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                        isControl
                          ? 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 text-xs font-semibold'
                          : 'bg-slate-50/70 dark:bg-slate-800/50 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700 font-mono text-xl tabular-nums'
                      }`}
                    >
                      {key === 'BACK' ? (
                        <Delete className="w-5 h-5" />
                      ) : key === 'C' ? (
                        t('clearKey')
                      ) : (
                        key
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Signature mobile/tablette */}
        <footer className="flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div dir="ltr" className="flex lg:hidden justify-start">
            <ArchitectSignature locale={locale} />
          </div>
        </footer>
      </section>
    </div>
  );
};

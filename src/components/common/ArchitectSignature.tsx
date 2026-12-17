import React from 'react';
import { Radio, Phone } from 'lucide-react';
import { Locale } from '../../utils/i18n';

interface ArchitectSignatureProps {
  locale: Locale;
}

export const ArchitectSignature: React.FC<ArchitectSignatureProps> = ({ locale }) => {
  const isAr = locale === 'ar';
  const isEn = locale === 'en';

  const fullName = isAr ? 'محمد أمين حسني' : 'Mohamed Amin Hasni';
  const titleText = isAr
    ? 'مهندس اتصالات'
    : isEn
    ? 'Telecommunications Engineer'
    : 'Ingénieur en Télécommunications';

  return (
    <div
      data-testid="architect-signature"
      dir={isAr ? 'rtl' : 'ltr'}
      className="select-none pointer-events-none inline-flex flex-wrap items-center gap-3 px-4 py-2.5 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 ds-card-shadow max-w-full"
    >
      <div className="w-9 h-9 rounded-lg bg-emerald-600/10 dark:bg-emerald-500/15 border border-emerald-600/20 dark:border-emerald-400/25 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
        <Radio className="w-4 h-4" />
      </div>

      <div className="flex flex-col text-start leading-tight min-w-0">
        <span className="text-xs sm:text-[13px] font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
          {fullName}
        </span>
        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
          {titleText}
        </span>
      </div>

      <span
        aria-hidden="true"
        className="hidden sm:block h-7 w-px bg-slate-200 dark:bg-slate-800 shrink-0"
      />

      <div
        dir="ltr"
        className="inline-flex items-center gap-2 shrink-0"
      >
        <div className="inline-flex items-center gap-1.5 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-600/10 dark:bg-emerald-500/15 border border-emerald-600/20 dark:border-emerald-400/25 flex items-center justify-center shrink-0">
            <Phone className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
          </div>
          <div className="w-7 h-7 rounded-lg bg-[#25D366] border border-[#1da851]/30 flex items-center justify-center shrink-0 shadow-2xs">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="w-4 h-4 text-white shrink-0"
              fill="none"
            >
              <path
                d="M12.5 3.5a8 8 0 1 1-4.1 14.87L4 20l1.55-4.35A8 8 0 0 1 12.5 3.5Z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M9.8 7.3c-.2-.45-.4-.46-.6-.47h-.5c-.18 0-.47.07-.72.34-.25.27-.93.91-.93 2.22s.96 2.58 1.09 2.76c.14.18 1.85 2.94 4.56 4.01 2.25.89 2.71.71 3.2.67.49-.05 1.57-.64 1.8-1.26.22-.62.22-1.16.15-1.27-.07-.11-.25-.18-.52-.32-.27-.13-1.57-.78-1.82-.86-.24-.09-.42-.14-.6.13-.18.27-.7.87-.85 1.05-.16.18-.31.2-.58.07-.27-.14-1.13-.42-2.15-1.33-.8-.71-1.33-1.58-1.49-1.85-.16-.27-.02-.42.12-.55.12-.12.27-.31.4-.47.14-.16.18-.27.27-.45.09-.18.04-.34-.02-.47-.07-.13-.59-1.45-.82-1.98Z"
                fill="currentColor"
              />
            </svg>
          </div>
        </div>
        <span className="text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100 tracking-tight whitespace-nowrap">
          29292395
        </span>
      </div>
    </div>
  );
};

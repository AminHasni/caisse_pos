import React, { useState } from 'react';
import { Delete, RotateCcw, Check, Hash, Type } from 'lucide-react';

interface TouchNumpadProps {
  value: string;
  onChange: (nextValue: string) => void;
  allowDecimal?: boolean;
  maxLength?: number;
  presets?: { label: string; value: string }[];
  compact?: boolean;
}

export const TouchNumpad: React.FC<TouchNumpadProps> = ({
  value,
  onChange,
  allowDecimal = true,
  maxLength = 12,
  presets,
  compact = false,
}) => {
  const handleKey = (key: string) => {
    if (key === 'C') {
      onChange('');
      return;
    }
    if (key === 'BACK') {
      onChange(value.slice(0, -1));
      return;
    }
    if (key === '.') {
      if (!allowDecimal || value.includes('.')) return;
      onChange(value === '' ? '0.' : value + '.');
      return;
    }
    if (value.length >= maxLength) return;
    if (value === '0' && allowDecimal) {
      onChange(key);
    } else {
      onChange(value + key);
    }
  };

  const btnHeight = compact ? 'min-h-[42px] text-sm' : 'min-h-[48px] text-base';

  return (
    <div className="space-y-2 select-none">
      {presets && presets.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onChange(preset.value)}
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-900 hover:text-white dark:hover:bg-blue-600 text-slate-700 dark:text-slate-200 font-mono font-bold text-xs ds-transition active:scale-95"
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-4 gap-1.5">
        {['7', '8', '9', 'BACK', '4', '5', '6', 'C', '1', '2', '3', allowDecimal ? '.' : '00'].map(
          (key) => {
            if (key === 'BACK') {
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleKey('BACK')}
                  aria-label="Effacer un chiffre"
                  className={`${btnHeight} rounded-xl bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center active:scale-95 ds-transition`}
                >
                  <Delete className="w-4 h-4" />
                </button>
              );
            }
            if (key === 'C') {
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleKey('C')}
                  aria-label="Tout effacer"
                  className={`${btnHeight} rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 font-bold text-xs flex items-center justify-center active:scale-95 ds-transition`}
                >
                  C
                </button>
              );
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleKey(key)}
                className={`${btnHeight} rounded-xl bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-mono font-bold tabular-nums flex items-center justify-center active:scale-95 ds-transition border border-slate-200/60 dark:border-slate-700/60`}
              >
                {key}
              </button>
            );
          }
        )}
        <button
          type="button"
          onClick={() => handleKey('0')}
          className={`${btnHeight} col-span-4 rounded-xl bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-mono font-bold tabular-nums flex items-center justify-center active:scale-95 ds-transition border border-slate-200/60 dark:border-slate-700/60`}
        >
          0
        </button>
      </div>
    </div>
  );
};

interface TouchKeyboardProps {
  value: string;
  onChange: (nextValue: string) => void;
  locale?: 'fr' | 'ar' | 'en';
  defaultMode?: 'num' | 'alpha';
  onClose?: () => void;
  compact?: boolean;
  showPhonePresets?: boolean;
}

const FR_ROWS = [
  ['A', 'Z', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['Q', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'M'],
  ['W', 'X', 'C', 'V', 'B', 'N'],
];

const AR_ROWS = [
  ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج'],
  ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
  ['ئ', 'ء', 'ؤ', 'ر', 'ى', 'ة', 'و', 'ز', 'ظ', 'د'],
];

export const TouchSearchKeyboard: React.FC<TouchKeyboardProps> = ({
  value,
  onChange,
  locale = 'fr',
  defaultMode = 'alpha',
  onClose,
  compact = false,
  showPhonePresets = false,
}) => {
  const [mode, setMode] = useState<'num' | 'alpha'>(defaultMode);
  const [alphaLang, setAlphaLang] = useState<'fr' | 'ar'>(locale === 'ar' ? 'ar' : 'fr');

  const appendChar = (ch: string) => {
    onChange(value + ch);
  };

  const handleBackspace = () => {
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    onChange('');
  };

  const keyHeight = compact ? 'min-h-[38px] text-xs' : 'min-h-[44px] text-sm';

  return (
    <div
      className="bg-slate-100/90 dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-2.5 space-y-2 select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Mode Switcher Bar: Clavier Lettres vs Pavé Numérique (0-9) */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode('alpha');
              setAlphaLang('fr');
            }}
            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ds-transition ${
              mode === 'alpha' && alphaLang === 'fr'
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Type className="w-3 h-3" />
            <span>AZERTY</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('alpha');
              setAlphaLang('ar');
            }}
            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ds-transition ${
              mode === 'alpha' && alphaLang === 'ar'
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>عربي</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('num')}
            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ds-transition ${
              mode === 'num'
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Hash className="w-3 h-3" />
            <span>0-9 {showPhonePresets ? '(Tél)' : ''}</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleClear}
            className="min-h-[32px] px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-[11px] font-bold flex items-center gap-1 active:scale-95 ds-transition"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{locale === 'ar' ? 'فسّخ' : 'Vider'}</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[32px] px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 active:scale-95 ds-transition"
            >
              <Check className="w-3.5 h-3.5" />
              <span>OK</span>
            </button>
          )}
        </div>
      </div>

      {mode === 'num' ? (
        <div className="space-y-1.5">
          {showPhonePresets && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {['+216', '98', '55', '22', '71'].map((prefix) => (
                <button
                  key={prefix}
                  type="button"
                  onClick={() => appendChar(prefix)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-blue-900 hover:text-white text-slate-700 dark:text-slate-200 font-mono font-bold text-xs border border-slate-200/80 dark:border-slate-800 active:scale-95 ds-transition"
                >
                  {prefix}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-6 gap-1.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendChar(digit)}
                className={`${keyHeight} rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono font-bold tabular-nums border border-slate-200/80 dark:border-slate-800 flex items-center justify-center active:scale-95 ds-transition shadow-2xs`}
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={handleBackspace}
              aria-label="Effacer caractère"
              className={`${keyHeight} col-span-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center gap-1 active:scale-95 ds-transition`}
            >
              <Delete className="w-4 h-4" />
              <span className="text-xs">⌫</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          {/* Quick numeric top strip in alpha mode */}
          <div className="grid grid-cols-10 gap-1">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendChar(digit)}
                className="min-h-[34px] rounded-lg bg-white/80 dark:bg-slate-900/80 hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono font-bold text-xs border border-slate-200/60 dark:border-slate-800 flex items-center justify-center active:scale-95 ds-transition"
              >
                {digit}
              </button>
            ))}
          </div>

          {(alphaLang === 'ar' ? AR_ROWS : FR_ROWS).map((row, rIdx) => (
            <div
              key={rIdx}
              className="flex justify-center gap-1"
            >
              {row.map((letter) => (
                <button
                  key={letter}
                  type="button"
                  onClick={() => appendChar(alphaLang === 'fr' ? letter.toLowerCase() : letter)}
                  className={`${keyHeight} flex-1 min-w-[26px] rounded-lg bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 font-bold border border-slate-200/80 dark:border-slate-800 flex items-center justify-center active:scale-95 ds-transition shadow-2xs`}
                >
                  {letter}
                </button>
              ))}
              {rIdx === 2 && (
                <button
                  type="button"
                  onClick={handleBackspace}
                  aria-label="Effacer caractère"
                  className={`${keyHeight} px-3 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center active:scale-95 ds-transition`}
                >
                  <Delete className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}

          {/* Bottom Space bar */}
          <div className="flex gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => appendChar(' ')}
              className="min-h-[38px] flex-1 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold border border-slate-200/80 dark:border-slate-800 flex items-center justify-center active:scale-[0.99] ds-transition"
            >
              {alphaLang === 'ar' ? 'مسافة (Espace)' : 'Espace'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import { Keyboard, X, Delete, CornerDownLeft, Space, Globe } from 'lucide-react';

interface VirtualKeyboardProps {
  isOpen: boolean;
  onClose: () => void;
  locale: 'fr' | 'ar';
}

const FR_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['A', 'Z', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['Q', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'M'],
  ['W', 'X', 'C', 'V', 'B', 'N', '.', '-', '@', '/'],
];

const AR_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج'],
  ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
  ['ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ', '.'],
];

const NUMPAD_KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '000', '.'];

/**
 * EK-2 : Clavier virtuel tactile intégré à l'application (Pavé numérique + Clavier alphabétique FR/AR)
 * Aucune dépendance au clavier système OS (Windows Touch Keyboard / Onboard Linux désactivés).
 */
export const VirtualKeyboard: React.FC<VirtualKeyboardProps> = ({ isOpen, onClose, locale }) => {
  const [layout, setLayout] = useState<'FR' | 'AR' | 'NUM'>(locale === 'ar' ? 'AR' : 'FR');
  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  if (!isOpen) return null;

  const dispatchToActiveInput = (action: 'CHAR' | 'BACKSPACE' | 'CLEAR' | 'ENTER', char = '') => {
    const activeEl = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
    const target =
      activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')
        ? activeEl
        : (document.querySelector('input[type="text"], input[type="search"], input:not([type="hidden"])') as
            | HTMLInputElement
            | null);

    if (!target) return;

    target.focus();
    const currentVal = target.value || '';
    let nextVal = currentVal;

    if (action === 'CHAR') {
      nextVal = currentVal + char;
    } else if (action === 'BACKSPACE') {
      nextVal = currentVal.slice(0, -1);
    } else if (action === 'CLEAR') {
      nextVal = '';
    } else if (action === 'ENTER') {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      return;
    }

    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value'
    )?.set;
    if (nativeInputValueSetter && target.tagName === 'INPUT') {
      nativeInputValueSetter.call(target, nextVal);
    } else {
      target.value = nextVal;
    }
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const rows = layout === 'AR' ? AR_ROWS : FR_ROWS;

  return (
    <div
      data-testid="kiosk-virtual-keyboard"
      className="fixed bottom-3 inset-x-0 z-50 mx-auto max-w-4xl px-3 select-none"
      onMouseDown={(e) => e.preventDefault()} // Préserve le focus sur le champ de saisie actif
    >
      <div className="bg-slate-900/95 backdrop-blur-md border-2 border-slate-700 rounded-2xl p-3.5 shadow-2xl text-white">
        {/* Barre d'en-tête du clavier tactile EK-2 */}
        <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center">
              <Keyboard className="w-4 h-4" />
            </span>
            <div>
              <div className="text-xs font-bold tracking-tight flex items-center gap-2">
                <span>{tr('Clavier Tactile Intégré (EK-2)', 'لوحة المفاتيح اللمسية المدمجة (EK-2)')}</span>
                <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-emerald-400">
                  OS-KEYBOARD FREE
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLayout('FR')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-bold transition ${
                layout === 'FR'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              FR (AZERTY)
            </button>
            <button
              type="button"
              onClick={() => setLayout('AR')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-bold transition ${
                layout === 'AR'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              عربي (AR)
            </button>
            <button
              type="button"
              onClick={() => setLayout('NUM')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-bold font-mono transition ${
                layout === 'NUM'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              123 · TND
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer clavier virtuel"
              className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-800 hover:bg-rose-600/80 text-slate-300 hover:text-white flex items-center justify-center transition ms-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Grille des touches */}
        {layout === 'NUM' ? (
          <div className="grid grid-cols-4 gap-2 max-w-md mx-auto">
            {NUMPAD_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => dispatchToActiveInput('CHAR', k)}
                className="min-h-[52px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-emerald-600 text-lg font-mono font-bold text-white border border-slate-700 transition"
              >
                {k}
              </button>
            ))}
            <button
              type="button"
              onClick={() => dispatchToActiveInput('BACKSPACE')}
              className="col-span-2 min-h-[48px] rounded-xl bg-amber-600/25 hover:bg-amber-600/40 border border-amber-500/40 text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Delete className="w-4 h-4" />
              {tr('Effacer', 'مسح حرف')}
            </button>
            <button
              type="button"
              onClick={() => dispatchToActiveInput('CLEAR')}
              className="min-h-[48px] rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/40 text-rose-200 font-bold text-xs"
            >
              {tr('Vider', 'تفريغ')}
            </button>
            <button
              type="button"
              onClick={() => dispatchToActiveInput('ENTER')}
              className="min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1"
            >
              <CornerDownLeft className="w-4 h-4" />
              OK
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            {rows.map((row, rIdx) => (
              <div key={rIdx} className="flex items-center justify-center gap-1.5">
                {row.map((char) => (
                  <button
                    key={char}
                    type="button"
                    onClick={() => dispatchToActiveInput('CHAR', char)}
                    className="flex-1 min-h-[46px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-emerald-600 text-sm sm:text-base font-bold text-white border border-slate-700/80 transition"
                  >
                    {char}
                  </button>
                ))}
              </div>
            ))}

            {/* Barre inférieure : Langue, Espace, Retour, Entrée */}
            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setLayout(layout === 'FR' ? 'AR' : 'FR')}
                className="min-h-[46px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-emerald-300 flex items-center gap-1.5"
              >
                <Globe className="w-4 h-4" />
                {layout === 'FR' ? 'AR' : 'FR'}
              </button>
              <button
                type="button"
                onClick={() => dispatchToActiveInput('CHAR', ' ')}
                className="flex-1 min-h-[46px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-emerald-600 border border-slate-700 text-xs font-bold text-slate-200 flex items-center justify-center gap-2"
              >
                <Space className="w-4 h-4" />
                {tr('ESPACE', 'مسافة')}
              </button>
              <button
                type="button"
                onClick={() => dispatchToActiveInput('BACKSPACE')}
                className="min-h-[46px] px-4 rounded-xl bg-amber-600/25 hover:bg-amber-600/40 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1.5"
              >
                <Delete className="w-4 h-4" />
                {tr('Retour', 'حذف')}
              </button>
              <button
                type="button"
                onClick={() => dispatchToActiveInput('CLEAR')}
                className="min-h-[46px] px-3 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/40 text-rose-200 text-xs font-bold"
              >
                {tr('Vider', 'تفريغ')}
              </button>
              <button
                type="button"
                onClick={() => dispatchToActiveInput('ENTER')}
                className="min-h-[46px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <CornerDownLeft className="w-4 h-4" />
                {tr('Valider', 'إدخال')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

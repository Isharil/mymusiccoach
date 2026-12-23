import { Minus, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';

/**
 * Briques communes des formulaires par étapes (exercice, session) : page plein écran, en-tête
 * d'étape, choix en pastilles, option à cocher qui déplie son réglage, compteur − / +.
 */

export const INPUT_CLASS = 'w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-purple-500 dark:focus:ring-purple-400 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100';
export const LABEL_CLASS = 'block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2';

/** Page plein écran : en-tête violet avec retour, contenu qui défile, boutons en bas */
export const FormShell = ({ title, onBack, footer, children }) => {
  const { t } = useApp();
  return (
    <div className="fixed inset-0 bg-white dark:bg-gray-800 z-50 flex flex-col max-w-md sm:max-w-lg md:max-w-2xl landscape:max-w-2xl mx-auto h-screen" role="dialog" aria-modal="true" aria-labelledby="form-title">
      <div className="flex-shrink-0 bg-gradient-to-r from-purple-600 to-purple-800 text-white p-4 shadow-lg" style={{ paddingTop: 'calc(env(safe-area-inset-top, 12px) + 0.5rem)' }}>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('common.back')}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/20 text-xl flex-shrink-0"
          >
            ←
          </button>
          <h2 id="form-title" className="text-lg font-bold">{title}</h2>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-6 bg-gradient-to-br from-purple-50 to-blue-50 dark:from-gray-900 dark:to-gray-950">
        {children}
      </div>
      <div
        className="flex-shrink-0 border-t-2 border-gray-200 dark:border-gray-700 p-4 bg-white dark:bg-gray-800 space-y-3"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
      >
        {footer}
      </div>
    </div>
  );
};

/** « Étape 2 sur 3 », barre de progression et titre de l'étape */
export const StepHeader = ({ step, total, title, hint }) => {
  const { t } = useApp();
  return (
    <div>
      <p className="text-sm font-semibold text-purple-600 dark:text-purple-400">{t('common.stepOf', { step, total })}</p>
      <div className="flex gap-1.5 mt-2" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i < step ? 'bg-purple-600 dark:bg-purple-400' : 'bg-purple-200 dark:bg-gray-700'}`} />
        ))}
      </div>
      <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mt-4">{title}</h3>
      {hint && <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{hint}</p>}
    </div>
  );
};

/** Titre d'un bloc quand toutes les étapes sont sur une page (modification) */
export const SectionTitle = ({ children }) => (
  <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">{children}</h3>
);

/** Choix unique en grosses pastilles */
export const ChoiceChips = ({ label, options, value, onChange }) => (
  <div>
    {label && <p className={LABEL_CLASS}>{label}</p>}
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={`px-4 py-2.5 rounded-full text-sm font-semibold transition-colors ${
            value === option.value
              ? 'bg-purple-600 text-white shadow-md'
              : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-600'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  </div>
);

/** Option facultative : une case à cocher, et son réglage seulement quand elle est cochée */
export const OptionToggle = ({ id, label, hint, checked, onChange, children }) => (
  <div className={`rounded-2xl border-2 p-4 transition-colors ${checked ? 'border-purple-400 dark:border-purple-500 bg-white dark:bg-gray-800' : 'border-gray-200 dark:border-gray-700 bg-white/60 dark:bg-gray-800/60'}`}>
    <label htmlFor={id} className="flex items-start gap-3 cursor-pointer">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-6 h-6 mt-0.5 rounded accent-purple-600 flex-shrink-0"
      />
      <span>
        <span className="block font-semibold text-gray-900 dark:text-gray-100">{label}</span>
        {hint && <span className="block text-sm text-gray-500 dark:text-gray-400">{hint}</span>}
      </span>
    </label>
    {checked && children && <div className="mt-4 space-y-4">{children}</div>}
  </div>
);

/** Nombre réglable avec − et +, ou au clavier */
export const NumberStepper = ({ id, label, value, onChange, min = 0, max = 300, step = 1, unit }) => {
  const { t } = useApp();
  const set = (next) => onChange(Math.min(max, Math.max(min, next)));
  const buttonClass = 'w-12 h-12 rounded-xl bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 flex items-center justify-center disabled:opacity-40';
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>{label}</label>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => set((Number(value) || 0) - step)} disabled={Number(value) <= min} aria-label={t('common.less', { label })} className={buttonClass}>
          <Minus aria-hidden="true" className="w-5 h-5" />
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
          onBlur={() => { if (value !== '') set(Number(value)); }}
          className="w-24 text-center text-xl font-bold px-2 py-2.5 border border-gray-300 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
        />
        <button type="button" onClick={() => set((Number(value) || 0) + step)} disabled={Number(value) >= max} aria-label={t('common.more', { label })} className={buttonClass}>
          <Plus aria-hidden="true" className="w-5 h-5" />
        </button>
        {unit && <span className="text-gray-600 dark:text-gray-400 font-medium">{unit}</span>}
      </div>
    </div>
  );
};

/**
 * Boutons du bas d'un formulaire par étapes : Précédent / Suivant, puis le bouton final.
 * En modification (steps = false), seulement le bouton final.
 */
export const StepFooter = ({ step, total, onPrevious, onNext, submitLabel, onSubmit, extra }) => {
  const { t } = useApp();
  const last = step === total;
  return (
    <>
      <div className="flex gap-3">
        {step > 1 && (
          <button type="button" onClick={onPrevious} className="px-5 py-4 rounded-xl font-bold bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200">
            {t('common.previous')}
          </button>
        )}
        <button
          type="button"
          onClick={last ? onSubmit : onNext}
          className="flex-1 bg-gradient-to-r from-purple-600 to-purple-700 text-white py-4 rounded-xl font-bold shadow-lg text-lg"
        >
          {last ? `✓ ${submitLabel}` : `${t('common.next')} →`}
        </button>
      </div>
      {extra}
    </>
  );
};

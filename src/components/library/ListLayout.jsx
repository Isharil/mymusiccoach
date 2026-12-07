import { ArrowLeft, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';

/**
 * En-tête d'une liste de la bibliothèque : retour, titre, phrase d'explication, et le bouton de
 * création écrit en toutes lettres (plus éventuellement un bouton secondaire).
 */
export const ListHeader = ({ title, description, createLabel, onCreate, accent = 'purple', secondary }) => {
  const { setLibrarySubTab, t } = useApp();
  const accentClass = accent === 'emerald'
    ? 'bg-emerald-600 hover:bg-emerald-700'
    : 'bg-purple-600 hover:bg-purple-700 dark:bg-purple-500 dark:hover:bg-purple-600';
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => setLibrarySubTab('hub')}
          aria-label={t('library.backToLibrary')}
          className="p-2 -ml-2 mt-0.5 rounded-full text-gray-700 dark:text-gray-200 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <ArrowLeft aria-hidden="true" className="w-6 h-6" />
        </button>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{title}</h1>
          {description && <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{description}</p>}
        </div>
      </div>
      {onCreate && (
        <button
          type="button"
          onClick={onCreate}
          className={`w-full flex items-center justify-center gap-2 text-white py-4 rounded-2xl font-bold text-lg shadow-lg transition-colors ${accentClass}`}
        >
          <Plus aria-hidden="true" className="w-6 h-6" />
          {createLabel}
        </button>
      )}
      {secondary}
    </div>
  );
};

/** Champ de recherche d'une liste */
export const SearchField = ({ value, onChange }) => {
  const { t } = useApp();
  return (
    <label className="relative block">
      <span className="sr-only">{t('library.search')}</span>
      <Search aria-hidden="true" className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('library.search')}
        className="w-full pl-12 pr-4 py-3 rounded-2xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-purple-500"
      />
    </label>
  );
};

/** Filtres en pastilles, sur plusieurs lignes si besoin (aucun n'est caché hors de l'écran) */
export const FilterChips = ({ options, value, onChange, label }) => (
  <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
    {options.map(option => (
      <button
        key={option.value}
        type="button"
        onClick={() => onChange(option.value)}
        aria-pressed={value === option.value}
        className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
          value === option.value
            ? 'bg-purple-600 text-white'
            : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-600'
        }`}
      >
        {option.label}
      </button>
    ))}
  </div>
);

/** Liste vide (ou recherche sans résultat) : une phrase et, si utile, une action */
export const EmptyState = ({ icon, text }) => (
  <div className="text-center py-10 px-4">
    <div className="w-16 h-16 mx-auto mb-3 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center text-gray-400 dark:text-gray-500">
      {icon}
    </div>
    <p className="text-gray-600 dark:text-gray-400">{text}</p>
  </div>
);

/** Lien vers la corbeille, en bas des listes d'exercices et de sessions */
export const TrashLink = () => {
  const { archivedWorkouts, deletedExercises, setLibrarySubTab, t } = useApp();
  const count = deletedExercises.length + archivedWorkouts.length;
  if (count === 0) return null;
  return (
    <button
      type="button"
      onClick={() => setLibrarySubTab('trash')}
      className="mx-auto flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-black/5 dark:hover:bg-white/10"
    >
      <Trash2 aria-hidden="true" className="w-4 h-4" />
      {t('library.trashCount', { count })}
    </button>
  );
};

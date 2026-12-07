import { ChevronRight, Dumbbell, ListMusic, Music } from 'lucide-react';
import { useApp } from '../../context/AppContext';

// Une grande tuile : icône, titre, phrase d'explication et nombre d'éléments
const Tile = ({ onClick, icon, gradient, title, description, count }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full text-left bg-white dark:bg-gray-800 rounded-3xl shadow-lg p-5 flex items-center gap-4 active:scale-[0.98] transition-transform"
  >
    <span className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${gradient} text-white flex items-center justify-center flex-shrink-0`}>
      {icon}
    </span>
    <span className="flex-1 min-w-0">
      <span className="flex items-center gap-2">
        <span className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</span>
        <span className="text-sm font-bold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 rounded-full px-2.5 py-0.5">{count}</span>
      </span>
      <span className="block text-sm text-gray-600 dark:text-gray-400 mt-0.5">{description}</span>
    </span>
    <ChevronRight aria-hidden="true" className="w-6 h-6 text-gray-400 flex-shrink-0" />
  </button>
);

/**
 * Accueil de la bibliothèque : exercices, morceaux et sessions, et comment ils s'articulent
 * (les exercices et morceaux forment des sessions, qu'on place dans le calendrier).
 */
const LibraryHub = () => {
  const { exercises, pieces, setLibrarySubTab, t, workouts } = useApp();
  const steps = [t('library.howStep1'), t('library.howStep2'), t('library.howStep3')];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{t('library.title')}</h1>

      <Tile
        onClick={() => setLibrarySubTab('exercises')}
        icon={<Dumbbell aria-hidden="true" className="w-7 h-7" />}
        gradient="from-purple-500 to-purple-700"
        title={t('library.tileExercises')}
        description={t('library.tileExercisesDesc')}
        count={exercises.length}
      />
      <Tile
        onClick={() => setLibrarySubTab('pieces')}
        icon={<Music aria-hidden="true" className="w-7 h-7" />}
        gradient="from-emerald-500 to-teal-600"
        title={t('library.tilePieces')}
        description={t('library.tilePiecesDesc')}
        count={pieces.length}
      />
      <Tile
        onClick={() => setLibrarySubTab('sessions')}
        icon={<ListMusic aria-hidden="true" className="w-7 h-7" />}
        gradient="from-indigo-500 to-blue-600"
        title={t('library.tileSessions')}
        description={t('library.tileSessionsDesc')}
        count={workouts.length}
      />

      {/* Comment ça marche */}
      <section className="rounded-3xl border-2 border-dashed border-purple-200 dark:border-purple-800 p-5" aria-labelledby="library-how-title">
        <h2 id="library-how-title" className="font-bold text-gray-900 dark:text-gray-100 mb-3">{t('library.howTitle')}</h2>
        <ol className="space-y-3">
          {steps.map((step, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-full bg-purple-600 text-white text-sm font-bold flex items-center justify-center flex-shrink-0" aria-hidden="true">
                {i + 1}
              </span>
              <span className="text-sm text-gray-700 dark:text-gray-300 pt-1">{step}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
};

export default LibraryHub;

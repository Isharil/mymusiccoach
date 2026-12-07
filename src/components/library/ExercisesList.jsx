import { useState } from 'react';
import { Activity, ChevronRight, Clock, Dumbbell, FileText, Video } from 'lucide-react';
import { EXERCISE_CATEGORIES } from '../../constants/appData';
import { useApp } from '../../context/AppContext';
import { matchesSearch, SEARCH_MIN_ITEMS } from '../../utils/search';
import { EmptyState, FilterChips, ListHeader, SearchField, TrashLink } from './ListLayout';

const DIFFICULTY_BADGE = {
  'Débutant': 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300',
  'Intermédiaire': 'bg-yellow-100 dark:bg-yellow-900/40 text-yellow-700 dark:text-yellow-300',
};
const difficultyBadge = (difficulty) => DIFFICULTY_BADGE[difficulty] || 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300';

// Bibliothèque > Mes exercices. Toucher un exercice ouvre sa fiche.
const ExercisesList = () => {
  const {
    exerciseName, exercises, formatSets, libraryFilter, setLibraryFilter, setSelectedExercise,
    setShowCreateExercise, t, translateCategory, translateDifficulty,
  } = useApp();
  const [query, setQuery] = useState('');

  // Seulement les catégories utilisées ; un filtre devenu vide revient à « Tous »
  const categories = ['Tous', ...EXERCISE_CATEGORIES].filter(cat => cat === 'Tous' || exercises.some(ex => ex.category === cat));
  const activeFilter = categories.includes(libraryFilter) ? libraryFilter : 'Tous';
  const visible = exercises
    .filter(ex => activeFilter === 'Tous' || ex.category === activeFilter)
    .filter(ex => matchesSearch(query, exerciseName(ex)));

  return (
    <div className="space-y-4">
      <ListHeader
        title={t('library.tileExercises')}
        description={t('library.tileExercisesDesc')}
        createLabel={t('library.createExercise')}
        onCreate={() => setShowCreateExercise(true)}
      />

      {exercises.length >= SEARCH_MIN_ITEMS && <SearchField value={query} onChange={setQuery} />}
      {categories.length > 2 && (
        <FilterChips
          label={t('library.filter')}
          value={activeFilter}
          onChange={setLibraryFilter}
          options={categories.map(cat => ({ value: cat, label: translateCategory(cat) }))}
        />
      )}

      {visible.length === 0 ? (
        <EmptyState
          icon={<Dumbbell aria-hidden="true" className="w-8 h-8" />}
          text={exercises.length === 0 ? t('library.createFirst') : t('library.noResults')}
        />
      ) : (
        <ul className="space-y-3">
          {visible.map(exercise => (
            <li key={exercise.id}>
              <button
                type="button"
                onClick={() => setSelectedExercise(exercise)}
                className="w-full text-left bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-md hover:shadow-lg transition-shadow flex items-center gap-3"
              >
                <span className="flex-1 min-w-0">
                  <span className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="font-bold text-gray-900 dark:text-gray-100">{exerciseName(exercise)}</span>
                    {exercise.isExample && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-medium">
                        {t('common.example')}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-wrap items-center gap-2 mb-2">
                    <span className={`text-xs px-2 py-1 rounded-full ${difficultyBadge(exercise.difficulty)}`}>
                      {translateDifficulty(exercise.difficulty)}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">{translateCategory(exercise.category)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600 dark:text-gray-400">
                    {exercise.type === 'video' && (
                      <span className="flex items-center gap-1 text-purple-600 dark:text-purple-400">
                        <Video aria-hidden="true" className="w-4 h-4" />
                        <span className="text-xs">{t('exercise.video')}</span>
                      </span>
                    )}
                    {exercise.type === 'file' && (
                      <span className="flex items-center gap-1 text-blue-600 dark:text-blue-400">
                        <FileText aria-hidden="true" className="w-4 h-4" />
                        <span className="text-xs">{t('exercise.file')}</span>
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <Clock aria-hidden="true" className="w-4 h-4" />
                      {exercise.duration}
                    </span>
                    <span>{formatSets(exercise.sets)}</span>
                    {exercise.baseTempo > 0 && (
                      <span className="flex items-center gap-1">
                        <Activity aria-hidden="true" className="w-4 h-4" />
                        {exercise.targetTempo > 0 ? `${exercise.baseTempo} → ${exercise.targetTempo}` : exercise.baseTempo} BPM
                      </span>
                    )}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="w-5 h-5 text-gray-400 flex-shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <TrashLink />
    </div>
  );
};

export default ExercisesList;

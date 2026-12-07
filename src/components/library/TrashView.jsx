import { RotateCcw, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { EmptyState, ListHeader } from './ListLayout';

// Un élément de la corbeille : le récupérer ou le supprimer pour de bon
const TrashItem = ({ name, detail, onRestore, onDelete }) => {
  const { t } = useApp();
  return (
    <li className="bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-md">
      <p className="font-bold text-gray-800 dark:text-gray-200">{name}</p>
      {detail && <p className="text-sm text-gray-500 dark:text-gray-400">{detail}</p>}
      <div className="flex gap-2 mt-4">
        <button
          type="button"
          onClick={onRestore}
          aria-label={`${t('home.restore')} : ${name}`}
          className="flex-1 flex items-center justify-center gap-2 bg-green-600 text-white py-2.5 rounded-xl font-bold"
        >
          <RotateCcw aria-hidden="true" className="w-4 h-4" />
          {t('home.restore')}
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`${t('library.deleteForever')} : ${name}`}
          className="flex-1 py-2.5 rounded-xl font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800"
        >
          {t('library.deleteForever')}
        </button>
      </div>
    </li>
  );
};

/**
 * Corbeille : exercices supprimés et sessions mises de côté, au même endroit.
 * (Les sessions sont gardées dans archivedWorkouts, voir MyMusicCoach.jsx.)
 */
const TrashView = () => {
  const {
    archivedWorkouts, deletedExercises, exerciseName, permanentlyDeleteExercise, permanentlyDeleteWorkout,
    restoreExercise, restoreWorkout, t, translateCategory, workoutName,
  } = useApp();
  const empty = deletedExercises.length === 0 && archivedWorkouts.length === 0;

  return (
    <div className="space-y-4">
      <ListHeader title={t('library.trash')} description={t('library.trashHint')} />

      {empty && <EmptyState icon={<Trash2 aria-hidden="true" className="w-8 h-8" />} text={t('library.emptyTrash')} />}

      {deletedExercises.length > 0 && (
        <section aria-labelledby="trash-exercises" className="space-y-3">
          <h2 id="trash-exercises" className="font-bold text-gray-700 dark:text-gray-300">{t('library.tileExercises')}</h2>
          <ul className="space-y-3">
            {deletedExercises.map(exercise => (
              <TrashItem
                key={exercise.id}
                name={exerciseName(exercise)}
                detail={translateCategory(exercise.category)}
                onRestore={() => restoreExercise(exercise.id)}
                onDelete={() => permanentlyDeleteExercise(exercise.id)}
              />
            ))}
          </ul>
        </section>
      )}

      {archivedWorkouts.length > 0 && (
        <section aria-labelledby="trash-sessions" className="space-y-3">
          <h2 id="trash-sessions" className="font-bold text-gray-700 dark:text-gray-300">{t('library.tileSessions')}</h2>
          <ul className="space-y-3">
            {archivedWorkouts.map(workout => (
              <TrashItem
                key={workout.id}
                name={workoutName(workout)}
                detail={t('workout.exerciseCount', { count: workout.exercises.length })}
                onRestore={() => restoreWorkout(workout.id)}
                onDelete={() => permanentlyDeleteWorkout(workout.id)}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export default TrashView;

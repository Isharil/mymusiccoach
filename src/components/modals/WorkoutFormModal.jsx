import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { EXERCISE_CATEGORIES } from '../../constants/appData';
import { useApp } from '../../context/AppContext';
import { useBackHandler } from '../../hooks/useBackHandler';
import { PIECE_STATUSES } from '../../utils/repertoire';

const FILTER_ALL = 'all';

// Pastilles de filtre au-dessus d'une liste à cocher (catégories d'exercices, statuts des morceaux)
const FilterChips = ({ label, options, value, onChange }) => (
  <div role="group" aria-label={label} className="flex gap-2 overflow-x-auto pb-2 mb-1">
    {options.map(option => (
      <button
        key={option.value}
        type="button"
        onClick={() => onChange(option.value)}
        aria-pressed={value === option.value}
        className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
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

// Coche ou décoche un id dans un ensemble (état React)
const toggleIn = (setter, id) => setter(prev => {
  const next = new Set(prev);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
});

const WorkoutFormModal = () => {
  const {
    createOrUpdateWorkout, deleteWorkout, editingWorkout, exerciseName, exercises, getNextWorkoutId, pieces,
    setEditingWorkout, setShowCreateWorkout, setWorkouts, showToast, t, translateCategory,
    workoutName, workouts
  } = useApp();
  useBackHandler(() => { setShowCreateWorkout(false); setEditingWorkout(null); });

  // Éléments cochés : ils restent cochés quand un filtre les masque
  const [selectedExercises, setSelectedExercises] = useState(() => new Set(editingWorkout?.exercises ?? []));
  const [selectedPieces, setSelectedPieces] = useState(() => new Set(editingWorkout?.pieces ?? []));
  const [exerciseFilter, setExerciseFilter] = useState(FILTER_ALL);
  const [pieceFilter, setPieceFilter] = useState(FILTER_ALL);

  // Filtres proposés : seulement les catégories et statuts présents, avec leur nombre d'éléments
  const usedCategories = [
    ...EXERCISE_CATEGORIES.filter(cat => exercises.some(ex => ex.category === cat)),
    ...new Set(exercises.map(ex => ex.category).filter(cat => cat && !EXERCISE_CATEGORIES.includes(cat))),
  ];
  const usedStatuses = PIECE_STATUSES.filter(status => pieces.some(piece => piece.status === status));
  const exerciseFilterOptions = [
    { value: FILTER_ALL, label: t('categories.all') },
    ...usedCategories.map(cat => ({
      value: cat,
      label: `${translateCategory(cat)} (${exercises.filter(ex => ex.category === cat).length})`,
    })),
  ];
  const pieceFilterOptions = [
    { value: FILTER_ALL, label: t('categories.all') },
    ...usedStatuses.map(status => ({
      value: status,
      label: `${t(`repertoire.status.${status}`)} (${pieces.filter(piece => piece.status === status).length})`,
    })),
  ];
  const exerciseHidden = (ex) => exerciseFilter !== FILTER_ALL && ex.category !== exerciseFilter;
  const pieceHidden = (piece) => pieceFilter !== FILTER_ALL && piece.status !== pieceFilter;

  return (
    <div className="fixed inset-0 bg-white dark:bg-gray-800 z-50 flex flex-col max-w-md sm:max-w-lg md:max-w-2xl landscape:max-w-2xl mx-auto h-screen" role="dialog" aria-modal="true">
      <div className="flex-shrink-0 bg-gradient-to-r from-purple-600 to-purple-800 text-white p-4 shadow-lg" style={{paddingTop: 'calc(env(safe-area-inset-top, 12px) + 0.5rem)'}}>
        <div className="flex items-center justify-between">
          <button
            onClick={() => {
              setShowCreateWorkout(false);
              setEditingWorkout(null);
            }}
            className="flex items-center gap-2 text-white hover:bg-white/20 px-3 py-2 rounded-lg transition-colors"
          >
            <span className="text-xl">←</span>
            <span className="font-medium">{t('common.back')}</span>
          </button>
          <h2 className="text-lg font-bold">
            {editingWorkout ? t('workout.editTitle') : t('workout.new')}
          </h2>
          <div className="w-20"></div>
        </div>
      </div>
      
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.target);
          const selectedExercises = Array.from(formData.getAll('exercises')).map(id => parseInt(id));
          const data = {
            name: formData.get('name'),
            duration: formData.get('duration'),
            category: formData.get('category'),
            exercises: selectedExercises,
            pieces: formData.getAll('pieces').map(Number),
          };
          createOrUpdateWorkout(data);
        }}
        className="flex-1 flex flex-col min-h-0"
      >
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gradient-to-br from-purple-50 to-blue-50 dark:from-gray-900 dark:to-gray-950" style={{overflowY: 'scroll', WebkitOverflowScrolling: 'touch'}}>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{t('workout.sessionName')}</label>
            <input
              type="text"
              name="name"
              required
              defaultValue={workoutName(editingWorkout)}
              className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-purple-500 dark:focus:ring-purple-400 bg-white dark:bg-gray-800"
              placeholder={t('workout.namePlaceholder')}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{t('workout.estimatedDuration')}</label>
              <input
                type="text"
                name="duration"
                required
                defaultValue={editingWorkout?.duration}
                className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-purple-500 dark:focus:ring-purple-400 bg-white dark:bg-gray-800"
                placeholder="30 min"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{t('workout.category')}</label>
              <input
                type="text"
                name="category"
                required
                defaultValue={editingWorkout ? translateCategory(editingWorkout.category) : undefined}
                className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-purple-500 dark:focus:ring-purple-400 bg-white dark:bg-gray-800"
                placeholder={t('workout.categoryPlaceholder')}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">🎯 {t('workout.shortTermGoal')}</label>
            <textarea
              name="shortTermGoal"
              defaultValue={editingWorkout?.shortTermGoal || ''}
              placeholder={t('workout.shortTermGoalPlaceholder')}
              rows={2}
              className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-purple-500 dark:focus:ring-purple-400 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 resize-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">🗓️ {t('workout.mediumTermGoal')}</label>
            <textarea
              name="mediumTermGoal"
              defaultValue={editingWorkout?.mediumTermGoal || ''}
              placeholder={t('workout.mediumTermGoalPlaceholder')}
              rows={2}
              className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-purple-500 dark:focus:ring-purple-400 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 resize-none"
            />
          </div>

          <div className="pb-4">
            <p className="flex items-baseline justify-between gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-3">
              <span>{t('workout.selectExercises')}</span>
              {selectedExercises.size > 0 && (
                <span className="text-xs text-purple-600 dark:text-purple-400">{t('workout.selectedCount', { count: selectedExercises.size })}</span>
              )}
            </p>
            {usedCategories.length > 1 && (
              <FilterChips label={t('workout.filterExercises')} options={exerciseFilterOptions} value={exerciseFilter} onChange={setExerciseFilter} />
            )}
            <div className="space-y-2">
              {exercises.map(ex => (
                <label
                  key={ex.id}
                  className={`${exerciseHidden(ex) ? 'hidden' : 'flex'} items-center gap-3 p-3 bg-white dark:bg-gray-800 rounded-xl cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700 dark:bg-gray-700 border border-gray-200 dark:border-gray-700`}
                >
                  <input
                    type="checkbox"
                    name="exercises"
                    value={ex.id}
                    checked={selectedExercises.has(ex.id)}
                    onChange={() => toggleIn(setSelectedExercises, ex.id)}
                    className="w-5 h-5 text-purple-600 dark:text-purple-400 rounded focus:ring-purple-500 dark:focus:ring-purple-400"
                  />
                  <div className="flex-1">
                    <p className="font-medium text-gray-900 dark:text-gray-100 text-sm">{exerciseName(ex)}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{ex.duration}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Morceaux du répertoire */}
          {pieces.length > 0 && (
            <fieldset className="pb-4">
              <legend className="w-full flex items-baseline justify-between gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-3">
                <span>🎵 {t('workout.selectPieces')}</span>
                {selectedPieces.size > 0 && (
                  <span className="text-xs text-purple-600 dark:text-purple-400">{t('workout.selectedCount', { count: selectedPieces.size })}</span>
                )}
              </legend>
              {usedStatuses.length > 1 && (
                <FilterChips label={t('workout.filterPieces')} options={pieceFilterOptions} value={pieceFilter} onChange={setPieceFilter} />
              )}
              <div className="space-y-2">
                {pieces.map(piece => (
                  <label
                    key={piece.id}
                    className={`${pieceHidden(piece) ? 'hidden' : 'flex'} items-center gap-3 p-3 bg-white dark:bg-gray-800 rounded-xl cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700`}
                  >
                    <input
                      type="checkbox"
                      name="pieces"
                      value={piece.id}
                      checked={selectedPieces.has(piece.id)}
                      onChange={() => toggleIn(setSelectedPieces, piece.id)}
                      className="w-5 h-5 text-emerald-600 rounded focus:ring-emerald-500"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-900 dark:text-gray-100 text-sm break-words">{piece.title}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {[piece.artist, t(`repertoire.status.${piece.status}`)].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>

        <div className="flex-shrink-0 border-t-2 border-gray-200 dark:border-gray-700 p-4 bg-white dark:bg-gray-800 shadow-2xl space-y-3">
          <button
            
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              
              const form = e.target.closest('form');
              if (!form) {
                return;
              }

              const formData = new FormData(form);
              const selectedExercises = Array.from(formData.getAll('exercises')).map(id => parseInt(id));
              const data = {
                name: formData.get('name'),
                duration: formData.get('duration'),
                category: formData.get('category'),
                exercises: selectedExercises,
                pieces: formData.getAll('pieces').map(Number),
                shortTermGoal: formData.get('shortTermGoal') || '',
                mediumTermGoal: formData.get('mediumTermGoal') || ''
              };

              if (!data.name || !data.duration || !data.category) {
                showToast(t('exercise.fillRequired'), 'warning');
                return;
              }

              if (editingWorkout) {
                setWorkouts(workouts.map(w => w.id === editingWorkout.id ? { ...w, ...data, isExample: false } : w));
                setEditingWorkout(null);
                setShowCreateWorkout(false);
              } else {
                const newWorkout = {
                  id: getNextWorkoutId(),
                  ...data
                };
                setWorkouts([...workouts, newWorkout]);
                setShowCreateWorkout(false);
              }
            }}
            className="w-full bg-gradient-to-r from-purple-600 to-purple-700 text-white py-4 rounded-xl font-bold shadow-lg hover:shadow-xl transition-all text-lg"
          >
            {editingWorkout ? `✓ ${t('workout.save')}` : `✓ ${t('workout.createSession')}`}
          </button>

          {editingWorkout && (
            <button
              
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                // Corbeille (réversible) plutôt que suppression définitive
                deleteWorkout(editingWorkout.id);
              }}
              className="w-full bg-orange-50 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 py-3 rounded-xl font-medium border-2 border-orange-200 dark:border-orange-700 flex items-center justify-center gap-2"
            >
              <Trash2 aria-hidden="true" className="w-4 h-4" />
              {t('library.moveToTrash')}
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

export default WorkoutFormModal;

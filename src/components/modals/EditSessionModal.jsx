import { Check, Clock, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useBackHandler } from '../../hooks/useBackHandler';
import DurationField from '../DurationField';
import SessionPieceCard from '../SessionPieceCard';
import { PIECE_PROGRESS_PREFIX, workoutPieces } from '../../utils/repertoire';
import { CENTERED_BOX_CLASS, CENTERED_OVERLAY_CLASS, CENTERED_OVERLAY_STYLE } from './modalLayout';

/**
 * Modifier une session enregistrée, ou en noter une après coup (editingSession.isNew : session
 * oubliée d'un jour passé). Chaque exercice et morceau se marque validé ou sauté ; un second
 * appui sur le statut choisi l'annule.
 */
const EditSessionModal = () => {
  const {
    editingSession, editingSessionDuration, editingSessionProgress, exerciseName, exercises,
    formatDisplayDate, formatSets, pieces, setEditingSession, setEditingSessionDuration,
    setEditingSessionProgress, setSelectedExercise, t, updateSession, workouts
  } = useApp();
  const isNew = !!editingSession.isNew;
  const setStatus = (key, status) => {
    setEditingSessionProgress(prev => {
      const next = { ...prev };
      if (status) next[key] = status;
      else delete next[key];
      return next;
    });
  };
  const close = () => { setEditingSession(null); setEditingSessionProgress({}); };
  useBackHandler(close);

  const workout = workouts.find(w => w.id === editingSession.workoutId);
  const date = formatDisplayDate(editingSession.date);

  return (
    <div className={CENTERED_OVERLAY_CLASS} style={CENTERED_OVERLAY_STYLE} onClick={close}>
      <div
        className={`${CENTERED_BOX_CLASS} sm:max-w-lg landscape:max-w-lg`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-session-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-purple-600 to-purple-800 p-6">
          <div className="flex justify-between items-start gap-3">
            <div className="min-w-0">
              <h2 id="edit-session-title" className="text-white font-bold text-xl">
                {isNew ? t('editSession.logTitle') : t('workout.editTitle')}
              </h2>
              <p className="text-purple-200 text-sm">
                {editingSession.time ? t('common.dateAtTime', { date, time: editingSession.time }) : date}
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label={t('common.close')}
              className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center flex-shrink-0"
            >
              <X aria-hidden="true" className="w-5 h-5 text-white" />
            </button>
          </div>
          <p className="text-white mt-2 font-medium">{editingSession.workoutName}</p>
        </div>

        <div className="p-6 space-y-4">
          {!workout ? (
            <p className="text-center py-8 text-gray-500 dark:text-gray-400">{t('messages.sessionNoLongerExists')}</p>
          ) : (
            <>
              <p className="text-sm text-gray-600 dark:text-gray-400">{isNew ? t('editSession.logHint') : t('editSession.hint')}</p>

              {workout.exercises.map((exerciseId, index) => {
                const exercise = exercises.find(ex => ex.id === exerciseId);
                if (!exercise) return null;
                const name = exerciseName(exercise);
                const status = editingSessionProgress[exerciseId];
                const choose = (value) => setStatus(exerciseId, status === value ? null : value);
                return (
                  <div
                    key={exerciseId}
                    className={`border-2 rounded-2xl p-4 transition-all ${
                      status === 'completed' ? 'border-green-500 dark:border-green-400 bg-green-50 dark:bg-green-900/30' :
                      status === 'skipped' ? 'border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700' :
                      'border-purple-200 dark:border-purple-700 bg-white dark:bg-gray-800'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-bold text-purple-600 dark:text-purple-400">#{index + 1}</span>
                      <h3 className="font-bold text-gray-900 dark:text-gray-100 break-words">{name}</h3>
                    </div>
                    <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-400 mb-3">
                      <span className="flex items-center gap-1"><Clock aria-hidden="true" className="w-4 h-4" />{exercise.duration}</span>
                      <span>{formatSets(exercise.sets)}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedExercise(exercise)}
                        aria-label={`${t('workout.viewDetails')} : ${name}`}
                        className="py-2.5 rounded-xl bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-sm font-medium"
                      >
                        {t('workout.openPieceShort')}
                      </button>
                      <button
                        type="button"
                        onClick={() => choose('skipped')}
                        aria-pressed={status === 'skipped'}
                        aria-label={`${t('editSession.skipped')} : ${name}`}
                        className={`py-2.5 rounded-xl text-sm font-medium flex items-center justify-center gap-1 ${
                          status === 'skipped' ? 'bg-gray-500 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                        }`}
                      >
                        <X aria-hidden="true" className="w-4 h-4" />
                        {t('editSession.skipped')}
                      </button>
                      <button
                        type="button"
                        onClick={() => choose('completed')}
                        aria-pressed={status === 'completed'}
                        aria-label={`${t('editSession.completed')} : ${name}`}
                        className={`py-2.5 rounded-xl text-sm font-medium flex items-center justify-center gap-1 ${
                          status === 'completed' ? 'bg-green-600 text-white' : 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300'
                        }`}
                      >
                        <Check aria-hidden="true" className="w-4 h-4" />
                        {t('editSession.completed')}
                      </button>
                    </div>
                  </div>
                );
              })}

              {workoutPieces(workout, pieces).length > 0 && (
                <>
                  <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 pt-2">{t('workout.pieces')}</h3>
                  {workoutPieces(workout, pieces).map(piece => (
                    <SessionPieceCard
                      key={piece.id}
                      piece={piece}
                      status={editingSessionProgress[`${PIECE_PROGRESS_PREFIX}${piece.id}`]}
                      onStatusChange={(status) => setStatus(`${PIECE_PROGRESS_PREFIX}${piece.id}`, status)}
                    />
                  ))}
                </>
              )}

              <DurationField
                id="edit-session-duration"
                value={editingSessionDuration}
                onChange={setEditingSessionDuration}
                label={t('practice.sessionDuration')}
              />

              <button
                type="button"
                onClick={updateSession}
                className="w-full bg-gradient-to-r from-green-600 to-green-700 text-white py-4 rounded-xl font-bold shadow-lg"
              >
                {isNew ? t('editSession.saveLog') : t('exercise.saveChanges')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default EditSessionModal;

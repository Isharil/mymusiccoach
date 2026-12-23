import { Check, ChevronRight, PencilLine, RotateCcw, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useBackHandler } from '../../hooks/useBackHandler';
import { normalizeDate, toLocalDateStr } from '../../utils/practiceStats';
import { getScheduledWorkoutIds, isDayModified, resetDay, setDayWorkouts } from '../../utils/schedule';
import { CENTERED_BOX_CLASS, CENTERED_OVERLAY_CLASS, CENTERED_OVERLAY_STYLE } from './modalLayout';

/**
 * Un jour du calendrier : ce qui a été pratiqué, et les sessions prévues. Les changements ne
 * concernent que ce jour (la semaine type se modifie à part). Le planning des jours passés ne se
 * modifie plus, mais on peut y noter une pratique oubliée et corriger ce qui a été enregistré.
 */
const DayPlanModal = () => {
  const {
    formatMinutes, openFreePractice, planDay: date, schedule, sessionHistory, setPlanDay, setShowSchedule,
    settings, startEditSession, startLogSession, t, updateSchedule, workoutName, workouts,
  } = useApp();
  const close = () => setPlanDay(null);
  useBackHandler(close);

  const dateStr = toLocalDateStr(date);
  const todayStr = toLocalDateStr(new Date());
  const isPast = dateStr < todayStr;
  const canLog = dateStr <= todayStr; // on ne note pas une pratique à l'avance
  const title = date.toLocaleDateString(settings.language || 'en', { weekday: 'long', day: 'numeric', month: 'long' });

  // Les sessions archivées ou supprimées restent dans le planning mais ne s'affichent pas
  const plannedIds = getScheduledWorkoutIds(schedule, date);
  const planned = plannedIds
    .map((id, index) => ({ index, workout: workouts.find(w => w.id === id) }))
    .filter(item => item.workout);
  const practiced = sessionHistory.filter(s => normalizeDate(s.date) === dateStr);
  const modified = isDayModified(schedule, date);

  const setIds = (ids) => updateSchedule(prev => setDayWorkouts(prev, date, ids));
  const logWorkout = (workout) => { close(); startLogSession(workout, dateStr); };
  const isPracticed = (workout) => practiced.some(session => session.workoutId === workout.id);

  return (
    <div className={CENTERED_OVERLAY_CLASS} style={CENTERED_OVERLAY_STYLE} onClick={close}>
      <div
        className={CENTERED_BOX_CLASS}
        role="dialog"
        aria-modal="true"
        aria-labelledby="day-plan-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-purple-600 to-purple-800 p-6 flex justify-between items-start gap-3">
          <h2 id="day-plan-title" className="text-white font-bold text-xl capitalize">{title}</h2>
          <button
            type="button"
            onClick={close}
            aria-label={t('common.close')}
            className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center flex-shrink-0"
          >
            <X aria-hidden="true" className="w-5 h-5 text-white" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Pratique enregistrée ce jour-là */}
          {practiced.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-2">{t('schedule.practiced')}</h3>
              <ul className="space-y-2">
                {practiced.map((session, i) => (
                  <li key={session.id ?? i}>
                    <button
                      type="button"
                      onClick={() => { close(); startEditSession(session); }}
                      aria-label={t('schedule.editPracticed', { name: session.workoutName })}
                      className="w-full flex items-center gap-3 bg-green-50 dark:bg-green-900/30 rounded-xl px-4 py-3 text-left"
                    >
                      <Check aria-hidden="true" className="w-4 h-4 text-green-600 dark:text-green-400 flex-shrink-0" />
                      <span className="flex-1 min-w-0 font-medium text-gray-900 dark:text-gray-100 text-sm truncate">{session.workoutName}</span>
                      {session.durationMinutes > 0 && (
                        <span className="text-xs text-gray-500 dark:text-gray-400 flex-shrink-0">{formatMinutes(session.durationMinutes)}</span>
                      )}
                      <ChevronRight aria-hidden="true" className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Sessions prévues */}
          <section>
            <h3 className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-2">{t('schedule.planned')}</h3>
            {planned.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">{t('schedule.nothingPlanned')}</p>
            ) : (
              <ul className="space-y-2">
                {planned.map(({ index, workout }) => (
                  <li key={index} className="flex items-center justify-between gap-2 bg-purple-50 dark:bg-purple-900/30 rounded-xl px-4 py-3">
                    <span className="font-medium text-gray-900 dark:text-gray-100 text-sm">{workoutName(workout)}</span>
                    {canLog && !isPracticed(workout) && (
                      <button
                        type="button"
                        onClick={() => logWorkout(workout)}
                        aria-label={t('schedule.logSessionNamed', { name: workoutName(workout) })}
                        className="ml-auto px-3 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-bold flex-shrink-0"
                      >
                        {t('schedule.logSession')}
                      </button>
                    )}
                    {!isPast && (
                      <button
                        type="button"
                        onClick={() => setIds(plannedIds.filter((_, i) => i !== index))}
                        aria-label={`${t('schedule.removeSession')} : ${workoutName(workout)}`}
                        className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg"
                      >
                        <X aria-hidden="true" className="w-4 h-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {!isPast && workouts.length > 0 && (
              <select
                value=""
                onChange={(e) => { if (e.target.value) setIds([...plannedIds, Number(e.target.value)]); }}
                aria-label={t('schedule.addSession')}
                className="mt-3 w-full px-4 py-3 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 font-medium"
              >
                <option value="">+ {t('schedule.addSession')}</option>
                {workouts.map(w => <option key={w.id} value={w.id}>{workoutName(w)}</option>)}
              </select>
            )}
          </section>

          {/* Pratique oubliée : une autre session, ou une pratique libre */}
          {canLog && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-gray-500 dark:text-gray-400">{t('schedule.logTitle')}</h3>
              {isPast && practiced.length === 0 && (
                <p className="text-sm text-gray-600 dark:text-gray-400">{t('schedule.logHint')}</p>
              )}
              {workouts.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const workout = workouts.find(w => w.id === Number(e.target.value));
                    if (workout) logWorkout(workout);
                  }}
                  aria-label={t('schedule.logOther')}
                  className="w-full px-4 py-3 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 font-medium"
                >
                  <option value="">✓ {t('schedule.logOther')}</option>
                  {workouts.map(w => <option key={w.id} value={w.id}>{workoutName(w)}</option>)}
                </select>
              )}
              <button
                type="button"
                onClick={() => { close(); openFreePractice(null, { date: dateStr }); }}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 font-medium"
              >
                <PencilLine aria-hidden="true" className="w-4 h-4" />
                {t('schedule.logFree')}
              </button>
            </section>
          )}

          {/* Ce jour par rapport à la semaine type */}
          {!isPast && (
            <div className="text-sm text-gray-500 dark:text-gray-400 space-y-2">
              {modified ? (
                <>
                  <p>{t('schedule.modifiedDay')}</p>
                  <button
                    type="button"
                    onClick={() => updateSchedule(prev => resetDay(prev, date))}
                    className="inline-flex items-center gap-2 text-purple-600 dark:text-purple-400 font-medium"
                  >
                    <RotateCcw aria-hidden="true" className="w-4 h-4" />
                    {t('schedule.resetDay')}
                  </button>
                </>
              ) : (
                <p>{t('schedule.dayOnlyHint')}</p>
              )}
              <button
                type="button"
                onClick={() => { close(); setShowSchedule(true); }}
                className="block text-purple-600 dark:text-purple-400 font-medium"
              >
                {t('schedule.editWeek')} →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DayPlanModal;

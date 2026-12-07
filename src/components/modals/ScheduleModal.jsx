import { ArrowLeft, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useBackHandler } from '../../hooks/useBackHandler';
import { getDayKey } from '../../utils/practiceStats';
import { setWeekdayWorkouts, WEEKDAY_KEYS, WEEKDAY_NAME_KEYS } from '../../utils/schedule';

// Semaine type : les sessions de chaque jour, répétées toutes les semaines.
// (Un jour précis se modifie depuis le calendrier de l'accueil, voir DayPlanModal.)
const ScheduleModal = () => {
  const {
    schedule, setActiveTab, setLibrarySubTab, setShowSchedule, t, updateSchedule, workoutName, workouts,
  } = useApp();
  const close = () => setShowSchedule(false);
  useBackHandler(close);
  const todayKey = getDayKey(new Date());

  return (
    <div className="fixed inset-0 bg-white dark:bg-gray-800 z-50 flex flex-col max-w-md sm:max-w-lg md:max-w-2xl landscape:max-w-2xl mx-auto h-screen" role="dialog" aria-modal="true" aria-labelledby="schedule-title">
      <div className="flex-shrink-0 bg-gradient-to-r from-purple-600 to-purple-800 text-white p-4 shadow-lg" style={{paddingTop: 'calc(env(safe-area-inset-top, 12px) + 0.5rem)'}}>
        <div className="flex items-center gap-3">
          <button onClick={close} aria-label={t('schedule.back')} className="p-2 -ml-2 hover:bg-white/20 rounded-lg">
            <ArrowLeft aria-hidden="true" className="w-5 h-5" />
          </button>
          <h2 id="schedule-title" className="text-lg font-bold">{t('schedule.title')}</h2>
        </div>
        <p className="text-sm text-purple-100 mt-2">{t('schedule.weekHint')}</p>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gradient-to-br from-purple-50 to-blue-50 dark:from-gray-900 dark:to-gray-950">
        {workouts.length === 0 && (
          <div className="bg-white dark:bg-gray-800 border-2 border-dashed border-purple-300 dark:border-purple-700 rounded-2xl p-5 text-center">
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">{t('schedule.noSessionsYet')}</p>
            <button
              onClick={() => {
                close();
                setActiveTab('library');
                setLibrarySubTab('sessions');
              }}
              className="bg-purple-600 dark:bg-purple-500 text-white px-5 py-2.5 rounded-xl font-medium hover:bg-purple-700 dark:hover:bg-purple-600 transition-colors"
            >
              {t('schedule.createSession')}
            </button>
          </div>
        )}
        {WEEKDAY_KEYS.map((day, dayIndex) => {
          const isToday = day === todayKey;
          const ids = schedule.week[day] || [];
          // Les sessions archivées ou supprimées restent enregistrées mais ne s'affichent pas
          const shown = ids
            .map((id, index) => ({ index, workout: workouts.find(w => w.id === id) }))
            .filter(item => item.workout);
          const dayName = t(`schedule.dayNames.${WEEKDAY_NAME_KEYS[dayIndex]}`);

          return (
            <section key={day} aria-label={dayName} className={`border-2 rounded-2xl p-4 bg-white dark:bg-gray-800 shadow-md ${
              isToday ? 'border-purple-600 ring-2 ring-purple-200 dark:ring-purple-700' : 'border-gray-200 dark:border-gray-700'
            }`}>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className={`font-bold text-base ${isToday ? 'text-purple-600 dark:text-purple-400' : 'text-gray-900 dark:text-gray-100'}`}>
                    {dayName}
                  </span>
                  {isToday && (
                    <span className="text-xs bg-purple-600 text-white px-2 py-1 rounded-full font-medium">
                      {t('schedule.today')}
                    </span>
                  )}
                </div>
                {shown.length > 0 && (
                  <span className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                    {t('schedule.sessions', { count: shown.length })}
                  </span>
                )}
              </div>

              {shown.length > 0 ? (
                <ul className="space-y-2 mb-3">
                  {shown.map(({ index, workout }) => (
                    <li key={index} className="flex items-center justify-between bg-purple-50 dark:bg-purple-900/30 rounded-xl px-4 py-3">
                      <span className="font-medium text-gray-900 dark:text-gray-100 text-sm">🎵 {workoutName(workout)}</span>
                      <button
                        onClick={() => updateSchedule(prev => setWeekdayWorkouts(prev, day, ids.filter((_, i) => i !== index)))}
                        aria-label={`${t('schedule.removeSession')} : ${workoutName(workout)}`}
                        className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                      >
                        <X aria-hidden="true" className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-gray-400 dark:text-gray-500 mb-3">🌙 {t('schedule.restDay')}</p>
              )}

              {workouts.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) updateSchedule(prev => setWeekdayWorkouts(prev, day, [...ids, Number(e.target.value)]));
                  }}
                  aria-label={`${t('schedule.addSession')} : ${dayName}`}
                  className="w-full px-4 py-3 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-purple-500 dark:focus:ring-purple-400 focus:border-purple-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 font-medium"
                >
                  <option value="">+ {t('schedule.addSession')}</option>
                  {workouts.map(w => (
                    <option key={w.id} value={w.id}>🎵 {workoutName(w)}</option>
                  ))}
                </select>
              )}
            </section>
          );
        })}
        <div className="h-4"></div>
      </div>

      <div className="flex-shrink-0 border-t-2 border-gray-200 dark:border-gray-700 p-4 bg-white dark:bg-gray-800 shadow-2xl" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}>
        <button
          onClick={close}
          className="w-full bg-gradient-to-r from-purple-600 to-purple-700 text-white py-4 rounded-xl font-bold shadow-lg hover:shadow-xl transition-all text-lg"
        >
          ✓ {t('schedule.saveSchedule')}
        </button>
      </div>
    </div>
  );
};

export default ScheduleModal;

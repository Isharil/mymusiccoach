import { useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, PenLine } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { normalizeDate, toLocalDateStr } from '../utils/practiceStats';
import { getMonthWeeks, getScheduledWorkoutIds, getWeekDays } from '../utils/schedule';

/**
 * Calendrier du planning (accueil) : la semaine en cours, ou tout le mois une fois déplié.
 * Chaque jour montre les sessions prévues (points violets) et s'il a été pratiqué (rond vert,
 * comme le calendrier des statistiques). Toucher un jour l'ouvre pour le modifier.
 */
const PlanCalendar = () => {
  const { schedule, sessionHistory, setPlanDay, setShowSchedule, settings, t, workouts } = useApp();
  const [expanded, setExpanded] = useState(false);
  const today = new Date();
  const todayStr = toLocalDateStr(today);
  const [month, setMonth] = useState({ year: today.getFullYear(), month: today.getMonth() });

  // Jours pratiqués (sessions et pratique libre)
  const practicedDays = useMemo(
    () => new Set(sessionHistory.map(s => normalizeDate(s.date))),
    [sessionHistory],
  );
  const existingIds = useMemo(() => new Set(workouts.map(w => w.id)), [workouts]);

  const locale = settings.language || 'en';
  const weeks = expanded ? getMonthWeeks(month.year, month.month) : [getWeekDays(today)];
  const monthLabel = new Date(month.year, month.month, 1).toLocaleString(locale, { month: 'long', year: 'numeric' });

  const changeMonth = (step) => setMonth(({ year, month: m }) => {
    const date = new Date(year, m + step, 1);
    return { year: date.getFullYear(), month: date.getMonth() };
  });
  const toggle = () => {
    setExpanded(value => !value);
    setMonth({ year: today.getFullYear(), month: today.getMonth() });
  };

  const renderDay = (date) => {
    const dateStr = toLocalDateStr(date);
    const isToday = dateStr === todayStr;
    const isPast = dateStr < todayStr;
    const outside = expanded && date.getMonth() !== month.month;
    const practiced = practicedDays.has(dateStr);
    const planned = getScheduledWorkoutIds(schedule, date).filter(id => existingIds.has(id)).length;

    const label = [
      date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
      practiced && t('schedule.practiced'),
      planned > 0 && t('schedule.plannedCount', { count: planned }),
    ].filter(Boolean).join(', ');

    const circle = practiced
      ? 'bg-green-500 text-white'
      : planned > 0 && !isPast
        ? 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300'
        : isPast ? 'text-gray-400 dark:text-gray-500' : 'text-gray-600 dark:text-gray-300';

    return (
      <button
        key={dateStr}
        type="button"
        onClick={() => setPlanDay(date)}
        aria-label={label}
        aria-current={isToday ? 'date' : undefined}
        className={`flex flex-col items-center gap-1 py-1 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-700/50 ${outside ? 'opacity-40' : ''}`}
      >
        <span className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold ${circle} ${
          isToday ? 'ring-2 ring-purple-600 dark:ring-purple-400' : ''
        }`}>
          {date.getDate()}
        </span>
        <span className="flex gap-0.5 h-1.5" aria-hidden="true">
          {Array.from({ length: Math.min(planned, 3) }, (_, i) => (
            <span key={i} className={`w-1.5 h-1.5 rounded-full ${isPast ? 'bg-purple-300 dark:bg-purple-700' : 'bg-purple-600 dark:bg-purple-400'}`} />
          ))}
        </span>
      </button>
    );
  };

  return (
    <section className="bg-white dark:bg-gray-800 rounded-3xl shadow-lg p-5" aria-labelledby="plan-calendar-title">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 id="plan-calendar-title" className="text-lg font-bold text-gray-900 dark:text-gray-100">
          {t('schedule.calendarTitle')}
        </h2>
        <button
          type="button"
          onClick={() => setShowSchedule(true)}
          className="text-purple-600 dark:text-purple-400 text-sm font-medium flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-purple-50 dark:hover:bg-purple-900/30"
        >
          <PenLine aria-hidden="true" className="w-4 h-4" />
          {t('schedule.editWeek')}
        </button>
      </div>

      {/* Semaine en cours, ou mois avec navigation */}
      <div className="flex items-center justify-between mb-2 min-h-[2.25rem]">
        {expanded ? (
          <>
            <button type="button" onClick={() => changeMonth(-1)} aria-label={t('schedule.previousMonth')} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700">
              <ChevronLeft aria-hidden="true" className="w-5 h-5 text-gray-600 dark:text-gray-400" />
            </button>
            <span className="font-semibold text-gray-900 dark:text-gray-100 capitalize" aria-live="polite">{monthLabel}</span>
            <button type="button" onClick={() => changeMonth(1)} aria-label={t('schedule.nextMonth')} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700">
              <ChevronRight aria-hidden="true" className="w-5 h-5 text-gray-600 dark:text-gray-400" />
            </button>
          </>
        ) : (
          <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">{t('schedule.thisWeek')}</span>
        )}
      </div>

      <div className="grid grid-cols-7 mb-1" aria-hidden="true">
        {t('schedule.dayAbbr').map((day, i) => (
          <div key={i} className="text-center text-xs font-medium text-gray-400 dark:text-gray-500">{day}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1">
        {weeks.flat().map(renderDay)}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mt-3 pt-3 border-t border-gray-100 dark:border-gray-700">
        {/* Légende */}
        <div className="flex items-center gap-4 text-xs text-gray-500 dark:text-gray-400">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-600 dark:bg-purple-400" aria-hidden="true" />
            {t('schedule.legendPlanned')}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-green-500" aria-hidden="true" />
            {t('schedule.practiced')}
          </span>
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={expanded}
          className="text-sm font-medium text-purple-600 dark:text-purple-400 flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-purple-50 dark:hover:bg-purple-900/30"
        >
          {expanded ? t('schedule.showWeek') : t('schedule.showMonth')}
          {expanded ? <ChevronUp aria-hidden="true" className="w-4 h-4" /> : <ChevronDown aria-hidden="true" className="w-4 h-4" />}
        </button>
      </div>
    </section>
  );
};

export default PlanCalendar;

import { useState } from 'react';
import {
  AudioLines, Check, ChevronDown, ChevronRight, ChevronUp, Clock, Dumbbell, Flame, ListMusic, Music, PenLine, Play,
  PlayCircle, Trophy,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import PlanCalendar from '../PlanCalendar';
import { duePieces, workoutPieces } from '../../utils/repertoire';

// Une ligne cliquable de la carte « Aujourd'hui » (morceau à réviser, noter sa pratique…)
const TodayLink = ({ onClick, icon, title, subtitle }) => (
  <button type="button" onClick={onClick} className="w-full text-left flex items-center gap-3 py-3">
    <span className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center flex-shrink-0">{icon}</span>
    <span className="flex-1 min-w-0">
      <span className="block font-medium text-gray-900 dark:text-gray-100 truncate">{title}</span>
      {subtitle && <span className="block text-xs text-gray-500 dark:text-gray-400">{subtitle}</span>}
    </span>
    <ChevronRight aria-hidden="true" className="w-5 h-5 text-gray-400 flex-shrink-0" />
  </button>
);

// Une session prévue aujourd'hui : son nom, son contenu (dépliable) et une seule grande action
const TodayWorkout = ({ workout }) => {
  const {
    exerciseName, exercises, getCompletedSessionForWorkout, isWorkoutCompletedToday, pieces, startEditSession,
    startWorkout, t, workoutName,
  } = useApp();
  const [open, setOpen] = useState(false);
  const completed = isWorkoutCompletedToday(workout.id);
  const sessionExercises = workout.exercises.map(id => exercises.find(e => e.id === id)).filter(Boolean);
  const sessionPieces = workoutPieces(workout, pieces);
  const contentId = `today-content-${workout.id}`;

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        aria-controls={contentId}
        className="w-full text-left"
      >
        <span className="flex items-center justify-between gap-2">
          <span className="font-bold text-xl text-gray-900 dark:text-gray-100">{workoutName(workout)}</span>
          {completed && (
            <span className="bg-green-500 rounded-full p-1" aria-label={t('home.sessionCompleted')}>
              <Check aria-hidden="true" className="w-4 h-4 text-white" />
            </span>
          )}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600 dark:text-gray-400 mt-1">
          <span className="flex items-center gap-1"><Clock aria-hidden="true" className="w-4 h-4" />{workout.duration}</span>
          <span className="flex items-center gap-1"><Dumbbell aria-hidden="true" className="w-4 h-4" />{t('workout.exerciseCount', { count: sessionExercises.length })}</span>
          {sessionPieces.length > 0 && (
            <span className="flex items-center gap-1"><Music aria-hidden="true" className="w-4 h-4" />{t('workout.pieceCount', { count: sessionPieces.length })}</span>
          )}
          <span className="flex items-center gap-1 text-purple-600 dark:text-purple-400 font-medium">
            {open ? t('library.hideContent') : t('library.showContent')}
            {open ? <ChevronUp aria-hidden="true" className="w-4 h-4" /> : <ChevronDown aria-hidden="true" className="w-4 h-4" />}
          </span>
        </span>
      </button>

      {open && (
        <ul id={contentId} className="rounded-xl bg-gray-50 dark:bg-gray-700/50 divide-y divide-gray-100 dark:divide-gray-700">
          {(workout.shortTermGoal || workout.mediumTermGoal) && (
            <li className="px-4 py-2.5 text-xs space-y-1">
              {workout.shortTermGoal && <p className="text-purple-700 dark:text-purple-300">🎯 {t('goals.shortTermShort')} : {workout.shortTermGoal}</p>}
              {workout.mediumTermGoal && <p className="text-blue-700 dark:text-blue-300">🗓️ {t('goals.mediumTermShort')} : {workout.mediumTermGoal}</p>}
            </li>
          )}
          {sessionExercises.map(exercise => (
            <li key={`e-${exercise.id}`} className="px-4 py-2.5 flex items-center gap-3 text-sm">
              <Dumbbell aria-hidden="true" className="w-4 h-4 text-purple-500 flex-shrink-0" />
              <span className="flex-1 min-w-0 text-gray-900 dark:text-gray-100">{exerciseName(exercise)}</span>
              <span className="text-xs text-gray-500 dark:text-gray-400">{exercise.duration}</span>
            </li>
          ))}
          {sessionPieces.map(piece => (
            <li key={`p-${piece.id}`} className="px-4 py-2.5 flex items-center gap-3 text-sm">
              <Music aria-hidden="true" className="w-4 h-4 text-emerald-500 flex-shrink-0" />
              <span className="flex-1 min-w-0 text-gray-900 dark:text-gray-100">{piece.title}</span>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => (completed ? startEditSession(getCompletedSessionForWorkout(workout.id)) : startWorkout(workout))}
        className={`w-full py-4 rounded-2xl font-bold text-lg shadow-lg flex items-center justify-center gap-2 text-white ${
          completed ? 'bg-gradient-to-r from-green-600 to-green-700' : 'bg-gradient-to-r from-purple-600 to-purple-700'
        }`}
      >
        {completed ? <Check aria-hidden="true" className="w-6 h-6" /> : <Play aria-hidden="true" className="w-6 h-6" />}
        {completed ? t('home.completedEdit') : t('home.startSession')}
      </button>
    </div>
  );
};

/**
 * Carte « Aujourd'hui » : ce qu'il y a à faire aujourd'hui (sessions prévues, morceaux à réviser),
 * ou, sans rien de prévu, les deux façons de jouer quand même.
 */
const TodayCard = () => {
  const {
    getTodayWorkouts, isTodaySessionCompleted, openFreePractice, pieces, setActiveTab, setLibrarySubTab,
    setSelectedPieceId, settings, t, workouts,
  } = useApp();
  const todayWorkouts = getTodayWorkouts();
  const piecesDue = duePieces(pieces);
  const goToSessions = () => { setActiveTab('library'); setLibrarySubTab('sessions'); };

  return (
    <section className="bg-white dark:bg-gray-800 rounded-3xl shadow-xl overflow-hidden" aria-labelledby="today-title">
      <div className="bg-gradient-to-r from-purple-600 to-purple-800 text-white px-6 py-4">
        <h2 id="today-title" className="text-xl font-bold">{t('home.today')}</h2>
        <p className="text-purple-100 text-sm capitalize">
          {new Date().toLocaleDateString(settings.language || 'en', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
      </div>

      <div className="p-6 space-y-5">
        {todayWorkouts.length > 0 && isTodaySessionCompleted() && (
          <div className="flex items-center gap-3 bg-green-50 dark:bg-green-900/30 rounded-2xl p-4">
            <span className="text-3xl" aria-hidden="true">🎉</span>
            <div>
              <p className="font-bold text-green-900 dark:text-green-200">
                {todayWorkouts.length > 1 ? t('home.allSessionsCompleted') : t('home.sessionCompleted')}
              </p>
              <p className="text-sm text-green-700 dark:text-green-300">{t('home.excellentWork')}</p>
            </div>
          </div>
        )}

        {todayWorkouts.map(workout => <TodayWorkout key={workout.id} workout={workout} />)}

        {todayWorkouts.length === 0 && (
          workouts.length === 0 ? (
            <div className="text-center">
              <p className="font-bold text-gray-900 dark:text-gray-100 mb-1">{t('home.noSessionsYet')}</p>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{t('home.createFirstSessionHint')}</p>
              <button type="button" onClick={goToSessions} className="w-full py-4 rounded-2xl font-bold text-lg text-white bg-gradient-to-r from-purple-600 to-purple-700 shadow-lg">
                {t('home.createFirstSession')}
              </button>
            </div>
          ) : (
            <div className="text-center">
              <p className="font-bold text-gray-900 dark:text-gray-100 mb-1">{t('home.nothingToday')}</p>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{t('home.nothingTodayHint')}</p>
              <button
                type="button"
                onClick={goToSessions}
                className="w-full py-4 rounded-2xl font-bold text-lg text-white bg-gradient-to-r from-purple-600 to-purple-700 shadow-lg flex items-center justify-center gap-2"
              >
                <ListMusic aria-hidden="true" className="w-6 h-6" />
                {t('home.chooseSession')}
              </button>
            </div>
          )
        )}

        <div className="divide-y divide-gray-100 dark:divide-gray-700 border-t border-gray-100 dark:border-gray-700">
          {piecesDue.map(piece => (
            <TodayLink
              key={piece.id}
              onClick={() => { setActiveTab('library'); setLibrarySubTab('pieces'); setSelectedPieceId(piece.id); }}
              icon={<Music aria-hidden="true" className="w-5 h-5 text-orange-500" />}
              title={piece.title}
              subtitle={piece.status === 'mastered' ? t('repertoire.reviewDue') : t('repertoire.dueToday')}
            />
          ))}
          <TodayLink
            onClick={() => openFreePractice()}
            icon={<PenLine aria-hidden="true" className="w-5 h-5 text-teal-600 dark:text-teal-400" />}
            title={t('home.logPractice')}
            subtitle={t('home.logPracticeDesc')}
          />
        </div>
      </div>
    </section>
  );
};

// Un outil : grosse icône et nom court, trois sur une ligne
const ToolTile = ({ onClick, gradient, icon, label }) => (
  <button
    type="button"
    onClick={onClick}
    className={`bg-gradient-to-br ${gradient} text-white rounded-2xl shadow-md p-3 pt-4 flex flex-col items-center gap-2 active:scale-95 transition-transform`}
  >
    <span className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center">{icon}</span>
    <span className="text-sm font-bold text-center leading-tight">{label}</span>
  </button>
);

// Ma progression : temps de la semaine (et objectif), prochain badge ; mène aux statistiques
const ProgressCard = () => {
  const { formatMinutes, getBadgeName, nextBadge, setActiveTab, settings, stats, t } = useApp();
  const goal = Number(settings.weeklyGoalMinutes) || 0;
  const goalPercent = goal ? Math.min(100, (stats.minutesThisWeek / goal) * 100) : 0;
  const badgeValue = nextBadge && (nextBadge.type === 'streak' ? stats.streak : stats.totalSessions);

  return (
    <button
      type="button"
      onClick={() => setActiveTab('stats')}
      className="w-full text-left bg-white dark:bg-gray-800 rounded-3xl shadow-lg p-5 space-y-4 active:scale-[0.98] transition-transform"
    >
      <span className="flex items-center justify-between">
        <span className="text-lg font-bold text-gray-900 dark:text-gray-100">{t('home.myProgress')}</span>
        <ChevronRight aria-hidden="true" className="w-5 h-5 text-gray-400" />
      </span>

      <span className="block">
        <span className="block text-sm text-gray-600 dark:text-gray-400">{t('practice.thisWeek')}</span>
        <span className="block text-2xl font-bold text-purple-600 dark:text-purple-400">
          {formatMinutes(stats.minutesThisWeek)}
          {goal > 0 && <span className="text-base font-medium text-gray-500 dark:text-gray-400"> / {formatMinutes(goal)}</span>}
        </span>
        {goal > 0 && (
          <span
            className="block mt-2 h-3 bg-gray-200 dark:bg-gray-600 rounded-full overflow-hidden"
            role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={stats.minutesThisWeek}
            aria-label={t('practice.weeklyGoal')}
          >
            <span className={`block h-full rounded-full ${goalPercent >= 100 ? 'bg-green-500' : 'bg-purple-500'}`} style={{ width: `${goalPercent}%` }} />
          </span>
        )}
      </span>

      {nextBadge && (
        <span className="flex items-center gap-3 pt-3 border-t border-gray-100 dark:border-gray-700">
          <Trophy aria-hidden="true" className="w-6 h-6 text-yellow-500 flex-shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-xs text-gray-500 dark:text-gray-400">{t('home.nextBadge')}</span>
            <span className="block text-sm font-bold text-gray-800 dark:text-gray-200">{nextBadge.icon} {getBadgeName(nextBadge)}</span>
            <span className="block mt-1.5 h-2 bg-gray-200 dark:bg-gray-600 rounded-full overflow-hidden">
              <span className="block h-full bg-yellow-400 rounded-full" style={{ width: `${Math.min(100, (badgeValue / nextBadge.threshold) * 100)}%` }} />
            </span>
          </span>
          <span className="text-sm font-bold text-gray-600 dark:text-gray-300 flex-shrink-0">{badgeValue}/{nextBadge.threshold}</span>
        </span>
      )}
    </button>
  );
};

// Accueil : aujourd'hui, le calendrier, les outils et la progression
const HomePage = () => {
  const { openTabPlayer, setActiveTab, setShowMetronome, setShowTuner, settings, stats, t } = useApp();

  return (
    <div className="p-6 space-y-6 max-w-md sm:max-w-lg md:max-w-2xl landscape:max-w-2xl mx-auto">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            {t('home.greeting', { name: settings.userName })} 👋
          </h1>
          {stats.streak > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('stats')}
              className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 font-bold text-sm flex-shrink-0"
            >
              <Flame aria-hidden="true" className="w-4 h-4" />
              {t('home.streakDays', { count: stats.streak })}
            </button>
          )}
        </div>
        {settings.longTermGoal && (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            <span className="font-semibold">🎯 {t('goals.myGoal')}</span> {settings.longTermGoal}
          </p>
        )}
      </header>

      <TodayCard />

      {/* Planning : la semaine, ou le mois une fois déplié */}
      <PlanCalendar />

      <section aria-labelledby="tools-title">
        <h2 id="tools-title" className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-3 px-1">{t('home.tools')}</h2>
        <div className="grid grid-cols-3 gap-3">
          <ToolTile
            onClick={() => setShowMetronome(true)}
            gradient="from-indigo-500 to-purple-600"
            icon={<img src="/metronome.svg" alt="" aria-hidden="true" className="w-7 h-7 invert" />}
            label={t('metronome.title')}
          />
          <ToolTile
            onClick={() => setShowTuner(true)}
            gradient="from-amber-500 to-orange-600"
            icon={<AudioLines aria-hidden="true" className="w-7 h-7" />}
            label={t('tuner.title')}
          />
          <ToolTile
            onClick={() => openTabPlayer()}
            gradient="from-sky-500 to-indigo-600"
            icon={<PlayCircle aria-hidden="true" className="w-7 h-7" />}
            label={t('tabPlayer.shortTitle')}
          />
        </div>
      </section>

      <ProgressCard />
    </div>
  );
};

export default HomePage;

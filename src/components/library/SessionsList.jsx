import { useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Dumbbell, ListMusic, Music, Pencil, Play, QrCode, Share2, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { workoutPieces } from '../../utils/repertoire';
import { matchesSearch, SEARCH_MIN_ITEMS } from '../../utils/search';
import MoreMenu from '../MoreMenu';
import { EmptyState, ListHeader, SearchField, TrashLink } from './ListLayout';

// Une session : une grande action (Démarrer), le contenu au toucher, le reste dans « ⋯ »
const SessionCard = ({ workout }) => {
  const {
    deleteWorkout, exerciseName, exercises, exportWorkout, pieces, setEditingWorkout, setQrWorkout,
    setShowCreateWorkout, showToast, startWorkout, t, translateCategory, workoutName,
  } = useApp();
  const [open, setOpen] = useState(false);
  const name = workoutName(workout);
  const sessionExercises = workout.exercises.map(id => exercises.find(e => e.id === id)).filter(Boolean);
  const sessionPieces = workoutPieces(workout, pieces);
  const contentId = `session-content-${workout.id}`;

  return (
    <li className="bg-white dark:bg-gray-800 rounded-2xl shadow-md p-5">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => setOpen(value => !value)}
          aria-expanded={open}
          aria-controls={contentId}
          className="flex-1 min-w-0 text-left"
        >
          <span className="flex flex-wrap items-center gap-2 mb-1">
            <span className="font-bold text-lg text-gray-900 dark:text-gray-100">{name}</span>
            {workout.isExample && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-medium">
                {t('common.example')}
              </span>
            )}
          </span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600 dark:text-gray-400">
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
        <MoreMenu
          label={t('library.moreOptions', { name })}
          items={[
            { label: t('common.edit'), icon: <Pencil aria-hidden="true" className="w-4 h-4" />, onClick: () => { setEditingWorkout(workout); setShowCreateWorkout(true); } },
            { label: t('library.share'), icon: <Share2 aria-hidden="true" className="w-4 h-4" />, onClick: () => exportWorkout(workout) },
            { label: t('qr.menuItem'), icon: <QrCode aria-hidden="true" className="w-4 h-4" />, onClick: () => setQrWorkout(workout) },
            {
              label: t('library.moveToTrash'),
              icon: <Trash2 aria-hidden="true" className="w-4 h-4" />,
              danger: true,
              onClick: () => { deleteWorkout(workout.id); showToast(t('library.movedToTrash', { name }), 'success'); },
            },
          ]}
        />
      </div>

      {open && (
        <ul id={contentId} className="mt-3 rounded-xl bg-gray-50 dark:bg-gray-700/50 divide-y divide-gray-100 dark:divide-gray-700">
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
          {workout.category && (
            <li className="px-4 py-2.5 text-xs text-gray-500 dark:text-gray-400">{translateCategory(workout.category)}</li>
          )}
        </ul>
      )}

      <button
        type="button"
        onClick={() => startWorkout(workout)}
        aria-label={t('library.startSessionNamed', { name })}
        className="mt-4 w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-purple-700 text-white font-bold shadow-md"
      >
        <Play aria-hidden="true" className="w-5 h-5" />
        {t('library.startSession')}
      </button>
    </li>
  );
};

// Bibliothèque > Mes sessions
const SessionsList = () => {
  const { setEditingWorkout, setShowCreateWorkout, setShowImportModal, t, workoutName, workouts } = useApp();
  const [query, setQuery] = useState('');
  const visible = workouts.filter(w => matchesSearch(query, workoutName(w)));

  return (
    <div className="space-y-4">
      <ListHeader
        title={t('library.tileSessions')}
        description={t('library.sessionsIntro')}
        createLabel={t('library.createSession')}
        onCreate={() => { setEditingWorkout(null); setShowCreateWorkout(true); }}
        secondary={(
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800"
          >
            <Upload aria-hidden="true" className="w-5 h-5" />
            {t('import.title')}
          </button>
        )}
      />

      {workouts.length >= SEARCH_MIN_ITEMS && <SearchField value={query} onChange={setQuery} />}

      {visible.length === 0 ? (
        <EmptyState
          icon={<ListMusic aria-hidden="true" className="w-8 h-8" />}
          text={workouts.length === 0 ? t('library.noSessionsHint') : t('library.noResults')}
        />
      ) : (
        <ul className="space-y-3">
          {visible.map(workout => <SessionCard key={workout.id} workout={workout} />)}
        </ul>
      )}

      <TrashLink />
    </div>
  );
};

export default SessionsList;

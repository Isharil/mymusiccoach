import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Music, Search, Trash2, X } from 'lucide-react';
import { EXERCISE_CATEGORIES } from '../../constants/appData';
import { useApp } from '../../context/AppContext';
import { useBackHandler } from '../../hooks/useBackHandler';
import { parseDuration } from '../../utils/exercises';
import { PIECE_PLANNED_SECONDS } from '../../utils/practiceTime';
import { PIECE_STATUSES } from '../../utils/repertoire';
import { matchesSearch, SEARCH_MIN_ITEMS } from '../../utils/search';
import { FormShell, INPUT_CLASS, LABEL_CLASS, OptionToggle, SectionTitle, StepFooter, StepHeader } from '../forms/FormParts';

const FILTER_ALL = 'all';
const STEPS = 3;

// Petites pastilles de filtre au-dessus d'une liste à cocher (catégories d'exercices, statuts des morceaux)
const FilterChips = ({ label, options, value, onChange }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2 mb-3">
    {options.map(option => (
      <button
        key={option.value}
        type="button"
        onClick={() => onChange(option.value)}
        aria-pressed={value === option.value}
        className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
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

// Coche ou décoche un id ; l'ordre de la liste est l'ordre où on les a cochés (ordre de jeu)
const toggleIn = (setter, id) => setter(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
const move = (setter, index, delta) => setter(prev => {
  const next = [...prev];
  const target = index + delta;
  if (target < 0 || target >= next.length) return prev;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
});

// Exercice ou morceau à cocher ; son numéro dans l'ordre de jeu quand il est coché
const CheckRow = ({ checked, onToggle, title, subtitle, order, accent }) => (
  <label className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer border-2 transition-colors ${
    checked ? (accent === 'emerald' ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30' : 'border-purple-500 bg-purple-50 dark:bg-purple-900/30') : 'border-transparent bg-white dark:bg-gray-800'
  }`}>
    <input type="checkbox" checked={checked} onChange={onToggle} className={`w-6 h-6 rounded flex-shrink-0 ${accent === 'emerald' ? 'accent-emerald-600' : 'accent-purple-600'}`} />
    <span className="flex-1 min-w-0">
      <span className="block font-medium text-gray-900 dark:text-gray-100 break-words">{title}</span>
      {subtitle && <span className="block text-xs text-gray-500 dark:text-gray-400">{subtitle}</span>}
    </span>
    {checked && <span className={`w-7 h-7 rounded-full text-white text-sm font-bold flex items-center justify-center flex-shrink-0 ${accent === 'emerald' ? 'bg-emerald-600' : 'bg-purple-600'}`}>{order}</span>}
  </label>
);

// Liste dans l'ordre de jeu, avec ↑ ↓ et ✕
const OrderList = ({ ids, setter, labelOf, icon, t }) => (
  <ol className="space-y-2">
    {ids.map((id, index) => {
      const label = labelOf(id);
      return (
        <li key={id} className="flex items-center gap-2 bg-white dark:bg-gray-800 rounded-xl p-2 pl-3 shadow-sm">
          <span className="w-7 h-7 rounded-full bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-sm font-bold flex items-center justify-center flex-shrink-0">{index + 1}</span>
          {icon}
          <span className="flex-1 min-w-0 font-medium text-gray-900 dark:text-gray-100 text-sm break-words">{label}</span>
          <button type="button" onClick={() => move(setter, index, -1)} disabled={index === 0} aria-label={t('workout.moveUp', { name: label })} className="p-2 rounded-lg text-gray-600 dark:text-gray-300 disabled:opacity-30"><ArrowUp aria-hidden="true" className="w-4 h-4" /></button>
          <button type="button" onClick={() => move(setter, index, 1)} disabled={index === ids.length - 1} aria-label={t('workout.moveDown', { name: label })} className="p-2 rounded-lg text-gray-600 dark:text-gray-300 disabled:opacity-30"><ArrowDown aria-hidden="true" className="w-4 h-4" /></button>
          <button type="button" onClick={() => toggleIn(setter, id)} aria-label={t('workout.removeItem', { name: label })} className="p-2 rounded-lg text-red-500"><X aria-hidden="true" className="w-4 h-4" /></button>
        </li>
      );
    })}
  </ol>
);

/**
 * Création d'une session en 3 étapes (nom / exercices et morceaux à jouer / récapitulatif dans
 * l'ordre de jeu), ou modification avec les mêmes blocs sur une page. La durée et la catégorie
 * se déduisent des exercices choisis ; les objectifs sont facultatifs.
 */
const WorkoutFormModal = () => {
  const {
    createOrUpdateWorkout, deleteWorkout, editingWorkout, exerciseName, exercises, pieces,
    setEditingWorkout, setShowCreateWorkout, showToast, t, translateCategory, workoutName,
  } = useApp();
  const editing = editingWorkout;

  const [step, setStep] = useState(1);
  const [name, setName] = useState(() => workoutName(editing) || '');
  // Éléments cochés, dans l'ordre de jeu ; ils restent cochés quand un filtre les masque
  const [selectedExercises, setSelectedExercises] = useState(() => (editing?.exercises ?? []).filter(id => exercises.some(ex => ex.id === id)));
  const [selectedPieces, setSelectedPieces] = useState(() => (editing?.pieces ?? []).filter(id => pieces.some(p => p.id === id)));
  const [exerciseFilter, setExerciseFilter] = useState(FILTER_ALL);
  const [pieceFilter, setPieceFilter] = useState(FILTER_ALL);
  const [query, setQuery] = useState('');
  const [useGoals, setUseGoals] = useState(() => !!(editing?.shortTermGoal || editing?.mediumTermGoal));
  const [shortTermGoal, setShortTermGoal] = useState(editing?.shortTermGoal || '');
  const [mediumTermGoal, setMediumTermGoal] = useState(editing?.mediumTermGoal || '');

  const close = () => { setShowCreateWorkout(false); setEditingWorkout(null); };
  const back = () => (step > 1 && !editing ? setStep(step - 1) : close());
  useBackHandler(back);

  const exerciseById = (id) => exercises.find(ex => ex.id === id);
  const pieceById = (id) => pieces.find(p => p.id === id);

  // Durée estimée : exercices choisis, plus 10 min par morceau
  const totalMinutes = Math.round((
    selectedExercises.reduce((sum, id) => sum + parseDuration(exerciseById(id)?.duration ?? ''), 0)
    + selectedPieces.length * PIECE_PLANNED_SECONDS
  ) / 60);
  // Catégorie : celle de la plupart des exercices choisis
  const mainCategory = () => {
    const counts = {};
    selectedExercises.forEach(id => { const cat = exerciseById(id)?.category; if (cat) counts[cat] = (counts[cat] || 0) + 1; });
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : (selectedPieces.length > 0 ? 'Morceaux' : editing?.category || '');
  };

  const nameMissing = () => {
    if (name.trim()) return false;
    showToast(t('workout.nameRequired'), 'warning');
    return true;
  };
  const contentMissing = () => {
    if (selectedExercises.length + selectedPieces.length > 0) return false;
    showToast(t('workout.pickAtLeastOne'), 'warning');
    return true;
  };

  const save = () => {
    if (nameMissing() || contentMissing()) return;
    createOrUpdateWorkout({
      name: name.trim(),
      duration: `${Math.max(1, totalMinutes)} min`,
      category: mainCategory(),
      exercises: selectedExercises,
      pieces: selectedPieces,
      shortTermGoal: useGoals ? shortTermGoal.trim() : '',
      mediumTermGoal: useGoals ? mediumTermGoal.trim() : '',
    });
  };

  const next = () => {
    if (step === 1 && nameMissing()) return;
    if (step === 2 && contentMissing()) return;
    setStep(step + 1);
  };

  // ----- Choix des exercices et morceaux -----
  const usedCategories = [
    ...EXERCISE_CATEGORIES.filter(cat => exercises.some(ex => ex.category === cat)),
    ...new Set(exercises.map(ex => ex.category).filter(cat => cat && !EXERCISE_CATEGORIES.includes(cat))),
  ];
  const usedStatuses = PIECE_STATUSES.filter(status => pieces.some(piece => piece.status === status));
  const exerciseFilterOptions = [
    { value: FILTER_ALL, label: t('categories.all') },
    ...usedCategories.map(cat => ({ value: cat, label: `${translateCategory(cat)} (${exercises.filter(ex => ex.category === cat).length})` })),
  ];
  const pieceFilterOptions = [
    { value: FILTER_ALL, label: t('categories.all') },
    ...usedStatuses.map(status => ({ value: status, label: `${t(`repertoire.status.${status}`)} (${pieces.filter(p => p.status === status).length})` })),
  ];
  const showSearch = exercises.length + pieces.length >= SEARCH_MIN_ITEMS;
  const visibleExercises = exercises.filter(ex =>
    (exerciseFilter === FILTER_ALL || ex.category === exerciseFilter) && matchesSearch(query, exerciseName(ex)));
  const visiblePieces = pieces.filter(piece =>
    (pieceFilter === FILTER_ALL || piece.status === pieceFilter) && matchesSearch(query, piece.title, piece.artist));

  const nameBlock = (
    <div>
      <label htmlFor="workout-name" className={LABEL_CLASS}>{t('workout.sessionName')}</label>
      <input
        id="workout-name"
        name="name"
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (editing) save(); else next(); } }}
        className={`${INPUT_CLASS} text-lg`}
        placeholder={t('workout.namePlaceholder')}
        autoFocus={!editing}
      />
    </div>
  );

  const contentBlock = (
    <>
      {showSearch && (
        <div className="relative">
          <Search aria-hidden="true" className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('library.search')} placeholder={t('library.search')} className={`${INPUT_CLASS} pl-10`} />
        </div>
      )}
      <div>
        <p className="flex items-baseline justify-between gap-2 text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
          <span>{t('workout.selectExercises')}</span>
          {selectedExercises.length > 0 && <span className="text-xs text-purple-600 dark:text-purple-400">{t('workout.selectedCount', { count: selectedExercises.length })}</span>}
        </p>
        {usedCategories.length > 1 && (
          <FilterChips label={t('workout.filterExercises')} options={exerciseFilterOptions} value={exerciseFilter} onChange={setExerciseFilter} />
        )}
        {exercises.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('library.createFirst')}</p>
        ) : visibleExercises.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('library.noResults')}</p>
        ) : (
          <div className="space-y-2">
            {visibleExercises.map(ex => (
              <CheckRow
                key={ex.id}
                checked={selectedExercises.includes(ex.id)}
                onToggle={() => toggleIn(setSelectedExercises, ex.id)}
                title={exerciseName(ex)}
                subtitle={[ex.duration, translateCategory(ex.category)].filter(Boolean).join(' · ')}
                order={selectedExercises.indexOf(ex.id) + 1}
              />
            ))}
          </div>
        )}
      </div>

      {pieces.length > 0 && (
        <div>
          <p className="flex items-baseline justify-between gap-2 text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
            <span>🎵 {t('workout.selectPieces')}</span>
            {selectedPieces.length > 0 && <span className="text-xs text-emerald-600 dark:text-emerald-400">{t('workout.selectedCount', { count: selectedPieces.length })}</span>}
          </p>
          {usedStatuses.length > 1 && (
            <FilterChips label={t('workout.filterPieces')} options={pieceFilterOptions} value={pieceFilter} onChange={setPieceFilter} />
          )}
          <div className="space-y-2">
            {visiblePieces.map(piece => (
              <CheckRow
                key={piece.id}
                checked={selectedPieces.includes(piece.id)}
                onToggle={() => toggleIn(setSelectedPieces, piece.id)}
                title={piece.title}
                subtitle={[piece.artist, t(`repertoire.status.${piece.status}`)].filter(Boolean).join(' · ')}
                order={selectedPieces.indexOf(piece.id) + 1}
                accent="emerald"
              />
            ))}
          </div>
        </div>
      )}
    </>
  );

  const summaryBlock = (
    <>
      {selectedExercises.length > 0 && (
        <OrderList t={t} ids={selectedExercises} setter={setSelectedExercises} labelOf={(id) => exerciseName(exerciseById(id))} />
      )}
      {selectedPieces.length > 0 && (
        <OrderList t={t} ids={selectedPieces} setter={setSelectedPieces} labelOf={(id) => pieceById(id)?.title} icon={<Music aria-hidden="true" className="w-4 h-4 text-emerald-600 flex-shrink-0" />} />
      )}
      <p className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
        <Check aria-hidden="true" className="w-5 h-5 text-green-600" />
        {t('workout.estimatedTotal', { minutes: Math.max(1, totalMinutes) })}
      </p>
      <OptionToggle id="workout-use-goals" label={t('workout.addGoals')} hint={t('workout.addGoalsHint')} checked={useGoals} onChange={setUseGoals}>
        <div>
          <label htmlFor="workout-short-goal" className={LABEL_CLASS}>🎯 {t('workout.shortTermGoal')}</label>
          <textarea id="workout-short-goal" rows={2} value={shortTermGoal} onChange={(e) => setShortTermGoal(e.target.value)} placeholder={t('workout.shortTermGoalPlaceholder')} className={INPUT_CLASS} />
        </div>
        <div>
          <label htmlFor="workout-medium-goal" className={LABEL_CLASS}>🗓️ {t('workout.mediumTermGoal')}</label>
          <textarea id="workout-medium-goal" rows={2} value={mediumTermGoal} onChange={(e) => setMediumTermGoal(e.target.value)} placeholder={t('workout.mediumTermGoalPlaceholder')} className={INPUT_CLASS} />
        </div>
      </OptionToggle>
    </>
  );

  if (editing) {
    return (
      <FormShell
        title={t('workout.editTitle')}
        onBack={close}
        footer={(
          <StepFooter
            step={1}
            total={1}
            submitLabel={t('workout.save')}
            onSubmit={save}
            extra={(
              <button
                type="button"
                onClick={() => deleteWorkout(editing.id)}
                className="w-full bg-orange-50 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 py-3 rounded-xl font-medium border-2 border-orange-200 dark:border-orange-700 flex items-center justify-center gap-2"
              >
                <Trash2 aria-hidden="true" className="w-4 h-4" />
                {t('library.moveToTrash')}
              </button>
            )}
          />
        )}
      >
        <section className="space-y-4">{nameBlock}</section>
        <section className="space-y-4"><SectionTitle>{t('workout.stepOrder')}</SectionTitle>{summaryBlock}</section>
        <section className="space-y-4"><SectionTitle>{t('workout.stepContent')}</SectionTitle>{contentBlock}</section>
      </FormShell>
    );
  }

  const stepContent = [
    { title: t('workout.stepName'), block: nameBlock },
    { title: t('workout.stepContent'), hint: t('workout.stepContentHint'), block: contentBlock },
    { title: t('workout.stepOrder'), hint: t('workout.stepOrderHint'), block: summaryBlock },
  ][step - 1];

  return (
    <FormShell
      title={t('workout.new')}
      onBack={back}
      footer={(
        <StepFooter step={step} total={STEPS} onPrevious={() => setStep(step - 1)} onNext={next} submitLabel={t('workout.createSession')} onSubmit={save} />
      )}
    >
      <StepHeader step={step} total={STEPS} title={stepContent.title} hint={stepContent.hint} />
      <div className="space-y-5">{stepContent.block}</div>
    </FormShell>
  );
};

export default WorkoutFormModal;

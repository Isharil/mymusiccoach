import { useState } from 'react';
import { Check } from 'lucide-react';
import { EXERCISE_CATEGORIES } from '../../constants/appData';
import { useApp } from '../../context/AppContext';
import { useBackHandler } from '../../hooks/useBackHandler';
import { ATTACHMENT_ACCEPT, pickerAccept } from '../../utils/tabFiles';
import {
  ChoiceChips, FormShell, INPUT_CLASS, LABEL_CLASS, NumberStepper, OptionToggle, SectionTitle, StepFooter, StepHeader,
} from '../forms/FormParts';

const DURATION_CHOICES = [5, 10, 15, 20, 30];
const DIFFICULTIES = [
  { value: 'Débutant', key: 'exercise.beginner' },
  { value: 'Intermédiaire', key: 'exercise.intermediate' },
  { value: 'Avancé', key: 'exercise.advanced' },
];
const STEPS = 3;

// Nombre en tête d'un texte stocké ("10 min", "3 séries") ; null s'il n'y en a pas
const leadingNumber = (text) => {
  const match = String(text ?? '').match(/^(\d+)/);
  return match ? Number(match[1]) : null;
};

/**
 * Création d'un exercice en 3 étapes (c'est quoi ? / comment le jouer ? / pour t'aider), ou
 * modification avec les mêmes blocs sur une page. Seul le nom est obligatoire : séries et
 * métronome sont des options à cocher.
 */
const ExerciseFormModal = () => {
  const {
    createExercise, editingExercise, exerciseDescription, exerciseName, handleFileUpload,
    newExerciseType, setEditingExercise, setNewExerciseType, setShowCreateExercise,
    setUploadedFile, showToast, t, translateCategory, updateExercise, uploadedFile
  } = useApp();
  const editing = editingExercise;

  const [step, setStep] = useState(1);
  const [name, setName] = useState(() => exerciseName(editing) || '');
  const [category, setCategory] = useState(editing?.category || EXERCISE_CATEGORIES[0]);
  const [duration, setDuration] = useState(() => leadingNumber(editing?.duration) ?? 10);
  const [customDuration, setCustomDuration] = useState(() => !DURATION_CHOICES.includes(leadingNumber(editing?.duration) ?? 10));
  const [useSets, setUseSets] = useState(() => leadingNumber(editing?.sets) !== null);
  const [sets, setSets] = useState(() => leadingNumber(editing?.sets) ?? 3);
  const [useTempo, setUseTempo] = useState(() => editing ? editing.baseTempo > 0 : false);
  const [baseTempo, setBaseTempo] = useState(() => (editing?.baseTempo > 0 ? editing.baseTempo : 60));
  const [targetTempo, setTargetTempo] = useState(() => (editing?.targetTempo > 0 ? editing.targetTempo : ''));
  const [difficulty, setDifficulty] = useState(editing?.difficulty || 'Débutant');
  const [description, setDescription] = useState(() => exerciseDescription(editing) || '');
  const [videoUrl, setVideoUrl] = useState(editing?.videoUrl || '');

  const close = () => {
    setShowCreateExercise(false);
    setUploadedFile(null);
    setEditingExercise(null);
    setNewExerciseType('none');
  };
  // Retour : étape précédente, sinon fermeture
  const back = () => (step > 1 && !editing ? setStep(step - 1) : close());
  useBackHandler(back);

  const nameMissing = () => {
    if (name.trim()) return false;
    showToast(t('exercise.nameRequired'), 'warning');
    return true;
  };

  const save = () => {
    if (nameMissing()) return;
    const data = {
      name: name.trim(),
      duration: String(duration || 10),
      sets: useSets ? String(sets || 1) : '',
      type: newExerciseType || 'none',
      difficulty,
      baseTempo: useTempo ? (Number(baseTempo) || 60) : 0,
      targetTempo: useTempo ? targetTempo : '',
      category,
      description: description.trim(),
      videoUrl: newExerciseType === 'video' ? videoUrl.trim() || undefined : undefined,
    };
    if (editing) updateExercise(editing, data);
    else createExercise(data);
    close();
  };

  const next = () => {
    if (step === 1 && nameMissing()) return;
    setStep(step + 1);
  };

  // ----- Blocs (une étape chacun à la création) -----
  const whatBlock = (
    <>
      <div>
        <label htmlFor="exercise-name" className={LABEL_CLASS}>{t('exercise.name')}</label>
        <input
          id="exercise-name"
          name="name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (editing) save(); else next(); } }}
          className={`${INPUT_CLASS} text-lg`}
          placeholder={t('exercise.namePlaceholder')}
          autoFocus={!editing}
        />
      </div>
      <ChoiceChips
        label={t('exercise.category')}
        options={EXERCISE_CATEGORIES.map(cat => ({ value: cat, label: translateCategory(cat) }))}
        value={category}
        onChange={setCategory}
      />
    </>
  );

  const howBlock = (
    <>
      <div>
        <ChoiceChips
          label={t('exercise.duration')}
          options={[
            ...DURATION_CHOICES.map(min => ({ value: min, label: `${min} min` })),
            { value: 'other', label: t('exercise.durationOther') },
          ]}
          value={customDuration ? 'other' : duration}
          onChange={(value) => {
            if (value === 'other') setCustomDuration(true);
            else { setCustomDuration(false); setDuration(value); }
          }}
        />
        {customDuration && (
          <div className="mt-4">
            <NumberStepper id="exercise-duration" label={t('exercise.durationMinutes')} value={duration} onChange={setDuration} min={1} max={60} unit="min" />
          </div>
        )}
      </div>

      <OptionToggle id="exercise-use-sets" label={t('exercise.useSets')} hint={t('exercise.useSetsHint')} checked={useSets} onChange={setUseSets}>
        <NumberStepper id="exercise-sets" label={t('exercise.sets')} value={sets} onChange={setSets} min={1} max={20} />
      </OptionToggle>

      <OptionToggle id="exercise-use-tempo" label={t('exercise.useTempo')} hint={t('exercise.useTempoHint')} checked={useTempo} onChange={setUseTempo}>
        <NumberStepper id="exercise-base-tempo" label={t('exercise.startTempo')} value={baseTempo} onChange={setBaseTempo} min={20} max={300} step={5} unit="BPM" />
        <div>
          <label htmlFor="target-tempo" className={LABEL_CLASS}>{t('exercise.targetTempoOptional')}</label>
          <input
            id="target-tempo"
            name="targetTempo"
            type="number"
            inputMode="numeric"
            min="0"
            max="300"
            value={targetTempo}
            onChange={(e) => setTargetTempo(e.target.value)}
            className={`${INPUT_CLASS} max-w-[10rem]`}
            placeholder="120"
          />
        </div>
      </OptionToggle>

      <ChoiceChips
        label={t('exercise.level')}
        options={DIFFICULTIES.map(d => ({ value: d.value, label: t(d.key) }))}
        value={difficulty}
        onChange={setDifficulty}
      />
    </>
  );

  const helpBlock = (
    <>
      <div>
        <label htmlFor="exercise-description" className={LABEL_CLASS}>{t('exercise.instructions')}</label>
        <textarea
          id="exercise-description"
          name="description"
          rows="3"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={INPUT_CLASS}
          placeholder={t('exercise.instructionsPlaceholder')}
        />
      </div>

      <div>
        <ChoiceChips
          label={t('exercise.attach')}
          options={[
            { value: 'none', label: t('exercise.none') },
            { value: 'video', label: t('exercise.video') },
            { value: 'file', label: t('exercise.file') },
          ]}
          value={newExerciseType || 'none'}
          onChange={(value) => { setNewExerciseType(value); setUploadedFile(null); }}
        />
        {newExerciseType === 'video' && (
          <div className="mt-4">
            <label htmlFor="exercise-video" className={LABEL_CLASS}>{t('exercise.youtubeUrl')}</label>
            <input id="exercise-video" name="videoUrl" type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} className={INPUT_CLASS} placeholder="https://youtube.com/..." />
          </div>
        )}
        {newExerciseType === 'file' && (
          <div className="mt-4">
            <label htmlFor="exercise-file" className={LABEL_CLASS}>{t('exercise.importFile')}</label>
            <input
              id="exercise-file"
              type="file"
              accept={pickerAccept(ATTACHMENT_ACCEPT)}
              onChange={handleFileUpload}
              className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-800 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-purple-50 file:text-purple-700"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">{t('exercise.acceptedFormats')}</p>
            {/* Nouveau fichier choisi, ou fichier déjà joint à l'exercice modifié */}
            {(uploadedFile || editing?.attachment) && (
              <p className="text-sm text-green-600 dark:text-green-400 mt-2 flex items-center gap-2">
                <Check aria-hidden="true" className="w-4 h-4" />
                {t('exercise.fileAdded', { name: (uploadedFile ?? editing.attachment).name })}
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );

  if (editing) {
    return (
      <FormShell
        title={t('exercise.edit')}
        onBack={close}
        footer={<StepFooter step={1} total={1} submitLabel={t('exercise.saveChanges')} onSubmit={save} />}
      >
        <section className="space-y-5"><SectionTitle>{t('exercise.stepWhat')}</SectionTitle>{whatBlock}</section>
        <section className="space-y-5"><SectionTitle>{t('exercise.stepHow')}</SectionTitle>{howBlock}</section>
        <section className="space-y-5"><SectionTitle>{t('exercise.stepHelp')}</SectionTitle>{helpBlock}</section>
      </FormShell>
    );
  }

  const stepContent = [
    { title: t('exercise.stepWhat'), block: whatBlock },
    { title: t('exercise.stepHow'), block: howBlock },
    { title: t('exercise.stepHelp'), hint: t('common.allOptional'), block: helpBlock },
  ][step - 1];

  return (
    <FormShell
      title={t('exercise.new')}
      onBack={back}
      footer={(
        <StepFooter
          step={step}
          total={STEPS}
          onPrevious={() => setStep(step - 1)}
          onNext={next}
          submitLabel={t('exercise.create')}
          onSubmit={save}
        />
      )}
    >
      <StepHeader step={step} total={STEPS} title={stepContent.title} hint={stepContent.hint} />
      <div className="space-y-5">{stepContent.block}</div>
    </FormShell>
  );
};

export default ExerciseFormModal;

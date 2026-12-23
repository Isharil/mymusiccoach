import { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { useIndexedDB, exportAppData, importAppData, migrateFromLocalStorage, requestStoragePersistence } from './hooks/useIndexedDB';
import { App as CapacitorApp } from '@capacitor/app';
import { useTranslation } from './hooks/useTranslation';
import { useDisplayHelpers } from './hooks/useDisplayHelpers';
import { usePracticeStats } from './hooks/usePracticeStats';
import { useNotifications } from './hooks/useNotifications';
import { useTheme } from './hooks/useTheme';
import { useFileExport } from './hooks/useFileExport';
import { useTimer } from './hooks/useTimer';
import { handleBackButton, useBackHandler } from './hooks/useBackHandler';
import { DEFAULT_SETTINGS, DEFAULT_EXERCISES, DEFAULT_WORKOUTS, DEFAULT_SCHEDULE } from './constants/appData';
import { getDayKey, normalizeDate } from './utils/practiceStats';
import { getScheduledWorkoutIds, isWeekSchedule, normalizeSchedule, removeWorkoutFromSchedule as withoutWorkout } from './utils/schedule';
import { maxIdOf, normalizeExerciseFields } from './utils/exercises';
import { cleanRecordings, withoutMissingRecordings } from './utils/recordings';
import { normalizeSearch } from './utils/search';
import { isSharedSession, SHARE_APP_NAME } from './utils/sessionShare';
import { changePieceStatus, PIECE_PROGRESS_PREFIX, recordPiecePractice, workoutPieces } from './utils/repertoire';
import { elapsedMinutes, formatMinutes, parseMinutesInput, plannedMinutes } from './utils/practiceTime';
import { parseBackup } from './utils/backup';
import { ATTACHMENT_EXTENSIONS, hasExtension } from './utils/tabFiles';
import { isAudioFile, MAX_AUDIO_MB } from './utils/media';
import {
  MAX_ATTACHMENT_MB, deleteAttachment, deleteOrphanAttachments, loadAttachment,
  moveInlineFiles, saveAttachment
} from './utils/attachments';

// Insère une entrée d'historique à sa place chronologique (une pratique libre peut être datée dans le passé)
const insertChronologically = (history, entry) => {
  const sortKey = (s) => `${normalizeDate(s.date)} ${s.time || ''}`;
  const index = history.findIndex(s => sortKey(s) > sortKey(entry));
  return index < 0 ? [...history, entry] : [...history.slice(0, index), entry, ...history.slice(index)];
};

// Erreur de lecture d'une sauvegarde (utils/backup.js) -> message affiché
const BACKUP_ERROR_MESSAGES = {
  invalid: 'messages.backupInvalid',
  sessionFile: 'messages.backupIsSessionFile',
  notABackup: 'messages.backupNotABackup',
  newerVersion: 'messages.backupNewerVersion',
};
import { AppContext } from './context/AppContext';
import { lazyWithPreload, preloadLazyComponents } from './utils/lazyWithPreload';
import HomePage from './components/pages/HomePage';
import ActiveWorkoutPage from './components/pages/ActiveWorkoutPage';
import Toasts from './components/Toasts';
import BottomNav from './components/BottomNav';
import Onboarding from './components/Onboarding';

// Écrans et fenêtres secondaires, chargés à la première ouverture (allège le démarrage).
// Ils sont aussi préchargés en arrière-plan peu après le lancement : ils s'ouvrent ensuite sans
// délai et, sur le web, le service worker les met en cache pour l'utilisation hors ligne.
const PRELOAD_DELAY_MS = 3000;
const Metronome = lazyWithPreload(() => import('./components/Metronome'));
const ScheduleModal = lazyWithPreload(() => import('./components/modals/ScheduleModal'));
const DayPlanModal = lazyWithPreload(() => import('./components/modals/DayPlanModal'));
const LibraryPage = lazyWithPreload(() => import('./components/pages/LibraryPage'));
const StatsPage = lazyWithPreload(() => import('./components/pages/StatsPage'));
const SettingsPage = lazyWithPreload(() => import('./components/pages/SettingsPage'));
const ExerciseFormModal = lazyWithPreload(() => import('./components/modals/ExerciseFormModal'));
const WorkoutFormModal = lazyWithPreload(() => import('./components/modals/WorkoutFormModal'));
const ExerciseDetailModal = lazyWithPreload(() => import('./components/modals/ExerciseDetailModal'));
const BadgesModal = lazyWithPreload(() => import('./components/modals/BadgesModal'));
const ReportPeriodModal = lazyWithPreload(() => import('./components/modals/ReportPeriodModal'));
const PrivacyPolicyModal = lazyWithPreload(() => import('./components/modals/PrivacyPolicyModal'));
const ImportSessionModal = lazyWithPreload(() => import('./components/modals/ImportSessionModal'));
const ShareQrModal = lazyWithPreload(() => import('./components/modals/ShareQrModal'));
const ScanQrModal = lazyWithPreload(() => import('./components/modals/ScanQrModal'));
const EditSessionModal = lazyWithPreload(() => import('./components/modals/EditSessionModal'));
const ExportChoiceModal = lazyWithPreload(() => import('./components/modals/ExportChoiceModal'));
const FreePracticeModal = lazyWithPreload(() => import('./components/modals/FreePracticeModal'));
const TunerModal = lazyWithPreload(() => import('./components/modals/TunerModal'));
const PieceDetailModal = lazyWithPreload(() => import('./components/modals/PieceDetailModal'));
const PieceFormModal = lazyWithPreload(() => import('./components/modals/PieceFormModal'));
const TabPlayer = lazyWithPreload(() => import('./components/TabPlayer'));
const PdfViewer = lazyWithPreload(() => import('./components/PdfViewer'));

const MyMusicCoach = () => {
  // État pour la migration et l'initialisation
  const [isAppReady, setIsAppReady] = useState(false);
  const [, setStoragePersisted] = useState(false);

  const [activeTab, setActiveTab] = useState('home');
  const [activeWorkout, setActiveWorkout, activeWorkoutLoading] = useIndexedDB('mmc_activeWorkout', null);
  const [workoutProgress, setWorkoutProgress, workoutProgressLoading] = useIndexedDB('mmc_workoutProgress', {});
  const [selectedExercise, setSelectedExercise] = useState(null);
  const [metronomeTempo, setMetronomeTempo] = useState(null);
  const [currentTempo, setCurrentTempo, currentTempoLoading] = useIndexedDB('mmc_currentTempo', {});
  const [exerciseNotes, setExerciseNotes, exerciseNotesLoading] = useIndexedDB('mmc_exerciseNotes', {}); // Notes/commentaires par exercice
  const [showSchedule, setShowSchedule] = useState(false);
  const [sessionHistory, setSessionHistory, sessionHistoryLoading] = useIndexedDB('mmc_sessionHistory', []);
  const [libraryFilter, setLibraryFilter] = useState('Tous');
  // Écran de la bibliothèque : 'hub' (les trois tuiles), 'exercises', 'pieces', 'sessions' ou 'trash'
  const [librarySubTab, setLibrarySubTab] = useState('hub');
  const [showCreateExercise, setShowCreateExercise] = useState(false);
  const [showCreateWorkout, setShowCreateWorkout] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState(null);
  const [editingSession, setEditingSession] = useState(null);
  const [editingSessionProgress, setEditingSessionProgress] = useState({});
  const [editingSessionDuration, setEditingSessionDuration] = useState(''); // minutes saisies (texte)
  const [showExerciseMenu, setShowExerciseMenu] = useState(false);
  const [newExerciseType, setNewExerciseType] = useState('none');
  const [editingExercise, setEditingExercise] = useState(null);

  // États pour les réglages
  const [settings, setSettings, settingsLoading] = useIndexedDB('mmc_settings', DEFAULT_SETTINGS);

  // Hook de traduction
  const { t } = useTranslation(settings.language);

  // Traductions et mise en forme (catégories, contenu d'exemple, dates...)
  const { translateCategory, translateDifficulty, exerciseName, exerciseDescription, workoutName, formatSets, formatDisplayDate, renderBold } = useDisplayHelpers(t, settings.language);

  const [uploadedFile, setUploadedFile] = useState(null);
  const [deletedExercises, setDeletedExercises, deletedExercisesLoading] = useIndexedDB('mmc_deletedExercises', []);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [calendarYear, setCalendarYear] = useState(() => new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(() => new Date().getMonth());
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [archivedWorkouts, setArchivedWorkouts, archivedWorkoutsLoading] = useIndexedDB('mmc_archivedWorkouts', []);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [qrWorkout, setQrWorkout] = useState(null); // session dont le QR code est affiché
  const [showMetronome, setShowMetronome] = useState(false);
  const [showAllBadges, setShowAllBadges] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);
  const [showFreePractice, setShowFreePractice] = useState(false);
  const [showTuner, setShowTuner] = useState(false);
  // Lecteur de tablatures : { file } ({ name, data } ou null pour choisir un fichier), ou null si fermé
  const [tabPlayer, setTabPlayer] = useState(null);
  // Visionneuse PDF : pièce jointe affichée ({ name, data }), ou null si fermée
  const [pdfFile, setPdfFile] = useState(null);
  const [editingFreePractice, setEditingFreePractice] = useState(null); // entrée d'historique modifiée
  const [freePracticeDraft, setFreePracticeDraft] = useState(null); // valeurs pré-remplies (ex. morceau travaillé)
  const [editingPiece, setEditingPiece] = useState(null); // {} = nouveau morceau, sinon le morceau modifié
  const [selectedPieceId, setSelectedPieceId] = useState(null); // fiche de morceau ouverte
  const [toasts, setToasts] = useState([]);

  // Fonction pour afficher un toast (remplace alert())
  const showToast = useCallback((message, type = 'info', duration = 4000) => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, duration);
  }, []);

  const [exercises, setExercises, exercisesLoading] = useIndexedDB('mmc_exercises', DEFAULT_EXERCISES);
  const [workouts, setWorkouts, workoutsLoading] = useIndexedDB('mmc_workouts', DEFAULT_WORKOUTS);
  const [weeklySchedule, setWeeklySchedule, weeklyScheduleLoading] = useIndexedDB('mmc_weeklySchedule', DEFAULT_SCHEDULE);
  // Répertoire de morceaux (utils/repertoire.js)
  const [pieces, setPieces, piecesLoading] = useIndexedDB('mmc_pieces', []);

  // Jour ouvert depuis le calendrier (Date), ou null
  const [planDay, setPlanDay] = useState(null);

  // Vérifier si toutes les données sont chargées
  const isDataLoading = sessionHistoryLoading || settingsLoading ||
    deletedExercisesLoading || archivedWorkoutsLoading || exercisesLoading ||
    workoutsLoading || weeklyScheduleLoading || activeWorkoutLoading ||
    workoutProgressLoading || currentTempoLoading || exerciseNotesLoading || piecesLoading;

  // Planning au format semaine type (utils/schedule.js). Un ancien cycle de 4 semaines (versions
  // jusqu'à la 1.15, ou sauvegarde restaurée) est converti : la semaine du cycle en cours devient
  // la semaine type, puis enregistrée sous ce format.
  const scheduleOptions = { cycleStartDate: settings.cycleStartDate };
  const schedule = normalizeSchedule(weeklySchedule, scheduleOptions);
  useEffect(() => {
    if (weeklyScheduleLoading || settingsLoading || isWeekSchedule(weeklySchedule)) return;
    setWeeklySchedule(prev => normalizeSchedule(prev, { cycleStartDate: settings.cycleStartDate }));
  }, [weeklyScheduleLoading, settingsLoading, weeklySchedule, setWeeklySchedule, settings.cycleStartDate]);

  /** Modifie le planning : update reçoit le planning au format semaine type */
  const updateSchedule = (update) => setWeeklySchedule(prev => update(normalizeSchedule(prev, scheduleOptions)));

  // Migration (une fois par lancement) : fichiers joints sortis des exercices (ancien champ fileData),
  // puis suppression des fichiers que plus aucun exercice ni morceau ne référence
  const attachmentsCheckedRef = useRef(false);
  useEffect(() => {
    if (exercisesLoading || deletedExercisesLoading || piecesLoading || attachmentsCheckedRef.current) return;
    attachmentsCheckedRef.current = true;
    const startedAt = Date.now();

    // Remplace uniquement les exercices migrés : la liste a pu changer pendant la migration
    const applyMigrated = (setList, migrated) => {
      const byId = new Map(migrated.filter(ex => ex.attachment).map(ex => [ex.id, ex]));
      setList(prev => prev.map(ex => (ex.fileData && byId.has(ex.id) ? byId.get(ex.id) : ex)));
    };

    (async () => {
      try {
        const active = await moveInlineFiles(exercises);
        if (active.changed) applyMigrated(setExercises, active.exercises);
        const deleted = await moveInlineFiles(deletedExercises);
        if (deleted.changed) applyMigrated(setDeletedExercises, deleted.exercises);
        // Les partitions et tablatures des morceaux sont aussi des pièces jointes
        await deleteOrphanAttachments([active.exercises, deleted.exercises, pieces], startedAt);
        // Enregistrements de soi : fichiers orphelins supprimés, prises sans fichier retirées des listes
        const existing = await cleanRecordings([active.exercises, deleted.exercises, pieces], startedAt);
        for (const setList of [setExercises, setDeletedExercises, setPieces]) {
          setList(prev => withoutMissingRecordings(prev, existing) ?? prev);
        }
      } catch (error) {
        console.error('Erreur migration des pièces jointes:', error);
      }
    })();
  }, [exercisesLoading, deletedExercisesLoading, piecesLoading, exercises, deletedExercises, pieces, setExercises, setDeletedExercises, setPieces]);

  // Migration depuis localStorage et demande de persistance au démarrage
  useEffect(() => {
    const initializeStorage = async () => {
      try {
        // Migrer les données de localStorage vers IndexedDB
        const migrationResult = await migrateFromLocalStorage();
        if (migrationResult.migrated && migrationResult.count > 0) {
          console.log(`Migration réussie: ${migrationResult.count} éléments migrés`);
        }

        // Demander la persistance des données
        const persisted = await requestStoragePersistence();
        setStoragePersisted(persisted);

        setIsAppReady(true);
      } catch (error) {
        console.error('Erreur lors de l\'initialisation du stockage:', error);
        setIsAppReady(true); // Continuer même en cas d'erreur
      }
    };

    initializeStorage();
  }, []);

  // Statistiques et badges
  const { stats, earnedBadges, nextBadge, getBadgeName, getBadgeDescription } = usePracticeStats({
    sessionHistory, schedule, workouts, exercises, t
  });

  // Notifications locales (Android)
  const { isNativePlatform, notificationPermission, requestNotificationPermission, sendTestNotification, sendImmediateNotification } =
    useNotifications({ settings, t, showToast, schedule, workouts, sessionHistory, workoutName });

  // Version de l'app native installée (Android), pour vérifier que le code web embarqué est à jour
  const [nativeAppInfo, setNativeAppInfo] = useState(null);
  useEffect(() => {
    if (!isNativePlatform) return;
    CapacitorApp.getInfo()
      .then(setNativeAppInfo)
      .catch(error => console.error('Erreur lecture version native:', error));
  }, [isNativePlatform]);

  // Retour d'Android : ferme la fenêtre ouverte la plus récente (voir useBackHandler), sinon revient
  // à l'accueil, puis met l'app en arrière-plan
  useBackHandler(() => setShowMetronome(false), showMetronome);
  const activeTabRef = useRef(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  useEffect(() => {
    if (!isNativePlatform) return undefined;
    const listener = CapacitorApp.addListener('backButton', () => {
      if (handleBackButton()) return;
      if (activeTabRef.current !== 'home') setActiveTab('home');
      else CapacitorApp.minimizeApp();
    });
    return () => {
      listener.then(handle => handle.remove());
    };
  }, [isNativePlatform]);

  const isDarkMode = useTheme(settings.theme);

  // Préchargement des écrans secondaires, une fois l'app affichée
  useEffect(() => {
    if (!isAppReady) return;
    const timer = setTimeout(() => {
      preloadLazyComponents();
    }, PRELOAD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isAppReady]);

  // Scroll en haut à chaque changement d'onglet
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab]);

  // Export de fichiers (sauvegarde, sessions, rapport)
  const { exportModalData, setExportModalData, downloadFile, saveToDownloads, shareFile } = useFileExport({ t, showToast });

  // Fonctions d'export/import des données
  const handleExportData = async () => {
    try {
      const dataToExport = await exportAppData(__APP_VERSION__);
      if (!dataToExport) {
        showToast(t('messages.exportPrepError'), 'error');
        return;
      }
      const fileName = `mymusiccoach-backup-${new Date().toISOString().split('T')[0]}.json`;
      await downloadFile(dataToExport, fileName, 'application/json');
    } catch (error) {
      showToast(t('messages.exportError'), 'error');
      console.error(error);
    }
  };

  // Restauration d'une sauvegarde : vérification complète, puis confirmation avant de remplacer les données
  const handleImportData = (event) => {
    const file = event.target.files[0];
    // Permet de re-sélectionner le même fichier ensuite
    event.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      const backup = parseBackup(e.target.result);
      if (!backup.ok) {
        if (backup.key) console.error(`Sauvegarde refusée : donnée "${backup.key}" invalide`);
        showToast(t(BACKUP_ERROR_MESSAGES[backup.error]), 'error', 6000);
        return;
      }

      const { exportDate, exercises: exerciseCount, workouts: workoutCount, sessions } = backup.summary;
      const date = exportDate
        ? new Date(exportDate).toLocaleDateString(settings.language || 'en', { dateStyle: 'long' })
        : '?';
      if (!window.confirm(t('messages.backupConfirm', { date, exercises: exerciseCount, workouts: workoutCount, sessions }))) {
        return;
      }

      try {
        await importAppData(backup.values, backup.files);
        showToast(t('messages.dataImported'), 'success');
        setTimeout(() => window.location.reload(), 1500);
      } catch (error) {
        console.error(error);
        showToast(t('messages.importError'), 'error');
      }
    };
    reader.readAsText(file);
  };

  // Jour actuel, sous la forme des clés du planning ('lundi', 'mardi', ...)
  const getCurrentDay = () => getDayKey(new Date());

  // Fonction pour obtenir la date d'aujourd'hui au format ISO (heure locale, pas UTC)
  const getTodayDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };

  // Fonction pour obtenir les sessions du jour (tableau)
  const getTodayWorkouts = () => getScheduledWorkoutIds(schedule, new Date())
    .map(id => workouts.find(w => w.id === id))
    .filter(Boolean);

  // Vérifier si une session spécifique est complétée aujourd'hui
  const isWorkoutCompletedToday = (workoutId) => {
    const today = getTodayDate();
    return sessionHistory.some(s => s.date === today && s.workoutId === workoutId);
  };

  // Vérifier si TOUTES les sessions d'aujourd'hui ont été faites
  const isTodaySessionCompleted = () => {
    const todayWorkouts = getTodayWorkouts();
    if (todayWorkouts.length === 0) return false;
    return todayWorkouts.every(workout => isWorkoutCompletedToday(workout.id));
  };

  // Récupérer la session terminée pour un workout spécifique aujourd'hui
  const getCompletedSessionForWorkout = (workoutId) => {
    const today = getTodayDate();
    return sessionHistory.find(s => s.date === today && s.workoutId === workoutId);
  };

  const saveTempo = (exerciseId) => {
    const tempo = parseInt(currentTempo[exerciseId]);
    if (!tempo || tempo < 20 || tempo > 300) {
      showToast(t('messages.validTempo'), 'warning');
      return;
    }

    const today = new Date();
    // Utiliser la date locale (pas UTC)
    const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const updatedExercises = exercises.map(ex => {
      if (ex.id === exerciseId) {
        return {
          ...ex,
          tempoHistory: [...ex.tempoHistory, { date: dateStr, tempo }]
        };
      }
      return ex;
    });

    setExercises(updatedExercises);
    setCurrentTempo({...currentTempo, [exerciseId]: ''});
    
    const updatedExercise = updatedExercises.find(ex => ex.id === exerciseId);
    setSelectedExercise(updatedExercise);
  };

  // durationMinutes : durée saisie à la fin de la session ; à défaut, temps écoulé depuis le début
  // (ou durée prévue des exercices validés pour une session commencée avant la mesure du temps)
  const saveSession = (workout, durationMinutes = null) => {
    const now = new Date();
    // Utiliser la date locale (pas UTC) pour éviter les décalages de fuseau horaire
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    
    const workoutExercises = workout.exercises;
    let completed = 0;
    let skipped = 0;
    const exerciseProgress = {}; // Statut par exercice, nécessaire pour modifier la session plus tard

    workoutExercises.forEach(exId => {
      const status = workoutProgress[`${workout.id}-${exId}`];
      if (status === 'completed') completed++;
      if (status === 'skipped') skipped++;
      if (status) exerciseProgress[exId] = status;
    });

    // Morceaux du répertoire travaillés ou passés (comptés avec les exercices)
    const sessionPieceIds = (workout.pieces || []).filter(id => pieces.some(piece => piece.id === id));
    const pieceProgress = {};
    sessionPieceIds.forEach(pieceId => {
      const status = workoutProgress[`${workout.id}-piece-${pieceId}`];
      if (status === 'completed') completed++;
      if (status === 'skipped') skipped++;
      if (status) pieceProgress[pieceId] = status;
    });
    
    // Collecter les notes pour cette session
    const sessionNotes = {};
    workoutExercises.forEach(exId => {
      if (exerciseNotes[exId]) {
        sessionNotes[exId] = exerciseNotes[exId];
      }
    });

    const newSession = {
      id: sessionHistory.reduce((max, s) => Math.max(max, Number(s.id) || 0), 0) + 1,
      date: dateStr,
      time: timeStr,
      workoutId: workout.id,
      workoutName: workoutName(workout),
      completed,
      skipped,
      total: workoutExercises.length + sessionPieceIds.length,
      exerciseProgress,
      ...(sessionPieceIds.length > 0 && { pieceProgress }),
      durationMinutes: durationMinutes
        ?? (workout.startedAt
          ? elapsedMinutes(workout.startedAt)
          : plannedMinutes(Object.keys(exerciseProgress).filter(id => exerciseProgress[id] === 'completed').map(Number), exercises)),
      notes: sessionNotes // Notes/observations de l'élève
    };

    setSessionHistory([...sessionHistory, newSession]);
    // Morceaux travaillés : le prochain rappel part d'aujourd'hui
    if (Object.values(pieceProgress).includes('completed')) {
      setPieces(prev => prev.map(piece => (
        pieceProgress[piece.id] === 'completed' ? recordPiecePractice(piece, { date: dateStr }) : piece
      )));
    }
    setActiveWorkout(null);
    setActiveTab('home'); // les félicitations s'affichent sur l'accueil, même si la session a été lancée depuis la bibliothèque
    setWorkoutProgress({});
    setExerciseNotes({}); // Réinitialiser les notes

    // Notification de félicitations (uniquement sur mobile natif)
    sendImmediateNotification(
      `🎉 ${t('messages.sessionFinished')}`,
      t('messages.congratulations', { name: settings.userName, count: completed, total: newSession.total }),
      100
    );
  };

  // Fonction pour démarrer l'édition d'une session terminée
  // ===== PRATIQUE LIBRE (hors sessions du planning) =====
  // entry : entrée d'historique à modifier ; draft : valeurs pré-remplies d'une nouvelle entrée
  // (ex. { pieceId, name, category } quand on note le travail d'un morceau)
  const openFreePractice = (entry = null, draft = null) => {
    setEditingFreePractice(entry);
    setFreePracticeDraft(draft);
    setShowFreePractice(true);
  };

  const closeFreePractice = () => {
    setShowFreePractice(false);
    setEditingFreePractice(null);
    setFreePracticeDraft(null);
  };

  // Entrée d'historique sans session : compte pour la série, le calendrier et le temps de pratique
  const saveFreePractice = ({ name, date, durationMinutes, category, note }) => {
    const now = new Date();
    const pieceId = editingFreePractice?.pieceId ?? freePracticeDraft?.pieceId;
    const fields = {
      date,
      workoutName: name || t('freePractice.title'),
      durationMinutes,
      category: category || undefined,
      note: note || undefined,
      ...(pieceId && { pieceId }),
    };
    if (editingFreePractice) {
      const updated = { ...editingFreePractice, ...fields };
      setSessionHistory(prev => insertChronologically(prev.filter(s => s.id !== updated.id), updated));
    } else {
      const entry = {
        id: sessionHistory.reduce((max, s) => Math.max(max, Number(s.id) || 0), 0) + 1,
        time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        workoutId: null,
        free: true,
        completed: 0,
        skipped: 0,
        total: 0,
        notes: {},
        ...fields,
      };
      setSessionHistory(prev => insertChronologically(prev, entry));
    }
    // Travail d'un morceau : on note la date de la séance (la plus récente)
    if (pieceId) {
      updatePiece(pieceId, piece => (
        !piece.lastPracticedAt || date > piece.lastPracticedAt ? recordPiecePractice(piece, { date }) : piece
      ));
    }
    closeFreePractice();
  };

  const deleteFreePractice = (id) => {
    if (!window.confirm(t('freePractice.deleteConfirm'))) return;
    setSessionHistory(prev => prev.filter(s => s.id !== id));
    closeFreePractice();
  };

  // ===== RÉPERTOIRE DE MORCEAUX (utils/repertoire.js) =====
  // changes : champs à modifier, ou fonction (morceau) => morceau modifié
  const updatePiece = (id, changes) => {
    setPieces(prev => prev.map(piece => (
      piece.id === id ? (typeof changes === 'function' ? changes(piece) : { ...piece, ...changes }) : piece
    )));
  };

  // Création (editingPiece = {}) ou modification (editingPiece = morceau)
  const savePiece = async ({ status, reminder, audioFile, removeAudio, ...fields }) => {
    const today = getTodayDate();
    const attachment = uploadedFile ? await saveAttachment(uploadedFile) : null;
    const audio = audioFile ? await saveAttachment(audioFile) : null;
    if (editingPiece?.id) {
      if (attachment && editingPiece.attachment) await deleteAttachment(editingPiece.attachment.id);
      if ((audio || removeAudio) && editingPiece.audio) await deleteAttachment(editingPiece.audio.id);
      updatePiece(editingPiece.id, piece => ({
        ...changePieceStatus(piece, status),
        ...fields,
        reminder,
        // Le délai du premier rappel part du jour où il est activé
        reminderSince: reminder && !piece.reminder ? today : piece.reminderSince,
        ...(attachment && { attachment }),
        ...((audio || removeAudio) && { audio: audio ?? undefined }),
      }));
    } else {
      const piece = {
        id: maxIdOf(pieces) + 1,
        ...fields,
        status,
        reminder,
        reminderSince: reminder ? today : undefined,
        reviewStage: 0,
        tempoHistory: [],
        addedAt: today,
        ...(attachment && { attachment }),
        ...(audio && { audio }),
      };
      setPieces(prev => [...prev, piece]);
    }
    setEditingPiece(null);
    setUploadedFile(null);
  };

  const deletePiece = (id) => {
    if (!window.confirm(t('repertoire.deleteConfirm'))) return;
    const piece = pieces.find(p => p.id === id);
    if (piece?.attachment) deleteAttachment(piece.attachment.id);
    if (piece?.audio) deleteAttachment(piece.audio.id);
    setPieces(prev => prev.filter(p => p.id !== id));
    const withoutPiece = (list) => list.map(w => (w.pieces?.includes(id) ? { ...w, pieces: w.pieces.filter(p => p !== id) } : w));
    setWorkouts(withoutPiece);
    setArchivedWorkouts(withoutPiece);
    setSelectedPieceId(null);
  };

  // « Je l'ai travaillé » : saisie de la durée, comme une pratique libre liée au morceau
  const logPiecePractice = (piece) => {
    openFreePractice(null, { pieceId: piece.id, name: piece.title, category: 'Morceaux' });
  };

  // Révision d'un morceau maîtrisé : toujours au point, ou à retravailler
  const reviewPiece = (piece, stillMastered) => {
    updatePiece(piece.id, p => recordPiecePractice(p, { date: getTodayDate(), stillMastered }));
  };

  // Tempo atteint sur le morceau
  const savePieceTempo = (piece, tempo) => {
    updatePiece(piece.id, p => ({ ...p, tempoHistory: [...(p.tempoHistory || []), { date: getTodayDate(), tempo }] }));
  };

  const startEditSession = (session) => {
    if (session.free) {
      openFreePractice(session);
      return;
    }
    const workout = workouts.find(w => w.id === session.workoutId);
    if (!workout) {
      showToast(t('messages.sessionNoLongerExists'), 'error');
      return;
    }

    // Initialiser le progress avec les données existantes ou des valeurs par défaut
    const progress = {};
    if (session.exerciseProgress) {
      workout.exercises.forEach(exId => {
        if (session.exerciseProgress[exId]) {
          progress[exId] = session.exerciseProgress[exId];
        }
      });
    } else {
      // Anciennes sessions sans statut par exercice : on ne sait pas lesquels ont été sautés.
      // On reconstitue un statut cohérent avec les compteurs enregistrés
      // (les N premiers validés, les suivants sautés) pour ne pas fausser les stats.
      let remainingCompleted = session.completed ?? workout.exercises.length;
      workout.exercises.forEach(exId => {
        progress[exId] = remainingCompleted > 0 ? 'completed' : 'skipped';
        remainingCompleted--;
      });
    }

    (workout.pieces || []).forEach(pieceId => {
      const status = session.pieceProgress?.[pieceId];
      if (status) progress[`${PIECE_PROGRESS_PREFIX}${pieceId}`] = status;
    });

    setEditingSession(session);
    setEditingSessionProgress(progress);
    setEditingSessionDuration(session.durationMinutes ? String(session.durationMinutes) : '');
  };

  // Enregistrements de soi d'un exercice ou d'un morceau (utils/recordings.js)
  const updateRecordings = (kind, id, update) => {
    const apply = (item) => ({ ...item, recordings: update(item.recordings || []) });
    if (kind === 'piece') updatePiece(id, apply);
    else setExercises(prev => prev.map(ex => (ex.id === id ? apply(ex) : ex)));
  };

  // Noter après coup une session qui n'a pas été lancée (ex. travaillée en cours), à la date choisie
  const startLogSession = (workout, date) => {
    setEditingSession({ isNew: true, date, workoutId: workout.id, workoutName: workoutName(workout) });
    setEditingSessionProgress({});
    setEditingSessionDuration('');
  };

  // Fonction pour sauvegarder les modifications d'une session (ou la session notée après coup)
  const updateSession = () => {
    if (!editingSession) return;

    let completed = 0;
    let skipped = 0;

    Object.values(editingSessionProgress).forEach(status => {
      if (status === 'completed') completed++;
      if (status === 'skipped') skipped++;
    });

    // Clés "piece-<id>" : morceaux ; les autres : exercices
    const exerciseProgress = {};
    const pieceProgress = {};
    Object.entries(editingSessionProgress).forEach(([key, status]) => {
      if (key.startsWith(PIECE_PROGRESS_PREFIX)) pieceProgress[key.slice(PIECE_PROGRESS_PREFIX.length)] = status;
      else exerciseProgress[key] = status;
    });

    if (editingSession.isNew) {
      const workout = workouts.find(w => w.id === editingSession.workoutId);
      const completedExercises = Object.keys(exerciseProgress).filter(id => exerciseProgress[id] === 'completed').map(Number);
      const durationMinutes = parseMinutesInput(editingSessionDuration) ?? plannedMinutes(completedExercises, exercises);
      if (completed === 0 && !durationMinutes) {
        showToast(t('editSession.nothingDone'), 'warning');
        return;
      }
      const entry = {
        id: sessionHistory.reduce((max, s) => Math.max(max, Number(s.id) || 0), 0) + 1,
        date: editingSession.date,
        workoutId: editingSession.workoutId,
        workoutName: editingSession.workoutName,
        completed,
        skipped,
        total: (workout?.exercises.length ?? 0) + workoutPieces(workout, pieces).length,
        exerciseProgress,
        ...(Object.keys(pieceProgress).length > 0 && { pieceProgress }),
        durationMinutes,
        notes: {},
        logged: true, // notée après coup, sans heure
      };
      setSessionHistory(prev => insertChronologically(prev, entry));
      // Morceaux travaillés ce jour-là : on ne garde que la séance la plus récente
      setPieces(prev => prev.map(piece => (
        pieceProgress[piece.id] === 'completed' && (!piece.lastPracticedAt || entry.date > piece.lastPracticedAt)
          ? recordPiecePractice(piece, { date: entry.date })
          : piece
      )));
      setEditingSession(null);
      setEditingSessionProgress({});
      showToast(t('editSession.logged'), 'success');
      return;
    }

    const updatedSessions = sessionHistory.map(session => {
      if (session.id === editingSession.id) {
        return {
          ...session,
          completed,
          skipped,
          exerciseProgress,
          ...(Object.keys(pieceProgress).length > 0 && { pieceProgress }),
          // Durée modifiée ; si le champ est vide ou invalide, on garde l'ancienne
          durationMinutes: parseMinutesInput(editingSessionDuration) ?? session.durationMinutes
        };
      }
      return session;
    });

    setSessionHistory(updatedSessions);
    setEditingSession(null);
    setEditingSessionProgress({});
  };

  // Fonction pour démarrer une session avec notification
  const startWorkout = (workout) => {
    // L'heure de début sert à mesurer le temps de pratique
    setActiveWorkout({ ...workout, startedAt: Date.now() });

    // Notification de début de session (uniquement sur mobile natif)
    sendImmediateNotification(
      `🎵 ${t('messages.sessionStarted')}`,
      `${workoutName(workout)} - ${t('messages.exercisesToPractice', { count: workout.exercises.length })} ${t('messages.goodLuck')}`,
      101
    );
  };

  const deleteExercise = (exerciseId) => {
    const exerciseToDelete = exercises.find(ex => ex.id === exerciseId);
    if (exerciseToDelete) {
      setDeletedExercises([...deletedExercises, exerciseToDelete]);
      setExercises(exercises.filter(ex => ex.id !== exerciseId));
      setSelectedExercise(null);
    }
  };

  const restoreExercise = (exerciseId) => {
    const exerciseToRestore = deletedExercises.find(ex => ex.id === exerciseId);
    if (exerciseToRestore) {
      setExercises([...exercises, exerciseToRestore]);
      setDeletedExercises(deletedExercises.filter(ex => ex.id !== exerciseId));
    }
  };

  const permanentlyDeleteExercise = (exerciseId) => {
    if (window.confirm(t('messages.deleteExerciseConfirm'))) {
      const exercise = deletedExercises.find(ex => ex.id === exerciseId);
      if (exercise?.attachment) deleteAttachment(exercise.attachment.id);
      setDeletedExercises(deletedExercises.filter(ex => ex.id !== exerciseId));
    }
  };

  // Les ids des éléments en corbeille / archivés restent réservés : ils peuvent être restaurés
  // et le planning peut encore y faire référence.
  const getNextExerciseId = () => maxIdOf([...exercises, ...deletedExercises]) + 1;
  const getNextWorkoutId = () => maxIdOf([...workouts, ...archivedWorkouts]) + 1;

  // Archive la session. Elle reste dans le planning (sans y être affichée) pour retrouver sa place
  // si on la restaure.
  const deleteWorkout = (workoutId) => {
    const workoutToArchive = workouts.find(w => w.id === workoutId);
    if (workoutToArchive) {
      setArchivedWorkouts([...archivedWorkouts, workoutToArchive]);
      setWorkouts(workouts.filter(w => w.id !== workoutId));
      if (editingWorkout && editingWorkout.id === workoutId) {
        setEditingWorkout(null);
        setShowCreateWorkout(false);
      }
    }
  };

  // Retire une session de tout le planning (semaine type et jours modifiés)
  const removeWorkoutFromSchedule = (workoutId) => updateSchedule(prev => withoutWorkout(prev, workoutId));

  const restoreWorkout = (workoutId) => {
    const workoutToRestore = archivedWorkouts.find(w => w.id === workoutId);
    if (workoutToRestore) {
      setWorkouts([...workouts, workoutToRestore]);
      setArchivedWorkouts(archivedWorkouts.filter(w => w.id !== workoutId));
    }
  };

  const permanentlyDeleteWorkout = (workoutId) => {
    if (window.confirm(t('messages.deleteSessionConfirm'))) {
      setArchivedWorkouts(archivedWorkouts.filter(w => w.id !== workoutId));
      removeWorkoutFromSchedule(workoutId);
    }
  };

  // Fichier choisi dans le formulaire d'exercice : gardé en mémoire jusqu'à l'enregistrement
  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    // Sur Android, le sélecteur ne filtre pas les types (voir pickerAccept)
    if (!hasExtension(file.name, ATTACHMENT_EXTENSIONS)) {
      showToast(t('messages.unsupportedFile'), 'error');
      e.target.value = '';
      return;
    }
    // Un enregistrement audio peut être plus lourd qu'une partition
    const maxMb = isAudioFile(file.name) ? MAX_AUDIO_MB : MAX_ATTACHMENT_MB;
    if (file.size > maxMb * 1024 * 1024) {
      showToast(t('messages.fileTooLarge', { max: maxMb }), 'error');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      setUploadedFile({
        name: file.name,
        data: event.target.result
      });
    };
    reader.readAsDataURL(file);
  };

  // Enregistre le fichier choisi dans le formulaire (s'il y en a un) et renvoie sa référence
  const storeUploadedFile = (type) =>
    uploadedFile && type === 'file' ? saveAttachment(uploadedFile) : Promise.resolve(null);

  const createExercise = async (formData) => {
    const id = getNextExerciseId();
    const attachment = await storeUploadedFile(formData.type);
    const newExercise = {
      id,
      ...normalizeExerciseFields(formData),
      ...(attachment && { attachment }),
      tempoHistory: []
    };
    setExercises(prev => [...prev, newExercise]);
  };

  const updateExercise = async (exercise, formData) => {
    const attachment = await storeUploadedFile(formData.type);
    if (attachment && exercise.attachment) {
      await deleteAttachment(exercise.attachment.id);
    }
    const updated = {
      ...exercise,
      ...normalizeExerciseFields(formData),
      ...(attachment && { attachment }),
      isExample: false,
    };
    setExercises(prev => prev.map(ex => (ex.id === exercise.id ? updated : ex)));
  };

  const createOrUpdateWorkout = (workoutData) => {
    if (editingWorkout) {
      setWorkouts(workouts.map(w => w.id === editingWorkout.id ? { ...w, ...workoutData, isExample: false } : w));
      setEditingWorkout(null);
      setShowCreateWorkout(false);
    } else {
      const newWorkout = {
        id: getNextWorkoutId(),
        ...workoutData
      };
      setWorkouts([...workouts, newWorkout]);
      setShowCreateWorkout(false);
    }
  };

  // ===== PARTAGE DE SESSIONS (utils/sessionShare.js) =====
  // Session au format partagé. withFiles : les fichiers joints voyagent avec (fichier JSON) ;
  // sans eux pour un QR code. Les enregistrements de soi restent sur l'appareil.
  const buildSharedSession = async (workout, { withFiles = true } = {}) => {
    const sharedExercises = (await Promise.all(workout.exercises.map(async exId => {
      const exercise = exercises.find(ex => ex.id === exId);
      if (!exercise) return null;
      // Retirer l'ID (conflits à l'import) et les références locales (pièce jointe, prises)
      // eslint-disable-next-line no-unused-vars
      const { id, attachment, recordings, ...exerciseData } = exercise;
      // Le fichier joint voyage avec la session (format fileData, lisible par toutes les versions)
      const file = withFiles && attachment ? await loadAttachment(attachment.id) : null;
      // Le contenu d'exemple est partagé dans la langue affichée
      return {
        ...exerciseData,
        ...(file && { fileData: file }),
        name: exerciseName(exercise),
        description: exerciseDescription(exercise),
        isExample: false
      };
    }))).filter(Boolean);
    const sharedPieces = workoutPieces(workout, pieces).map(piece => ({
      title: piece.title,
      ...(piece.artist && { artist: piece.artist }),
    }));

    return {
      version: "1.0",
      appName: SHARE_APP_NAME,
      exportDate: new Date().toISOString(),
      workout: {
        name: workoutName(workout),
        duration: workout.duration,
        category: workout.category,
        ...(workout.shortTermGoal && { shortTermGoal: workout.shortTermGoal }),
        ...(workout.mediumTermGoal && { mediumTermGoal: workout.mediumTermGoal }),
        exerciseCount: sharedExercises.length
      },
      exercises: sharedExercises,
      ...(sharedPieces.length > 0 && { pieces: sharedPieces }),
    };
  };

  const exportWorkout = async (workout) => {
    try {
      if (!workout || !workout.exercises) {
        showToast(t('messages.invalidSession'), 'error');
        return;
      }
      const jsonContent = JSON.stringify(await buildSharedSession(workout), null, 2);
      const fileName = `mymusiccoach-session-${new Date().toISOString().split('T')[0]}.json`;
      await downloadFile(jsonContent, fileName, 'application/json');
    } catch (error) {
      showToast(t('messages.workoutExportError', { error: error.message }), 'error');
      console.error('Export workout error:', error);
    }
  };

  // Ajoute une session reçue (fichier ou QR code) avec ses exercices ; ses morceaux rejoignent le
  // répertoire, sauf ceux qui y sont déjà (même titre et même artiste)
  const importSharedSession = async (importData) => {
    if (!isSharedSession(importData)) {
      showToast(t('messages.invalidFileFormat'), 'error');
      return false;
    }
    if (importData.appName !== SHARE_APP_NAME && !window.confirm(t('messages.notFromApp'))) return false;

    // Exercices avec de nouveaux ids
    const firstNewExerciseId = getNextExerciseId();
    const newExercises = importData.exercises.map((exerciseData, index) => {
      // Une éventuelle référence de pièce jointe ou de prise désigne un fichier de l'autre appareil
      // eslint-disable-next-line no-unused-vars
      const { attachment, recordings, ...data } = exerciseData;
      return { ...data, id: firstNewExerciseId + index, tempoHistory: data.tempoHistory || [] };
    });
    // Les fichiers joints arrivent dans l'exercice (fileData) : on les range à part
    const { exercises: storedExercises } = await moveInlineFiles(newExercises);
    setExercises(prev => [...prev, ...storedExercises]);

    // Morceaux : retrouvés dans le répertoire, ou ajoutés « à apprendre »
    const sameText = (a, b) => normalizeSearch((a || '').trim()) === normalizeSearch((b || '').trim());
    const today = getTodayDate();
    const addedPieces = [];
    const pieceIds = (importData.pieces || []).filter(p => p?.title).map(shared => {
      const existing = [...pieces, ...addedPieces].find(p => sameText(p.title, shared.title) && sameText(p.artist, shared.artist));
      if (existing) return existing.id;
      const piece = {
        id: maxIdOf([...pieces, ...addedPieces]) + 1,
        title: shared.title,
        ...(shared.artist && { artist: shared.artist }),
        status: 'toLearn',
        reminder: false,
        reviewStage: 0,
        tempoHistory: [],
        addedAt: today,
      };
      addedPieces.push(piece);
      return piece.id;
    });
    if (addedPieces.length) setPieces(prev => [...prev, ...addedPieces]);

    const { workout } = importData;
    setWorkouts(prev => [...prev, {
      id: getNextWorkoutId(),
      name: workout.name,
      duration: workout.duration,
      category: workout.category,
      exercises: storedExercises.map(ex => ex.id),
      ...(pieceIds.length > 0 && { pieces: pieceIds }),
      ...(workout.shortTermGoal && { shortTermGoal: workout.shortTermGoal }),
      ...(workout.mediumTermGoal && { mediumTermGoal: workout.mediumTermGoal }),
    }]);
    showToast(t('import.added', { name: workout.name }), 'success');
    return true;
  };

  const handleImportFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.name.endsWith('.json')) {
      showToast(t('messages.fileMustBeJson'), 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        if (await importSharedSession(JSON.parse(event.target.result))) setShowImportModal(false);
      } catch (error) {
        console.error('Erreur import:', error);
        showToast(t('messages.importError'), 'error');
      }
    };
    reader.readAsText(file);
  };

  // Session lue dans un QR code (fenêtre de scan)
  const importSessionFromQr = async (shared) => {
    if (await importSharedSession(shared)) {
      setShowQrScanner(false);
      setShowImportModal(false);
    }
  };

  // Chronomètre d'exercice
  const { timerActive, timerPaused, timerSeconds, timerFinished, setTimerFinished, startTimer, pauseTimer, resumeTimer, stopTimer } = useTimer();

  // Rapport de progression (HTML à imprimer en PDF)
  const generateProgressReport = async (weeks) => {
    setShowExportModal(false);
    const { buildProgressReport } = await import('./utils/progressReport');
    const { html, fileName } = buildProgressReport({
      weeks, sessionHistory, exercises, settings, t, exerciseName, formatDisplayDate
    });
    await downloadFile(html, fileName, 'text/html');
  };

  // Écran de chargement pendant l'initialisation
  if (!isAppReady || isDataLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 to-blue-50 dark:from-gray-900 dark:to-gray-950 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-purple-200 dark:border-purple-700 border-t-purple-600 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-400 font-medium">{t('messages.loading')}</p>
        </div>
      </div>
    );
  }

  // Valeurs partagées avec les pages et fenêtres (voir context/AppContext.js)
  const appContext = {
    activeTab, activeWorkout, archivedWorkouts, calendarMonth, calendarYear, createExercise,
    createOrUpdateWorkout, currentTempo, deleteExercise, deleteWorkout, deletedExercises,
    earnedBadges, editingExercise, editingSession, editingSessionProgress, editingWorkout,
    exerciseDescription, exerciseName, exerciseNotes, exercises, exportModalData, exportWorkout,
    formatDisplayDate, formatSets, generateProgressReport, getBadgeDescription, getBadgeName,
    getCompletedSessionForWorkout, getCurrentDay, getNextWorkoutId,
    getTodayWorkouts, handleExportData, handleFileUpload, handleImportData, handleImportFile,
    isDarkMode, isNativePlatform, isTodaySessionCompleted, isWorkoutCompletedToday, libraryFilter,
    librarySubTab, metronomeTempo, nativeAppInfo, newExerciseType, nextBadge, notificationPermission,
    onboardingStep, pauseTimer, permanentlyDeleteExercise, permanentlyDeleteWorkout, renderBold,
    requestNotificationPermission, restoreExercise, restoreWorkout, resumeTimer, saveSession,
    saveTempo, saveToDownloads, selectedExercise, sendTestNotification, sessionHistory, setActiveTab,
    setActiveWorkout, setCalendarMonth, setCalendarYear, setCurrentTempo, setEditingExercise,
    setEditingSession, setEditingSessionProgress, setEditingWorkout, setExerciseNotes, setExercises,
    setExportModalData, setLibraryFilter, setLibrarySubTab, setMetronomeTempo, setNewExerciseType,
    setOnboardingStep, setSelectedExercise, setSettings, setShowAllBadges, setShowAllHistory,
    setShowCreateExercise, setShowCreateWorkout, setShowExerciseMenu,
    setShowExportModal, setShowImportModal, setShowMetronome, setShowPrivacyPolicy, setShowSchedule,
    setTimerFinished, setToasts, setUploadedFile,
    setWorkoutProgress, setWorkouts, settings, shareFile, showAllHistory,
    showExerciseMenu, showToast, startEditSession, startLogSession, updateRecordings,
    buildSharedSession, importSessionFromQr, qrWorkout, setQrWorkout, showQrScanner, setShowQrScanner, startTimer, startWorkout, stats,
    stopTimer, t, timerActive, timerFinished, timerPaused, timerSeconds, toasts, translateCategory,
    translateDifficulty, updateExercise, updateSession, uploadedFile, workoutName,
    workoutProgress, workouts,
    // Temps de pratique
    editingSessionDuration, setEditingSessionDuration, formatMinutes,
    // Pratique libre
    openFreePractice, closeFreePractice, saveFreePractice, deleteFreePractice, editingFreePractice,
    // Accordeur
    setShowTuner,
    // Répertoire de morceaux
    pieces, editingPiece, setEditingPiece, selectedPieceId, setSelectedPieceId, savePiece, deletePiece,
    updatePiece, logPiecePractice, reviewPiece, savePieceTempo, freePracticeDraft,
    // Lecteur de tablatures
    openTabPlayer: (file = null) => setTabPlayer({ file }),
    // Planning : semaine type et jours modifiés (utils/schedule.js), jour ouvert depuis le calendrier
    schedule, updateSchedule, planDay, setPlanDay,
    // Visionneuse PDF
    openPdfViewer: setPdfFile
  };

  return (
    <AppContext.Provider value={appContext}>
      <div className="min-h-screen bg-gradient-to-br from-purple-50 to-blue-50 dark:from-gray-900 dark:to-gray-950" style={{paddingTop: 'env(safe-area-inset-top, 12px)', paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 5rem)'}}>
        <Suspense fallback={null}>
        {activeTab === 'home' && !activeWorkout && <HomePage />}
        {showSchedule && <ScheduleModal />}
        {planDay && <DayPlanModal />}
        {activeWorkout && <ActiveWorkoutPage />}
        {activeTab === 'library' && !activeWorkout && <LibraryPage />}
        {activeTab === 'stats' && <StatsPage />}
        {activeTab === 'settings' && <SettingsPage />}
        {showCreateExercise && <ExerciseFormModal />}
        {showCreateWorkout && <WorkoutFormModal />}
        {selectedExercise && <ExerciseDetailModal />}
        {selectedPieceId && <PieceDetailModal />}
        {editingPiece && <PieceFormModal />}

        {/* Modal Métronome */}
        {showMetronome && (
          <div
            className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-6"
            onClick={() => setShowMetronome(false)}
          >
            <div className="w-full max-w-xs sm:max-w-sm landscape:max-w-sm" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
              <Metronome onClose={() => setShowMetronome(false)} t={t} soundType={settings.metronomeSound} theme={settings.theme} />
            </div>
          </div>
        )}

        {showAllBadges && <BadgesModal />}
        {showExportModal && <ReportPeriodModal />}
        {showPrivacyPolicy && <PrivacyPolicyModal />}
        {showFreePractice && <FreePracticeModal />}
        {showTuner && <TunerModal />}
        {tabPlayer && <TabPlayer file={tabPlayer.file} onClose={() => setTabPlayer(null)} />}
        {pdfFile && <PdfViewer file={pdfFile} onClose={() => setPdfFile(null)} />}
        {showImportModal && <ImportSessionModal />}
        {showQrScanner && <ScanQrModal />}
        {qrWorkout && <ShareQrModal />}
        {editingSession && !selectedExercise && !selectedPieceId && <EditSessionModal />}
        {exportModalData && <ExportChoiceModal />}
        {toasts.length > 0 && <Toasts />}
        </Suspense>
        {!selectedExercise && <BottomNav />}
        {!settings.onboardingDone && !isDataLoading && <Onboarding />}
      </div>
    </AppContext.Provider>
  );
};

export default MyMusicCoach;

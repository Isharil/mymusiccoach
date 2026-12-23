// @vitest-environment jsdom
// Tests de parcours : l'application complète est rendue dans un faux navigateur
// avec une base IndexedDB en mémoire. Ils servent de filet de sécurité pour les refontes.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, within, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clear, get, keys, set } from 'idb-keyval';
import App from '../App';
import { preloadLazyComponents } from '../utils/lazyWithPreload';
import { handleBackButton } from '../hooks/useBackHandler';
import { encodeSessionQr } from '../utils/sessionShare';

// Lecture des QR codes : jsQR « voit » le texte placé dans qrCamera.text
const qrCamera = vi.hoisted(() => ({ text: null }));
vi.mock('jsqr', () => ({ default: () => (qrCamera.text ? { data: qrCamera.text } : null) }));

// Lecteur de tablatures : alphaTab ne peut pas dessiner ni jouer de son dans jsdom ; une version
// factice enregistre ce que le lecteur lui demande (le vrai rendu se vérifie sur l'appareil)
vi.mock('@coderline/alphatab', () => {
  const emitter = () => {
    const handlers = [];
    return { on: (handler) => handlers.push(handler), off() {}, emit: (...args) => handlers.forEach(h => h(...args)) };
  };
  class AlphaTabApi {
    constructor(element, settings) {
      this.initialSettings = settings;
      this.settings = { display: { staveProfile: settings.display.staveProfile } };
      this.calls = [];
      this.score = null;
      for (const name of ['scoreLoaded', 'renderFinished', 'playerReady', 'playerStateChanged',
        'playerPositionChanged', 'playbackRangeHighlightChanged', 'error']) {
        this[name] = emitter();
      }
      globalThis.__fakeAlphaTab = this;
    }
    load(bytes, tracks) {
      this.loaded = { bytes, tracks };
      const score = { title: 'Test song', artist: 'Tester', tracks: [{ name: 'Guitar' }, { name: 'Bass' }] };
      this.score = score;
      setTimeout(() => {
        this.scoreLoaded.emit(score);
        this.renderFinished.emit({});
        this.playerReady.emit();
        this.playerPositionChanged.emit({ currentTime: 0, endTime: 125000 });
      });
      return true;
    }
    playPause() { this.calls.push('playPause'); this.playerStateChanged.emit({ state: 1 }); }
    stop() { this.calls.push('stop'); }
    updateSettings() { this.calls.push('updateSettings'); }
    render() { this.calls.push('render'); }
    renderTracks(tracks) { this.renderedTracks = tracks; }
    clearPlaybackRangeHighlight() { this.calls.push('clearPlaybackRangeHighlight'); }
    destroy() { this.destroyed = true; }
  }
  return { AlphaTabApi, synth: { PlayerState: { Paused: 0, Playing: 1 } } };
});

// Visionneuse PDF : pdf.js ne peut pas dessiner dans jsdom ; la version factice décrit un PDF de
// 3 pages (ou refuse un fichier qui ne commence pas par « %PDF ») et note les pages dessinées
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => {
  const page = (number) => ({
    getViewport: ({ scale }) => ({ width: 600 * scale, height: 800 * scale }),
    render: ({ viewport }) => {
      globalThis.__fakePdf.rendered.push({ number, width: viewport.width });
      return { promise: Promise.resolve(), cancel() {} };
    },
  });
  return {
    GlobalWorkerOptions: {},
    getDocument: (params) => {
      const state = { params, rendered: [], destroyed: false };
      globalThis.__fakePdf = state;
      const isPdf = new TextDecoder().decode(params.data.slice(0, 4)) === '%PDF';
      return {
        promise: isPdf ? Promise.resolve({ numPages: 3, getPage: async (number) => page(number) }) : Promise.reject(new Error('Invalid PDF structure')),
        destroy() { state.destroyed = true; },
      };
    },
  };
});

// Lundi 12 octobre 2026 : avec le planning par défaut, la session du jour est "Beginner routine"
const MONDAY = new Date(2026, 9, 12, 10, 0);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MONDAY);
  await clear();
  localStorage.clear();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// Lance l'app et passe le tutoriel
const startApp = async () => {
  // Écrans chargés à la demande : préchargés pour s'afficher dès le clic, comme dans l'app après quelques secondes
  await preloadLazyComponents();
  const user = userEvent.setup();
  const view = render(<App />);
  await user.click(await screen.findByRole('button', { name: 'Skip' }));
  return { user, ...view };
};

const nav = (name) => screen.getByRole('button', { name });

// Attend qu'une valeur soit écrite dans IndexedDB
const stored = async (key, predicate) => {
  let value;
  await waitFor(async () => {
    value = await get(key);
    expect(predicate(value)).toBe(true);
  });
  return value;
};

describe('MyMusicCoach', () => {
  it('affiche le tutoriel puis navigue entre les onglets', async () => {
    const { user } = await startApp();

    expect(screen.getByText(/Hello, Musician/)).toBeTruthy();
    expect(screen.getByText('Beginner routine')).toBeTruthy();

    await user.click(nav('Library'));
    expect(screen.getByRole('heading', { name: 'Library' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^My exercises/ }));
    expect(await screen.findByText('Technical warm-up')).toBeTruthy();

    await user.click(nav('Stats'));
    expect(screen.getByRole('heading', { name: 'Statistics' })).toBeTruthy();

    await user.click(nav('Settings'));
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
  });

  it('déroule une session complète et enregistre le statut de chaque exercice', async () => {
    const { user } = await startApp();

    await user.click(screen.getByRole('button', { name: 'Start session' }));
    expect(screen.getByRole('heading', { name: 'Beginner routine' })).toBeTruthy();

    // Exercice 1 sauté, exercice 2 validé
    await user.click(screen.getAllByRole('button', { name: 'View details' })[0]);
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '← Back' }));

    await user.click(screen.getAllByRole('button', { name: 'View details' })[1]);
    await user.click(screen.getByRole('button', { name: 'Validate exercise' }));

    await user.click(screen.getByRole('button', { name: 'Finish session' }));
    expect(await screen.findByText('Session completed!')).toBeTruthy();

    const history = await stored('mmc_sessionHistory', (h) => h?.length === 1);
    expect(history[0]).toMatchObject({
      date: '2026-10-12',
      workoutId: 1,
      completed: 1,
      skipped: 1,
      exerciseProgress: { 1: 'skipped', 2: 'completed' },
    });

    // La session terminée peut être modifiée depuis l'accueil
    await user.click(screen.getByRole('button', { name: /Session completed - Edit/ }));
    expect(screen.getByRole('heading', { name: 'Edit session' })).toBeTruthy();

    // Et apparaît dans l'historique des stats
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(nav('Stats'));
    expect(screen.getByText('Beginner routine')).toBeTruthy();
  });

  it('enregistre le temps de pratique et le compare à l\'objectif de la semaine', async () => {
    const { user } = await startApp();

    await user.click(screen.getByRole('button', { name: 'Start session' }));
    for (const index of [0, 1]) {
      await user.click(screen.getAllByRole('button', { name: 'View details' })[index]);
      await user.click(screen.getByRole('button', { name: 'Validate exercise' }));
    }

    // Durée mesurée (la date est figée dans les tests : 1 min), corrigée à la main
    const duration = screen.getByLabelText('Practice time');
    expect(duration.value).toBe('1');
    await user.clear(duration);
    await user.type(duration, '25');
    await user.click(screen.getByRole('button', { name: 'Finish session' }));

    const history = await stored('mmc_sessionHistory', (h) => h?.length === 1);
    expect(history[0].durationMinutes).toBe(25);

    // Objectif hebdomadaire
    await user.click(nav('Settings'));
    await user.type(screen.getByLabelText(/Weekly practice goal/), '60');
    await user.click(nav('Home'));
    expect(screen.getByText('/ 1 h', { exact: false })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Weekly goal' }).getAttribute('aria-valuenow')).toBe('25');

    // Stats : durée dans l'historique et répartition par catégorie (exercices de 5 et 8 min)
    await user.click(nav('Stats'));
    expect(screen.getByText('⏱ 25 min')).toBeTruthy();
    expect(screen.getByText('Breakdown over 28 days')).toBeTruthy();
    expect(screen.getAllByText('Technique').length).toBeGreaterThan(0);
  });

  it('crée un exercice puis une session, et la programme dans le planning', async () => {
    const { user, container } = await startApp();
    const field = (name) => container.querySelector(`[name="${name}"]`);

    // Nouvel exercice
    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My exercises/ }));
    await user.click(screen.getByRole('button', { name: 'Create an exercise' }));
    // Étape 1 : le nom est obligatoire
    expect(screen.getByText('Step 1 of 3')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    expect(screen.getByText('Give the exercise a name.')).toBeTruthy();
    await user.type(field('name'), 'Major scales');
    await user.click(screen.getByRole('button', { name: 'Scales' }));
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    // Étape 2 : durée en pastilles, séries en option
    await user.click(screen.getByRole('button', { name: '15 min' }));
    await user.click(screen.getByRole('button', { name: '10 min' }));
    expect(screen.queryByLabelText('Sets')).toBeNull();
    await user.click(screen.getByLabelText(/Repeat in sets/));
    await user.click(screen.getByRole('button', { name: 'More: Sets' }));
    await user.click(screen.getByRole('button', { name: 'More: Sets' }));
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    // Étape 3 : facultative
    await user.type(field('description'), 'Two octaves');
    await user.click(screen.getByRole('button', { name: /Create exercise/ }));

    expect(await screen.findByText('Major scales')).toBeTruthy();
    expect(screen.getByText('5 sets')).toBeTruthy();
    const exercises = await stored('mmc_exercises', (list) => list?.length === 3);
    expect(exercises[2]).toMatchObject({
      id: 3, name: 'Major scales', duration: '10 min', sets: '5 séries', category: 'Gammes', baseTempo: 0, description: 'Two octaves',
    });

    // Nouvelle session contenant cet exercice
    await user.click(screen.getByRole('button', { name: 'Back to the library' }));
    await user.click(screen.getByRole('button', { name: /^My sessions/ }));
    await user.click(screen.getByRole('button', { name: 'Create a session' }));
    await user.type(field('name'), 'My routine');
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    // Rien de coché : on ne passe pas
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    expect(screen.getByText('Pick at least one exercise or piece.')).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: /Major scales/ }));
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    expect(screen.getByText('Estimated time: 10 min')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Create session/ }));
    expect(await screen.findByText('My routine')).toBeTruthy();
    const created = await stored('mmc_workouts', (list) => list?.length === 3);
    expect(created[2]).toMatchObject({ name: 'My routine', exercises: [3], duration: '10 min', category: 'Gammes' });

    // Programmation tous les lundis (semaine type)
    await user.click(nav('Home'));
    await user.click(screen.getByRole('button', { name: 'Weekly plan' }));
    expect(screen.getByRole('heading', { name: 'Weekly plan' })).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Add a session : Monday'), '3');
    await user.click(screen.getByRole('button', { name: /Save schedule/ }));

    expect(await screen.findByText('My routine')).toBeTruthy();
    await stored('mmc_weeklySchedule', (s) => s?.week?.lundi?.join(',') === '1,3');
  });

  it('suit la progression vers le tempo cible et suggère le tempo suivant', async () => {
    await set('mmc_exercises', [{
      id: 1, name: 'Arpeggios', duration: '5 min', sets: '3 séries', type: 'none', difficulty: 'Débutant',
      category: 'Technique', description: '', baseTempo: 60, targetTempo: 100,
      tempoHistory: [{ date: '2026-10-08', tempo: 80 }, { date: '2026-10-10', tempo: 80 }],
    }]);
    const { user, container } = await startApp();

    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My exercises/ }));
    expect(screen.getByText(/60 → 100 BPM/)).toBeTruthy();
    await user.click(screen.getByText('Arpeggios'));

    expect(screen.getByText('80 / 100 BPM')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Target tempo' }).getAttribute('aria-valuenow')).toBe('50');
    expect(screen.getByText(/Today, try 85 BPM/)).toBeTruthy();

    // Modification du tempo cible
    await user.click(screen.getByRole('button', { name: 'More options' }));
    await user.click(screen.getByRole('button', { name: /Edit exercise/ }));
    const target = container.querySelector('[name="targetTempo"]');
    expect(target.value).toBe('100');
    await user.clear(target);
    await user.type(target, '82');
    await user.click(screen.getByRole('button', { name: /Save changes/ }));
    await stored('mmc_exercises', (list) => list?.[0]?.targetTempo === 82);
  });

  it('démarre une session hors planning depuis la bibliothèque', async () => {
    const { user } = await startApp();

    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My sessions/ }));
    await user.click(screen.getByRole('button', { name: 'Start session Blues improvisation' }));

    expect(screen.getByRole('heading', { name: 'Blues improvisation' })).toBeTruthy();
    const active = await stored('mmc_activeWorkout', (w) => w?.id === 2);
    expect(active.startedAt).toBe(MONDAY.getTime());

    // Le bouton retour ramène à la liste des sessions, pas à l'accueil
    await user.click(screen.getByRole('button', { name: /Back/ }));
    expect(screen.getByRole('button', { name: 'Start session Blues improvisation' })).toBeTruthy();

    // Le retour d'Android quitte la session de la même façon, au lieu de quitter l'app
    await user.click(screen.getByRole('button', { name: 'Start session Blues improvisation' }));
    expect(screen.getByRole('heading', { name: 'Blues improvisation' })).toBeTruthy();
    await act(() => handleBackButton());
    expect(screen.queryByRole('heading', { name: 'Blues improvisation' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Start session Blues improvisation' })).toBeTruthy();
  });

  it('note, modifie et supprime une pratique libre', async () => {
    await set('mmc_sessionHistory', [
      { id: 1, date: '2026-10-11', time: '09:00', workoutId: 1, workoutName: 'Beginner routine', completed: 2, skipped: 0, total: 2, durationMinutes: 20 },
    ]);
    const { user } = await startApp();

    await user.click(screen.getByRole('button', { name: /^Log what I played/ }));
    const dialog = screen.getByRole('dialog', { name: 'Free practice' });
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Jam with friends');
    const date = within(dialog).getByLabelText('Date');
    await user.clear(date);
    await user.type(date, '2026-10-10');
    const duration = within(dialog).getByLabelText('Practice time');
    await user.clear(duration);
    await user.type(duration, '45');
    await user.selectOptions(within(dialog).getByLabelText('Category'), 'Morceaux');
    await user.type(within(dialog).getByLabelText('Note (optional)'), 'Blues in A');
    await user.click(within(dialog).getByRole('button', { name: /Save/ }));

    // Rangée avant la session du 11 octobre
    const history = await stored('mmc_sessionHistory', (h) => h?.length === 2);
    expect(history[0]).toMatchObject({
      date: '2026-10-10', workoutName: 'Jam with friends', free: true, durationMinutes: 45,
      category: 'Morceaux', note: 'Blues in A', workoutId: null,
    });

    // Historique des stats : affichage puis modification
    await user.click(nav('Stats'));
    await user.click(screen.getByRole('button', { name: /Show more/ }));
    expect(screen.getByText('Blues in A')).toBeTruthy();
    expect(screen.getByText(/Free practice · Pieces/)).toBeTruthy();
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[1]);
    const editDialog = screen.getByRole('dialog', { name: 'Edit free practice' });
    const editDuration = within(editDialog).getByLabelText('Practice time');
    await user.clear(editDuration);
    await user.type(editDuration, '30');
    await user.click(within(editDialog).getByRole('button', { name: /Save/ }));
    await stored('mmc_sessionHistory', (h) => h?.[0]?.durationMinutes === 30);

    // Suppression
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[1]);
    await user.click(screen.getByRole('button', { name: 'Delete this entry' }));
    const remaining = await stored('mmc_sessionHistory', (h) => h?.length === 1);
    expect(remaining[0].id).toBe(1);
  });

  it('affiche la progression du tempo le plus récent, et les autres sur demande', async () => {
    const exercise = (id, name, date) => ({
      id, name, duration: '5 min', sets: '3 séries', type: 'none', difficulty: 'Débutant',
      category: 'Technique', description: '', baseTempo: 60, tempoHistory: [{ date, tempo: 70 }],
    });
    await set('mmc_exercises', [
      exercise(1, 'Old scales', '2026-09-01'),
      exercise(2, 'Recent arpeggios', '2026-10-11'),
      exercise(3, 'Chords', '2026-10-05'),
    ]);
    const { user } = await startApp();

    await user.click(nav('Stats'));
    expect(screen.getByText('Recent arpeggios')).toBeTruthy();
    expect(screen.queryByText('Chords')).toBeNull();
    expect(screen.queryByText('Old scales')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Show more (2 others)' }));
    const names = ['Recent arpeggios', 'Chords', 'Old scales'];
    names.forEach(name => expect(screen.getByText(name)).toBeTruthy());
    // Du plus récemment travaillé au plus ancien
    const positions = names.map(name => screen.getByText(name).compareDocumentPosition(screen.getByText('Old scales')));
    expect(positions[0] & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.queryByText('Chords')).toBeNull();
  });

  describe('accordeur', () => {
    // Micro simulé : joue en continu une note de fréquence connue
    const installFakeMicrophone = ({ frequency = 440, error = null } = {}) => {
      const sampleRate = 48000;
      class FakeAudioContext {
        sampleRate = sampleRate;
        destination = {};
        createAnalyser() {
          return {
            fftSize: 2048,
            getFloatTimeDomainData(buffer) {
              for (let i = 0; i < buffer.length; i++) buffer[i] = 0.5 * Math.sin(2 * Math.PI * frequency * i / sampleRate);
            },
          };
        }
        createMediaStreamSource() { return { connect() {} }; }
        createBiquadFilter() { return { type: '', frequency: { value: 0 }, connect() {} }; }
        createOscillator() { return { frequency: { value: 0 }, connect: (node) => node, start() {}, stop() {} }; }
        createGain() { return { gain: { value: 0 }, connect() {} }; }
        close() { return Promise.resolve(); }
      }
      const track = { stop: vi.fn() };
      const getUserMedia = error
        ? vi.fn().mockRejectedValue(Object.assign(new Error('refusé'), { name: error }))
        : vi.fn().mockResolvedValue({ getTracks: () => [track] });
      window.AudioContext = FakeAudioContext;
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
      return { track, getUserMedia };
    };

    afterEach(() => {
      delete window.AudioContext;
      delete navigator.mediaDevices;
    });

    it('reconnaît la note jouée, gère la transposition et libère le micro', async () => {
      const { track, getUserMedia } = installFakeMicrophone({ frequency: 440 });
      const { user } = await startApp();

      await user.click(screen.getByRole('button', { name: /Tuner/ }));
      await user.click(screen.getByRole('button', { name: /Turn on microphone/ }));

      expect(await screen.findByText('In tune!')).toBeTruthy();
      expect(screen.getByText('A')).toBeTruthy();
      expect(screen.getByText('440.0 Hz')).toBeTruthy();
      // Son brut : sans traitements qui faussent la hauteur
      expect(getUserMedia.mock.calls[0][0].audio).toMatchObject({ echoCancellation: false, noiseSuppression: false });

      // Trompette en Si♭ : le La réel s'écrit Si
      await user.selectOptions(screen.getByLabelText('Instrument'), 'Bb');
      expect(await screen.findByText('B')).toBeTruthy();
      expect(screen.getByText('Concert pitch: A4 · 440.0 Hz')).toBeTruthy();

      // Diapason à 442 Hz : le même son devient trop bas
      await user.click(screen.getByRole('button', { name: 'Raise the reference A' }));
      await user.click(screen.getByRole('button', { name: 'Raise the reference A' }));
      expect(await screen.findByText('Too low (-8 cents)')).toBeTruthy();
      await stored('mmc_settings', (s) => s?.tuner?.a4 === 442 && s.tuner.transposition === 'Bb');

      // La fermeture libère le micro
      await user.click(within(screen.getByRole('dialog', { name: 'Tuner' })).getByRole('button', { name: 'Close' }));
      expect(track.stop).toHaveBeenCalled();
      expect(screen.queryByRole('dialog', { name: 'Tuner' })).toBeNull();
    });

    it('écrit les altérations en dièses ou en bémols', async () => {
      installFakeMicrophone({ frequency: 466.16 }); // La♯4 / Si♭4
      const { user } = await startApp();

      await user.click(screen.getByRole('button', { name: /Tuner/ }));
      await user.click(screen.getByRole('button', { name: /Turn on microphone/ }));
      expect(await screen.findByText('A♯')).toBeTruthy();

      await user.selectOptions(screen.getByLabelText('Accidentals'), 'flats');
      expect(await screen.findByText('B♭')).toBeTruthy();
      await stored('mmc_settings', (s) => s?.tuner?.accidentals === 'flats');

      // En français : Si♭, octave 3 (La3 = 440 Hz)
      await user.click(within(screen.getByRole('dialog', { name: 'Tuner' })).getByRole('button', { name: 'Close' }));
      await user.click(nav('Settings'));
      await user.selectOptions(screen.getByLabelText('Language'), 'fr');
      await user.click(nav('Accueil'));
      await user.click(screen.getByRole('button', { name: /Accordeur/ }));
      await user.click(screen.getByRole('button', { name: /Activer le micro/ }));
      expect(await screen.findByText('Si♭')).toBeTruthy();
      expect(screen.getByText('3')).toBeTruthy();
    });

    it("explique quoi faire si l'accès au micro est refusé", async () => {
      installFakeMicrophone({ error: 'NotAllowedError' });
      const { user } = await startApp();

      await user.click(screen.getByRole('button', { name: /Tuner/ }));
      await user.click(screen.getByRole('button', { name: /Turn on microphone/ }));
      expect((await screen.findByRole('alert')).textContent).toMatch(/Microphone access denied/);
    });
  });

  describe('répertoire de morceaux', () => {
    const openPieces = async (user) => {
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My pieces/ }));
    };

    it('ajoute un morceau avec sa partition, puis note une séance de travail', async () => {
      const { user } = await startApp();
      await openPieces(user);
      expect(screen.getByText(/No pieces yet/)).toBeTruthy();

      await user.click(screen.getByRole('button', { name: 'Add a piece' }));
      const form = screen.getByRole('dialog', { name: 'New piece' });
      await user.type(within(form).getByLabelText(/Title/), 'Asturias');
      await user.type(within(form).getByLabelText('Artist or composer'), 'Isaac Albéniz');
      await user.click(within(form).getByLabelText(/Remind me to practice it/));
      // Fichier d'un autre type (le sélecteur Android ne filtre pas) : refusé avec un message
      const uploader = userEvent.setup({ applyAccept: false });
      await uploader.upload(within(form).getByLabelText('Score or tab'), new File(['hello'], 'notes.txt', { type: 'text/plain' }));
      expect(await screen.findByText(/This format isn't supported/)).toBeTruthy();
      await user.upload(within(form).getByLabelText('Score or tab'), new File(['%PDF'], 'asturias.pdf', { type: 'application/pdf' }));
      expect(await within(form).findByText(/asturias\.pdf/)).toBeTruthy();
      await user.click(within(form).getByRole('button', { name: /Add piece/ }));

      const pieces = await stored('mmc_pieces', (list) => list?.length === 1 && !!list[0].attachment);
      expect(pieces[0]).toMatchObject({
        id: 1, title: 'Asturias', artist: 'Isaac Albéniz', status: 'learning', reminder: true,
        reminderSince: '2026-10-12', addedAt: '2026-10-12',
      });
      expect(await get(`mmc_file_${pieces[0].attachment.id}`)).toMatchObject({ name: 'asturias.pdf' });

      // Fiche du morceau et séance de travail
      await user.click(screen.getByText('Asturias'));
      const detail = screen.getByRole('dialog', { name: 'Asturias' });
      expect(within(detail).getByText('Never')).toBeTruthy();
      expect(await within(detail).findByRole('link', { name: 'Download PDF' })).toBeTruthy();
      await user.click(within(detail).getByRole('button', { name: /I practiced it/ }));

      const practice = screen.getByRole('dialog', { name: 'Free practice' });
      expect(within(practice).getByLabelText('Title (optional)').value).toBe('Asturias');
      expect(within(practice).getByLabelText('Category').value).toBe('Morceaux');
      const duration = within(practice).getByLabelText('Practice time');
      await user.clear(duration);
      await user.type(duration, '30');
      await user.click(within(practice).getByRole('button', { name: /Save/ }));

      const history = await stored('mmc_sessionHistory', (h) => h?.length === 1);
      expect(history[0]).toMatchObject({ pieceId: 1, durationMinutes: 30, free: true, workoutName: 'Asturias' });
      await stored('mmc_pieces', (list) => list?.[0]?.lastPracticedAt === '2026-10-12');
      expect(within(screen.getByRole('dialog', { name: 'Asturias' })).getByText('30 min')).toBeTruthy();
    });

    it("garde la partition d'un morceau lors du nettoyage des fichiers au démarrage", async () => {
      await set('mmc_file_tab1', { name: 'song.gp5', data: 'data:application/octet-stream;base64,AA==', createdAt: 1 });
      await set('mmc_file_orphan', { name: 'old.pdf', data: 'data:application/pdf;base64,AA==', createdAt: 1 });
      await set('mmc_pieces', [{ id: 1, title: 'Song', status: 'learning', attachment: { id: 'tab1', name: 'song.gp5' }, tempoHistory: [] }]);
      await startApp();

      await waitFor(async () => expect(await get('mmc_file_orphan')).toBeUndefined());
      expect(await get('mmc_file_tab1')).toMatchObject({ name: 'song.gp5' });
    });

    it("ne rappelle un morceau sur l'accueil que si c'est demandé, et gère la révision", async () => {
      await set('mmc_pieces', [
        { id: 1, title: 'No reminder', status: 'learning', lastPracticedAt: '2026-10-01', tempoHistory: [] },
        { id: 2, title: 'Reviewed piece', status: 'mastered', reminder: true, reviewStage: 0, lastPracticedAt: '2026-10-09', tempoHistory: [] },
      ]);
      const { user } = await startApp();

      expect(within(screen.getByRole('region', { name: /^Today/ })).getByRole('button', { name: /Reviewed piece/ })).toBeTruthy();
      expect(screen.queryByText('No reminder')).toBeNull();
      await user.click(screen.getByRole('button', { name: /Reviewed piece/ }));

      const detail = screen.getByRole('dialog', { name: 'Reviewed piece' });
      expect(within(detail).getByText(/Review time/)).toBeTruthy();
      await user.click(within(detail).getByRole('button', { name: 'Still solid' }));
      await stored('mmc_pieces', (list) => list?.[1]?.reviewStage === 1 && list[1].lastPracticedAt === '2026-10-12');

      // Plus rien à réviser : la carte disparaît de l'accueil
      await user.click(within(screen.getByRole('dialog', { name: 'Reviewed piece' })).getByRole('button', { name: 'Close' }));
      await user.click(nav('Home'));
      expect(screen.queryByRole('button', { name: /Reviewed piece/ })).toBeNull();
    });
  });

  it('applique le thème contraste élevé choisi dans les réglages', async () => {
    const { user } = await startApp();
    await user.click(nav('Settings'));
    const themes = screen.getByRole('group', { name: 'Theme' });
    await user.click(within(themes).getByRole('button', { name: 'High contrast' }));

    expect(within(themes).getByRole('button', { name: 'High contrast' }).getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(document.documentElement.classList.contains('contrast')).toBe(true));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('mmc_theme')).toBe('contrast');
    await stored('mmc_settings', (s) => s?.theme === 'contrast');

    // Retour au thème clair
    await user.click(within(themes).getByRole('button', { name: 'Light' }));
    await waitFor(() => expect(document.documentElement.classList.contains('contrast')).toBe(false));
  });

  it('filtre les exercices et les morceaux à ajouter à une session, sans perdre les éléments cochés', async () => {
    const exercise = (id, name, category) => ({
      id, name, category, duration: '5 min', sets: '3 séries', type: 'none', difficulty: 'Débutant', description: '', tempoHistory: [],
    });
    await set('mmc_exercises', [exercise(1, 'Spider walk', 'Technique'), exercise(2, 'Alternate picking', 'Technique'), exercise(3, 'Funk groove', 'Rythme')]);
    await set('mmc_pieces', [
      { id: 1, title: 'Romance', status: 'learning', addedAt: '2026-10-01', reviewStage: 0, tempoHistory: [] },
      { id: 2, title: 'Asturias', status: 'toLearn', addedAt: '2026-10-01', reviewStage: 0, tempoHistory: [] },
    ]);
    const { user, container } = await startApp();
    const field = (name) => container.querySelector(`[name="${name}"]`);
    const row = (name) => screen.getByRole('checkbox', { name: new RegExp(name) }).closest('label');

    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My sessions/ }));
    await user.click(screen.getByRole('button', { name: 'Create a session' }));
    await user.type(field('name'), 'Filtered routine');
    await user.click(screen.getByRole('button', { name: /^Next/ }));

    // Exercices : une technique cochée, puis filtre Rythme
    await user.click(screen.getByRole('checkbox', { name: /Spider walk/ }));
    const exerciseFilters = screen.getByRole('group', { name: 'Filter exercises by category' });
    expect(within(exerciseFilters).getAllByRole('button').map(b => b.textContent)).toEqual(['All', 'Technique (2)', 'Rhythm (1)']);
    await user.click(within(exerciseFilters).getByRole('button', { name: 'Rhythm (1)' }));
    expect(screen.queryByRole('checkbox', { name: /Spider walk/ })).toBeNull();
    expect(row('Funk groove')).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: /Funk groove/ }));
    expect(screen.getByText('2 selected')).toBeTruthy();

    // Morceaux : filtre par statut
    const pieceFilters = screen.getByRole('group', { name: 'Filter pieces by status' });
    await user.click(within(pieceFilters).getByRole('button', { name: 'To learn (1)' }));
    expect(screen.queryByRole('checkbox', { name: /Romance/ })).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: /Asturias/ }));

    // Les exercices masqués par le filtre restent dans la session
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    await user.click(screen.getByRole('button', { name: /Create session/ }));
    const workouts = await stored('mmc_workouts', (list) => list?.some(w => w.name === 'Filtered routine'));
    expect(workouts.find(w => w.name === 'Filtered routine')).toMatchObject({ exercises: [1, 3], pieces: [2] });
  });

  it('ajoute un morceau à une session, le travaille pendant la session puis corrige la session', async () => {
    await set('mmc_pieces', [{
      id: 1, title: 'Romance', artist: 'Anonymous', status: 'learning', reminder: true, reminderSince: '2026-10-01',
      addedAt: '2026-10-01', reviewStage: 0, tempoHistory: [],
    }]);
    const { user, container } = await startApp();
    const field = (name) => container.querySelector(`[name="${name}"]`);

    // Nouvelle session : un exercice et le morceau
    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My sessions/ }));
    await user.click(screen.getByRole('button', { name: 'Create a session' }));
    await user.type(field('name'), 'Piece routine');
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    await user.click(screen.getByRole('checkbox', { name: /Technical warm-up/ }));
    await user.click(screen.getByRole('checkbox', { name: /Romance/ }));
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    expect(screen.getByText('Estimated time: 15 min')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Create session/ }));
    const workouts = await stored('mmc_workouts', (list) => list?.some(w => w.name === 'Piece routine'));
    expect(workouts.find(w => w.name === 'Piece routine')).toMatchObject({ exercises: [1], pieces: [1] });
    expect(await screen.findByText('1 piece')).toBeTruthy();

    // Session : l'exercice validé, le morceau travaillé
    await user.click(screen.getByRole('button', { name: 'Start session Piece routine' }));
    expect(screen.getByRole('heading', { name: 'Repertoire pieces' })).toBeTruthy();
    expect(screen.getByText('0/2 done')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'View details' }));
    await user.click(screen.getByRole('button', { name: 'Validate exercise' }));
    // La fiche de l'exercice peut rester ouverte après validation
    const exerciseDialog = screen.queryByRole('dialog');
    if (exerciseDialog) await user.click(within(exerciseDialog).getByRole('button', { name: '← Back' }));
    expect(screen.getByRole('button', { name: 'Finish session' }).disabled).toBe(true);

    // La fiche du morceau s'ouvre par-dessus la session
    await user.click(screen.getByRole('button', { name: 'Open piece Romance' }));
    expect(screen.getByRole('dialog', { name: 'Romance' })).toBeTruthy();
    await user.click(within(screen.getByRole('dialog', { name: 'Romance' })).getByRole('button', { name: 'Close' }));

    await user.click(screen.getByRole('button', { name: /Practiced/ }));
    expect(screen.getByRole('button', { name: /Practiced/ }).getAttribute('aria-pressed')).toBe('true');
    const duration = container.querySelector('#session-duration');
    await user.clear(duration);
    await user.type(duration, '30');
    await user.click(screen.getByRole('button', { name: 'Finish session' }));

    const history = await stored('mmc_sessionHistory', (h) => h?.length === 1);
    expect(history[0]).toMatchObject({
      completed: 2, skipped: 0, total: 2, durationMinutes: 30,
      exerciseProgress: { 1: 'completed' }, pieceProgress: { 1: 'completed' },
    });
    // Le morceau a été travaillé aujourd'hui : son rappel repart de là
    await stored('mmc_pieces', (list) => list?.[0]?.lastPracticedAt === '2026-10-12');

    // Fiche du morceau : sa part de la session (exercice 5 min, morceau compté 10 min -> 20 min sur 30)
    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My pieces/ }));
    await user.click(screen.getByRole('button', { name: /Romance/ }));
    expect(within(screen.getByRole('dialog', { name: 'Romance' })).getByText('20 min')).toBeTruthy();
    await user.click(within(screen.getByRole('dialog', { name: 'Romance' })).getByRole('button', { name: 'Close' }));

    // Correction depuis l'historique : le morceau finalement passé
    await user.click(nav('Stats'));
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    expect(screen.getByRole('heading', { name: 'Edit session' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Practiced/ }).getAttribute('aria-pressed')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Skipped' }));
    await user.click(screen.getByRole('button', { name: /Save changes/ }));
    const edited = await stored('mmc_sessionHistory', (h) => h?.[0]?.pieceProgress?.[1] === 'skipped');
    expect(edited[0]).toMatchObject({ completed: 1, skipped: 1, exerciseProgress: { 1: 'completed' } });

    // Morceau supprimé du répertoire : retiré de la session
    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My pieces/ }));
    await user.click(screen.getByRole('button', { name: /Romance/ }));
    await user.click(within(screen.getByRole('dialog', { name: 'Romance' })).getByRole('button', { name: 'Delete' }));
    await stored('mmc_workouts', (list) => list?.find(w => w.name === 'Piece routine')?.pieces.length === 0);
  });

  it("joue avec l'enregistrement audio et la vidéo YouTube d'un morceau", async () => {
    // Fausse API YouTube : position de lecture réglable, appels enregistrés
    const players = [];
    window.YT = {
      Player: class {
        constructor(element, options) {
          this.options = options;
          this.time = 42;
          this.rates = [];
          this.seeks = [];
          element.replaceWith(document.createElement('iframe'));
          players.push(this);
          setTimeout(() => options.events.onReady({ target: this }));
        }
        getCurrentTime() { return this.time; }
        setPlaybackRate(rate) { this.rates.push(rate); }
        seekTo(seconds) { this.seeks.push(seconds); }
        destroy() {}
      },
    };
    try {
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My pieces/ }));
      await user.click(screen.getByRole('button', { name: 'Add a piece' }));
      const form = screen.getByRole('dialog', { name: 'New piece' });
      await user.type(within(form).getByLabelText(/Title/), 'Blackbird');

      // Enregistrement : seulement un fichier audio
      const uploader = userEvent.setup({ applyAccept: false });
      await uploader.upload(within(form).getByLabelText('Audio recording'), new File(['x'], 'tab.gp5'));
      expect(await screen.findByText(/Choose an audio file/)).toBeTruthy();
      await user.upload(within(form).getByLabelText('Audio recording'), new File([new Uint8Array([1, 2])], 'backing.mp3', { type: 'audio/mpeg' }));
      expect(await within(form).findByText(/backing\.mp3/)).toBeTruthy();
      await user.type(within(form).getByLabelText(/^Link/), 'https://youtu.be/dQw4w9WgXcQ?t=30');
      await user.click(within(form).getByRole('button', { name: /Add piece/ }));
      const pieces = await stored('mmc_pieces', (list) => list?.length === 1 && !!list[0].audio);
      expect(pieces[0].audio.name).toBe('backing.mp3');

      // Fiche : lecteur audio
      await user.click(await screen.findByRole('button', { name: /Blackbird/ }));
      const detail = screen.getByRole('dialog', { name: 'Blackbird' });
      const recording = await within(detail).findByRole('region', { name: 'Recording' });
      expect(within(recording).getByText('backing.mp3')).toBeTruthy();
      await user.click(within(recording).getByRole('button', { name: 'Play recording' }));
      expect(within(recording).getByRole('button', { name: 'Pause' })).toBeTruthy();
      await user.selectOptions(within(recording).getByLabelText('Speed'), '0.75');
      expect(recording.querySelector('audio').playbackRate).toBe(0.75);

      // Fiche : vidéo YouTube intégrée, ralentie, avec une boucle A-B
      const video = within(detail).getByRole('region', { name: 'YouTube video' });
      await waitFor(() => expect(within(video).getByLabelText('Speed').disabled).toBe(false));
      const player = players[0];
      expect(player.options).toMatchObject({ videoId: 'dQw4w9WgXcQ', playerVars: { start: 30 } });
      await user.selectOptions(within(video).getByLabelText('Speed'), '0.5');
      expect(player.rates).toEqual([0.5]);
      await user.click(within(video).getByRole('button', { name: 'Loop start (A)' }));
      player.time = 50;
      await user.click(within(video).getByRole('button', { name: 'Loop end (B)' }));
      expect(within(video).getByText('Loop 0:42 → 0:50')).toBeTruthy();
      expect(player.seeks).toEqual([42]);

      // Modification : l'enregistrement retiré est supprimé
      await user.click(within(detail).getByRole('button', { name: 'Edit' }));
      const editForm = screen.getByRole('dialog', { name: 'Edit piece' });
      await user.click(within(editForm).getByRole('button', { name: 'Remove recording' }));
      await user.click(within(editForm).getByRole('button', { name: /Save changes/ }));
      await stored('mmc_pieces', (list) => list?.length === 1 && !list[0].audio);
      await waitFor(async () => {
        expect((await keys()).filter(key => String(key).startsWith('mmc_file_'))).toEqual([]);
      });
    } finally {
      delete window.YT;
    }
  });

  it("le retour d'Android ferme la fenêtre ouverte la plus récente", async () => {
    const { user } = await startApp();
    const back = () => act(() => handleBackButton());

    // Formulaire de morceau fermé par le retour, sans rien enregistrer
    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My pieces/ }));
    await user.click(screen.getByRole('button', { name: 'Add a piece' }));
    expect(screen.getByRole('dialog', { name: 'New piece' })).toBeTruthy();
    await back();
    expect(screen.queryByRole('dialog', { name: 'New piece' })).toBeNull();

    // Fiche d'un morceau, puis lecteur ouvert depuis la fiche : le lecteur se ferme d'abord
    await user.click(screen.getByRole('button', { name: 'Add a piece' }));
    const form = screen.getByRole('dialog', { name: 'New piece' });
    await user.type(within(form).getByLabelText(/Title/), 'Back song');
    await user.upload(within(form).getByLabelText('Score or tab'), new File([new Uint8Array([1])], 'song.gp5', { type: 'application/octet-stream' }));
    expect(await within(form).findByText(/song\.gp5/)).toBeTruthy();
    await user.click(within(form).getByRole('button', { name: /Add piece/ }));
    await user.click(await screen.findByRole('button', { name: /Back song/ }));
    const detail = screen.getByRole('dialog', { name: 'Back song' });
    await user.click(await within(detail).findByRole('button', { name: 'Open tab' }));
    expect(await screen.findByRole('heading', { name: 'Test song' })).toBeTruthy();

    await back();
    expect(screen.queryByRole('heading', { name: 'Test song' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Back song' })).toBeTruthy();
    await back();
    expect(screen.queryByRole('dialog', { name: 'Back song' })).toBeNull();

    // Depuis la liste des morceaux, le retour ramène au hub de la bibliothèque
    await back();
    expect(screen.getByRole('heading', { name: 'How does it work?' })).toBeTruthy();

    // Plus aucune fenêtre : le retour est laissé à l'app (accueil, puis arrière-plan)
    expect(handleBackButton()).toBe(false);
  });

  describe('lecteur de tablatures', () => {
    it('ouvre un fichier depuis les Outils et transmet les réglages de lecture', async () => {
      const { user } = await startApp();

      await user.click(screen.getByRole('button', { name: /Tab player/ }));
      const player = screen.getByRole('dialog', { name: 'Tab player' });
      expect(within(player).getByText(/Open a Guitar Pro tab/)).toBeTruthy();

      const gp = new File([new Uint8Array([1, 2, 3])], 'song.gp5', { type: 'application/octet-stream' });
      await user.upload(within(player).getByLabelText('Choose a file'), gp);

      // Morceau chargé : titre, artiste, pistes
      expect(await screen.findByRole('heading', { name: 'Test song' })).toBeTruthy();
      const api = globalThis.__fakeAlphaTab;
      expect([...api.loaded.bytes]).toEqual([1, 2, 3]);
      // Tablature seule par défaut, fichiers servis par l'app, curseur et défilement
      expect(api.initialSettings.display.staveProfile).toBe('tab');
      expect(api.initialSettings.player.soundFont).toMatch(/alphatab\/soundfont\/sonivox\.sf3$/);
      expect(api.initialSettings.core.fontDirectory).toMatch(/alphatab\/font\/$/);
      expect(api.initialSettings.player.enableCursor).toBe(true);
      expect(await screen.findByText('0:00 / 2:05')).toBeTruthy();

      // Commandes (dans la fenêtre du lecteur)
      const inPlayer = within(screen.getByRole('dialog', { name: 'Test song' }));
      await user.click(inPlayer.getByRole('button', { name: 'Play' }));
      expect(api.calls).toContain('playPause');
      expect(inPlayer.getByRole('button', { name: 'Pause' })).toBeTruthy();

      await user.selectOptions(inPlayer.getByLabelText('Playback speed'), '0.75');
      expect(api.playbackSpeed).toBe(0.75);

      await user.click(inPlayer.getByRole('button', { name: /Loop/ }));
      expect(api.isLooping).toBe(true);
      expect(inPlayer.getByText(/drag your finger to choose a passage/)).toBeTruthy();

      await user.click(inPlayer.getByRole('button', { name: /Metronome/ }));
      expect(api.metronomeVolume).toBe(1);
      await user.click(inPlayer.getByRole('button', { name: /Count-in/ }));
      expect(api.countInVolume).toBe(1);

      await user.click(inPlayer.getByRole('button', { name: /Notation/ }));
      expect(api.settings.display.staveProfile).toBe('scoretab');
      expect(api.calls).toEqual(expect.arrayContaining(['updateSettings', 'render']));

      await user.selectOptions(inPlayer.getByLabelText('Track'), '1');
      expect(api.renderedTracks).toEqual([api.score.tracks[1]]);

      // Fermeture : le lecteur est libéré
      await user.click(within(screen.getByRole('dialog', { name: 'Test song' })).getByRole('button', { name: 'Close' }));
      expect(api.destroyed).toBe(true);
    });

    it("ouvre la tablature jointe à un morceau, mais pas un PDF", async () => {
      await set('mmc_file_tab', { name: 'riff.gp', data: 'data:application/octet-stream;base64,BAUG', createdAt: 1 });
      await set('mmc_file_pdf', { name: 'score.pdf', data: 'data:application/pdf;base64,AA==', createdAt: 1 });
      await set('mmc_pieces', [
        { id: 1, title: 'Riff', status: 'learning', attachment: { id: 'tab', name: 'riff.gp' }, tempoHistory: [] },
        { id: 2, title: 'Paper', status: 'learning', attachment: { id: 'pdf', name: 'score.pdf' }, tempoHistory: [] },
      ]);
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My pieces/ }));

      await user.click(screen.getByText('Paper'));
      expect(await screen.findByRole('link', { name: 'Download PDF' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Open tab/ })).toBeNull();
      await user.click(within(screen.getByRole('dialog', { name: 'Paper' })).getByRole('button', { name: 'Close' }));

      await user.click(screen.getByText('Riff'));
      await user.click(await screen.findByRole('button', { name: /Open tab/ }));
      expect(await screen.findByRole('heading', { name: 'Test song' })).toBeTruthy();
      expect([...globalThis.__fakeAlphaTab.loaded.bytes]).toEqual([4, 5, 6]);
    });

    it("signale un fichier illisible", async () => {
      const { user } = await startApp();
      await user.click(screen.getByRole('button', { name: /Tab player/ }));
      // Le prochain chargement échoue
      const { AlphaTabApi } = await import('@coderline/alphatab');
      const originalLoad = AlphaTabApi.prototype.load;
      AlphaTabApi.prototype.load = function () { setTimeout(() => this.error.emit(new Error('format inconnu'))); return false; };
      try {
        await user.upload(screen.getByLabelText('Choose a file'), new File(['xx'], 'broken.gp', { type: 'application/octet-stream' }));
        expect((await screen.findByRole('alert')).textContent).toMatch(/Can't open this file/);
      } finally {
        AlphaTabApi.prototype.load = originalLoad;
      }
    });

    it('ouvre une partition MusicXML compressée (.mxl)', async () => {
      await set('mmc_file_mxl', { name: 'etude.mxl', data: 'data:application/octet-stream;base64,UEsDBA==', createdAt: 1 });
      await set('mmc_pieces', [{ id: 1, title: 'Etude', status: 'learning', attachment: { id: 'mxl', name: 'etude.mxl' }, tempoHistory: [] }]);
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My pieces/ }));
      await user.click(screen.getByText('Etude'));

      expect(await screen.findByRole('link', { name: 'Download score' })).toBeTruthy();
      await user.click(screen.getByRole('button', { name: /Open tab/ }));
      expect(await screen.findByRole('heading', { name: 'Test song' })).toBeTruthy();
      expect([...globalThis.__fakeAlphaTab.loaded.bytes]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    });
  });

  describe('visionneuse PDF', () => {
    // « %PDF- » en base64
    const PDF_DATA = 'data:application/pdf;base64,JVBERi0=';

    it('affiche les pages du PDF joint à un morceau, avec le zoom', async () => {
      await set('mmc_file_pdf', { name: 'asturias.pdf', data: PDF_DATA, createdAt: 1 });
      await set('mmc_pieces', [{ id: 1, title: 'Asturias', status: 'learning', attachment: { id: 'pdf', name: 'asturias.pdf' }, tempoHistory: [] }]);
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My pieces/ }));
      await user.click(screen.getByText('Asturias'));

      // Le téléchargement reste proposé, la tablature non
      expect(await screen.findByRole('link', { name: 'Download PDF' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Open tab/ })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'View PDF' }));

      const viewer = await screen.findByRole('dialog', { name: 'asturias.pdf' });
      expect(await within(viewer).findAllByRole('img', { name: /^Page \d$/ })).toHaveLength(3);
      expect(within(viewer).getByText('Page 1 of 3')).toBeTruthy();
      // Contenu du fichier et décodeurs servis par l'app
      const pdf = globalThis.__fakePdf;
      expect(new TextDecoder().decode(pdf.params.data)).toBe('%PDF-');
      expect(pdf.params.wasmUrl).toMatch(/pdfjs\/wasm\/$/);
      await waitFor(() => expect(pdf.rendered.map(r => r.number).sort()).toEqual([1, 2, 3]));

      // Zoom : les pages sont redessinées plus grandes
      expect(within(viewer).getByRole('button', { name: 'Zoom out' }).disabled).toBe(true);
      const widthBefore = pdf.rendered[0].width;
      await user.click(within(viewer).getByRole('button', { name: 'Zoom in' }));
      expect(within(viewer).getByText('150 %')).toBeTruthy();
      await waitFor(() => expect(pdf.rendered.at(-1).width).toBeCloseTo(widthBefore * 1.5));

      // Le retour d'Android ferme la visionneuse, puis la fiche du morceau
      await act(async () => { handleBackButton(); });
      expect(screen.queryByRole('dialog', { name: 'asturias.pdf' })).toBeNull();
      expect(pdf.destroyed).toBe(true);
      expect(screen.getByRole('dialog', { name: 'Asturias' })).toBeTruthy();
    });

    it("signale un PDF illisible", async () => {
      await set('mmc_file_pdf', { name: 'broken.pdf', data: 'data:application/pdf;base64,AA==', createdAt: 1 });
      await set('mmc_pieces', [{ id: 1, title: 'Broken', status: 'learning', attachment: { id: 'pdf', name: 'broken.pdf' }, tempoHistory: [] }]);
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My pieces/ }));
      await user.click(screen.getByText('Broken'));
      await user.click(await screen.findByRole('button', { name: 'View PDF' }));
      expect((await screen.findByRole('alert')).textContent).toMatch(/Can't open this PDF/);
    });
  });

  it('met un exercice à la corbeille puis le restaure', async () => {
    const { user } = await startApp();

    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My exercises/ }));
    await user.click(await screen.findByText('Rhythm exercise'));
    await user.click(screen.getByRole('button', { name: 'More options' }));
    await user.click(screen.getByRole('button', { name: 'Delete exercise' }));
    expect(screen.queryByText('Rhythm exercise')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Trash (1)' }));
    expect(screen.getByText('Rhythm exercise')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Restore : Rhythm exercise' }));
    await stored('mmc_deletedExercises', (list) => list?.length === 0);
    await stored('mmc_exercises', (list) => list?.length === 2);
  });

  it("archive une session : elle n'apparaît plus dans le planning, qui la garde pour une restauration", async () => {
    const { user } = await startApp();

    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My sessions/ }));
    await user.click(await screen.findByRole('button', { name: 'More options: Beginner routine' }));
    await user.click(screen.getByRole('menuitem', { name: 'Move to trash' }));
    expect(screen.getByText('"Beginner routine" is in the trash.')).toBeTruthy();
    await stored('mmc_archivedWorkouts', (list) => list?.length === 1);

    // Plus de session aujourd'hui : on ouvre la journée depuis l'accueil, sans « session supprimée »
    await user.click(nav('Home'));
    expect(screen.getByText('Nothing planned today.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Monday, October 12' }));
    const day = screen.getByRole('dialog', { name: 'Monday, October 12' });
    expect(within(day).getByText('Nothing planned that day.')).toBeTruthy();
    expect(within(day).queryByText(/Beginner routine/)).toBeNull();
    expect(await get('mmc_weeklySchedule')).toMatchObject({ week: { lundi: [1] } });

    // Le calendrier ne compte plus ces jours comme prévus
    await user.click(within(day).getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('button', { name: 'Monday, October 12' })).toBeTruthy();
  });

  describe('calendrier du planning', () => {
    // Jours du calendrier : leur nom accessible commence par la date (« Monday, October 12… »)
    const dayButtons = () => within(screen.getByRole('region', { name: 'Schedule' }))
      .getAllByRole('button', { name: /^\w+day, \w+ \d+/ });

    it('montre la semaine, puis le mois, avec les sessions prévues et les jours pratiqués', async () => {
      await set('mmc_sessionHistory', [{ id: 1, date: '2026-10-10', workoutName: 'Jam', durationMinutes: 30, free: true, workoutId: null }]);
      const { user } = await startApp();

      // Semaine du lundi 12 au dimanche 18 octobre ; planning de départ : lundi, mercredi, vendredi
      expect(dayButtons()).toHaveLength(7);
      expect(screen.getByRole('button', { name: 'Monday, October 12, 1 planned session' }).getAttribute('aria-current')).toBe('date');
      expect(screen.getByRole('button', { name: 'Wednesday, October 14, 1 planned session' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Tuesday, October 13' })).toBeTruthy();

      // Mois d'octobre : du lundi 28 septembre au dimanche 1er novembre, jour pratiqué marqué
      await user.click(screen.getByRole('button', { name: /Show month/ }));
      expect(screen.getByText('October 2026')).toBeTruthy();
      expect(dayButtons()).toHaveLength(35);
      expect(screen.getByRole('button', { name: 'Saturday, October 10, Practiced' })).toBeTruthy();
      // La semaine type se répète : le lundi 26 aussi
      expect(screen.getByRole('button', { name: 'Monday, October 26, 1 planned session' })).toBeTruthy();

      await user.click(screen.getByRole('button', { name: 'Next month' }));
      expect(screen.getByText('November 2026')).toBeTruthy();
      await user.click(screen.getByRole('button', { name: /Show week/ }));
      expect(dayButtons()).toHaveLength(7);

      // Un jour passé : pratique affichée, planning non modifiable, mais on peut y noter une pratique
      await user.click(screen.getByRole('button', { name: /Show month/ }));
      await user.click(screen.getByRole('button', { name: 'Saturday, October 10, Practiced' }));
      const past = screen.getByRole('dialog', { name: 'Saturday, October 10' });
      expect(within(past).queryByLabelText('Add a session')).toBeNull();
      expect(within(past).getByLabelText('Log another session')).toBeTruthy();
      expect(within(past).getByRole('button', { name: 'Edit: Jam' })).toBeTruthy();
    });

    it('modifie un seul jour, puis le ramène à la semaine type', async () => {
      const { user } = await startApp();

      await user.click(screen.getByRole('button', { name: 'Tuesday, October 13' }));
      const tuesday = screen.getByRole('dialog', { name: 'Tuesday, October 13' });
      expect(within(tuesday).getByText('Nothing planned that day.')).toBeTruthy();
      await user.selectOptions(within(tuesday).getByLabelText('Add a session'), '2');
      expect(within(tuesday).getByRole('listitem').textContent).toMatch('Blues improvisation');
      expect(within(tuesday).getByText('Changed for this day only.')).toBeTruthy();
      const changed = await stored('mmc_weeklySchedule', (s) => s?.overrides?.['2026-10-13']?.join(',') === '2');
      expect(changed.week.mardi).toEqual([]); // les autres mardis ne changent pas

      // Le jour modifié apparaît dans le calendrier
      await user.click(within(tuesday).getByRole('button', { name: 'Close' }));
      expect(screen.getByRole('button', { name: 'Tuesday, October 13, 1 planned session' })).toBeTruthy();

      // Retour à la semaine type
      await user.click(screen.getByRole('button', { name: 'Tuesday, October 13, 1 planned session' }));
      await user.click(screen.getByRole('button', { name: /Back to the weekly plan/ }));
      await stored('mmc_weeklySchedule', (s) => s && !('2026-10-13' in s.overrides));
      expect(screen.getByText('Nothing planned that day.')).toBeTruthy();

      // Retirer la session du jour : aujourd'hui devient un jour de repos, sans toucher aux autres lundis
      await user.click(screen.getByRole('button', { name: 'Close' }));
      await user.click(screen.getByRole('button', { name: 'Monday, October 12, 1 planned session' }));
      await user.click(screen.getByRole('button', { name: 'Remove session : Beginner routine' }));
      const restDay = await stored('mmc_weeklySchedule', (s) => s?.overrides?.['2026-10-12']?.length === 0);
      expect(restDay.week.lundi).toEqual([1]);
      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.getByText('Nothing planned today.')).toBeTruthy();
    });

    it("convertit l'ancien planning sur 4 semaines : la semaine en cours devient la semaine type", async () => {
      await set('mmc_weeklySchedule', {
        semaine1: { lundi: [2], mardi: null, mercredi: 1, jeudi: [], vendredi: [], samedi: [], dimanche: [] },
        semaine2: { lundi: [1], mardi: [], mercredi: [], jeudi: [], vendredi: [], samedi: [], dimanche: [] },
        semaine3: {}, semaine4: {},
      });
      await startApp();

      const converted = await stored('mmc_weeklySchedule', (s) => Boolean(s?.week));
      expect(converted).toEqual({
        week: { lundi: [2], mardi: [], mercredi: [1], jeudi: [], vendredi: [], samedi: [], dimanche: [] },
        overrides: {},
      });
      // Session du jour d'après la semaine type
      expect(screen.getAllByText('Blues improvisation').length).toBeGreaterThan(0);
    });
  });

  it('importe une session partagée et refuse un fichier non JSON', async () => {
    const { user } = await startApp();

    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My sessions/ }));
    await user.click(screen.getByRole('button', { name: 'Import session' }));
    const input = screen.getByRole('dialog').querySelector('input[type="file"]');

    // Un fichier qui n'est pas du JSON est refusé avec un message
    // (applyAccept: false pour contourner le filtre .json du sélecteur, comme le ferait un fichier mal nommé)
    const uploader = userEvent.setup({ applyAccept: false });
    await uploader.upload(input, new File(['hello'], 'notes.txt', { type: 'text/plain' }));
    expect(await screen.findByText('File must be in JSON format')).toBeTruthy();

    // Une session exportée par MyMusicCoach est ajoutée avec ses exercices
    const shared = {
      version: '1.0',
      appName: 'MyMusicCoach',
      workout: { name: 'Shared routine', duration: '15 min', category: 'Technique' },
      exercises: [{
        name: 'Shared exercise', duration: '5 min', sets: '2 séries', type: 'none',
        difficulty: 'Débutant', category: 'Technique', description: 'From my teacher', baseTempo: 70
      }],
    };
    await user.upload(input, new File([JSON.stringify(shared)], 'session.json', { type: 'application/json' }));

    expect(await screen.findByText('Shared routine')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    const workouts = await stored('mmc_workouts', (list) => list?.length === 3);
    expect(workouts[2]).toMatchObject({ id: 3, name: 'Shared routine', exercises: [3] });
    const exercises = await stored('mmc_exercises', (list) => list?.length === 3);
    expect(exercises[2]).toMatchObject({ id: 3, name: 'Shared exercise', tempoHistory: [] });
  });

  it('restaure une sauvegarde après confirmation', async () => {
    const { user, container } = await startApp();
    await user.click(nav('Settings'));
    const input = container.querySelector('input[type="file"][accept=".json"]');
    const backupFile = (content) => new File([JSON.stringify(content)], 'backup.json', { type: 'application/json' });

    // Un fichier de session envoyé ici par erreur est refusé avec une explication
    await user.upload(input, backupFile({ version: '1.0', workout: { name: 'R' }, exercises: [] }));
    expect(await screen.findByText(/This file contains a shared session/)).toBeTruthy();

    const backup = {
      appName: 'MyMusicCoach',
      formatVersion: 2,
      exportDate: '2026-10-01T09:00:00.000Z',
      exercises: JSON.stringify([{ id: 7, name: 'Restored exercise', tempoHistory: [] }]),
      sessionHistory: JSON.stringify([{ id: 1, date: '2026-09-30', workoutId: 1 }]),
    };

    // Annulation : rien n'est écrit
    window.confirm.mockReturnValueOnce(false);
    await user.upload(input, backupFile(backup));
    await waitFor(() => expect(window.confirm).toHaveBeenCalledTimes(1));
    expect(window.confirm.mock.calls[0][0]).toMatch(/Exercises: 1 · Sessions: 0 · History: 1/);
    expect((await get('mmc_exercises')).map(e => e.id)).toEqual([1, 2]);

    // Confirmation : les données sont remplacées
    await user.upload(input, backupFile(backup));
    expect(await screen.findByText(/Data imported/)).toBeTruthy();
    await stored('mmc_exercises', (list) => list?.length === 1 && list[0].name === 'Restored exercise');
  });

  it('joint un fichier à un exercice, le stocke à part et le partage avec la session', async () => {
    const { user, container } = await startApp();
    const field = (name) => container.querySelector(`[name="${name}"]`);

    // Création d'un exercice avec un PDF
    await user.click(nav('Library'));
    await user.click(screen.getByRole('button', { name: /^My exercises/ }));
    await user.click(screen.getByRole('button', { name: 'Create an exercise' }));
    await user.type(field('name'), 'Sight reading');
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    await user.type(field('description'), 'Page 12');
    await user.click(screen.getByRole('button', { name: 'File' }));
    const pdf = new File(['%PDF-1.4 test'], 'etude.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByRole('dialog').querySelector('input[type="file"]'), pdf);
    expect(await screen.findByText(/etude\.pdf/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Create exercise/ }));

    // L'exercice ne contient qu'une référence, le fichier est sous sa propre clé
    const exercises = await stored('mmc_exercises', (list) => list?.length === 3 && !!list[2].attachment);
    expect(exercises[2]).not.toHaveProperty('fileData');
    const file = await get(`mmc_file_${exercises[2].attachment.id}`);
    expect(file).toMatchObject({ name: 'etude.pdf', data: expect.stringMatching(/^data:application\/pdf/) });

    // La fiche de l'exercice affiche le fichier
    await user.click(await screen.findByText('Sight reading'));
    expect(await screen.findByRole('link', { name: 'Download PDF' })).toBeTruthy();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '← Back' }));

    // Une session contenant cet exercice est partagée avec le fichier
    await user.click(screen.getByRole('button', { name: 'Back to the library' }));
    await user.click(screen.getByRole('button', { name: /^My sessions/ }));
    await user.click(screen.getByRole('button', { name: 'Create a session' }));
    await user.type(field('name'), 'Reading');
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    await user.click(screen.getByRole('checkbox', { name: /Sight reading/ }));
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    await user.click(screen.getByRole('button', { name: /Create session/ }));

    let downloadedHref = null;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { downloadedHref = this.href; });
    await user.click(await screen.findByRole('button', { name: 'More options: Reading' }));
    await user.click(screen.getByRole('menuitem', { name: 'Share' }));
    await waitFor(() => expect(downloadedHref).not.toBeNull());
    const shared = JSON.parse(decodeURIComponent(downloadedHref.split(',').slice(1).join(',')));
    expect(shared.exercises[0]).toMatchObject({ name: 'Sight reading', fileData: { name: 'etude.pdf' } });
    expect(shared.exercises[0]).not.toHaveProperty('attachment');

    // Réimport : le fichier est de nouveau rangé à part
    await user.click(screen.getByRole('button', { name: 'Import session' }));
    await user.upload(
      screen.getByRole('dialog').querySelector('input[type="file"]'),
      new File([JSON.stringify(shared)], 'session.json', { type: 'application/json' })
    );
    const afterImport = await stored('mmc_exercises', (list) => list?.length === 4);
    expect(afterImport[3].attachment.id).not.toBe(exercises[2].attachment.id);
    expect(afterImport[3]).not.toHaveProperty('fileData');
    expect(await get(`mmc_file_${afterImport[3].attachment.id}`)).toMatchObject({ name: 'etude.pdf' });
  });

  it('range à part au démarrage les fichiers stockés dans les exercices (ancien format)', async () => {
    await set('mmc_exercises', [
      { id: 1, name: 'Old exercise', type: 'file', fileData: { name: 'old.png', data: 'data:image/png;base64,iVBORw0KGgo=' }, tempoHistory: [] },
    ]);
    await startApp();

    const exercises = await stored('mmc_exercises', (list) => !!list?.[0]?.attachment);
    expect(exercises[0]).not.toHaveProperty('fileData');
    expect(await get(`mmc_file_${exercises[0].attachment.id}`)).toMatchObject({ name: 'old.png' });
  });

  it('change la langue', async () => {
    const { user } = await startApp();

    await user.click(nav('Settings'));
    await user.selectOptions(screen.getByRole('combobox'), 'fr');

    expect(await screen.findByRole('heading', { name: 'Réglages' })).toBeTruthy();
    expect(nav('Accueil')).toBeTruthy();
    await user.click(nav('Accueil'));
    expect(screen.getByText('Routine Débutant')).toBeTruthy();
  });

  it('ouvre une fenêtre chargée à la demande avant la fin du préchargement', async () => {
    // Copie neuve de l'app : aucun composant n'est encore préchargé
    vi.resetModules();
    const { default: FreshApp } = await import('../App');
    const user = userEvent.setup();
    render(<FreshApp />);
    await user.click(await screen.findByRole('button', { name: 'Skip' }));

    await user.click(screen.getByRole('button', { name: /Metronome/ }));
    expect((await screen.findAllByText('BPM')).length).toBeGreaterThan(0);
  });

  it('ouvre le métronome depuis l\'accueil', async () => {
    const { user } = await startApp();

    await user.click(screen.getByRole('button', { name: /Metronome/ }));
    expect(screen.getAllByText('BPM').length).toBeGreaterThan(0);
  });

  it('ouvre les badges, le rapport et la politique de confidentialité', async () => {
    const { user } = await startApp();

    await user.click(nav('Stats'));
    await user.click(screen.getByRole('button', { name: /See all badges/ }));
    expect(screen.getByRole('heading', { name: /All badges/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Close' }));

    await user.click(screen.getByRole('button', { name: /Export my report/ }));
    expect(screen.getByRole('heading', { name: /Export report/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('heading', { name: /Export report/ })).toBeNull();

    await user.click(nav('Settings'));
    await user.click(screen.getByRole('button', { name: /Privacy Policy/ }));
    expect(screen.getByText('1. Data collection')).toBeTruthy();
  });
  describe('bibliothèque en tuiles', () => {
    it('présente les trois tuiles avec leur nombre, explique le fonctionnement et revient au hub', async () => {
      const { user } = await startApp();
      await user.click(nav('Library'));

      expect(screen.getByRole('button', { name: /^My exercises/ }).textContent).toContain('2');
      expect(screen.getByRole('button', { name: /^My sessions/ }).textContent).toContain('2');
      expect(screen.getByRole('heading', { name: 'How does it work?' })).toBeTruthy();

      await user.click(screen.getByRole('button', { name: /^My sessions/ }));
      expect(screen.getByText(/A session is several exercises and pieces/)).toBeTruthy();
      // Peu d'éléments : pas de champ de recherche
      expect(screen.queryByRole('searchbox')).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Back to the library' }));
      expect(screen.getByRole('heading', { name: 'How does it work?' })).toBeTruthy();

      // Revenir sur l'onglet Bibliothèque ramène toujours au hub
      await user.click(screen.getByRole('button', { name: /^My pieces/ }));
      await user.click(nav('Home'));
      await user.click(nav('Library'));
      expect(screen.getByRole('heading', { name: 'How does it work?' })).toBeTruthy();
    });

    it('cherche un exercice sans tenir compte des accents, puis filtre par catégorie', async () => {
      const names = ['Gammes majeures', 'Arpèges', 'Accords barrés', 'Lecture', 'Métronome lent', 'Picking'];
      await set('mmc_exercises', names.map((name, i) => ({
        id: i + 1, name, duration: '5 min', sets: '1 série', type: 'none', difficulty: 'Débutant',
        category: i < 3 ? 'Technique' : 'Rythme', description: '', tempoHistory: [],
      })));
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My exercises/ }));

      await user.type(screen.getByRole('searchbox'), 'arpege');
      expect(screen.getByText('Arpèges')).toBeTruthy();
      expect(screen.queryByText('Lecture')).toBeNull();
      await user.clear(screen.getByRole('searchbox'));
      await user.type(screen.getByRole('searchbox'), 'zzz');
      expect(screen.getByText('Nothing matches your search.')).toBeTruthy();
      await user.clear(screen.getByRole('searchbox'));

      const filters = screen.getByRole('group', { name: /Filter/ });
      await user.click(within(filters).getByRole('button', { name: 'Rhythm' }));
      expect(screen.getByText('Picking')).toBeTruthy();
      expect(screen.queryByText('Arpèges')).toBeNull();
    });

    it('met une session à la corbeille depuis le menu ⋯, puis la restaure', async () => {
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My sessions/ }));

      // Le menu se ferme avec Échap
      await user.click(screen.getByRole('button', { name: 'More options: Blues improvisation' }));
      expect(screen.getByRole('menu')).toBeTruthy();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('menu')).toBeNull();

      await user.click(screen.getByRole('button', { name: 'More options: Blues improvisation' }));
      await user.click(screen.getByRole('menuitem', { name: 'Move to trash' }));
      await stored('mmc_archivedWorkouts', (list) => list?.length === 1);
      expect(screen.queryByRole('button', { name: 'Start session Blues improvisation' })).toBeNull();

      await user.click(screen.getByRole('button', { name: 'Trash (1)' }));
      await user.click(screen.getByRole('button', { name: 'Restore : Blues improvisation' }));
      await stored('mmc_archivedWorkouts', (list) => list?.length === 0);
      await stored('mmc_workouts', (list) => list?.length === 2);
    });

    it('déplie le contenu d\'une session', async () => {
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My sessions/ }));

      const toggle = screen.getAllByRole('button', { name: /What's inside/ })[0];
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      await user.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(screen.getByText('Technical warm-up')).toBeTruthy();
    });
  });

  describe("accueil", () => {
    it("propose de choisir une session quand rien n'est prévu aujourd'hui", async () => {
      await set('mmc_weeklySchedule', { week: { lundi: [], mardi: [], mercredi: [], jeudi: [], vendredi: [], samedi: [], dimanche: [] }, overrides: {} });
      const { user } = await startApp();

      const today = screen.getByRole('region', { name: /^Today/ });
      expect(within(today).getByText('Nothing planned today.')).toBeTruthy();
      await user.click(within(today).getByRole('button', { name: 'Choose a session' }));
      expect(screen.getByRole('button', { name: 'Start session Beginner routine' })).toBeTruthy();
    });

    it('affiche la série de jours, les outils et la progression de la semaine', async () => {
      await set('mmc_sessionHistory', [
        { id: 1, date: '2026-10-10', workoutName: 'Jam', durationMinutes: 30, free: true, workoutId: null },
        { id: 2, date: '2026-10-11', workoutName: 'Jam', durationMinutes: 15, free: true, workoutId: null },
      ]);
      const { user } = await startApp();

      expect(screen.getByText('2 days in a row')).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Metronome/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Tuner/ })).toBeTruthy();
      await user.click(screen.getByRole('button', { name: /^My progress/ }));
      expect(screen.getByRole('heading', { name: 'Statistics' })).toBeTruthy();
    });
  });
  describe('pratique oubliée', () => {
    const openDay = async (user, name) => {
      await user.click(screen.getByRole('button', { name: /Show month/ }));
      await user.click(screen.getByRole('button', { name }));
    };

    it("note après coup la session prévue d'un jour passé, puis la corrige", async () => {
      await set('mmc_pieces', [{ id: 1, title: 'Romance', status: 'learning', lastPracticedAt: '2026-10-01', tempoHistory: [] }]);
      await set('mmc_workouts', [
        { id: 1, name: 'Lesson', duration: '20 min', category: 'Technique', exercises: [1, 2], pieces: [1] },
      ]);
      const { user } = await startApp();

      await openDay(user, /^Friday, October 9/);
      const day = screen.getByRole('dialog', { name: 'Friday, October 9' });
      await user.click(within(day).getByRole('button', { name: 'Log session: Lesson' }));

      const log = screen.getByRole('dialog', { name: 'Log a session' });
      // Rien de marqué ni de durée : refusé
      await user.click(within(log).getByRole('button', { name: 'Save session' }));
      expect(screen.getByText('Mark at least one exercise as completed, or enter a duration.')).toBeTruthy();

      await user.click(within(log).getByRole('button', { name: 'Completed : Technical warm-up' }));
      await user.click(within(log).getByRole('button', { name: 'Skipped : Rhythm exercise' }));
      await user.click(within(log).getByRole('button', { name: 'Practiced' }));
      await user.click(within(log).getByRole('button', { name: 'Save session' }));

      const history = await stored('mmc_sessionHistory', (h) => h?.length === 1);
      expect(history[0]).toMatchObject({
        date: '2026-10-09', workoutId: 1, workoutName: 'Lesson', completed: 2, skipped: 1, total: 3,
        exerciseProgress: { 1: 'completed', 2: 'skipped' }, pieceProgress: { 1: 'completed' },
        durationMinutes: 5, // durée prévue des exercices validés
      });
      expect(history[0].time).toBeUndefined();
      await stored('mmc_pieces', (list) => list?.[0]?.lastPracticedAt === '2026-10-09');

      // Le jour est maintenant pratiqué ; la session se corrige depuis le calendrier
      await user.click(screen.getByRole('button', { name: /^Friday, October 9, .*Practiced/ }));
      const practicedDay = screen.getByRole('dialog', { name: 'Friday, October 9' });
      expect(within(practicedDay).queryByRole('button', { name: 'Log session: Lesson' })).toBeNull();
      await user.click(within(practicedDay).getByRole('button', { name: 'Edit: Lesson' }));
      expect(screen.getByRole('heading', { name: 'Edit session' })).toBeTruthy();
      await user.click(screen.getByRole('button', { name: 'Completed : Rhythm exercise' }));
      const duration = document.querySelector('#edit-session-duration');
      await user.clear(duration);
      await user.type(duration, '60');
      await user.click(screen.getByRole('button', { name: /Save changes/ }));
      const edited = await stored('mmc_sessionHistory', (h) => h?.[0]?.durationMinutes === 60);
      expect(edited[0]).toMatchObject({ completed: 3, skipped: 0, exerciseProgress: { 1: 'completed', 2: 'completed' } });
    });

    it("note une autre session ou une pratique libre un jour sans rien de prévu, à sa place dans l'historique", async () => {
      await set('mmc_sessionHistory', [
        { id: 1, date: '2026-10-11', time: '09:00', workoutId: 1, workoutName: 'Beginner routine', completed: 2, skipped: 0, total: 2, durationMinutes: 20 },
      ]);
      const { user } = await startApp();

      await openDay(user, /^Saturday, October 10/);
      let day = screen.getByRole('dialog', { name: 'Saturday, October 10' });
      expect(within(day).getByText(/Forgot to log your practice/)).toBeTruthy();
      await user.selectOptions(within(day).getByLabelText('Log another session'), '2');
      const log = screen.getByRole('dialog', { name: 'Log a session' });
      expect(within(log).getByText('Blues improvisation')).toBeTruthy();
      const duration = log.querySelector('#edit-session-duration');
      await user.type(duration, '40');
      await user.click(within(log).getByRole('button', { name: 'Save session' }));
      const history = await stored('mmc_sessionHistory', (h) => h?.length === 2);
      expect(history[0]).toMatchObject({ date: '2026-10-10', workoutId: 2, completed: 0, durationMinutes: 40 });

      // Pratique libre datée du jour choisi
      await user.click(screen.getByRole('button', { name: /^Saturday, October 10/ }));
      day = screen.getByRole('dialog', { name: 'Saturday, October 10' });
      await user.click(within(day).getByRole('button', { name: 'Log free practice' }));
      const free = screen.getByRole('dialog', { name: 'Free practice' });
      expect(within(free).getByLabelText('Date').value).toBe('2026-10-10');
    });

    it('ne propose pas de noter une pratique un jour à venir', async () => {
      const { user } = await startApp();
      await user.click(screen.getByRole('button', { name: /^Wednesday, October 14/ }));
      const day = screen.getByRole('dialog', { name: 'Wednesday, October 14' });
      expect(within(day).queryByRole('button', { name: /^Log session/ })).toBeNull();
      expect(within(day).queryByLabelText('Log another session')).toBeNull();
    });
  });
  describe('formulaires par étapes', () => {
    it("règle l'ordre de jeu d'une session, ajoute des objectifs, puis la modifie sur une seule page", async () => {
      const { user, container } = await startApp();
      const field = (name) => container.querySelector(`[name="${name}"]`);
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My sessions/ }));
      await user.click(screen.getByRole('button', { name: 'Create a session' }));
      await user.type(field('name'), 'Order test');
      await user.click(screen.getByRole('button', { name: /^Next/ }));
      // Coché dans cet ordre : rythme puis échauffement
      await user.click(screen.getByRole('checkbox', { name: /Rhythm exercise/ }));
      await user.click(screen.getByRole('checkbox', { name: /Technical warm-up/ }));
      await user.click(screen.getByRole('button', { name: /^Next/ }));
      const order = () => within(within(screen.getByRole('dialog')).getByRole('list')).getAllByRole('listitem').map(li => li.textContent);
      expect(order()[0]).toMatch(/Rhythm exercise/);
      await user.click(screen.getByRole('button', { name: 'Move up: Technical warm-up' }));
      expect(order()[0]).toMatch(/Technical warm-up/);
      await user.click(screen.getByLabelText(/Add goals/));
      await user.type(screen.getByLabelText(/7-day goal/), 'Play cleanly');
      // Le retour d'étape garde les choix
      await user.click(screen.getByRole('button', { name: 'Previous' }));
      expect(screen.getByRole('checkbox', { name: /Rhythm exercise/ }).checked).toBe(true);
      await user.click(screen.getByRole('button', { name: /^Next/ }));
      await user.click(screen.getByRole('button', { name: /Create session/ }));
      const workouts = await stored('mmc_workouts', (list) => list?.length === 3);
      expect(workouts[2]).toMatchObject({ name: 'Order test', exercises: [1, 2], shortTermGoal: 'Play cleanly', duration: '13 min' });

      // Modification : tout sur une page, retrait d'un exercice
      await user.click(screen.getByRole('button', { name: 'More options: Order test' }));
      await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
      expect(screen.getByRole('heading', { name: 'Edit session' })).toBeTruthy();
      expect(screen.queryByText(/^Step /)).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Remove: Rhythm exercise' }));
      await user.click(screen.getByRole('button', { name: /Save/ }));
      await stored('mmc_workouts', (list) => list?.[2]?.exercises?.join(',') === '1');
    });

    it("crée un exercice au métronome, et retrouve ses options en le modifiant", async () => {
      const { user, container } = await startApp();
      const field = (name) => container.querySelector(`[name="${name}"]`);
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My exercises/ }));
      await user.click(screen.getByRole('button', { name: 'Create an exercise' }));
      await user.type(field('name'), 'Tremolo');
      await user.click(screen.getByRole('button', { name: /^Next/ }));
      await user.click(screen.getByRole('button', { name: 'Other' }));
      const minutes = screen.getByLabelText('Duration in minutes');
      await user.clear(minutes);
      await user.type(minutes, '25');
      await user.click(screen.getByLabelText(/Practise with the metronome/));
      await user.click(screen.getByRole('button', { name: 'More: Starting tempo' }));
      await user.type(field('targetTempo'), '100');
      await user.click(screen.getByRole('button', { name: 'Advanced' }));
      await user.click(screen.getByRole('button', { name: /^Next/ }));
      await user.click(screen.getByRole('button', { name: /Create exercise/ }));
      const exercises = await stored('mmc_exercises', (list) => list?.length === 3);
      expect(exercises[2]).toMatchObject({ name: 'Tremolo', duration: '25 min', sets: '', baseTempo: 65, targetTempo: 100, difficulty: 'Avancé' });

      await user.click(await screen.findByText('Tremolo'));
      await user.click(screen.getByRole('button', { name: 'More options' }));
      await user.click(screen.getByRole('button', { name: /Edit exercise/ }));
      expect(screen.getByLabelText(/Practise with the metronome/).checked).toBe(true);
      expect(screen.getByLabelText(/Repeat in sets/).checked).toBe(false);
      expect(screen.getByLabelText('Duration in minutes').value).toBe('25');
      // Plus de métronome : le tempo n'est plus suivi
      await user.click(screen.getByLabelText(/Practise with the metronome/));
      await user.click(screen.getByRole('button', { name: /Save changes/ }));
      await stored('mmc_exercises', (list) => list?.[2]?.baseTempo === 0);
    });
  });
  describe("s'enregistrer", () => {
    // Micro et enregistreur simulés : chaque prise contient le texte « prise »
    const installFakeRecorder = () => {
      const track = { stop: vi.fn() };
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track] }) } });
      window.MediaRecorder = class {
        state = 'inactive';
        mimeType = 'audio/webm';
        start() { this.state = 'recording'; }
        stop() {
          this.state = 'inactive';
          this.ondataavailable?.({ data: new Blob(['prise'], { type: 'audio/webm' }) });
          this.onstop?.();
        }
      };
      return { track };
    };
    afterEach(() => {
      delete window.MediaRecorder;
      delete navigator.mediaDevices;
    });

    it('enregistre des prises sur un morceau, les réécoute et les supprime, sans les mettre dans les sauvegardes', async () => {
      const { track } = installFakeRecorder();
      await set('mmc_pieces', [{ id: 1, title: 'Romance', status: 'learning', tempoHistory: [] }]);
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My pieces/ }));
      await user.click(screen.getByRole('button', { name: /Romance/ }));
      const detail = screen.getByRole('dialog', { name: 'Romance' });

      await user.click(within(detail).getByRole('button', { name: 'Record' }));
      await user.click(await within(detail).findByRole('button', { name: /^Stop/ }));
      expect(await screen.findByText('Take saved!')).toBeTruthy();
      expect(track.stop).toHaveBeenCalled();
      await user.click(within(detail).getByRole('button', { name: 'Record' }));
      await user.click(await within(detail).findByRole('button', { name: /^Stop/ }));
      const pieces = await stored('mmc_pieces', (list) => list?.[0]?.recordings?.length === 2);
      expect(pieces[0].recordings[0]).toMatchObject({ date: '2026-10-12', seconds: 1 });
      const fileKeys = (await keys()).filter(k => String(k).startsWith('mmc_rec_'));
      expect(fileKeys).toHaveLength(2);

      // La première prise est repérée ; l'écoute charge le fichier
      expect(within(detail).getByText('1st take')).toBeTruthy();
      await user.click(within(detail).getAllByRole('button', { name: /^Play take from Oct 12, 2026/ })[0]);
      await waitFor(() => expect(detail.querySelector('audio')).not.toBeNull());

      // Suppression : la prise et son fichier disparaissent
      await user.click(within(detail).getAllByRole('button', { name: /^Delete take from/ })[0]);
      await stored('mmc_pieces', (list) => list?.[0]?.recordings?.length === 1);
      await waitFor(async () => expect((await keys()).filter(k => String(k).startsWith('mmc_rec_'))).toHaveLength(1));
    });

    it("retire au démarrage les prises dont le fichier n'est plus là (données restaurées sur un autre appareil)", async () => {
      await set('mmc_exercises', [{ id: 1, name: 'Scales', duration: '5 min', sets: '', category: 'Technique', recordings: [{ id: 'elsewhere', date: '2026-10-01', seconds: 30 }], tempoHistory: [] }]);
      await startApp();
      await stored('mmc_exercises', (list) => list?.[0]?.recordings?.length === 0);
    });

    it("propose de s'enregistrer sur la fiche d'un exercice", async () => {
      installFakeRecorder();
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My exercises/ }));
      await user.click(await screen.findByText('Rhythm exercise'));
      await user.click(screen.getByRole('button', { name: 'Record' }));
      await user.click(await screen.findByRole('button', { name: /^Stop/ }));
      await stored('mmc_exercises', (list) => list?.find(ex => ex.id === 2)?.recordings?.length === 1);
    });
  });
  describe('partage par QR code', () => {
    // Caméra simulée : une image de 640×480 analysée par le faux jsQR
    const installFakeCamera = ({ denied = false } = {}) => {
      const track = { stop: vi.fn() };
      const getUserMedia = denied
        ? vi.fn().mockRejectedValue(Object.assign(new Error('refusé'), { name: 'NotAllowedError' }))
        : vi.fn().mockResolvedValue({ getTracks: () => [track] });
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
      Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: () => 640 });
      Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: () => 480 });
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        drawImage() {},
        getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      });
      return { track, getUserMedia };
    };
    afterEach(() => {
      qrCamera.text = null;
      delete navigator.mediaDevices;
      delete HTMLVideoElement.prototype.videoWidth;
      delete HTMLVideoElement.prototype.videoHeight;
    });
    const openScanner = async (user) => {
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My sessions/ }));
      await user.click(screen.getByRole('button', { name: 'Import session' }));
      await user.click(screen.getByRole('button', { name: 'Scan a QR code' }));
      return screen.getByRole('dialog', { name: 'Scan a QR code' });
    };

    it('affiche le QR code d\'une session, que le scan sur un autre téléphone ajoute avec ses exercices', async () => {
      await set('mmc_pieces', [{ id: 1, title: 'Romance', artist: 'Anonymous', status: 'learning', tempoHistory: [] }]);
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My sessions/ }));
      await user.click(screen.getByRole('button', { name: 'More options: Blues improvisation' }));
      await user.click(screen.getByRole('menuitem', { name: 'QR code' }));
      const share = screen.getByRole('dialog', { name: 'Share with a QR code' });
      const image = await within(share).findByRole('img', { name: 'QR code for the session Blues improvisation' });
      expect(image.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
      const text = image.dataset.qrText;
      expect(text).toMatch(/^MMC1:/);
      await user.click(within(share).getByRole('button', { name: 'Close' }));

      // Scan : la session et son exercice sont ajoutés, la caméra est coupée
      const { track } = installFakeCamera();
      qrCamera.text = text;
      await openScanner(user);
      expect(await screen.findByText('"Blues improvisation" has been added to your sessions.')).toBeTruthy();
      expect(screen.queryByRole('dialog', { name: 'Scan a QR code' })).toBeNull();
      expect(screen.queryByRole('dialog', { name: 'Import session' })).toBeNull();
      expect(track.stop).toHaveBeenCalled();
      const workouts = await stored('mmc_workouts', (list) => list?.length === 3);
      const exercises = await stored('mmc_exercises', (list) => list?.length === 3);
      expect(workouts[2]).toMatchObject({ name: 'Blues improvisation', exercises: [3] });
      expect(exercises[2]).toMatchObject({ name: 'Technical warm-up', tempoHistory: [] });
    });

    it('ajoute au répertoire les morceaux de la session reçue, sauf ceux qui y sont déjà', async () => {
      await set('mmc_pieces', [{ id: 1, title: 'Romance', artist: 'Anonymous', status: 'mastered', tempoHistory: [] }]);
      const { user } = await startApp();
      installFakeCamera();
      qrCamera.text = await encodeSessionQr({
        version: '1.0', appName: 'MyMusicCoach',
        workout: { name: 'Lesson 3', duration: '20 min', shortTermGoal: 'Clean arpeggios' },
        exercises: [{ name: 'Arpeggios', duration: '10 min', category: 'Technique', baseTempo: 60 }],
        pieces: [{ title: 'romance', artist: 'Anonymous' }, { title: 'Asturias', artist: 'Albéniz' }],
      });
      await openScanner(user);
      expect(await screen.findByText('"Lesson 3" has been added to your sessions.')).toBeTruthy();
      const pieces = await stored('mmc_pieces', (list) => list?.length === 2);
      expect(pieces[1]).toMatchObject({ id: 2, title: 'Asturias', artist: 'Albéniz', status: 'toLearn' });
      const workouts = await stored('mmc_workouts', (list) => list?.length === 3);
      expect(workouts[2]).toMatchObject({ name: 'Lesson 3', pieces: [1, 2], shortTermGoal: 'Clean arpeggios' });
    });

    it("signale un QR code qui n'est pas une session, et un refus de la caméra", async () => {
      const { user } = await startApp();
      installFakeCamera();
      qrCamera.text = 'https://example.com';
      const scanner = await openScanner(user);
      expect(await within(scanner).findByText("This QR code doesn't contain a MyMusicCoach session.")).toBeTruthy();
      await user.click(within(scanner).getByRole('button', { name: 'Close' }));

      installFakeCamera({ denied: true });
      await user.click(screen.getByRole('button', { name: 'Scan a QR code' }));
      expect(await screen.findByText('Allow the camera to scan a QR code.')).toBeTruthy();
    });

    it('propose le partage en fichier quand la session a des fichiers joints', async () => {
      await set('mmc_file_doc', { name: 'etude.pdf', data: 'data:application/pdf;base64,AA==', createdAt: Date.now() });
      await set('mmc_exercises', [{ id: 1, name: 'Sight reading', duration: '10 min', sets: '', category: 'Théorie', attachment: { id: 'doc', name: 'etude.pdf' }, tempoHistory: [] }]);
      await set('mmc_workouts', [{ id: 1, name: 'Reading', duration: '10 min', category: 'Théorie', exercises: [1] }]);
      const { user } = await startApp();
      await user.click(nav('Library'));
      await user.click(screen.getByRole('button', { name: /^My sessions/ }));
      await user.click(screen.getByRole('button', { name: 'More options: Reading' }));
      await user.click(screen.getByRole('menuitem', { name: 'QR code' }));
      const share = screen.getByRole('dialog', { name: 'Share with a QR code' });
      expect(await within(share).findByText(/Attached files .* don't fit in the QR code/)).toBeTruthy();
      expect(within(share).getByRole('button', { name: 'Share as a file' })).toBeTruthy();
      // Le QR code ne contient pas le fichier
      const text = (await within(share).findByRole('img')).dataset.qrText;
      expect(text.length).toBeLessThan(300);
    });
  });
});

import { useEffect, useRef, useState } from 'react';
import { Mic, Play, Square, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { toLocalDateStr } from '../utils/practiceStats';
import { deleteRecording, formatSeconds, loadRecording, MAX_RECORDING_SECONDS, saveRecording } from '../utils/recordings';

/** Lecture d'une prise : le fichier n'est chargé qu'à l'écoute */
const RecordingPlayer = ({ id, onMissing }) => {
  const [url, setUrl] = useState(null);
  const onMissingRef = useRef(onMissing);
  useEffect(() => { onMissingRef.current = onMissing; });

  useEffect(() => {
    let objectUrl = null;
    let cancelled = false;
    loadRecording(id).then(blob => {
      if (cancelled) return;
      if (!blob) { onMissingRef.current(); return; }
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  return url ? <audio src={url} controls autoPlay className="w-full mt-2" /> : null;
};

/**
 * S'enregistrer au micro sur un exercice ou un morceau, puis se réécouter. La première prise est
 * signalée pour entendre ses progrès.
 * @param {Array<{ id: string, date: string, seconds: number }>} recordings
 * @param {(update: (recordings: Array) => Array) => void} onChange
 */
const RecordingsPanel = ({ recordings = [], onChange }) => {
  const { formatDisplayDate, showToast, t } = useApp();
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [playingId, setPlayingId] = useState(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const startedAtRef = useRef(0);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });

  const releaseMic = () => {
    clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  };

  // Fenêtre fermée pendant l'enregistrement : on arrête sans garder la prise
  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      recorder.stop();
    }
    releaseMic();
  }, []);

  const stop = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  };

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast(t('recordings.unsupported'), 'error');
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      showToast(t('recordings.micDenied'), 'error');
      return;
    }
    streamRef.current = stream;
    const recorder = new MediaRecorder(stream);
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    recorder.onstop = async () => {
      releaseMic();
      setRecording(false);
      const duration = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || 'audio/webm' });
      if (!blob.size) return;
      try {
        const id = await saveRecording(blob);
        onChangeRef.current(list => [...list, { id, date: toLocalDateStr(new Date()), seconds: duration }]);
        showToast(t('recordings.saved'), 'success');
      } catch (error) {
        console.error('Enregistrement :', error);
        showToast(t('recordings.saveError'), 'error');
      }
    };
    recorderRef.current = recorder;
    startedAtRef.current = Date.now();
    setSeconds(0);
    setRecording(true);
    recorder.start();
    timerRef.current = setInterval(() => {
      const elapsed = Math.round((Date.now() - startedAtRef.current) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_RECORDING_SECONDS) stop();
    }, 500);
  };

  const remove = async (take) => {
    if (!window.confirm(t('recordings.deleteConfirm'))) return;
    if (playingId === take.id) setPlayingId(null);
    await deleteRecording(take.id);
    onChange(list => list.filter(r => r.id !== take.id));
  };

  // Les plus récentes d'abord ; la première prise reste repérable
  const firstId = recordings[0]?.id;
  const takes = [...recordings].reverse();

  return (
    <section className="bg-rose-50 dark:bg-rose-900/20 rounded-2xl p-5 space-y-4" aria-labelledby="recordings-title">
      <div>
        <h4 id="recordings-title" className="font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <Mic aria-hidden="true" className="w-5 h-5 text-rose-600 dark:text-rose-400" />
          {t('recordings.title')}
        </h4>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{t('recordings.hint')}</p>
      </div>

      {recording ? (
        <button
          type="button"
          onClick={stop}
          className="w-full flex items-center justify-center gap-3 py-4 rounded-xl bg-rose-600 text-white font-bold shadow-md"
        >
          <span className="w-3 h-3 rounded-full bg-white animate-pulse" aria-hidden="true" />
          <Square aria-hidden="true" className="w-5 h-5" />
          {t('recordings.stop')}
          <span className="font-mono" aria-live="off">{formatSeconds(seconds)}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={start}
          className="w-full flex items-center justify-center gap-2 py-4 rounded-xl bg-white dark:bg-gray-800 border-2 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-bold"
        >
          <Mic aria-hidden="true" className="w-5 h-5" />
          {t('recordings.record')}
        </button>
      )}

      {takes.length > 0 && (
        <ul className="space-y-2">
          {takes.map(take => {
            const label = `${formatDisplayDate(take.date)} · ${formatSeconds(take.seconds)}`;
            const open = playingId === take.id;
            return (
              <li key={take.id} className="bg-white dark:bg-gray-800 rounded-xl p-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPlayingId(open ? null : take.id)}
                    aria-label={open ? t('recordings.closeTake', { label }) : t('recordings.playTake', { label })}
                    className="w-10 h-10 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 flex items-center justify-center flex-shrink-0"
                  >
                    {open ? <X aria-hidden="true" className="w-5 h-5" /> : <Play aria-hidden="true" className="w-5 h-5" />}
                  </button>
                  <span className="flex-1 min-w-0 text-sm text-gray-900 dark:text-gray-100">
                    {label}
                    {take.id === firstId && takes.length > 1 && (
                      <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">{t('recordings.firstTake')}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(take)}
                    aria-label={t('recordings.deleteTake', { label })}
                    className="p-2 rounded-lg text-gray-400 hover:text-red-600"
                  >
                    <Trash2 aria-hidden="true" className="w-4 h-4" />
                  </button>
                </div>
                {open && (
                  <RecordingPlayer
                    id={take.id}
                    onMissing={() => {
                      setPlayingId(null);
                      showToast(t('recordings.missing'), 'error');
                      onChange(list => list.filter(r => r.id !== take.id));
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default RecordingsPanel;

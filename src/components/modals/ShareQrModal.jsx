import { useEffect, useState } from 'react';
import { Share2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useBackHandler } from '../../hooks/useBackHandler';
import { encodeSessionQr, MAX_QR_LENGTH } from '../../utils/sessionShare';
import { CENTERED_BOX_CLASS, CENTERED_OVERLAY_CLASS, CENTERED_OVERLAY_STYLE } from './modalLayout';

/**
 * QR code d'une session, à scanner avec MyMusicCoach sur un autre téléphone (Importer une session).
 * Il ne contient pas les fichiers joints : pour eux, le partage par fichier reste proposé.
 */
const ShareQrModal = () => {
  const { buildSharedSession, exercises, exportWorkout, qrWorkout: workout, setQrWorkout, t, workoutName } = useApp();
  const close = () => setQrWorkout(null);
  useBackHandler(close);
  const [qr, setQr] = useState({ status: 'loading' });
  const name = workoutName(workout);
  const hasFiles = workout.exercises.some(id => exercises.find(ex => ex.id === id)?.attachment);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const text = await encodeSessionQr(await buildSharedSession(workout, { withFiles: false }));
      if (text.length > MAX_QR_LENGTH) {
        if (!cancelled) setQr({ status: 'tooBig' });
        return;
      }
      const QRCode = (await import('qrcode')).default;
      const svg = await QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'L', margin: 2 });
      if (!cancelled) setQr({ status: 'ready', svg, text });
    })().catch(error => {
      console.error('QR code :', error);
      if (!cancelled) setQr({ status: 'tooBig' });
    });
    return () => { cancelled = true; };
    // Calculé une fois à l'ouverture
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={CENTERED_OVERLAY_CLASS} style={CENTERED_OVERLAY_STYLE} onClick={close}>
      <div className={CENTERED_BOX_CLASS} role="dialog" aria-modal="true" aria-labelledby="share-qr-title" onClick={(e) => e.stopPropagation()}>
        <div className="bg-gradient-to-r from-purple-600 to-purple-800 p-6 flex justify-between items-start gap-3">
          <div className="min-w-0">
            <h2 id="share-qr-title" className="text-white font-bold text-xl">{t('qr.title')}</h2>
            <p className="text-purple-200 text-sm break-words">{name}</p>
          </div>
          <button type="button" onClick={close} aria-label={t('common.close')} className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center flex-shrink-0">
            <X aria-hidden="true" className="w-5 h-5 text-white" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {qr.status === 'loading' && (
            <div className="w-full aspect-square rounded-2xl bg-gray-100 dark:bg-gray-700 animate-pulse" />
          )}
          {qr.status === 'ready' && (
            <>
              {/* Fond blanc même en mode sombre : les caméras lisent mieux un code noir sur blanc */}
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}`}
                alt={t('qr.alt', { name })}
                data-qr-text={qr.text}
                className="w-full aspect-square rounded-2xl bg-white p-2"
              />
              <p className="text-sm text-gray-600 dark:text-gray-300">{t('qr.hint')}</p>
            </>
          )}
          {qr.status === 'tooBig' && (
            <p className="text-sm text-gray-700 dark:text-gray-300" role="alert">{t('qr.tooBig')}</p>
          )}
          {(hasFiles || qr.status === 'tooBig') && (
            <>
              {hasFiles && qr.status === 'ready' && (
                <p className="text-sm text-amber-700 dark:text-amber-300">{t('qr.filesNote')}</p>
              )}
              <button
                type="button"
                onClick={() => exportWorkout(workout)}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 font-bold"
              >
                <Share2 aria-hidden="true" className="w-4 h-4" />
                {t('qr.shareFile')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ShareQrModal;

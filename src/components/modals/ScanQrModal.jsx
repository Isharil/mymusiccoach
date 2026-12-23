import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useBackHandler } from '../../hooks/useBackHandler';
import { decodeSessionQr } from '../../utils/sessionShare';

// Image analysée : réduite pour aller vite, assez grande pour un QR code dense
const MAX_SCAN_WIDTH = 800;
const SCAN_INTERVAL_MS = 250;

/**
 * Scan du QR code d'une session avec la caméra arrière. Rien n'est enregistré : chaque image est
 * analysée sur l'appareil, et la caméra est coupée dès qu'un code est lu ou que la fenêtre se ferme.
 */
const ScanQrModal = () => {
  const { importSessionFromQr, setShowQrScanner, t } = useApp();
  const close = () => setShowQrScanner(false);
  useBackHandler(close);
  const videoRef = useRef(null);
  const [status, setStatus] = useState('starting'); // starting | scanning | denied | unsupported
  const [notOurs, setNotOurs] = useState(false);
  const importRef = useRef(importSessionFromQr);
  useEffect(() => { importRef.current = importSessionFromQr; });

  useEffect(() => {
    let stream = null;
    let timer = null;
    let stopped = false;
    let busy = false;
    const stopCamera = () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach(track => track.stop());
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setStatus('unsupported'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch {
        if (!stopped) setStatus('denied');
        return;
      }
      if (stopped) { stream.getTracks().forEach(track => track.stop()); return; }
      const video = videoRef.current;
      video.srcObject = stream;
      try { await video.play(); } catch { /* lecture automatique refusée : l'image arrive quand même */ }
      const jsQR = (await import('jsqr')).default;
      if (stopped) return;
      setStatus('scanning');
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });

      timer = setInterval(async () => {
        if (busy || stopped || !context || !video.videoWidth) return;
        busy = true;
        try {
          const scale = Math.min(1, MAX_SCAN_WIDTH / video.videoWidth);
          canvas.width = Math.round(video.videoWidth * scale);
          canvas.height = Math.round(video.videoHeight * scale);
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
          if (code?.data) {
            const shared = await decodeSessionQr(code.data);
            if (shared && !stopped) {
              stopCamera();
              importRef.current(shared);
            } else if (!shared) {
              setNotOurs(true);
            }
          }
        } finally {
          busy = false;
        }
      }, SCAN_INTERVAL_MS);
    })();

    return stopCamera;
  }, []);

  return (
    <div className="fixed inset-0 bg-black z-50 flex flex-col" role="dialog" aria-modal="true" aria-labelledby="scan-qr-title"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      <div className="flex items-center justify-between gap-3 p-4 text-white">
        <h2 id="scan-qr-title" className="text-lg font-bold">{t('qr.scanTitle')}</h2>
        <button type="button" onClick={close} aria-label={t('common.close')} className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
          <X aria-hidden="true" className="w-5 h-5" />
        </button>
      </div>

      <div className="relative flex-1 flex items-center justify-center overflow-hidden">
        <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
        {status === 'scanning' && (
          <div className="relative w-64 h-64 rounded-3xl border-4 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" aria-hidden="true" />
        )}
        {(status === 'denied' || status === 'unsupported') && (
          <p className="relative mx-6 text-center text-white bg-black/60 rounded-2xl p-4" role="alert">
            {status === 'denied' ? t('qr.cameraDenied') : t('qr.cameraUnsupported')}
          </p>
        )}
      </div>

      <p className="p-6 text-center text-white/90 text-sm" aria-live="polite">
        {notOurs ? t('qr.notOurs') : t('qr.scanHint')}
      </p>
    </div>
  );
};

export default ScanQrModal;

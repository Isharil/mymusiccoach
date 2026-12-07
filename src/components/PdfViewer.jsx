import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ZoomIn, ZoomOut } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useBackHandler } from '../hooks/useBackHandler';
import { dataUrlToBytes } from '../utils/tabFiles';
import { openPdf, pageRenderRatio } from '../utils/pdf';

// Niveaux de zoom (1 = largeur de l'écran)
const ZOOMS = [1, 1.5, 2, 3];
// Marge autour des pages, en pixels
const PADDING = 8;

/**
 * Une page du PDF. Elle n'est dessinée que lorsqu'elle approche de l'écran, et effacée quand elle
 * s'en éloigne : un long PDF ne garde en mémoire que les pages proches.
 */
const PdfPage = ({ pdf, number, size, width, scrollRoot, label }) => {
  const boxRef = useRef(null);
  const canvasRef = useRef(null);
  // Sans IntersectionObserver (navigateur très ancien), toutes les pages sont dessinées
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined');
  const height = Math.round(width * size.height / size.width);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { root: scrollRoot, rootMargin: '100% 0px' },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [scrollRoot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    if (!visible) {
      // Libère la mémoire de l'image
      canvas.width = 0;
      canvas.height = 0;
      return undefined;
    }
    let cancelled = false;
    let task = null;
    (async () => {
      const page = await pdf.getPage(number);
      if (cancelled) return;
      const ratio = pageRenderRatio(width, height, window.devicePixelRatio);
      const viewport = page.getViewport({ scale: (width / size.width) * ratio });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvas, viewport });
      await task.promise;
    })().catch(error => {
      if (!cancelled && error?.name !== 'RenderingCancelledException') console.error('Visionneuse PDF :', error);
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, number, size, width, height, visible]);

  return (
    <div ref={boxRef} data-page={number} className="mx-auto bg-white shadow-md" style={{ width, height }}>
      <canvas ref={canvasRef} role="img" aria-label={label} className="block w-full h-full" />
    </div>
  );
};

/**
 * Visionneuse de PDF plein écran (partitions jointes aux exercices et aux morceaux).
 * @param {{ name: string, data: string }} file - pièce jointe (URL data:)
 */
const PdfViewer = ({ file, onClose }) => {
  const { t } = useApp();
  useBackHandler(onClose);
  const scrollRef = useRef(null); // zone de défilement des pages
  const pendingScroll = useRef(null);

  const [pdf, setPdf] = useState(null);
  const [pageSizes, setPageSizes] = useState([]); // taille de chaque page à l'échelle 1
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [scrollRoot, setScrollRoot] = useState(null); // la même, pour l'observation des pages
  const [containerWidth, setContainerWidth] = useState(0);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  // Ouverture du fichier et lecture de la taille des pages
  useEffect(() => {
    let cancelled = false;
    let loadingTask = null;
    (async () => {
      loadingTask = openPdf(dataUrlToBytes(file.data));
      const loaded = await loadingTask.promise;
      const sizes = [];
      for (let number = 1; number <= loaded.numPages; number++) {
        const page = await loaded.getPage(number);
        const { width, height } = page.getViewport({ scale: 1 });
        sizes.push({ width, height });
      }
      if (cancelled) return;
      setPdf(loaded);
      setPageSizes(sizes);
      setStatus('ready');
    })().catch(error => {
      if (cancelled) return;
      console.error('Visionneuse PDF :', error);
      setStatus('error');
    });
    return () => {
      cancelled = true;
      loadingTask?.destroy();
    };
  }, [file]);

  // Largeur disponible (suit la rotation de l'écran)
  useEffect(() => {
    if (!scrollRoot) return undefined;
    const measure = () => setContainerWidth(scrollRoot.clientWidth || window.innerWidth || 360);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [scrollRoot]);

  // Après un zoom, garde la même partie de la partition à l'écran
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const saved = pendingScroll.current;
    if (!el || !saved) return;
    pendingScroll.current = null;
    el.scrollTop = saved.top * el.scrollHeight;
    el.scrollLeft = saved.left * el.scrollWidth;
  }, [zoomIndex]);

  const changeZoom = (step) => {
    const next = Math.min(ZOOMS.length - 1, Math.max(0, zoomIndex + step));
    if (next === zoomIndex) return;
    const el = scrollRef.current;
    if (el && el.scrollHeight) {
      pendingScroll.current = { top: el.scrollTop / el.scrollHeight, left: el.scrollLeft / (el.scrollWidth || 1) };
    }
    setZoomIndex(next);
  };

  // Numéro de la page au milieu de l'écran
  const updateCurrentPage = () => {
    const el = scrollRef.current;
    if (!el) return;
    const middle = el.scrollTop + el.clientHeight / 2;
    let number = 1;
    for (const box of el.querySelectorAll('[data-page]')) {
      if (box.offsetTop <= middle) number = Number(box.dataset.page);
      else break;
    }
    setCurrentPage(number);
  };

  const pageWidth = Math.max(100, (containerWidth - 2 * PADDING) * ZOOMS[zoomIndex]);
  const pageCount = pageSizes.length;
  const zoomButton = 'p-2 rounded-lg hover:bg-white/20 disabled:opacity-40';

  return (
    <div className="fixed inset-0 z-[60] bg-gray-100 dark:bg-gray-900 flex flex-col" role="dialog" aria-modal="true" aria-labelledby="pdf-viewer-title">
      {/* En-tête */}
      <div className="flex-shrink-0 bg-gradient-to-r from-indigo-600 to-purple-700 text-white px-4 py-3 flex items-center gap-2" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)' }}>
        <button onClick={onClose} aria-label={t('common.close')} className="p-2 -ml-2 hover:bg-white/20 rounded-lg">
          <ArrowLeft aria-hidden="true" className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 id="pdf-viewer-title" className="font-bold truncate">{file.name}</h2>
          {pageCount > 0 && (
            <p className="text-xs text-white/80" aria-live="polite">
              {t('pdfViewer.pageOf', { current: currentPage, total: pageCount })}
            </p>
          )}
        </div>
        <button onClick={() => changeZoom(-1)} disabled={zoomIndex === 0} aria-label={t('pdfViewer.zoomOut')} className={zoomButton}>
          <ZoomOut aria-hidden="true" className="w-5 h-5" />
        </button>
        <span className="text-xs font-medium w-10 text-center tabular-nums">{Math.round(ZOOMS[zoomIndex] * 100)} %</span>
        <button onClick={() => changeZoom(1)} disabled={zoomIndex === ZOOMS.length - 1} aria-label={t('pdfViewer.zoomIn')} className={zoomButton}>
          <ZoomIn aria-hidden="true" className="w-5 h-5" />
        </button>
      </div>

      {/* Pages */}
      <div
        ref={(el) => { scrollRef.current = el; setScrollRoot(el); }}
        onScroll={updateCurrentPage}
        className="flex-1 overflow-auto"
      >
        {status === 'loading' && (
          <p role="status" className="text-center text-gray-500 dark:text-gray-400 mt-8">{t('pdfViewer.loading')}</p>
        )}
        {status === 'error' && (
          <div role="alert" className="m-6 p-4 rounded-xl bg-red-50 text-red-700 text-sm">{t('pdfViewer.loadError')}</div>
        )}
        {status === 'ready' && scrollRoot && (
          <div className="flex flex-col gap-3" style={{ padding: PADDING, width: pageWidth + 2 * PADDING, minWidth: '100%' }}>
            {pageSizes.map((size, i) => (
              <PdfPage
                key={i}
                pdf={pdf}
                number={i + 1}
                size={size}
                width={pageWidth}
                scrollRoot={scrollRoot}
                label={t('pdfViewer.pageLabel', { number: i + 1 })}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default PdfViewer;

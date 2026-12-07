// Lecture des PDF avec pdf.js (Mozilla, Apache-2.0). La WebView d'Android n'affiche pas les PDF
// elle-même : les pages sont dessinées par pdf.js. Ce module n'est chargé qu'à l'ouverture d'un PDF.
// Version « legacy » : compatible avec les WebView plus anciennes (Android 7 et suivants).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Ouvre un PDF.
 * @param {Uint8Array} bytes - contenu du fichier (transmis au worker : ne plus l'utiliser ensuite)
 * @returns {import('pdfjs-dist').PDFDocumentLoadingTask} tâche de chargement (.promise, .destroy())
 */
export const openPdf = (bytes) => pdfjs.getDocument({
  data: bytes,
  // Décodeurs des images numérisées (JBIG2, JPEG 2000) et des profils de couleur, servis par l'app
  wasmUrl: new URL('pdfjs/wasm/', document.baseURI).href,
  // Partitions : pas de formulaires ni de scripts
  enableXfa: false,
});

/**
 * Densité de pixels du dessin d'une page : nette sur les écrans haute densité, mais plafonnée
 * pour ne pas dépasser la mémoire des téléphones quand on zoome.
 */
export const MAX_CANVAS_PIXELS = 8_000_000;
export const pageRenderRatio = (cssWidth, cssHeight, deviceRatio = 1) => {
  const area = cssWidth * cssHeight;
  if (!area) return 1;
  return Math.max(0.5, Math.min(deviceRatio || 1, Math.sqrt(MAX_CANVAS_PIXELS / area)));
};

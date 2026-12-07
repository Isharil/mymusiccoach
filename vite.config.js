import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { alphaTab } from '@coderline/alphatab-vite'
import { readFileSync } from 'node:fs'

// La version de package.json est la seule source de vérité :
// elle est affichée dans "À propos" et reprise par android/app/build.gradle
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// Fichiers annexes servis par l'app, choisis un par un pour ne pas alourdir l'app :
// - lecteur de tablatures (alphaTab), sous /alphatab/ : seulement la police de notation au format
//   WOFF2 et la banque de sons compressée (le module alphaTab copierait tous les formats, ~4 Mo)
// - visionneuse PDF (pdf.js), sous /pdfjs/wasm/ : décodeurs des partitions numérisées (JBIG2,
//   JPEG 2000) et des profils de couleur, ~420 Ko
const ALPHATAB_DIST = new URL('./node_modules/@coderline/alphatab/dist/', import.meta.url)
const PDFJS_WASM = new URL('./node_modules/pdfjs-dist/wasm/', import.meta.url)
const WASM = 'application/wasm'
const STATIC_ASSETS = {
  'alphatab/font/Bravura.woff2': { from: new URL('font/Bravura.woff2', ALPHATAB_DIST), type: 'font/woff2' },
  'alphatab/soundfont/sonivox.sf3': { from: new URL('soundfont/sonivox.sf3', ALPHATAB_DIST), type: 'application/octet-stream' },
  'pdfjs/wasm/jbig2.wasm': { from: new URL('jbig2.wasm', PDFJS_WASM), type: WASM },
  'pdfjs/wasm/openjpeg.wasm': { from: new URL('openjpeg.wasm', PDFJS_WASM), type: WASM },
  'pdfjs/wasm/qcms_bg.wasm': { from: new URL('qcms_bg.wasm', PDFJS_WASM), type: WASM },
}
const staticAssets = () => ({
  name: 'mymusiccoach-static-assets',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const asset = STATIC_ASSETS[(req.url || '').split('?')[0].replace(/^\//, '')]
      if (!asset) return next()
      res.setHeader('Content-Type', asset.type)
      res.end(readFileSync(asset.from))
    })
  },
  generateBundle() {
    for (const [fileName, asset] of Object.entries(STATIC_ASSETS)) {
      this.emitFile({ type: 'asset', fileName, source: readFileSync(asset.from) })
    }
  },
})

export default defineConfig({
  plugins: [
    react(),
    // Workers et audio worklet d'alphaTab ; ses fichiers annexes sont copiés par staticAssets
    alphaTab({ assetOutputDir: false }),
    staticAssets(),
  ],
  base: './',
  build: {
    // Le lecteur de tablatures (alphaTab, ~1,2 Mo) est un fichier à part, chargé seulement à
    // l'ouverture d'une tablature. Le fichier principal de l'app doit rester sous 500 Ko.
    chunkSizeWarningLimit: 1300,
  },
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  test: {
    setupFiles: ['./src/test/setup.js'],
  },
})

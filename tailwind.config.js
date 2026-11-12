import colors from 'tailwindcss/colors'
import plugin from 'tailwindcss/plugin'

// Familles de couleurs utilisées par l'app. Leurs nuances passent par des variables CSS
// (--color-<famille>-<nuance>) pour que le thème « contraste élevé » puisse toutes les redéfinir
// d'un coup : les nuances très claires (fonds) deviennent blanches, les autres noires.
const FAMILIES = ['gray', 'purple', 'green', 'blue', 'red', 'indigo', 'orange', 'yellow', 'emerald', 'amber', 'teal', 'sky']
const LIGHTEST_SHADE = 200

const hexToRgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(' ')

const themedColors = Object.fromEntries(FAMILIES.map(family => [
  family,
  Object.fromEntries(Object.keys(colors[family]).map(shade => [shade, `rgb(var(--color-${family}-${shade}) / <alpha-value>)`])),
]))

// Fonds très clairs, blancs en contraste élevé : un bouton sur ce fond reçoit un contour noir
const LIGHT_BACKGROUNDS = FAMILIES.flatMap(family => [50, 100, LIGHTEST_SHADE].map(shade => `.bg-${family}-${shade}`)).join(', ')

const colorVariables = (valueOf) => Object.fromEntries(FAMILIES.flatMap(family =>
  Object.entries(colors[family]).map(([shade, hex]) => [`--color-${family}-${shade}`, valueOf(Number(shade), hex)])
))

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: themedColors,
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ':root': colorVariables((shade, hex) => hexToRgb(hex)),
        // Contraste élevé (noir et blanc), voir aussi index.css
        'html.contrast': colorVariables(shade => (shade <= LIGHTEST_SHADE ? '255 255 255' : '0 0 0')),
        [`html.contrast :is(button, a, label):is(${LIGHT_BACKGROUNDS})`]: { boxShadow: '0 0 0 2px #000' },
      })
    }),
  ],
}

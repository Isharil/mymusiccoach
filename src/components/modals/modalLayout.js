// Fenêtre en boîte centrée (comme l'accordeur et le métronome). Le fond garde une marge de la
// hauteur des barres du téléphone (heure en haut, boutons de navigation en bas) : la boîte, limitée
// à la hauteur restante, ne passe jamais dessous.
export const CENTERED_OVERLAY_CLASS = 'fixed inset-0 bg-black/50 z-50 flex items-center justify-center px-4';
export const CENTERED_OVERLAY_STYLE = {
  paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1rem)',
  paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)',
};
export const CENTERED_BOX_CLASS = 'bg-white dark:bg-gray-800 rounded-3xl shadow-2xl w-full max-w-md max-h-full overflow-y-auto';

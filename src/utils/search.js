// Recherche dans les listes de la bibliothèque, sans tenir compte des majuscules ni des accents

export const normalizeSearch = (text = '') => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Un des textes contient-il la recherche ? (recherche vide : oui) */
export const matchesSearch = (query, ...texts) => {
  const q = normalizeSearch(query.trim());
  return !q || texts.some(text => normalizeSearch(text || '').includes(q));
};

// Le champ de recherche n'apparaît qu'à partir de cette taille de liste
export const SEARCH_MIN_ITEMS = 6;

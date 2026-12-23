// Enregistrements de soi (micro) sur un exercice ou un morceau, pour se réécouter et entendre
// ses progrès.
//
// Chaque prise est stockée sous sa propre clé IndexedDB (mmc_rec_<id>) : { type, data, createdAt },
// data étant le son brut (ArrayBuffer). L'exercice ou le morceau garde la liste
// `recordings: [{ id, date, seconds }]`. Ces fichiers ne vont pas dans les sauvegardes (choix de
// l'utilisateur : ils pèsent environ 1 Mo par minute) : au démarrage, les prises dont le fichier
// manque (données restaurées sur un autre appareil) sont retirées des listes.
import { del, get, keys, set } from 'idb-keyval';

const PREFIX = 'mmc_rec_';

// Au-delà, l'enregistrement s'arrête tout seul
export const MAX_RECORDING_SECONDS = 10 * 60;

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const blobBytes = (blob) => (blob.arrayBuffer ? blob.arrayBuffer() : new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsArrayBuffer(blob);
}));

/** Enregistre une prise et renvoie son id */
export const saveRecording = async (blob) => {
  const id = newId();
  await set(PREFIX + id, { type: blob.type || 'audio/webm', data: await blobBytes(blob), createdAt: Date.now() });
  return id;
};

/** @returns {Promise<Blob|null>} */
export const loadRecording = async (id) => {
  const stored = await get(PREFIX + id);
  return stored ? new Blob([stored.data], { type: stored.type }) : null;
};

export const deleteRecording = (id) => del(PREFIX + id);

const recordingIds = async () =>
  (await keys()).filter(k => typeof k === 'string' && k.startsWith(PREFIX)).map(k => k.slice(PREFIX.length));

/** Supprime toutes les prises (réinitialisation de l'app) */
export const deleteAllRecordings = async () => {
  for (const id of await recordingIds()) await deleteRecording(id);
};

/**
 * Nettoyage au démarrage : supprime les fichiers qu'aucune liste ne référence plus (exercice ou
 * morceau supprimé définitivement), créés avant `createdBefore`, et renvoie l'ensemble des ids
 * dont le fichier existe.
 */
export const cleanRecordings = async (itemLists, createdBefore) => {
  const used = new Set(itemLists.flat().flatMap(item => (item.recordings || []).map(r => r.id)));
  const existing = new Set();
  for (const id of await recordingIds()) {
    if (used.has(id)) {
      existing.add(id);
      continue;
    }
    const stored = await get(PREFIX + id);
    if (!stored?.createdAt || stored.createdAt < createdBefore) await deleteRecording(id);
    else existing.add(id);
  }
  return existing;
};

/**
 * Retire des éléments les prises dont le fichier n'existe pas.
 * @returns {Array|null} la liste corrigée, ou null si rien ne change
 */
export const withoutMissingRecordings = (items, existingIds) => {
  let changed = false;
  const result = items.map(item => {
    if (!item.recordings?.length) return item;
    const kept = item.recordings.filter(r => existingIds.has(r.id));
    if (kept.length === item.recordings.length) return item;
    changed = true;
    return { ...item, recordings: kept };
  });
  return changed ? result : null;
};

/** 75 -> "1:15" */
export const formatSeconds = (seconds) => {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

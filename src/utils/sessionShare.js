// Partage d'une session : fichier JSON (avec les fichiers joints) ou QR code (sans fichiers).
//
// Format partagé (fichier) :
//   { version: '1.0', appName: 'MyMusicCoach', exportDate,
//     workout: { name, duration, category, shortTermGoal?, mediumTermGoal? },
//     exercises: [{ name, duration, sets, category, difficulty, description, baseTempo, ... }],
//     pieces?: [{ title, artist? }] }
//
// QR code : le même contenu sous une forme compacte (clés courtes, sans historique ni fichiers),
// compressé (deflate) et écrit en base64url après le préfixe « MMC1: » (« MMC0: » sans compression,
// si le navigateur ne sait pas compresser).

export const SHARE_APP_NAME = 'MyMusicCoach';
const QR_PREFIX_DEFLATE = 'MMC1:';
const QR_PREFIX_PLAIN = 'MMC0:';

// Au-delà, le QR code devient trop dense pour être lu par une caméra de téléphone
export const MAX_QR_LENGTH = 1800;

/** Vérifie la structure d'un partage reçu */
export const isSharedSession = (data) =>
  !!data && typeof data === 'object' && !!data.version && !!data.workout && Array.isArray(data.exercises);

// ----- Forme compacte -----
const EXERCISE_KEYS = {
  name: 'n', duration: 'd', sets: 's', category: 'c', difficulty: 'l', description: 'x',
  baseTempo: 'b', targetTempo: 't', type: 'y', videoUrl: 'v',
};
const compact = (object, keyMap) => Object.fromEntries(
  Object.entries(keyMap)
    .map(([long, short]) => [short, object[long]])
    .filter(([, value]) => value !== undefined && value !== null && value !== '' && value !== 0 && value !== 'none'),
);
const expand = (object, keyMap) => Object.fromEntries(
  Object.entries(keyMap).filter(([, short]) => short in object).map(([long, short]) => [long, object[short]]),
);

export const toQrPayload = (shared) => ({
  w: compact(shared.workout, { name: 'n', duration: 'd', category: 'c', shortTermGoal: 'g', mediumTermGoal: 'm' }),
  e: shared.exercises.map(ex => compact(ex, EXERCISE_KEYS)),
  ...(shared.pieces?.length && { p: shared.pieces.map(piece => compact(piece, { title: 'n', artist: 'a' })) }),
});

export const fromQrPayload = (payload) => ({
  version: '1.0',
  appName: SHARE_APP_NAME,
  workout: expand(payload.w || {}, { name: 'n', duration: 'd', category: 'c', shortTermGoal: 'g', mediumTermGoal: 'm' }),
  exercises: (payload.e || []).map(ex => ({ type: 'none', sets: '', baseTempo: 0, description: '', ...expand(ex, EXERCISE_KEYS), tempoHistory: [] })),
  pieces: (payload.p || []).map(piece => expand(piece, { title: 'n', artist: 'a' })),
});

// ----- Encodage texte -----
const toBase64Url = (bytes) => {
  let binary = '';
  bytes.forEach(b => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64Url = (text) => {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
};
// Response(bytes).body donne un flux sans passer par Blob.stream() (absent de certains environnements)
const streamBytes = async (bytes, transform) =>
  new Uint8Array(await new Response(new Response(bytes).body.pipeThrough(transform)).arrayBuffer());

const canCompress = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

/** Texte du QR code d'une session partagée */
export const encodeSessionQr = async (shared) => {
  const bytes = new TextEncoder().encode(JSON.stringify(toQrPayload(shared)));
  if (!canCompress()) return QR_PREFIX_PLAIN + toBase64Url(bytes);
  return QR_PREFIX_DEFLATE + toBase64Url(await streamBytes(bytes, new CompressionStream('deflate-raw')));
};

/** Session partagée lue dans un QR code ; null si ce n'est pas un QR code de MyMusicCoach */
export const decodeSessionQr = async (text) => {
  try {
    if (typeof text !== 'string') return null;
    let bytes;
    if (text.startsWith(QR_PREFIX_DEFLATE)) {
      if (!canCompress()) return null;
      bytes = await streamBytes(fromBase64Url(text.slice(QR_PREFIX_DEFLATE.length)), new DecompressionStream('deflate-raw'));
    } else if (text.startsWith(QR_PREFIX_PLAIN)) {
      bytes = fromBase64Url(text.slice(QR_PREFIX_PLAIN.length));
    } else {
      return null;
    }
    const shared = fromQrPayload(JSON.parse(new TextDecoder().decode(bytes)));
    return shared.workout.name && shared.exercises.length + shared.pieces.length > 0 ? shared : null;
  } catch {
    return null;
  }
};

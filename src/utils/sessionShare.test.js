import { describe, expect, it } from 'vitest';
import { decodeSessionQr, encodeSessionQr, fromQrPayload, isSharedSession, MAX_QR_LENGTH, toQrPayload } from './sessionShare';

const shared = {
  version: '1.0',
  appName: 'MyMusicCoach',
  workout: { name: 'Routine', duration: '15 min', category: 'Technique', shortTermGoal: 'Jouer propre' },
  exercises: [
    { name: 'Gammes', duration: '10 min', sets: '3 séries', category: 'Gammes', difficulty: 'Débutant', description: 'Deux octaves',
      baseTempo: 60, targetTempo: 90, type: 'video', videoUrl: 'https://youtu.be/abc', tempoHistory: [{ date: '2026-10-01', tempo: 70 }] },
    { name: 'Lecture', duration: '5 min', sets: '', category: 'Théorie', difficulty: 'Avancé', description: '', baseTempo: 0, type: 'none' },
  ],
  pieces: [{ title: 'Romance', artist: 'Anonyme' }],
};

describe('partage de session par QR code', () => {
  it("garde l'essentiel de la session, sans l'historique de tempo", () => {
    const back = fromQrPayload(toQrPayload(shared));
    expect(back.workout).toEqual(shared.workout);
    expect(back.exercises[0]).toEqual({ ...shared.exercises[0], tempoHistory: [] });
    expect(back.exercises[1]).toMatchObject({ name: 'Lecture', sets: '', baseTempo: 0, type: 'none', description: '' });
    expect(back.pieces).toEqual(shared.pieces);
    expect(isSharedSession(back)).toBe(true);
  });

  it('encode puis relit le texte du QR code, compressé', async () => {
    const text = await encodeSessionQr(shared);
    expect(text).toMatch(/^MMC[01]:[\w-]+$/);
    expect(text.length).toBeLessThan(MAX_QR_LENGTH);
    const back = await decodeSessionQr(text);
    expect(back.workout.name).toBe('Routine');
    expect(back.exercises.map(ex => ex.name)).toEqual(['Gammes', 'Lecture']);
  });

  it("refuse un QR code qui ne vient pas de l'app ou qui est abîmé", async () => {
    expect(await decodeSessionQr('https://example.com')).toBeNull();
    expect(await decodeSessionQr('MMC1:pas-valide')).toBeNull();
    expect(await decodeSessionQr('MMC0:')).toBeNull();
    expect(await decodeSessionQr(null)).toBeNull();
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { clear, keys } from 'idb-keyval';
import { cleanRecordings, formatSeconds, loadRecording, saveRecording, withoutMissingRecordings } from './recordings';

describe('enregistrements de soi', () => {
  beforeEach(() => clear());

  it('enregistre une prise et la relit avec son type', async () => {
    const id = await saveRecording(new Blob(['son'], { type: 'audio/webm' }));
    const blob = await loadRecording(id);
    expect(blob.type).toBe('audio/webm');
    expect(await blob.text()).toBe('son');
    expect(await loadRecording('absent')).toBeNull();
  });

  it('supprime les fichiers orphelins anciens et garde ceux qui sont utilisés ou récents', async () => {
    const used = await saveRecording(new Blob(['a']));
    const orphan = await saveRecording(new Blob(['b']));
    const later = Date.now() + 1000;
    const existing = await cleanRecordings([[{ id: 1, recordings: [{ id: used }] }], []], later);
    expect([...existing]).toEqual([used]);
    expect(await keys()).toEqual([`mmc_rec_${used}`]);

    // Un fichier créé après le début du nettoyage est gardé : son exercice n'est peut-être pas encore enregistré
    const fresh = await saveRecording(new Blob(['c']));
    const kept = await cleanRecordings([[]], 0);
    expect(kept.has(fresh)).toBe(true);
    expect(orphan).not.toBe(fresh);
  });

  it('retire des listes les prises dont le fichier manque', () => {
    const items = [
      { id: 1, recordings: [{ id: 'a' }, { id: 'gone' }] },
      { id: 2 },
    ];
    expect(withoutMissingRecordings(items, new Set(['a']))).toEqual([{ id: 1, recordings: [{ id: 'a' }] }, { id: 2 }]);
    expect(withoutMissingRecordings(items.slice(1), new Set())).toBeNull();
  });

  it('affiche une durée en minutes et secondes', () => {
    expect(formatSeconds(75)).toBe('1:15');
    expect(formatSeconds(5)).toBe('0:05');
  });
});

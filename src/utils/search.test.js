import { describe, it, expect } from 'vitest';
import { matchesSearch } from './search';

describe('matchesSearch', () => {
  it('ignore les majuscules et les accents', () => {
    expect(matchesSearch('ECHAUFF', 'Échauffement technique')).toBe(true);
    expect(matchesSearch('albéniz', 'Asturias', 'Albeniz')).toBe(true);
    expect(matchesSearch('blues', 'Asturias', undefined)).toBe(false);
  });

  it('accepte tout avec une recherche vide', () => {
    expect(matchesSearch('  ', 'Asturias')).toBe(true);
  });
});

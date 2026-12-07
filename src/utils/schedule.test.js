import { describe, it, expect } from 'vitest';
import {
  emptySchedule, getMonthWeeks, getScheduledWorkoutIds, getWeekDays, hasPlannedSessions, isDayModified,
  isWeekSchedule, normalizeSchedule, removeWorkoutFromSchedule, resetDay, setDayWorkouts, setWeekdayWorkouts,
} from './schedule';
import { toLocalDateStr } from './practiceStats';

const d = (str) => { const [y, m, day] = str.split('-').map(Number); return new Date(y, m - 1, day); };
const days = (list) => list.map(toLocalDateStr);

// Semaine type : lundi -> 1, mercredi -> 1 et 2
const schedule = {
  week: { lundi: [1], mardi: [], mercredi: [1, 2], jeudi: [], vendredi: [], samedi: [], dimanche: [] },
  overrides: {},
};

describe('normalizeSchedule', () => {
  it('garde un planning déjà au nouveau format', () => {
    expect(normalizeSchedule(schedule)).toBe(schedule);
  });

  it("convertit l'ancien cycle de 4 semaines : la semaine en cours devient la semaine type", () => {
    const old = {
      semaine1: { lundi: [1], mardi: null, mercredi: 2 },
      semaine2: { lundi: [], jeudi: [3, 4] },
      semaine3: {},
      semaine4: {},
    };
    // Cycle commencé le lundi 12 octobre 2026 : le 21 octobre est en semaine 2
    const converted = normalizeSchedule(old, { cycleStartDate: '2026-10-12', today: d('2026-10-21') });
    expect(converted.week).toEqual({ lundi: [], mardi: [], mercredi: [], jeudi: [3, 4], vendredi: [], samedi: [], dimanche: [] });
    expect(converted.overrides).toEqual({});
    expect(isWeekSchedule(converted)).toBe(true);

    // Semaine 1 (et anciennes valeurs : nombre seul, null)
    expect(normalizeSchedule(old, { cycleStartDate: '2026-10-12', today: d('2026-10-12') }).week)
      .toMatchObject({ lundi: [1], mardi: [], mercredi: [2] });
    // Sans date de début du cycle : semaine 1
    expect(normalizeSchedule(old, { today: d('2026-10-21') }).week.lundi).toEqual([1]);
  });

  it('renvoie un planning vide pour une valeur inattendue', () => {
    expect(normalizeSchedule(null)).toEqual(emptySchedule());
    expect(normalizeSchedule([1, 2])).toEqual(emptySchedule());
  });
});

describe('getScheduledWorkoutIds', () => {
  it('suit la semaine type toutes les semaines', () => {
    expect(getScheduledWorkoutIds(schedule, d('2026-10-12'))).toEqual([1]); // lundi
    expect(getScheduledWorkoutIds(schedule, d('2026-10-13'))).toEqual([]); // mardi
    expect(getScheduledWorkoutIds(schedule, d('2026-12-16'))).toEqual([1, 2]); // mercredi, 2 mois plus tard
  });

  it("utilise la liste d'un jour modifié, même vide", () => {
    const changed = { ...schedule, overrides: { '2026-10-12': [], '2026-10-13': [2] } };
    expect(getScheduledWorkoutIds(changed, d('2026-10-12'))).toEqual([]);
    expect(getScheduledWorkoutIds(changed, d('2026-10-13'))).toEqual([2]);
    expect(getScheduledWorkoutIds(changed, d('2026-10-19'))).toEqual([1]); // le lundi suivant n'est pas touché
  });
});

describe('modifications', () => {
  it("modifie un seul jour, puis revient à la semaine type", () => {
    const monday = d('2026-10-12');
    const changed = setDayWorkouts(schedule, monday, [1, 3]);
    expect(isDayModified(changed, monday)).toBe(true);
    expect(getScheduledWorkoutIds(changed, monday)).toEqual([1, 3]);
    expect(changed.week).toBe(schedule.week);

    // Retour à la même liste que la semaine type : le jour n'est plus marqué
    expect(isDayModified(setDayWorkouts(changed, monday, [1]), monday)).toBe(false);
    expect(isDayModified(resetDay(changed, monday), monday)).toBe(false);
  });

  it('modifie la semaine type', () => {
    const changed = setWeekdayWorkouts(schedule, 'mardi', [4]);
    expect(getScheduledWorkoutIds(changed, d('2026-10-13'))).toEqual([4]);
    expect(schedule.week.mardi).toEqual([]);
  });

  it('retire une session supprimée de tout le planning', () => {
    const changed = removeWorkoutFromSchedule({ ...schedule, overrides: { '2026-10-13': [1, 3] } }, 1);
    expect(changed.week.lundi).toEqual([]);
    expect(changed.week.mercredi).toEqual([2]);
    expect(changed.overrides['2026-10-13']).toEqual([3]);
  });

  it('sait si des sessions existantes sont prévues', () => {
    expect(hasPlannedSessions(schedule, new Set([2]))).toBe(true);
    expect(hasPlannedSessions(schedule, new Set([9]))).toBe(false);
    expect(hasPlannedSessions({ week: {}, overrides: { '2026-10-13': [9] } }, new Set([9]))).toBe(true);
  });
});

describe('calendrier', () => {
  it('donne les jours de la semaine, du lundi au dimanche', () => {
    expect(days(getWeekDays(d('2026-10-15')))).toEqual([
      '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18',
    ]);
    // Un dimanche appartient à la semaine qui a commencé le lundi précédent
    expect(toLocalDateStr(getWeekDays(d('2026-10-18'))[0])).toBe('2026-10-12');
  });

  it('couvre un mois entier par semaines complètes', () => {
    const weeks = getMonthWeeks(2026, 11); // décembre 2026 : du mardi 1er au jeudi 31
    expect(weeks).toHaveLength(5);
    expect(toLocalDateStr(weeks[0][0])).toBe('2026-11-30');
    expect(toLocalDateStr(weeks.at(-1)[6])).toBe('2027-01-03');
    // Février 2027 commence un lundi et compte 28 jours : 4 semaines pile
    expect(getMonthWeeks(2027, 1)).toHaveLength(4);
    // Changement d'heure (fin octobre) : pas de jour sauté ni doublé
    expect(getMonthWeeks(2026, 9).flat().map(toLocalDateStr)).toContain('2026-10-25');
    expect(new Set(getMonthWeeks(2026, 9).flat().map(toLocalDateStr)).size).toBe(35);
  });
});

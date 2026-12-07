// Planning des sessions : une semaine type qui se répète, et des jours modifiés à la main.
//
// Format enregistré (clé mmc_weeklySchedule) :
//   {
//     week: { lundi: [ids], mardi: [], ..., dimanche: [] },  // semaine type
//     overrides: { '2026-12-08': [ids] },                     // jours modifiés : liste complète du jour
//   }
// Un jour modifié remplace la semaine type pour cette date seulement ([] : jour de repos).
//
// Ancien format (jusqu'à la 1.15) : cycle de 4 semaines { semaine1: { lundi: [ids] | id | null, ... }, ... }.
// Il est converti au chargement : la semaine du cycle en cours devient la semaine type.
import { daysBetween, getDayKey, parseLocalDate, toLocalDateStr } from './practiceStats';

// Jours de la semaine type, du lundi au dimanche (ordre d'affichage)
export const WEEKDAY_KEYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
// Clés de traduction correspondantes (schedule.dayNames.*)
export const WEEKDAY_NAME_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export const emptyWeek = () => Object.fromEntries(WEEKDAY_KEYS.map(day => [day, []]));
export const emptySchedule = () => ({ week: emptyWeek(), overrides: {} });

// Liste d'identifiants (anciennes valeurs : nombre seul ou null)
const toIds = (value) => {
  if (Array.isArray(value)) return value.filter(id => id !== null && id !== undefined);
  return value === null || value === undefined ? [] : [value];
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Semaine du cycle de 4 semaines (1-4) d'une date, pour convertir l'ancien format
const cycleWeekNumber = (date, cycleStartDate) => {
  if (!cycleStartDate) return 1;
  const diffDays = daysBetween(parseLocalDate(cycleStartDate), date);
  return ((Math.floor(diffDays / 7) % 4 + 4) % 4) + 1;
};

/** Le planning est-il déjà au format semaine type ? */
export const isWeekSchedule = (schedule) => isObject(schedule) && isObject(schedule.week) && isObject(schedule.overrides);

/**
 * Planning au format semaine type. Un planning déjà à ce format est rendu tel quel (même objet).
 * @param {Object} schedule - planning enregistré (ancien ou nouveau format)
 * @param {{ cycleStartDate?: string, today?: Date }} [options] - pour convertir l'ancien format
 */
export const normalizeSchedule = (schedule, { cycleStartDate = '', today = new Date() } = {}) => {
  if (isWeekSchedule(schedule)) return schedule;
  if (!isObject(schedule)) return emptySchedule();
  const currentWeek = schedule[`semaine${cycleWeekNumber(today, cycleStartDate)}`];
  const week = emptyWeek();
  if (isObject(currentWeek)) {
    for (const day of WEEKDAY_KEYS) week[day] = toIds(currentWeek[day]);
  }
  return { week, overrides: {} };
};

/** Identifiants des sessions prévues à une date (jour modifié, sinon semaine type) */
export const getScheduledWorkoutIds = (schedule, date) => {
  const override = schedule?.overrides?.[toLocalDateStr(date)];
  if (override) return toIds(override);
  return toIds(schedule?.week?.[getDayKey(date)]);
};

/** Cette date a-t-elle été modifiée à la main (différente de la semaine type) ? */
export const isDayModified = (schedule, date) => Boolean(schedule?.overrides?.[toLocalDateStr(date)]);

/**
 * Au moins une session existante est-elle prévue quelque part (semaine type ou jour modifié) ?
 * Sans aucune session prévue, il n'y a pas de « jour de repos » (série, rappels).
 */
export const hasPlannedSessions = (schedule, existingIds) => [
  ...Object.values(schedule?.week || {}),
  ...Object.values(schedule?.overrides || {}),
].some(ids => toIds(ids).some(id => existingIds.has(id)));

const sameIds = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * Sessions d'une date précise. Si la liste redevient celle de la semaine type, le jour n'est plus
 * marqué comme modifié.
 */
export const setDayWorkouts = (schedule, date, ids) => {
  const dateStr = toLocalDateStr(date);
  const { [dateStr]: _previous, ...overrides } = schedule.overrides;
  if (!sameIds(ids, toIds(schedule.week[getDayKey(date)]))) overrides[dateStr] = ids;
  return { ...schedule, overrides };
};

/** Annule les modifications d'une date : elle reprend la semaine type */
export const resetDay = (schedule, date) => {
  const { [toLocalDateStr(date)]: _removed, ...overrides } = schedule.overrides;
  return { ...schedule, overrides };
};

/** Sessions d'un jour de la semaine type ('lundi', ...) */
export const setWeekdayWorkouts = (schedule, day, ids) => ({
  ...schedule,
  week: { ...schedule.week, [day]: ids },
});

/** Retire une session de tout le planning (semaine type et jours modifiés) */
export const removeWorkoutFromSchedule = (schedule, workoutId) => ({
  week: Object.fromEntries(Object.entries(schedule.week).map(([day, ids]) => [day, toIds(ids).filter(id => id !== workoutId)])),
  overrides: Object.fromEntries(Object.entries(schedule.overrides).map(([date, ids]) => [date, toIds(ids).filter(id => id !== workoutId)])),
});

/** Les 7 jours (lundi à dimanche) de la semaine d'une date */
export const getWeekDays = (date) => {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
};

/**
 * Semaines (lundi à dimanche) qui couvrent un mois, pour la grille du calendrier.
 * @param {number} year
 * @param {number} month - 0 à 11
 * @returns {Date[][]} 4 à 6 semaines de 7 jours (avec des jours des mois voisins)
 */
export const getMonthWeeks = (year, month) => {
  const weeks = [];
  let monday = getWeekDays(new Date(year, month, 1))[0];
  const lastDay = new Date(year, month + 1, 0);
  while (monday <= lastDay) {
    const days = getWeekDays(monday);
    weeks.push(days);
    monday = new Date(days[6].getFullYear(), days[6].getMonth(), days[6].getDate() + 1);
  }
  return weeks;
};

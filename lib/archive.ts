import type { FeaturedArchiveCase } from '@/types/featured';
import { getFeaturedGame } from './featuredStorage';
import { dayNumberToDate, weekStart } from './gameLogic';
import { getGameState } from './localStorage';
import { IS_REHEARSAL } from './rehearsal';
import { getDisplayFeaturedStatistics, getDisplayStatistics } from './sync/display';

/** What the archive page shows: the player's finished games, and the calendar around them. It only reads. */

// ── The player's games ───────────────────────────────────────────────────────

/** A finished game. */
export interface Outcome {
  won: boolean;
  guesses: number;
}

export interface ArchiveProgress {
  /** Finished dailies by day number. */
  days: ReadonlyMap<number, Outcome>;
  /** Finished Featured Cases by case number. */
  cases: ReadonlyMap<number, Outcome>;
  streak: number;
  weeklyStreak: number;
}

export const NO_PROGRESS: ArchiveProgress = { days: new Map(), cases: new Map(), streak: 0, weeklyStreak: 0 };

export function readFinishedDays(today: number): ReadonlyMap<number, Outcome> {
  const days = new Map<number, Outcome>();
  for (let day = 0; day <= today; day++) {
    const game = getGameState(day);
    if (game?.isComplete) days.set(day, { won: game.isWon, guesses: game.guesses.length });
  }
  return days;
}

export function readArchiveProgress(today: number, cases: FeaturedArchiveCase[], lastDaily = today): ArchiveProgress {
  const finishedCases = new Map<number, Outcome>();
  for (const { case_number } of cases) {
    const game = getFeaturedGame(case_number);
    if (game?.finished) finishedCases.set(case_number, { won: game.won, guesses: game.guesses.length });
  }
  return {
    days: readFinishedDays(lastDaily),
    cases: finishedCases,
    streak: getDisplayStatistics().currentStreak,
    weeklyStreak: getDisplayFeaturedStatistics(today).weeklyStreak,
  };
}

/** The newest case that is out. Only the rehearsal's list has later ones. */
export const getNewestReleased = (cases: FeaturedArchiveCase[], today: number) =>
  IS_REHEARSAL ? cases.find(({ release_day }) => release_day <= today) : cases[0];

export const countWins = (outcomes: ReadonlyMap<number, Outcome>) => [...outcomes.values()].filter(({ won }) => won).length;

/** "3/6", "Missed" or "Play". */
export const caseStatus = (outcome: Outcome | undefined) => (!outcome ? 'Play' : outcome.won ? `${outcome.guesses}/6` : 'Missed');

/** A case's colour. A missed one is as dark as an unplayed daily, so that it still looks open to a tap. */
export const caseFill = (outcome: Outcome | undefined) => (outcome && !outcome.won ? 'bg-panel' : 'bg-case-bar');

// ── The calendar ─────────────────────────────────────────────────────────────

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SHORT: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };

/** Day numbers are midnight in New York, which is the same date in UTC whatever the player's time zone. */
export const formatDay = (day: number, options = SHORT) =>
  dayNumberToDate(day).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });

/** "Nov 29 – Dec 5". The first week starts on the first puzzle's Monday. */
export const formatWeek = (sunday: number) => `${formatDay(Math.max(sunday, 0))} – ${formatDay(sunday + 6)}`;

/** The Sunday of every week so far, newest first. */
export function getWeeks(today: number): number[] {
  const sundays = [];
  for (let sunday = weekStart(today); sunday >= weekStart(0); sunday -= 7) sundays.push(sunday);
  return sundays;
}

/** Months are counted from December 2025, the month of the first puzzle. */
export function monthOf(day: number): number {
  const date = dayNumberToDate(day);
  return (date.getUTCFullYear() - 2025) * 12 + date.getUTCMonth() - 11;
}

const firstDateOf = (month: number) => new Date(Date.UTC(2025, 11 + month, 1));

/** The day number of the month's 1st. Negative for December 2025, which began before the first puzzle. */
export const firstDayOf = (month: number) => (firstDateOf(month).getTime() - Date.UTC(2025, 11, 29)) / 86_400_000;

export function formatMonth(month: number, options: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }): string {
  return firstDateOf(month).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
}

/** The Sunday of every week that has a day in this month. */
export function getMonthWeeks(month: number): number[] {
  const sundays = [];
  const first = firstDayOf(month);
  for (let sunday = first - firstDateOf(month).getUTCDay(); sunday < firstDayOf(month + 1); sunday += 7) sundays.push(sunday);
  return sundays;
}

/**
 * The months to offer as shortcuts: the year of this month, with the last month of the year before and
 * the first of the year after as the way to those years. So the row never grows past 14.
 */
export function getMonthShortcuts(month: number, newest: number): number[] {
  const january = Math.floor((month - 1) / 12) * 12 + 1;
  return Array.from({ length: 14 }, (_, i) => january - 1 + i).filter((m) => m >= 0 && m <= newest);
}

import { getDayNumber, isFeaturedLive, weekStart } from './gameLogic';
import type { FeaturedGuess } from '@/types/featured';

/**
 * What the device keeps about the weekly Featured Case (FEATURED_PLAN.md §4.2). All three keys are its
 * own: nothing here reads or writes a key of the daily game.
 */
const CASE_PREFIX = 'radiordle_featured_case_';
const STATISTICS_KEY = 'radiordle_featured_statistics';
const PROMPTS_KEY = 'radiordle_featured_prompts';

/** Null when there is nothing saved, it can't be read, or the browser blocks storage. */
function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** Returns false when storage is full or blocked. The game then goes on, and lasts until the page closes. */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error('Error saving the Featured Case:', error);
    return false;
  }
}

// ── Games ────────────────────────────────────────────────────────────────────

export interface FeaturedGame {
  /** The case's Sunday, so that the stats can be worked out from the saved games alone. */
  releaseDay: number;
  guesses: FeaturedGuess[];
  /** When the page was opened for the first guess, in milliseconds. */
  startedAt: number;
  /** The same moment as an Eastern day number. It decides whether the game counts as played live. */
  startedDay: number;
  finished: boolean;
  won: boolean;
  /** The picture on screen, by number, because uploading a case again gives its pictures new ids. */
  lastPictureNo?: number;
  /** The image each picture was left on, counted from 0. A picture not opened yet isn't here. */
  slices: Record<number, number>;
}

export function getFeaturedGame(caseNumber: number): FeaturedGame | null {
  const game = read<FeaturedGame>(CASE_PREFIX + caseNumber);
  return Array.isArray(game?.guesses) && game.slices ? game : null;
}

/**
 * Whether the game was started in the case's own week, however late it was finished. A device whose
 * clock runs behind can say the case isn't out yet, and that counts as its first day.
 */
export const isPlayedLive = ({ releaseDay, startedDay }: Pick<FeaturedGame, 'releaseDay' | 'startedDay'>) =>
  isFeaturedLive(releaseDay, Math.max(startedDay, releaseDay));

/**
 * Saves a game, and the new stats when that finishes it. Returns false when it already had a result.
 *
 * The case can be open in two tabs. A result never changes once it is saved, and a tab that is
 * behind doesn't undo the guesses made in the other one.
 */
export function saveFeaturedGame(caseNumber: number, game: FeaturedGame): boolean {
  const key = CASE_PREFIX + caseNumber;
  const saved = getFeaturedGame(caseNumber);
  if (saved?.finished) {
    write(key, { ...saved, lastPictureNo: game.lastPictureNo, slices: game.slices });
    return false;
  }
  const isBehind = saved !== null && !game.finished && game.guesses.length < saved.guesses.length;
  if (!isBehind && write(key, game) && game.finished) write(STATISTICS_KEY, workOutStatistics(getOutcomes()));
  return true;
}

// ── Stats ────────────────────────────────────────────────────────────────────

/** A finished game, as far as the stats go. */
export interface FeaturedOutcome {
  releaseDay: number;
  won: boolean;
  guessCount: number;
  playedLive: boolean;
}

export interface FeaturedStatistics {
  played: number;
  won: number;
  /** Wins on guess 1 to 6. */
  distribution: number[];
  weeklyStreak: number;
  bestWeeklyStreak: number;
  lastLiveSolvedRelease: number | null;
}

/** The outcome of every finished game on this device. */
function getOutcomes(): FeaturedOutcome[] {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(CASE_PREFIX))
    .flatMap((key) => {
      const game = getFeaturedGame(Number(key.slice(CASE_PREFIX.length)));
      if (!game?.finished) return [];
      return [{ releaseDay: game.releaseDay, won: game.won, guessCount: game.guesses.length, playedLive: isPlayedLive(game) }];
    });
}

/**
 * The stats after these games, in whatever order they were finished: a game started on Saturday can
 * end after the next case has been solved.
 *
 * The streak counts weeks in a row whose case was solved live (§3.5). Losing one or missing a week
 * ends it. Games from the archive count as played and won, and never touch it.
 */
export function workOutStatistics(outcomes: FeaturedOutcome[]): FeaturedStatistics {
  const stats: FeaturedStatistics = {
    played: outcomes.length,
    won: 0,
    distribution: [0, 0, 0, 0, 0, 0],
    weeklyStreak: 0,
    bestWeeklyStreak: 0,
    lastLiveSolvedRelease: null,
  };
  for (const { releaseDay, won, guessCount, playedLive } of [...outcomes].sort((a, b) => a.releaseDay - b.releaseDay)) {
    if (won) {
      stats.won += 1;
      stats.distribution[guessCount - 1] += 1;
    }
    if (!playedLive) continue;
    if (!won) {
      stats.weeklyStreak = 0;
      continue;
    }
    const isNextWeek = stats.lastLiveSolvedRelease === releaseDay - 7;
    stats.weeklyStreak = isNextWeek ? stats.weeklyStreak + 1 : 1;
    stats.bestWeeklyStreak = Math.max(stats.bestWeeklyStreak, stats.weeklyStreak);
    stats.lastLiveSolvedRelease = releaseDay;
  }
  return stats;
}

/** The player's stats today. What is saved is from their last game. */
export const getFeaturedStatistics = (today = getDayNumber()): FeaturedStatistics =>
  getFeaturedStatisticsOn(today, read<FeaturedStatistics>(STATISTICS_KEY) ?? workOutStatistics([]));

/** What these stats have become by this day, because a week can have been missed since the last game. */
export function getFeaturedStatisticsOn(today: number, stats: FeaturedStatistics): FeaturedStatistics {
  const { lastLiveSolvedRelease } = stats;
  // This week's case can still be solved, so last week's keeps the streak alive
  const isAlive = lastLiveSolvedRelease !== null && lastLiveSolvedRelease >= weekStart(today) - 7;
  return isAlive ? stats : { ...stats, weeklyStreak: 0 };
}

// ── Popups ───────────────────────────────────────────────────────────────────

/** What the popups remember (§6.12). */
export interface FeaturedPrompts {
  featureSeen: boolean;
  lastReminderCase: number;
  remindersOff: boolean;
}

export const getFeaturedPrompts = (): FeaturedPrompts => ({
  featureSeen: false,
  lastReminderCase: 0,
  remindersOff: false,
  ...read<Partial<FeaturedPrompts>>(PROMPTS_KEY),
});

export const saveFeaturedPrompts = (prompts: FeaturedPrompts) => write(PROMPTS_KEY, prompts);

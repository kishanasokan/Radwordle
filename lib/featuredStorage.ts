import { getDayNumber, isFeaturedLive, weekStart } from './gameLogic';
import type { FeaturedGuess, FeaturedPlayerResult } from '@/types/featured';

/**
 * What the device keeps about the weekly Featured Case (FEATURED_PLAN.md §4.2). The keys are its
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
  /** Finished on another device of the player and brought here by sync, so not in this device's own stats. */
  fromOtherDevice?: true;
}

export function getFeaturedGame(caseNumber: number): FeaturedGame | null {
  const game = read<FeaturedGame>(CASE_PREFIX + caseNumber);
  return Array.isArray(game?.guesses) && game.slices ? game : null;
}

/** Every case on this device that was opened. */
export const getFeaturedGames = (): { caseNumber: number; game: FeaturedGame }[] =>
  Object.keys(localStorage)
    .filter((key) => key.startsWith(CASE_PREFIX))
    .flatMap((key) => {
      const caseNumber = Number(key.slice(CASE_PREFIX.length));
      const game = getFeaturedGame(caseNumber);
      return game ? [{ caseNumber, game }] : [];
    });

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

/** The outcome of every game that was finished on this device. */
const getOutcomes = (): FeaturedOutcome[] =>
  getFeaturedGames()
    .filter(({ game }) => game.finished && !game.fromOtherDevice)
    .map(({ game }) => ({ releaseDay: game.releaseDay, won: game.won, guessCount: game.guesses.length, playedLive: isPlayedLive(game) }));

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

// ── Putting back what was lost ───────────────────────────────────────────────

/** Whether this device knows the player's stats, even if they are all 0. */
export const hasFeaturedStatistics = () => read(STATISTICS_KEY) !== null;

/** How often each case was put back on this page. */
const restores = new Map<number, number>();
const onRestore = new Set<() => void>();

function tellRestored(caseNumbers: number[]) {
  for (const caseNumber of caseNumbers) restores.set(caseNumber, getFeaturedRestores(caseNumber) + 1);
  onRestore.forEach((update) => update());
}

/** For useSyncExternalStore: goes up when this case is put back or arrives from another device, so its open page can show it. */
export const getFeaturedRestores = (caseNumber: number) => restores.get(caseNumber) ?? 0;
export function subscribeToFeaturedRestores(update: () => void) {
  onRestore.add(update);
  return () => void onRestore.delete(update);
}

/**
 * Puts back finished games that this device no longer has, and works out the stats again. A case with a
 * guess on this device stays as it is. Returns whether any game came back.
 *
 * The database gives how a game ended and not its guesses. So they come back without a name, and a
 * close one as wrong.
 */
export function restoreFeaturedGames(results: FeaturedPlayerResult[]): boolean {
  const restored = results.filter(({ case_number, release_day, won, guess_count, played_live, played_at }) => {
    const saved = getFeaturedGame(case_number);
    if (saved?.guesses.length) return false;
    const guesses = Array.from({ length: guess_count }, (_, i): FeaturedGuess => ({
      name: '',
      result: won && i === guess_count - 1 ? 'correct' : 'incorrect',
    }));
    const game: FeaturedGame = {
      releaseDay: release_day,
      guesses,
      // Only the end is known. The day decides whether it counts as played live
      startedAt: Date.parse(played_at),
      startedDay: played_live ? release_day : release_day + 7,
      finished: true,
      won,
      lastPictureNo: saved?.lastPictureNo,
      slices: saved?.slices ?? {},
    };
    return write(CASE_PREFIX + case_number, game);
  });
  // Also when nothing was lost: with zeros saved, the site doesn't look again. Stats that are there stay
  if (restored.length > 0 || !hasFeaturedStatistics()) write(STATISTICS_KEY, workOutStatistics(getOutcomes()));
  if (restored.length === 0) return false;
  tellRestored(restored.map(({ case_number }) => case_number));
  return true;
}

/**
 * Saves a game that sync brought: a case this device doesn't have, or one it hasn't finished and that
 * went further elsewhere. A finished case keeps its result. It only gets the names of its guesses, if they
 * were lost and this is the same result. Returns whether it wrote anything.
 */
export function placeFeaturedGame(caseNumber: number, game: FeaturedGame): boolean {
  const key = CASE_PREFIX + caseNumber;
  const saved = getFeaturedGame(caseNumber);
  if (!saved && localStorage.getItem(key) !== null) return false; // it can't be read
  const { guesses, finished, won } = game;
  const hasNames = ({ guesses }: FeaturedGame) => guesses.every(({ name }) => name);

  let next: FeaturedGame = { ...game, lastPictureNo: saved?.lastPictureNo, slices: saved?.slices ?? {} };
  if (saved?.finished) {
    const isSameResult = finished && won === saved.won && guesses.length === saved.guesses.length;
    if (!isSameResult || hasNames(saved) || !hasNames(game)) return false;
    next = { ...saved, guesses };
  } else if (saved && !finished && guesses.length <= saved.guesses.length) return false;
  if (!write(key, next)) return false;

  // Only this device's own cases count in its stats
  if (finished && !next.fromOtherDevice) write(STATISTICS_KEY, workOutStatistics(getOutcomes()));
  tellRestored([caseNumber]);
  return true;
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

import { lastOpenDay } from '@/lib/rehearsal';
import {
  getFeaturedStatisticsOn,
  isPlayedLive,
  workOutStatistics,
  type FeaturedGame,
  type FeaturedStatistics,
} from '@/lib/featuredStorage';
import { easternDay, getDayNumber } from '@/lib/gameLogic';
import type { ArchiveStatistics, Statistics } from '@/lib/localStorage';
import type { GameResult } from '@/lib/statsCalculation';

/**
 * How one player's progress on several devices becomes one set of numbers (FEATURED_PLAN.md §9.3).
 *
 * Devices and the server only keep facts: what each device had when it connected, and every game.
 * Everything shown is worked out from those here, so it doesn't matter in which order they arrive, or
 * how often. No rule may take progress away: where the facts leave a doubt, the player gets more.
 *
 * Nothing here may read or write storage, or use the network.
 */

// ── Facts ────────────────────────────────────────────────────────────────────

/** What a device had when it connected. It adds one each time it connects, and they never change. */
export interface StartingPoint {
  /** The device's player hash. It is only a label here, and never gives access. */
  playerHash: string;
  /** In milliseconds. */
  connectedAt: number;
  daily: Statistics;
  archive: ArchiveStatistics;
  /** The one part that is kept up to date: all the guess time this device has counted, in seconds. */
  guessTime: { seconds: number; guesses: number };
}

/** Game days saved before sync existed don't say how they were played. See findModes. */
export type DayMode = 'daily' | 'archive' | 'unknown';

interface Progress {
  finished: boolean;
  won: boolean;
  guessCount: number;
}

/** A daily puzzle on one device, played on its day or from the archive. */
export interface DayGame extends Progress {
  playerHash: string;
  mode: DayMode;
  day: number;
  /** In milliseconds. Null when it isn't known, which is only so for games from before sync existed. */
  finishedAt: number | null;
  /** True for a game that was sent along with a starting point, because it was finished before that. */
  beforeStart: boolean;
}

/** A Featured Case on one device. */
export interface CaseGame extends Progress, Pick<FeaturedGame, 'releaseDay' | 'startedDay'> {
  caseNumber: number;
}

export interface SyncFacts {
  startingPoints: StartingPoint[];
  /** Of devices that have a starting point. */
  days: DayGame[];
  cases: CaseGame[];
}

// ── Combining ────────────────────────────────────────────────────────────────

export interface CombinedProgress {
  daily: Statistics;
  archive: ArchiveStatistics;
  featured: FeaturedStatistics;
}

export function combineProgress({ startingPoints, days, cases }: SyncFacts, today = getDayNumber()): CombinedProgress {
  const finished = days.filter((game) => game.finished);
  return {
    daily: { ...combineCounts('daily', startingPoints, finished), ...combineStreaks(startingPoints, finished), ...combineGuessTime(startingPoints) },
    archive: combineCounts('archive', startingPoints, finished),
    featured: getFeaturedStatisticsOn(today, combineCases(cases)),
  };
}

/**
 * The version of one game to go by, out of those on several devices: a finished one, then a win, then
 * the fewest guesses. Of unfinished ones it is the one with the most guesses.
 */
export const furthestGame = <T extends Progress>([first, ...rest]: T[]): T =>
  rest.reduce((best, game) => (isFurther(game, best) ? game : best), first);

function isFurther(a: Progress, b: Progress): boolean {
  if (a.finished !== b.finished) return a.finished;
  if (!a.finished) return a.guessCount > b.guessCount;
  return a.won === b.won ? a.guessCount < b.guessCount : a.won;
}

function groupBy<T>(items: T[], getKey: (item: T) => string | number): T[][] {
  const groups = new Map<string | number, T[]>();
  for (const item of items) {
    const key = getKey(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}

/**
 * Whether a game was finished after the device of this starting point connected. The site says which
 * day a daily belongs to, so the devices' clocks only decide for a daily of the day it connected.
 */
function isFinishedAfter(game: DayGame, { connectedAt }: StartingPoint, connectedDay: number): boolean {
  if (game.mode === 'daily' && game.day !== connectedDay) return game.day > connectedDay;
  return (game.finishedAt ?? 0) > connectedAt;
}

/** A device that was new when it connected, or that chose "Use only my saved progress". */
const isEmpty = ({ daily, archive }: StartingPoint) => daily.gamesPlayed + archive.gamesPlayed === 0;

/** The games of one device as the counts see them: finished ones, with those of one day together. */
const countGames = (games: DayGame[]) => new Set(games.flatMap(({ mode, day }) => (mode === 'unknown' ? [] : `${mode} ${day}`))).size;

/**
 * The one starting point of a device that is counted. That is its first: a later one has the same games
 * in it again, and after stats recovery also archive games, which that counts as dailies.
 *
 * An empty one says nothing, though. The device may have left its earlier games out with "Use only my
 * saved progress", and brought them the next time. So then it is the first that has more in it than the
 * games known from before it.
 */
function findCounted(points: StartingPoint[], games: DayGame[]): StartingPoint {
  const [first, ...later] = [...points].sort((a, b) => a.connectedAt - b.connectedAt);
  if (!isEmpty(first)) return first;
  return (
    later.find((point) => {
      const connectedDay = easternDay(point.connectedAt);
      const known = countGames(games.filter((game) => !isFinishedAfter(game, point, connectedDay)));
      return point.daily.gamesPlayed + point.archive.gamesPlayed > known;
    }) ?? first
  );
}

/** Played, won and guesses: the games of every device, less those also finished on another device. */
function combineCounts(mode: 'daily' | 'archive', startingPoints: StartingPoint[], finished: DayGame[]): ArchiveStatistics {
  const total: ArchiveStatistics = { gamesPlayed: 0, gamesWon: 0, guessDistribution: {} };
  const addWins = (guessCount: number, wins: number) => {
    total.guessDistribution[guessCount] = (total.guessDistribution[guessCount] ?? 0) + wins;
  };
  const addGame = ({ won, guessCount }: DayGame, times: 1 | -1) => {
    total.gamesPlayed += times;
    if (!won) return;
    total.gamesWon += times;
    addWins(guessCount, times);
  };

  const counted: DayGame[] = [];
  const gamesOf = new Map(groupBy(finished, (game) => game.playerHash).map((games) => [games[0].playerHash, games]));
  for (const points of groupBy(startingPoints, (start) => start.playerHash)) {
    const allGames = gamesOf.get(points[0].playerHash) ?? [];
    const start = findCounted(points, allGames);
    const { gamesPlayed, gamesWon, guessDistribution } = start[mode];
    total.gamesPlayed += gamesPlayed;
    total.gamesWon += gamesWon;
    for (const [guessCount, wins] of Object.entries(guessDistribution)) addWins(Number(guessCount), wins);

    const connectedDay = easternDay(start.connectedAt);
    // Games can have come with another starting point than this one. Then only their time says whether
    // they are in it: older ones that were sent while connected are, and newer ones "before" a later start aren't
    const hasEarlierStart = points.some((point) => point.connectedAt < start.connectedAt);
    const hasLaterStart = points.some((point) => point.connectedAt > start.connectedAt);
    const isIncluded = (game: DayGame) => {
      if (game.beforeStart ? !hasLaterStart : !hasEarlierStart) return game.beforeStart;
      return !isFinishedAfter(game, start, connectedDay);
    };
    const games = allGames.filter((game) => game.mode === mode);
    // The games of each result in the starting point that haven't turned up yet, with losses under 0
    const unseen: Record<number, number> = { ...guessDistribution, 0: gamesPlayed - gamesWon };

    for (const versions of groupBy(games, (game) => `${game.day} ${isIncluded(game)}`)) {
      const game = furthestGame(versions);
      const result = game.won ? game.guessCount : 0;
      // With more games of a result than the starting point has, the others can't be in it
      if (isIncluded(game) && unseen[result] > 0) unseen[result] -= 1;
      else addGame(game, 1);
      counted.push(game);
    }
  }

  for (const versions of groupBy(counted, (game) => game.day)) {
    for (const game of versions) addGame(game, -1);
    addGame(furthestGame(versions), 1);
  }
  return total;
}

/**
 * The daily streak, by today's rule: a win adds 1, a loss ends it, and a missed day does nothing.
 *
 * Each starting point goes on from the streak it had, with every daily finished by a connected device
 * since then. The highest of these is shown, so connecting a device never lowers a streak.
 */
function combineStreaks(startingPoints: StartingPoint[], finished: DayGame[]): Pick<Statistics, 'currentStreak' | 'maxStreak'> {
  const dailies = groupBy(finished.filter((game) => game.mode === 'daily'), (game) => game.day).sort(([a], [b]) => a.day - b.day);
  let currentStreak = 0;
  let maxStreak = 0;

  for (const start of startingPoints) {
    const connectedDay = easternDay(start.connectedAt);
    const lastPlayedDay = start.daily.lastPlayedDay ?? -1;
    const isNew = (game: DayGame) => {
      if (game.beforeStart) return false;
      // Recovered stats can name a last played day that is still to come
      if (game.day > connectedDay) return true;
      return game.day > lastPlayedDay && (game.playerHash === start.playerHash || isFinishedAfter(game, start, connectedDay));
    };

    let streak = start.daily.currentStreak;
    maxStreak = Math.max(maxStreak, start.daily.maxStreak, streak);
    for (const versions of dailies) {
      if (!versions.some(isNew)) continue;
      streak = furthestGame(versions).won ? streak + 1 : 0;
      maxStreak = Math.max(maxStreak, streak);
    }
    currentStreak = Math.max(currentStreak, streak);
  }
  return { currentStreak, maxStreak };
}

/** The guess times of all devices together. One that reports less than before, after being cleared, keeps the higher. */
function combineGuessTime(startingPoints: StartingPoint[]): Pick<Statistics, 'totalGuessTime' | 'totalGuessCount'> {
  const highest = groupBy(startingPoints, (start) => start.playerHash).map((points) =>
    points.map((start) => start.guessTime).reduce((a, b) => (b.guesses > a.guesses || (b.guesses === a.guesses && b.seconds > a.seconds) ? b : a))
  );
  return {
    totalGuessTime: highest.reduce((sum, { seconds }) => sum + seconds, 0),
    totalGuessCount: highest.reduce((sum, { guesses }) => sum + guesses, 0),
  };
}

/**
 * The Featured Case stats, worked out from the cases themselves by the same function as on one device.
 * A case solved in its own week keeps counting for the weekly streak when another device solved it in
 * fewer guesses from the archive.
 */
function combineCases(cases: CaseGame[]): FeaturedStatistics {
  const workOut = (games: CaseGame[]) =>
    workOutStatistics(
      groupBy(games, (game) => game.caseNumber)
        .map(furthestGame)
        .map((game) => ({ releaseDay: game.releaseDay, won: game.won, guessCount: game.guessCount, playedLive: isPlayedLive(game) }))
    );
  const finished = cases.filter((game) => game.finished);
  const { weeklyStreak, bestWeeklyStreak, lastLiveSolvedRelease } = workOut(finished.filter(isPlayedLive));
  return { ...workOut(finished), weeklyStreak, bestWeeklyStreak, lastLiveSolvedRelease };
}

// ── Games from before sync existed ───────────────────────────────────────────

/** A finished game day as the device has it. */
export interface OldDayGame {
  day: number;
  won: boolean;
  guesses: string[];
}

/** One of the player's own rows in game_results. */
export type OldResult = GameResult & { guesses: string[] | null };

const HOUR = 60 * 60 * 1000;

/**
 * How each of these games was played, going by the results the player's device sent at the time: on
 * its own day is the daily, later is the archive.
 *
 * The games are all those finished on the device, because a puzzle that ran on two days has the same
 * number on both. Without a result, or when it isn't clear which day it belongs to, a game is
 * 'unknown'. Those are never taken for a repeat of another game.
 */
export function findModes(games: OldDayGame[], results: OldResult[], puzzleOnDay: Record<number, number>): Map<number, DayMode> {
  const found = new Map(games.map((game) => [game.day, new Set<DayMode>()]));
  for (const result of results) {
    const finishedAt = Date.parse(result.played_at);
    const finishedDay = easternDay(finishedAt);
    const isMatch = ({ day, won, guesses }: OldDayGame) =>
      puzzleOnDay[day] === result.puzzle_number &&
      day <= lastOpenDay(finishedDay) &&
      won === result.won &&
      guesses.length === result.guess_count &&
      (result.guesses === null || result.guesses.every((guess, i) => guess === guesses[i]));

    const matches = games.filter(isMatch);
    for (const { day } of matches) {
      // Just after midnight it can still be the daily, left open since the evening
      const isUnclear = matches.length > 1 || (day !== finishedDay && day === easternDay(finishedAt - HOUR));
      found.get(day)!.add(isUnclear ? 'unknown' : day === finishedDay ? 'daily' : 'archive');
    }
  }
  return new Map([...found].map(([day, modes]) => [day, modes.size === 1 ? [...modes][0] : 'unknown']));
}

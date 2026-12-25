import { getFeaturedGame, getFeaturedStatistics, type FeaturedStatistics } from '@/lib/featuredStorage';
import { easternDay } from '@/lib/gameLogic';
import { getArchiveStatistics, getStatistics, type Statistics } from '@/lib/localStorage';
import { combineProgress, type CombinedProgress, type SyncFacts } from './combine';
import { readOwnStatistics } from './ownStatistics';
import { toFacts } from './saved';
import { getConnection, type Connection } from './state';
import { getUnsentGames } from './unsent';

/**
 * The numbers to show (FEATURED_PLAN.md §9.6): those of all the player's devices together while this one
 * is connected, and otherwise its own, unchanged. Everything that shows stats reads them here.
 */

/** This device's guess time so far, less what the player chose to leave out. */
export function getGuessTime({ guessTimeLeftOut }: Pick<Connection, 'guessTimeLeftOut'>) {
  const { seconds, guesses } = readOwnStatistics().guessTime;
  return { seconds: Math.max(seconds - guessTimeLeftOut.seconds, 0), guesses: Math.max(guesses - guessTimeLeftOut.guesses, 0) };
}

/** What the server has, and what it will have once this device has sent the rest. */
function getFacts(connection: Connection, guessTime: { seconds: number; guesses: number }): SyncFacts {
  const { playerHash, saved } = connection;
  const facts = toFacts(saved);
  const own = saved.startingPoints.filter((start) => start.playerHash === playerHash);
  const latest = own.reduce<(typeof own)[number] | undefined>((a, b) => (a && a.connectedAt > b.connectedAt ? a : b), undefined);
  if (latest && guessTime.guesses > latest.guessTime.guesses) {
    facts.startingPoints = saved.startingPoints.map((start) => (start === latest ? { ...start, guessTime } : start));
  }

  const connectedAt = latest?.connectedAt ?? 0;
  for (const { mode, day, won, guessCount, finishedAt } of getUnsentGames(connection)) {
    const game = { finished: true, won, guessCount };
    if (mode === 'featured') {
      const saved = getFeaturedGame(day);
      if (saved) facts.cases.push({ ...game, caseNumber: day, releaseDay: saved.releaseDay, startedDay: saved.startedDay });
    } else {
      // It was finished after connecting, whatever this device's clock says
      facts.days.push({ ...game, playerHash, mode, day, finishedAt: Math.max(finishedAt, connectedAt + 1), beforeStart: false });
    }
  }
  return facts;
}

// Combining a few years of games takes some milliseconds, and pages ask for the numbers often
let last: { inputs: unknown[]; numbers: CombinedProgress } | null = null;

/** Null while this device isn't connected. */
function getCombinedProgress(today: number): CombinedProgress | null {
  const connection = getConnection();
  if (!connection) return null;
  const guessTime = getGuessTime(connection);
  const inputs = [connection, today, guessTime.guesses, guessTime.seconds, getUnsentGames(connection).length];
  if (!last || inputs.some((input, i) => input !== last!.inputs[i])) {
    last = { inputs, numbers: combineProgress(getFacts(connection, guessTime), today) };
  }
  return last.numbers;
}

/** This device's own numbers, whether it is connected or not. */
export const getOwnProgress = (today = easternDay(Date.now())): CombinedProgress => ({
  daily: getStatistics(),
  archive: getArchiveStatistics(),
  featured: getFeaturedStatistics(today),
});

/** All the numbers to show, for the page that has the daily, the archive and the Featured Case together. */
export const getDisplayProgress = (today = easternDay(Date.now())): CombinedProgress => getCombinedProgress(today) ?? getOwnProgress(today);

export const getDisplayStatistics = (): Statistics => getCombinedProgress(easternDay(Date.now()))?.daily ?? getStatistics();

export const getDisplayFeaturedStatistics = (today = easternDay(Date.now())): FeaturedStatistics =>
  getCombinedProgress(today)?.featured ?? getFeaturedStatistics(today);

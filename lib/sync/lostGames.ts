import { easternDay } from '@/lib/gameLogic';
import { lastOpenDay } from '@/lib/rehearsal';
import type { FeaturedPlayerResult } from '@/types/featured';
import { readOwnResults, type OwnResults } from './ownResults';
import { getPlayLog } from './playLog';
import type { SavedGame, SavedProgress, SentGame } from './saved';

/**
 * Games that this device finished, and lost before it could send them to sync, because its browser was
 * cleared. The site also sends every result when a game ends, so those are still there.
 */

type Result = { day: number; won: boolean; guessCount: number };
const keyOf = ({ day, won, guessCount }: Result) => `${day} ${won ? guessCount : 'lost'}`;

const HOUR_MS = 60 * 60 * 1000;

/** The lost dailies and archive games from after `since`, by the server's clock, that aren't among the `known` ones. */
export function findLostDays({ results, puzzleOnDay }: OwnResults, since: number, known: Result[], clockIsAhead: number): SentGame[] {
  const keys = new Set(known.map(keyOf));
  return results.flatMap(({ puzzle_number, won, guess_count: guessCount, guesses, played_at }): SentGame[] => {
    const finishedAt = Date.parse(played_at);
    const finishedDay = easternDay(finishedAt);
    const days = Object.keys(puzzleOnDay).map(Number).filter((day) => puzzleOnDay[day] === puzzle_number && day <= lastOpenDay(finishedDay));
    if (finishedAt <= since || days.length === 0 || days.some((day) => keys.has(keyOf({ day, won, guessCount })))) return [];

    // Just after midnight it is most likely the daily, left open since the evening
    const dailyDay = days.find((day) => day === finishedDay || day === easternDay(finishedAt - HOUR_MS));
    const day = dailyDay ?? Math.max(...days);
    keys.add(keyOf({ day, won, guessCount }));
    return [
      {
        mode: dailyDay === undefined ? 'archive' : 'daily',
        day,
        finished: true,
        won,
        guessCount,
        guesses: guesses?.length === guessCount ? guesses : [],
        results: [],
        hintsShown: Math.min(guessCount - 1, 4),
        seconds: null,
        // The server takes off what this device's clock is ahead, and this time is by the server's clock
        finishedAt: finishedAt + clockIsAhead,
      },
    ];
  });
}

function findLostCases(results: FeaturedPlayerResult[], since: number, known: Result[], clockIsAhead: number): SentGame[] {
  const keys = new Set(known.map(keyOf));
  return results.flatMap(({ case_number: caseNumber, release_day: releaseDay, won, guess_count: guessCount, played_live, played_at }): SentGame[] => {
    const finishedAt = Date.parse(played_at);
    if (finishedAt <= since || keys.has(keyOf({ day: caseNumber, won, guessCount }))) return [];
    return [
      {
        mode: 'featured',
        caseNumber,
        releaseDay,
        // As after recovery: only whether it was played live is known
        startedDay: played_live ? releaseDay : releaseDay + 7,
        finished: true,
        won,
        guessCount,
        guesses: [],
        results: [],
        hintsShown: guessCount - 1,
        seconds: null,
        finishedAt: finishedAt + clockIsAhead,
      },
    ];
  });
}

/**
 * Every game that this device finished since it connected, and that is neither saved nor in its play log.
 * Throws when the results can't be read.
 */
export async function findLostGames(saved: SavedProgress, start: SavedProgress['startingPoints'][number], clockIsAhead: number): Promise<SavedGame[]> {
  const { playerHash, connectedAt } = start;
  const [own, cases] = await Promise.all([
    readOwnResults(playerHash, easternDay(Date.now() - clockIsAhead)),
    fetch(`/api/featured-stats?hash=${encodeURIComponent(playerHash)}`).then((response) => {
      if (!response.ok) throw new Error(`Featured Case results: ${response.status}`);
      return response.json() as Promise<{ results: FeaturedPlayerResult[] }>;
    }),
  ]);
  // The player may have finished a game in the meantime, so the log is read after that
  const log = getPlayLog();
  const finished = saved.games.filter((game) => game.finished && game.playerHash === playerHash);
  const knownDays = [...finished.flatMap((game) => (game.mode === 'featured' ? [] : game)), ...log.filter(({ mode }) => mode !== 'featured')];
  const knownCases = [
    ...finished.flatMap((game) => (game.mode === 'featured' ? { ...game, day: game.caseNumber } : [])),
    ...log.filter(({ mode }) => mode === 'featured'),
  ];
  return [
    ...findLostDays(own, connectedAt, knownDays, clockIsAhead),
    ...findLostCases(cases.results, connectedAt, knownCases, clockIsAhead),
  ].map((game) => ({ ...game, playerHash, beforeStart: false }));
}

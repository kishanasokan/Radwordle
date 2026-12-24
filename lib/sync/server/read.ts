import { getDayNumber } from '@/lib/gameLogic';
import { lastOpenDay } from '@/lib/rehearsal';

/**
 * Turns what a device sent into rows for the database, which checks the same limits itself.
 *
 * A game that can't be right is left out and reported, so that one broken record on a device never
 * keeps the others from being saved.
 */

export class BadRequest extends Error {}

/** The ID of a device or an account, from the address of a request. */
export function readId(id: string): string {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new BadRequest('That isn’t an ID.');
  return id;
}

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown, max: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const MAX_COUNT = 100_000;
const MAX_SECONDS = 100_000_000;
const RESULTS = ['correct', 'partial', 'incorrect'];
/** The database allows 1,500 bytes for all guesses of a game. The longest name has 61. */
const MAX_GUESSES_SIZE = 1400;
/** Postgres can't store these. */
const UNSTORABLE = /\0|\p{Surrogate}/u;

export interface GameRow {
  mode: string;
  day: number;
  finished: boolean;
  won: boolean;
  guess_count: number;
  guesses: string[];
  results: string[];
  hints_shown: number;
  seconds: number | null;
  finished_at: string | null;
  release_day: number | null;
  started_day: number | null;
}

export interface StartRow {
  player_hash: string;
  daily_played: number;
  daily_won: number;
  daily_wins: number[];
  daily_streak: number;
  daily_best_streak: number;
  daily_last_day: number | null;
  archive_played: number;
  archive_won: number;
  archive_wins: number[];
  guess_seconds: number;
  guess_count: number;
}

/**
 * `clock` is what the device's own clock said when it sent this. A clock that is an hour ahead gives
 * finishing times that are an hour ahead too, so the difference is taken off.
 */
export function readGames({ games, clock }: Fields): { rows: GameRow[]; refused: number[] } {
  if (!Array.isArray(games) || !isNumber(clock)) throw new BadRequest('games and clock are needed');
  const now = Date.now();
  const today = lastOpenDay(getDayNumber());
  const read = games.map((game) => (isFields(game) ? readGame(game, now, now - clock, today) : null));
  return {
    rows: read.filter((row) => row !== null),
    refused: read.flatMap((row, i) => (row ? [] : [i])),
  };
}

function readGame(game: Fields, now: number, clockIsBehind: number, today: number): GameRow | null {
  const { mode, finished, won, guessCount, guesses, results, hintsShown, seconds, finishedAt, releaseDay, startedDay } = game;
  const isFeatured = mode === 'featured';
  const day = isFeatured ? game.caseNumber : game.day;

  if (!isFeatured && mode !== 'daily' && mode !== 'archive' && mode !== 'unknown') return null;
  if (!isCount(day, today) || (isFeatured && day === 0)) return null;
  if (typeof finished !== 'boolean' || typeof won !== 'boolean' || (won && !finished)) return null;
  if (!isCount(guessCount, isFeatured ? 6 : 5) || guessCount === 0 || !isCount(hintsShown, 5)) return null;
  const isList = (list: unknown): list is unknown[] => Array.isArray(list) && (list.length === 0 || list.length === guessCount);
  if (!isList(guesses) || !guesses.every((guess) => typeof guess === 'string' && !UNSTORABLE.test(guess))) return null;
  if (Buffer.byteLength(JSON.stringify(guesses)) > MAX_GUESSES_SIZE) return null;
  if (!isList(results) || !results.every((result) => RESULTS.includes(result as string))) return null;
  if (isFeatured && !(isCount(releaseDay, today) && releaseDay % 7 === 6 && Number.isInteger(startedDay))) return null;

  return {
    mode,
    day,
    finished,
    won,
    guess_count: guessCount,
    guesses: guesses as string[],
    results: results as string[],
    hints_shown: hintsShown,
    seconds: isNumber(seconds) ? Math.round(Math.min(Math.max(seconds, 0), MAX_SECONDS)) : null,
    finished_at: finished && isNumber(finishedAt) ? new Date(Math.min(Math.max(finishedAt + clockIsBehind, 0), now)).toISOString() : null,
    release_day: isFeatured ? (releaseDay as number) : null,
    // By the device's clock, which can say a day before the case was out, or one still to come
    started_day: isFeatured ? Math.min(Math.max(startedDay as number, releaseDay as number), today) : null,
  };
}

/** Wins on guess 1 to 6, from the site's { 1: 4, 3: 2 }. */
const readWins = (wins: unknown): number[] => {
  const row = [1, 2, 3, 4, 5, 6].map((guessCount) => (isFields(wins) ? wins[guessCount] : undefined) ?? 0);
  if (!row.every((count) => isCount(count, MAX_COUNT))) throw new BadRequest('The starting point has a wrong number');
  return row as number[];
};

export function readGuessTime(time: unknown): { guess_seconds: number; guess_count: number } {
  if (!isFields(time) || !isNumber(time.seconds) || time.seconds < 0 || time.seconds > 1e9 || !isCount(time.guesses, 1_000_000)) {
    throw new BadRequest('The guess time has a wrong number');
  }
  return { guess_seconds: time.seconds, guess_count: time.guesses };
}

export function readStart(start: unknown): StartRow {
  if (!isFields(start) || !isFields(start.daily) || !isFields(start.archive)) throw new BadRequest('A starting point is needed');
  const { playerHash, daily, archive, guessTime } = start;
  if (typeof playerHash !== 'string' || !/^[A-Za-z0-9-]{1,50}$/.test(playerHash)) throw new BadRequest('The starting point has no player ID');
  const count = (value: unknown) => {
    if (!isCount(value, MAX_COUNT)) throw new BadRequest('The starting point has a wrong number');
    return value;
  };
  return {
    player_hash: playerHash,
    daily_played: count(daily.gamesPlayed),
    daily_won: count(daily.gamesWon),
    daily_wins: readWins(daily.guessDistribution),
    daily_streak: count(daily.currentStreak),
    daily_best_streak: count(daily.maxStreak),
    daily_last_day: daily.lastPlayedDay == null ? null : count(daily.lastPlayedDay),
    archive_played: count(archive.gamesPlayed),
    archive_won: count(archive.gamesWon),
    archive_wins: readWins(archive.guessDistribution),
    ...readGuessTime(guessTime),
  };
}

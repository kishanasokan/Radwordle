/**
 * The games finished on this device since sync came out: how each was played, and when. A saved game day
 * says neither. The log is kept for every player and never leaves the device until they connect it. Then
 * it makes combining exact (FEATURED_PLAN.md §9.6).
 *
 * It is only ever added to. What still has to be sent is worked out by comparing it with what the server
 * has (unsent.ts), so a lost answer or a closed page can't leave a wrong mark behind.
 */
const LOG_KEY = 'radiordle_play_log';

export interface LoggedGame {
  mode: 'daily' | 'archive' | 'featured';
  /** For a Featured Case, its number. */
  day: number;
  won: boolean;
  guessCount: number;
  /** By this device's clock, in milliseconds. */
  finishedAt: number;
  /** How long the player was at it. Null for a game begun on an earlier visit. */
  seconds: number | null;
}

const isLoggedGame = (game: Partial<LoggedGame> | null): game is LoggedGame =>
  ['daily', 'archive', 'featured'].includes(game?.mode as string) &&
  [game!.day, game!.guessCount, game!.finishedAt].every(Number.isFinite) &&
  typeof game!.won === 'boolean';

function readLog(): LoggedGame[] {
  try {
    const log = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]');
    return Array.isArray(log) ? log.filter(isLoggedGame) : [];
  } catch {
    return [];
  }
}

/** Games that didn't fit in the storage. They can still be sent while the page is open. */
const unsaved: LoggedGame[] = [];

export const getPlayLog = (): LoggedGame[] => [...readLog(), ...unsaved];

export function addToPlayLog(game: LoggedGame): void {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify([...readLog(), game]));
  } catch {
    unsaved.push(game);
  }
}

/** Tells the games in the log apart, also when a browser finished the same one twice. */
export const logKey = ({ mode, day, won, guessCount, finishedAt }: LoggedGame) => `${mode} ${day} ${won ? guessCount : 'lost'} ${finishedAt}`;

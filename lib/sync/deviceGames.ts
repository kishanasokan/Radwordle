import { getFeaturedGame, getFeaturedGames, placeFeaturedGame, type FeaturedGame } from '@/lib/featuredStorage';
import { MAX_GUESSES } from '@/lib/gameLogic';
import type { GameState } from '@/lib/localStorage';
import { furthestGame } from './combine';
import type { LoggedGame } from './playLog';
import type { SavedGame, SentGame } from './saved';

/**
 * The games saved on this device: reading them to send, and adding those of the player's other devices.
 *
 * placeDay is the only code of sync that writes a key of the daily game (FEATURED_PLAN.md §9.2, §9.9).
 */
const DAY_PREFIX = 'radiordle_game_day_';

/** A finished game that another device played. This device never sends it as its own. */
type SavedDay = GameState & { fromOtherDevice?: true };
type DayGame = Extract<SavedGame, { day: number }>;
type CaseGame = Extract<SavedGame, { caseNumber: number }>;

// ── Reading ──────────────────────────────────────────────────────────────────

const RESULTS = ['correct', 'partial', 'incorrect'];
const isGameState = (state: Partial<GameState> | null, day: number): state is GameState =>
  state?.dayNumber === day &&
  Array.isArray(state.guesses) &&
  state.guesses.length <= MAX_GUESSES &&
  state.guesses.every((guess) => typeof guess === 'string') &&
  typeof state.isComplete === 'boolean' &&
  typeof state.isWon === 'boolean';

/** Undefined when nothing is saved for the day, and null when it can't be read. */
function readDay(day: number): SavedDay | null | undefined {
  const text = localStorage.getItem(DAY_PREFIX + day);
  if (text === null) return undefined;
  try {
    const state = JSON.parse(text);
    return isGameState(state, day) ? state : null;
  } catch {
    return null;
  }
}

/** Every day on this device with a guess, except those that another device finished. */
export function getOwnDays(): GameState[] {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(DAY_PREFIX))
    .flatMap((key) => readDay(Number(key.slice(DAY_PREFIX.length))) ?? [])
    .filter((state) => state.guesses.length > 0 && !state.fromOtherDevice);
}

export const getOwnCases = () => getFeaturedGames().filter(({ game }) => game.guesses.length > 0 && !game.fromOtherDevice);

type Known = Pick<SentGame, 'seconds' | 'finishedAt'>;

export function dayToSend(state: GameState, mode: DayGame['mode'], { seconds, finishedAt }: Known): SentGame {
  const { guesses, guessResults = [], revealedHints, isComplete, isWon } = state;
  // Games saved before results were kept have none
  const hasResults = guessResults.length === guesses.length && guessResults.every((result) => RESULTS.includes(result));
  return {
    mode,
    day: state.dayNumber,
    finished: isComplete,
    won: isComplete && isWon,
    guessCount: guesses.length,
    guesses,
    results: hasResults ? guessResults : [],
    hintsShown: Math.min(Math.max(Math.trunc(revealedHints) || 0, 0), 5),
    seconds,
    finishedAt,
  };
}

export function caseToSend(caseNumber: number, game: FeaturedGame, { seconds, finishedAt }: Known): SentGame {
  const { releaseDay, startedDay, finished, won, guesses } = game;
  // After recovery (C16) only the number of guesses is known
  const isNamed = guesses.every(({ name }) => name);
  return {
    mode: 'featured',
    caseNumber,
    releaseDay,
    startedDay,
    finished,
    won,
    guessCount: guesses.length,
    guesses: isNamed ? guesses.map(({ name }) => name) : [],
    results: isNamed ? guesses.map(({ result }) => result) : [],
    hintsShown: Math.max(guesses.length - 1, 0),
    seconds,
    finishedAt,
  };
}

const isSameResult = (a: { won: boolean; guessCount: number }, b: { won: boolean; guessCount: number }) =>
  a.won === b.won && (!a.won || a.guessCount === b.guessCount);

/** A game from the play log with its guesses, if the saved game still has them. Null when too little is known to send it. */
export function loggedToSend(logged: LoggedGame): SentGame | null {
  const { mode, day, won, guessCount } = logged;
  if (mode === 'featured') {
    const game = getFeaturedGame(day);
    const sent = game?.finished ? caseToSend(day, game, logged) : null;
    return sent && isSameResult(sent, logged) ? sent : null;
  }
  const state = readDay(day);
  const sent = state?.isComplete && dayToSend(state, mode, logged);
  if (sent && isSameResult(sent, logged)) return sent;
  return { ...logged, mode, finished: true, won, guessCount, guesses: [], results: [], hintsShown: Math.min(guessCount - 1, 4) };
}

// ── Adding games of other devices ────────────────────────────────────────────

/** Games being played on this page. Nothing changes under a player who has guessed here (§9.6). */
const inPlay = new Set<string>();
/** Returns a function that lets go of the game again. */
export function holdGame(mode: 'day' | 'featured', number: number) {
  const key = `${mode} ${number}`;
  inPlay.add(key);
  return () => void inPlay.delete(key);
}

/** The game as the daily saves it, or null when it isn't complete enough for that. */
function toDay({ day, finished, won, guesses, results, guessCount, hintsShown }: DayGame): GameState | null {
  const hasResults = results.length === guessCount;
  if (guesses.length !== guessCount || guessCount < 1 || guessCount > MAX_GUESSES || !(hasResults || results.length === 0)) return null;
  // Only a win ends early, and only its last guess is right
  if (finished ? !won && guessCount < MAX_GUESSES : guessCount === MAX_GUESSES || !hasResults) return null;
  if (hasResults && results.some((result, i) => !RESULTS.includes(result) || (result === 'correct') !== (won && i === guessCount - 1))) return null;
  const state = {
    dayNumber: day,
    guesses,
    guessResults: results,
    revealedHints: hintsShown,
    isComplete: finished,
    isWon: won,
    hasPartialMatch: results.includes('partial'),
  };
  return Number.isInteger(day) && day >= 0 && isGameState(state, day) ? state : null;
}

/**
 * Saves a day that this device doesn't have, or moves an unfinished one forward. It looks at what is
 * saved right before writing. A finished day, one that can't be read and one with as many guesses stay as
 * they are. Returns whether it wrote anything.
 */
function placeDay(game: DayGame, isOwn: boolean): boolean {
  const next = toDay(game);
  if (!next) return false;
  const text = JSON.stringify(next.isComplete && !isOwn ? { ...next, fromOtherDevice: true } : next);

  const saved = readDay(game.day);
  if (saved === null || saved?.isComplete) return false;
  if (saved && !next.isComplete && saved.guesses.length >= next.guesses.length) return false;
  localStorage.setItem(DAY_PREFIX + game.day, text);
  return true;
}

function placeCase({ caseNumber, releaseDay, startedDay, finished, won, guessCount, guesses, results, seconds, finishedAt }: CaseGame, isOwn: boolean): boolean {
  return placeFeaturedGame(caseNumber, {
    releaseDay,
    startedDay,
    startedAt: finishedAt !== null ? finishedAt - (seconds ?? 0) * 1000 : Date.now() - (seconds ?? 0) * 1000,
    guesses: Array.from({ length: guessCount }, (_, i) => ({
      name: guesses[i] ?? '',
      result: results[i] ?? (won && i === guessCount - 1 ? 'correct' : 'incorrect'),
    })),
    finished,
    won,
    slices: {},
    ...(finished && !isOwn && { fromOtherDevice: true }),
  });
}

/** The version of a game to show. Of equal ones the one with the guesses, and then this device's own. */
function pickVersion<T extends SavedGame>(versions: T[], playerHash: string): T {
  const best = furthestGame(versions);
  const equal = versions.filter((game) => game.finished === best.finished && game.won === best.won && game.guessCount === best.guessCount);
  const rank = (game: T) => (game.guesses.length > 0 ? 2 : 0) + (game.playerHash === playerHash ? 1 : 0);
  return equal.reduce((a, b) => (rank(b) > rank(a) ? b : a));
}

/** Puts every game of the player's devices on this one, as far as it doesn't have them. */
export function placeGames(games: SavedGame[], playerHash: string): void {
  const days = new Map<number, DayGame[]>();
  const cases = new Map<number, CaseGame[]>();
  for (const game of games) {
    if (game.mode === 'featured') cases.set(game.caseNumber, [...(cases.get(game.caseNumber) ?? []), game]);
    // The daily can't show a game without its guesses. It still counts in the numbers
    else if (game.guesses.length > 0) days.set(game.day, [...(days.get(game.day) ?? []), game]);
  }
  const place = <T extends SavedGame>(versions: T[], write: (game: T, isOwn: boolean) => boolean) => {
    const game = pickVersion(versions, playerHash);
    try {
      write(game, game.playerHash === playerHash);
    } catch (error) {
      // The storage is full. The next visit tries again
      console.error('Error adding a game of another device:', error);
    }
  };
  for (const [day, versions] of days) if (!inPlay.has(`day ${day}`)) place(versions, placeDay);
  for (const [caseNumber, versions] of cases) if (!inPlay.has(`featured ${caseNumber}`)) place(versions, placeCase);
}

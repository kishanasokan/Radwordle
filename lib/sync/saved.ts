import type { FeaturedGame } from '@/lib/featuredStorage';
import type { GameState } from '@/lib/localStorage';
import type { DayMode, StartingPoint, SyncFacts } from './combine';

/** What devices and the server send each other (FEATURED_PLAN.md §9.4). All times are in milliseconds. */

/**
 * A cookie that only says this browser is connected. The page can read this one, unlike the token, so a
 * browser that has lost everything but its cookies still knows (client.ts).
 */
export const CONNECTED_COOKIE = 'radiordle_connected';

interface Guessed {
  finished: boolean;
  won: boolean;
  guessCount: number;
  /** Empty when only their number is known, as in some old results. So is `results`. */
  guesses: string[];
  results: GameState['guessResults'];
  hintsShown: number;
  /** How long the player has been at it, or null when that isn't known. */
  seconds: number | null;
  /** By the clock of the device that sends it. Null while playing, or for a game from before sync existed. */
  finishedAt: number | null;
}

export type SentGame = Guessed & ({ mode: DayMode; day: number } | ({ mode: 'featured'; caseNumber: number } & Pick<FeaturedGame, 'releaseDay' | 'startedDay'>));

/** What a device has when it connects. The server adds the time. */
export type SentStart = Omit<StartingPoint, 'connectedAt'>;

/** `finishedAt` is by the server's clock here. */
export type SavedGame = SentGame & { playerHash: string; beforeStart: boolean };

export interface SyncDevice {
  id: string;
  /** 'iPhone, Safari' */
  name: string;
  createdAt: number;
  lastSeenAt: number;
  isThis: boolean;
}

export interface SyncAccount {
  id: string;
  /** 'k•••@gmail.com' */
  hint: string;
}

export interface SavedProgress {
  /** Ask for what is newer than this the next time. */
  rev: number;
  /** True when there is more to fetch right away. */
  more: boolean;
  createdAt: number;
  /** Set when the player deleted this profile, and it can still be brought back. */
  deletedAt: number | null;
  /** The Google accounts that open it, oldest first. */
  accounts: SyncAccount[];
  devices: SyncDevice[];
  /** Replace an earlier copy with the same id: its guess time can have grown. */
  startingPoints: (StartingPoint & { id: string })[];
  /** Replace an earlier copy of an unfinished game. */
  games: SavedGame[];
}

/** The answer to a device that sent games. */
export interface SentAnswer extends SavedProgress {
  /** Places in the list that was sent of games that can't be right, such as one from a day still to come. */
  refused: number[];
}

/** What combineProgress needs. */
export const toFacts = ({ startingPoints, games }: Pick<SavedProgress, 'startingPoints' | 'games'>): SyncFacts => ({
  startingPoints,
  days: games.flatMap((game) => (game.mode === 'featured' ? [] : [game])),
  cases: games.flatMap((game) => (game.mode === 'featured' ? [game] : [])),
});

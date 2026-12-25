/** A friend match as the page and the server talk about it (ANATOMY_PLAN.md §8). */

export type MatchGame = 'battle' | 'blitz';
export const BATTLE_LENGTHS = [5, 10, 15, 20];
export const BATTLE_SECONDS = [5, 7, 10];
export const BLITZ_SECONDS = 60;
/** More than anyone answers in a minute. */
export const BLITZ_LENGTH = 80;
/** Extra time for someone who is still typing. */
export const LONGER_SECONDS = 3;

export interface MatchState {
  status: 'ok';
  code: string;
  game: MatchGame;
  seconds: number;
  /** The marks in order, by id. */
  marks: string[];
  library: string;
  /** 1 is the host. */
  me: 1 | 2;
  players: 1 | 2;
  friend_left: boolean;
  /** Milliseconds until the structure that is next, or since the one that is on when negative. Null before the start. */
  starts_in: number | null;
  is_longer: boolean;
  /** Battle: who got each structure that is over. 0 is nobody. */
  winners: (0 | 1 | 2)[];
  /** Blitz: how many each player has right. */
  scores: [number, number];
  is_done: [boolean, boolean];
  is_over: boolean;
}

/** `none`: there is no such match, or no longer. `full`: two others play it, or too many were made from here. */
export type MatchAnswer = MatchState | { status: 'none' | 'full' };

/** Blitz: a structure id picked for a mark. */
export type Picked = [mark: string, structure: string];

export type MatchRequest = { player: string } & (
  | { action: 'create'; game: MatchGame; seconds: number; marks: string[] }
  | { action: 'join' | 'start' | 'look'; code: string }
  | { action: 'claim'; code: string; round: number; mark: string; ms: number; typed: string }
  | { action: 'typing'; code: string; round: number }
  | { action: 'score' | 'done'; code: string; picks: Picked[] }
);

/** Each player's points. */
export const pointsOf = ({ game, winners, scores }: Pick<MatchState, 'game' | 'winners' | 'scores'>): [number, number] =>
  game === 'blitz' ? scores : [winners.filter((winner) => winner === 1).length, winners.filter((winner) => winner === 2).length];

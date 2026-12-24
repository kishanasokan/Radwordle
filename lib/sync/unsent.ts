import { getPlayLog, logKey, type LoggedGame } from './playLog';
import type { SavedGame, SentGame } from './saved';
import type { Connection } from './state';

type Result = { mode: string; day: number; won: boolean; guessCount: number };
/** Two finished games are the same to the server when these are. */
const resultKey = ({ mode, day, won, guessCount }: Result) => `${mode} ${day} ${won ? guessCount : 'lost'}`;
export const numberOf = (game: SavedGame | SentGame) => (game.mode === 'featured' ? game.caseNumber : game.day);

// The copy of what is saved only changes when the server has answered
let last: { games: SavedGame[]; playerHash: string; results: Set<string> } | null = null;

/** Games finished since this device connected that the server doesn't have yet, or refused. */
export function getUnsentGames({ saved: { games }, playerHash, settled }: Connection): LoggedGame[] {
  if (last?.games !== games || last.playerHash !== playerHash) {
    const own = games.filter((game) => game.finished && game.playerHash === playerHash);
    last = { games, playerHash, results: new Set(own.map((game) => resultKey({ ...game, day: numberOf(game) }))) };
  }
  const { results } = last;
  return getPlayLog().filter((game) => !results.has(resultKey(game)) && !settled.includes(logKey(game)));
}

import { easternDay, getDayNumber } from '@/lib/gameLogic';
import { getPlayerHash } from '@/lib/localStorage';
import { checkBackupStorageOnly, getOrCreatePlayerHash } from '@/lib/playerIdentity';
import { askServer, complete, isProgress, syncAgain, syncNow, type Reply } from './client';
import { findModes } from './combine';
import { caseToSend, dayToSend, getOwnCases, getOwnDays, loggedToSend, placeGames } from './deviceGames';
import { readOwnResults, type OwnResults } from './ownResults';
import { readOwnStatistics } from './ownStatistics';
import { getPlayLog, logKey, type LoggedGame } from './playLog';
import type { SavedProgress, SentGame, SentStart } from './saved';
import { forgetConnection, getConnection, hasBackup, isSyncOn, notify, saveConnection } from './state';

/**
 * Connecting and disconnecting this device (FEATURED_PLAN.md §9.3, §9.6 and §9.9). Until the server has
 * everything and this device has saved that, nothing here changes but the backup copy.
 */
export type Failure =
  /** No answer, or not one that makes sense. Trying again later can work. */
  | 'unreachable'
  /** The storage of this browser is full or blocked, so the device can't connect. */
  | 'storage'
  /** The code opens nothing. */
  | 'wrong-code'
  /** The code's progress was deleted. With `restore` it comes back. */
  | 'deleted'
  /** Too many wrong codes. */
  | 'too-many-tries'
  /** The chosen part of a new code needs 3 to 20 letters, numbers or hyphens. */
  | 'wrong-name'
  | 'already-connected'
  /** The sign-in with Google was too long ago, or was used already. */
  | 'sign-in-again'
  /** What the Google account opens isn't what the page has shown any more. Looking again tells what it is now. */
  | 'changed'
  /** The server says that this device isn't connected any more. */
  | 'disconnected';
export type Failed = { ok: false; reason: Failure };
const fail = (reason: Failure): Failed => ({ ok: false, reason });

const REASONS: Record<number, Failure> = { 404: 'wrong-code', 409: 'deleted', 410: 'sign-in-again', 429: 'too-many-tries' };
const failWith = (reply: Reply | null) => fail(REASONS[reply?.status ?? 0] ?? 'unreachable');

interface Found {
  saved: SavedProgress;
  clockIsAhead: number;
}

/** What a code opens, to show both sides before anything is combined. Connects nothing. */
export async function lookUpCode(code: string): Promise<({ ok: true } & Found) | Failed> {
  if (!isSyncOn()) return fail('unreachable');
  const reply = await askServer('POST', 'check', { code });
  return reply?.status === 200 && isProgress(reply.body) ? { ok: true, saved: reply.body, clockIsAhead: reply.clockIsAhead } : failWith(reply);
}

/** Goes to Google's sign-in page, which leads back to /sync?google=done. Gives an answer only when the player is still here. */
export async function startGoogle(): Promise<{ ok: true } | Failed> {
  const reply = isSyncOn() ? await askServer('POST', 'google', {}) : null;
  if (reply?.status !== 200 || typeof reply.body.url !== 'string') return fail('unreachable');
  window.location.assign(reply.body.url);
  // The browser's Back button can bring this page back as it was
  await new Promise((resolve) => {
    window.addEventListener('pageshow', resolve, { once: true });
    setTimeout(resolve, LEAVING_MS);
  });
  return { ok: true };
}
const LEAVING_MS = 10 * 1000;

/** The account the player has just signed in with, and what is saved with it, or null. Connects nothing. */
export async function lookUpGoogle(): Promise<{ ok: true; hint: string; saved: SavedProgress | null; clockIsAhead: number } | Failed> {
  if (!isSyncOn()) return fail('unreachable');
  // The page compares it with what this device is connected to, so that has to be up to date
  if (getConnection()) await syncAgain();
  const reply = await askServer('POST', 'google/check', {});
  const { googleHint, saved } = (reply?.body ?? {}) as { googleHint?: unknown; saved?: SavedProgress | null };
  if (reply?.status !== 200 || typeof googleHint !== 'string' || (saved !== null && !isProgress(saved!))) return failWith(reply);
  return { ok: true, hint: googleHint, saved, clockIsAhead: reply.clockIsAhead };
}

/** Saves this device's progress under a new code, which is only ever in this answer. */
export async function createCode(codeName: string): Promise<{ ok: true; code: string } | Failed> {
  const result = await connect('profile', { codeName }, { onlySaved: false });
  if (!result.ok) return result;
  return { ok: true, code: String(result.answer.code) };
}

/**
 * Saves this device's progress with the Google account the player has just signed in with. `startOver`
 * leaves behind what the player had deleted there.
 */
export async function createWithGoogle({ startOver = false } = {}): Promise<{ ok: true } | Failed> {
  const result = await connect('profile', { google: true, startOver }, { onlySaved: false });
  return result.ok ? { ok: true } : result;
}

interface ConnectOptions {
  /** "Use only my saved progress": what this device has now stays out of it. */
  onlySaved: boolean;
  /** Brings back progress that the player had deleted. */
  restore?: boolean;
}

export async function connectWithCode(code: string, { onlySaved, restore = false }: ConnectOptions): Promise<{ ok: true } | Failed> {
  const found = await lookUpCode(code);
  if (!found.ok) return found;
  if (found.saved.deletedAt !== null && !restore) return fail('deleted');
  const result = await connect('connection', { code, restore }, { onlySaved, found });
  return result.ok ? { ok: true } : result;
}

/** The same with the Google account that the player has just signed in with. */
export async function connectWithGoogle({ onlySaved, restore = false }: ConnectOptions): Promise<{ ok: true } | Failed> {
  const found = await lookUpGoogle();
  if (!found.ok) return found;
  const { saved, clockIsAhead } = found;
  if (!saved || (saved.deletedAt !== null && !restore)) return fail('changed');
  const result = await connect('connection', { google: true, restore }, { onlySaved, found: { saved, clockIsAhead } });
  return result.ok ? { ok: true } : result;
}

/** Sends what is left, and disconnects this device. Its own numbers are back then, and what it saved stays. */
export async function disconnect(): Promise<{ ok: true } | Failed> {
  if (getConnection() && !(await syncNow())) return fail('unreachable');
  if (getConnection()) {
    const reply = await askServer('DELETE', 'connection', {});
    // 401: another device had already disconnected this one
    if (reply?.status !== 200 && reply?.status !== 401) return fail('unreachable');
  }
  forgetConnection({ isNews: false });
  return { ok: true };
}

// ── Connecting ───────────────────────────────────────────────────────────────

/**
 * The label for this device's games. Null while the ID is only in the backup places: the daily's stats
 * recovery is still busy then, and connecting now would put the ID back before it has looked.
 */
async function getLabel(): Promise<string | null> {
  const playerHash = getPlayerHash();
  if (playerHash) return playerHash;
  const { backupHash } = await checkBackupStorageOnly();
  return backupHash ? null : getOrCreatePlayerHash();
}

const NOTHING: Omit<SentStart, 'playerHash'> = {
  daily: { gamesPlayed: 0, gamesWon: 0, currentStreak: 0, maxStreak: 0, guessDistribution: {} },
  archive: { gamesPlayed: 0, gamesWon: 0, guessDistribution: {} },
  guessTime: { seconds: 0, guesses: 0 },
};

async function connect(
  route: string,
  body: Record<string, unknown>,
  { onlySaved, found }: { onlySaved: boolean; found?: Found }
): Promise<{ ok: true; answer: Record<string, unknown> } | Failed> {
  if (!isSyncOn()) return fail('unreachable');
  if (getConnection()) return fail('already-connected');
  const playerHash = await getLabel();
  if (!playerHash) return fail('unreachable');
  if (!hasBackup()) return fail('storage');

  let own: OwnResults = { results: [], puzzleOnDay: {} };
  if (!onlySaved) {
    try {
      own = await readOwnResults(playerHash, getDayNumber());
    } catch (error) {
      // Without them it isn't known which games were dailies, and none could be recognised on another device
      console.error('Error reading your results:', error);
      return fail('unreachable');
    }
  }

  // From here to the request nothing waits, so the numbers, the games and the log are from one moment
  const statistics = readOwnStatistics();
  const settled = getPlayLog().map(logKey);
  const ownGames = onlySaved ? [] : getOwnGames(own);
  const games = onlySaved || !found ? ownGames : [...ownGames, ...getLostGames(own, playerHash, found, ownGames)];
  const start: SentStart = { playerHash, ...(onlySaved ? NOTHING : statistics) };
  const reply = await askServer('POST', route, { ...body, clock: Date.now(), start, games });
  if (body.codeName && reply?.status === 400) return fail('wrong-name');
  if (body.google && reply?.status === 409) return fail('changed');
  if (reply?.status !== 200 && reply?.status !== 201) return failWith(reply);

  // The server has connected this device. If the rest can't be fetched or saved, that is undone
  const received = await complete({ ...reply, status: 200 }, 0, null);
  if (!received || received === 'disconnected') {
    await askServer('DELETE', 'connection', {});
    return fail('unreachable');
  }
  const isSaved = saveConnection({
    connected: true,
    id: `${Date.now()} ${Math.random()}`,
    playerHash,
    guessTimeLeftOut: onlySaved ? statistics.guessTime : NOTHING.guessTime,
    settled,
    syncedAt: Date.now(),
    saved: received.copy,
  });
  if (!isSaved) {
    forgetConnection({ isNews: false });
    await askServer('DELETE', 'connection', {});
    return fail('storage');
  }
  placeGames(received.copy.games, playerHash);
  notify();
  return { ok: true, answer: reply.body };
}

const UNKNOWN = { seconds: null, finishedAt: null };

/** Every game with a guess on this device, except those that another one finished. */
function getOwnGames({ results, puzzleOnDay }: OwnResults): SentGame[] {
  const today = getDayNumber();
  const log = getPlayLog();
  const finished = getOwnDays().filter((state) => state.isComplete);
  const modes = findModes(finished.map(({ dayNumber, isWon, guesses }) => ({ day: dayNumber, won: isWon, guesses })), results, puzzleOnDay);

  const inLog = new Set<LoggedGame>();
  const findLogged = (isMode: (mode: LoggedGame['mode']) => boolean, day: number, won: boolean, guessCount: number) => {
    const logged = log.find((game) => isMode(game.mode) && game.day === day && game.won === won && game.guessCount === guessCount);
    if (logged) inLog.add(logged);
    return logged;
  };
  const days = getOwnDays().map((state) => {
    const { dayNumber: day, isComplete, isWon, guesses } = state;
    // A daily that was left unfinished can only be finished from the archive
    if (!isComplete) return dayToSend(state, day === today ? 'daily' : 'archive', UNKNOWN);
    const logged = findLogged((mode) => mode !== 'featured', day, isWon, guesses.length);
    return dayToSend(state, (logged?.mode as 'daily' | 'archive') ?? modes.get(day) ?? 'unknown', logged ?? UNKNOWN);
  });
  const cases = getOwnCases().map(({ caseNumber, game }) => {
    const logged = game.finished && findLogged((mode) => mode === 'featured', caseNumber, game.won, game.guesses.length);
    return caseToSend(caseNumber, game, logged || UNKNOWN);
  });
  // The day of a logged game can be gone, or be another result when it was played in two tabs
  const onlyLogged = log.filter((game) => !inLog.has(game)).flatMap((game) => loggedToSend(game) ?? []);
  return [...days, ...cases, ...onlyLogged];
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * Games that this device finished and lost before it could send them: its browser was cleared while it
 * was disconnected. The daily's recovery has put them in its numbers, but only the first starting point
 * of a device counts. So the games themselves are sent, from the player's results.
 */
function getLostGames(
  { results, puzzleOnDay }: OwnResults,
  playerHash: string,
  { saved, clockIsAhead }: Found,
  ownGames: SentGame[]
): SentGame[] {
  const points = saved.startingPoints.filter((point) => point.playerHash === playerHash);
  if (points.length === 0) return [];
  // An empty starting point has none of the games from before it
  const counted = points.filter(({ daily, archive }) => daily.gamesPlayed + archive.gamesPlayed > 0);
  const since = Math.min(...(counted.length > 0 ? counted : [{ connectedAt: 0 }]).map(({ connectedAt }) => connectedAt));

  const keyOf = (day: number, won: boolean, guessCount: number) => `${day} ${won ? guessCount : 'lost'}`;
  const known = new Set(
    [...saved.games.filter((game) => game.playerHash === playerHash), ...ownGames].flatMap((game) =>
      game.finished && game.mode !== 'featured' ? keyOf(game.day, game.won, game.guessCount) : []
    )
  );
  return results.flatMap(({ puzzle_number, won, guess_count: guessCount, guesses, played_at }): SentGame[] => {
    const finishedAt = Date.parse(played_at);
    const finishedDay = easternDay(finishedAt);
    const days = Object.keys(puzzleOnDay).map(Number).filter((day) => puzzleOnDay[day] === puzzle_number && day <= finishedDay);
    if (finishedAt <= since || days.length === 0 || days.some((day) => known.has(keyOf(day, won, guessCount)))) return [];

    // Just after midnight it is most likely the daily, left open since the evening
    const dailyDay = days.find((day) => day === finishedDay || day === easternDay(finishedAt - HOUR_MS));
    const day = dailyDay ?? Math.max(...days);
    known.add(keyOf(day, won, guessCount));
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

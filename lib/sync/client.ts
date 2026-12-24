import type { FeaturedGame } from '@/lib/featuredStorage';
import { MAX_GUESSES } from '@/lib/gameLogic';
import type { GameState } from '@/lib/localStorage';
import { caseToSend, dayToSend, loggedToSend, placeGames } from './deviceGames';
import { getGuessTime } from './display';
import { findLostGames } from './lostGames';
import { addToPlayLog, logKey, type LoggedGame } from './playLog';
import type { SavedGame, SavedProgress, SentAnswer, SentGame } from './saved';
import { forgetConnection, getConnection, hasBackup, isCleared, isSyncOn, notify, saveConnection, type Connection } from './state';
import { getUnsentGames, numberOf } from './unsent';

/**
 * Sending games and fetching what the player's other devices sent (FEATURED_PLAN.md §9.6).
 *
 * The game never waits for any of this. Whatever goes wrong changes nothing on the device: a game that
 * wasn't sent is still in the play log, and what wasn't received is asked for again the next time.
 */
const SEND_AFTER_MS = 1000;
const FETCH_AGAIN_MS = 60 * 1000;
/** Long enough for ten years of games on a slow connection. Without an end, one lost request would hold up all the others. */
const TIMEOUT_MS = 60 * 1000;
/** Browsers let a request outlive its page only up to 64 KB. */
const KEEPALIVE_LENGTH = 60_000;

// ── What this page has played ────────────────────────────────────────────────

/** The unfinished games open on this page. */
const open = new Map<string, SentGame>();
/** Games finished on this page, in case the storage was too full to keep them. */
const finishedHere = new Map<string, SentGame>();
/** Games that the server refused. They still count on this device, and the next visit tries them once more. */
const refused = new Set<string>();

const openKey = (game: SentGame) => `${game.mode} ${numberOf(game)}`;
/** For a finished game, `logged` is its key in the play log. */
const sentKey = ({ game, logged }: { game: SentGame; logged?: string }) => logged ?? `${openKey(game)} ${game.guessCount}`;

/** A game that was opened with guesses in it, or has a new one. */
function noteGame(game: SentGame, isNews: boolean) {
  if (!game.finished) open.set(openKey(game), game);
  if (getConnection()) syncSoon(isNews ? SEND_AFTER_MS : 0);
}

const toLogged = (game: SentGame) => {
  const { mode, won, guessCount, seconds } = game;
  return { mode, day: numberOf(game), won, guessCount, finishedAt: game.finishedAt!, seconds } as LoggedGame;
};

function noteFinish(game: SentGame) {
  open.delete(openKey(game));
  const logged = toLogged(game);
  addToPlayLog(logged);
  finishedHere.set(logKey(logged), game);
  if (!getConnection()) return;
  notify();
  syncSoon(0);
}

interface Played {
  /** False for a game that was only opened. */
  hasNewGuess: boolean;
  seconds: number | null;
}

/** For the daily game and the archive, after each guess and when a game with guesses is opened. */
export function noteDay(state: GameState, mode: 'daily' | 'archive', { hasNewGuess, seconds }: Played) {
  if (state.guesses.length === 0 || (state.isComplete && !hasNewGuess)) return;
  const game = dayToSend(state, mode, { seconds, finishedAt: state.isComplete ? Date.now() : null });
  if (state.isComplete) noteFinish(game);
  else if (state.guesses.length < MAX_GUESSES) noteGame(game, hasNewGuess);
}

/** The same for a Featured Case. */
export function noteCase(caseNumber: number, state: FeaturedGame, { hasNewGuess }: Pick<Played, 'hasNewGuess'>) {
  if (state.guesses.length === 0 || (state.finished && !hasNewGuess)) return;
  const seconds = Math.max(0, (Date.now() - state.startedAt) / 1000);
  const game = caseToSend(caseNumber, state, { seconds, finishedAt: state.finished ? Date.now() : null });
  if (state.finished) noteFinish(game);
  else noteGame(game, hasNewGuess);
}

/** The page of this game was closed. */
export const forgetOpenGame = (mode: 'daily' | 'archive' | 'featured', number: number) => void open.delete(`${mode} ${number}`);

// ── Talking to the server ────────────────────────────────────────────────────

export interface Reply {
  status: number;
  body: Record<string, unknown>;
  /** How far this device's clock is ahead of the server's, in milliseconds. To about a second. */
  clockIsAhead: number;
}

/** Null when no answer came that makes sense: offline, or a Wi-Fi's own sign-in page. */
export async function askServer(method: string, path: string, body?: object): Promise<Reply | null> {
  try {
    const text = body && JSON.stringify(body);
    const response = await fetch(`/api/sync/${path}`, {
      method,
      signal: AbortSignal.timeout?.(TIMEOUT_MS), // not in browsers from before 2022
      ...(text && { body: text, headers: { 'Content-Type': 'application/json' }, keepalive: text.length < KEEPALIVE_LENGTH }),
    });
    const time = Date.parse(response.headers.get('date') ?? '');
    const clockIsAhead = Number.isNaN(time) ? 0 : Date.now() - time;
    return { status: response.status, body: await response.json(), clockIsAhead };
  } catch {
    return null;
  }
}

export function isProgress(body: Partial<SavedProgress> | null): body is SavedProgress {
  return (
    Number.isSafeInteger(body?.rev) &&
    typeof body!.more === 'boolean' &&
    Number.isFinite(body!.createdAt) &&
    [body!.games, body!.startingPoints, body!.devices].every(Array.isArray)
  );
}

/** Only what a copy of the progress has. The answer to a new profile also has its code, which must not stay on the device. */
const readProgress = ({ rev, more, createdAt, deletedAt, codeName, googleHint, devices, startingPoints, games }: SavedProgress): SavedProgress => ({
  rev,
  more,
  createdAt,
  deletedAt,
  codeName,
  googleHint,
  devices,
  startingPoints,
  games,
});

/** Adds what is new to the copy. Everything may arrive twice, or after something newer. */
export function mergeProgress(saved: SavedProgress, news: SavedProgress): SavedProgress {
  const startingPoints = new Map([...saved.startingPoints, ...news.startingPoints].map((start) => [start.id, start]));
  const all = [...saved.games, ...news.games];
  const gameOf = (game: SavedGame) => `${game.playerHash} ${openKey(game)}`;
  const isFinished = new Set(all.filter((game) => game.finished).map(gameOf));
  const games = new Map<string, SavedGame>();
  for (const game of all) {
    const key = gameOf(game);
    if (game.finished) games.set(`${key} ${game.won ? game.guessCount : 'lost'}`, game);
    else if (!isFinished.has(key) && game.guessCount >= (games.get(key)?.guessCount ?? 0)) games.set(key, game);
  }
  return { ...(news.rev >= saved.rev ? news : saved), startingPoints: [...startingPoints.values()], games: [...games.values()] };
}

/**
 * An answer together with the pages after it, added to the copy that this device has. Null when it can't
 * be completed, or 'disconnected'.
 */
export async function complete(reply: Reply | null, asked: number, copy: SavedProgress | null) {
  let isNewStart = copy === null;
  for (;;) {
    if (reply?.status === 401) return 'disconnected';
    if (reply?.status !== 200 || !isProgress(reply.body)) return null;
    const news = readProgress(reply.body);
    if (copy && (news.createdAt !== copy.createdAt || news.rev < asked)) {
      // The player's profile became part of another one, or an older copy of the database was put back.
      // What this device has isn't a start for that, so it fetches everything again
      [copy, asked, isNewStart] = [null, 0, true];
    } else {
      copy = copy ? mergeProgress(copy, news) : news;
      if (!news.more) return { copy, isNewStart };
      if (news.rev <= asked) return null;
      asked = news.rev;
    }
    reply = await askServer('GET', `progress?after=${asked}`);
  }
}

/** What the server doesn't have yet. */
function getGamesToSend(connection: Connection): { game: SentGame; logged?: string }[] {
  const { saved } = connection;
  const finished = getUnsentGames(connection).flatMap((entry) => {
    const logged = logKey(entry);
    const game = finishedHere.get(logged) ?? loggedToSend(entry);
    return game ? [{ game, logged }] : [];
  });
  const isKnown = (game: SentGame) =>
    saved.games.some(
      (other) =>
        numberOf(other) === numberOf(game) &&
        (other.mode === 'featured') === (game.mode === 'featured') &&
        (other.finished || other.guessCount >= game.guessCount)
    );
  const unfinished = [...open.values()].filter((game) => !isKnown(game)).map((game) => ({ game }));
  return [...finished, ...unfinished].filter((sent) => !refused.has(sentKey(sent)));
}

let lastTry = 0;
let failedAt = 0;
let isAskedFor = false;

/** Whether the last try didn't reach the server. Only the page about sync tells the player. */
export const hasSyncFailed = () => failedAt > (getConnection()?.syncedAt ?? Infinity);

/** One request, or none when there is nothing to send and the last answer is from less than a minute ago. */
async function exchange(): Promise<boolean> {
  const connection = getConnection();
  if (!connection) return isCleared() ? reconnect() : true;
  const toSend = getGamesToSend(connection);
  const age = Date.now() - Math.max(connection.syncedAt, lastTry);
  if (toSend.length === 0 && age >= 0 && age < FETCH_AGAIN_MS && !isAskedFor) return true;
  isAskedFor = false;
  lastTry = Date.now();

  const after = connection.saved.rev;
  const reply = toSend.length
    ? await askServer('POST', 'progress', { clock: Date.now(), after, guessTime: getGuessTime(connection), games: toSend.map(({ game }) => game) })
    : await askServer('GET', `progress?after=${after}`);
  const received = await complete(reply, after, connection.saved);

  // Another tab can have connected, disconnected or received something in the meantime
  const current = getConnection();
  if (current?.id !== connection.id) return true;
  if (received === 'disconnected') {
    forgetConnection({ isNews: true });
    return true;
  }
  if (!received) {
    failedAt = Date.now();
    notify();
    return false;
  }
  failedAt = 0;

  toSend.filter((_, i) => (reply!.body as Partial<SentAnswer>).refused?.includes(i)).forEach((sent) => refused.add(sentKey(sent)));
  const saved = received.isNewStart ? received.copy : mergeProgress(current.saved, received.copy);
  placeGames(saved.games, current.playerHash);
  saveConnection({ ...current, saved, syncedAt: Date.now() });
  return true;
}

/**
 * Picks up the connection of a browser that was cleared (see isCleared). For the server it has been
 * connected all along, so it brings no starting point, and only fetches what is saved. Then it sends what
 * was played here in the meantime, and what the browser lost before it could send it.
 */
async function reconnect(): Promise<boolean> {
  const age = Date.now() - lastTry;
  if (age >= 0 && age < FETCH_AGAIN_MS && !isAskedFor) return false;
  isAskedFor = false;
  lastTry = Date.now();
  if (!hasBackup()) return false;

  const reply = await askServer('GET', 'progress?after=0');
  const received = await complete(reply, 0, null);
  if (received === 'disconnected') {
    if (!getConnection()) forgetConnection({ isNews: true });
    return true;
  }
  if (!received) return false;

  const { copy } = received;
  const { createdAt } = copy.devices.find((device) => device.isThis) ?? {};
  // The database gives a device and its starting point the same time, because it saves them in one step
  const start = copy.startingPoints.find(({ connectedAt }) => connectedAt === createdAt);
  if (!start) return false;
  let lost: SavedGame[];
  try {
    lost = await findLostGames(copy, start, reply!.clockIsAhead);
  } catch (error) {
    console.error('Error looking for lost games:', error);
    return false;
  }
  if (!isCleared()) return true; // another tab was faster

  const { playerHash, guessTime } = start;
  placeGames([...copy.games, ...lost], playerHash);
  // Now they are games that still have to be sent, like any other
  lost.forEach((game) => addToPlayLog(toLogged(game)));
  saveConnection({
    connected: true,
    id: `${Date.now()} ${Math.random()}`,
    playerHash,
    // This device counts from 0 again, on top of what it had counted before
    guessTimeLeftOut: { seconds: -guessTime.seconds, guesses: -guessTime.guesses },
    settled: [],
    syncedAt: Date.now(),
    saved: copy,
  });
  return exchange();
}

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<boolean> | null = null;
let isNeededAgain = false;

/**
 * Sends what the server doesn't have, and fetches what is new. One request at a time, so what happens
 * during one goes with the next. Returns false when the server couldn't be reached.
 */
export async function syncNow(): Promise<boolean> {
  clearTimeout(timer);
  timer = undefined;
  if (running) {
    isNeededAgain = true;
    return running;
  }
  running = (async () => {
    let isDone;
    do {
      isNeededAgain = false;
      isDone = await exchange();
    } while (isNeededAgain);
    return isDone;
  })();
  try {
    return await running;
  } finally {
    running = null;
  }
}

/** "Try again": the same, but it asks the server even when it did so a moment ago. */
export function syncAgain(): Promise<boolean> {
  isAskedFor = true;
  return syncNow();
}

function syncSoon(delay: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

/** Keeps this page in step while it is open. Without a connection it sends nothing. Returns a function that stops it. */
export function startSync(): () => void {
  if (!isSyncOn()) return () => {};
  const onVisibility = () => {
    // Going to another app or device: what waits for its second goes now
    if (document.visibilityState === 'visible' || timer) void syncNow();
  };
  const onOnline = () => {
    lastTry = 0;
    void syncNow();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);

  // An earlier visit can have ended between receiving games and saving them
  const connection = getConnection();
  if (connection) {
    placeGames(connection.saved.games, connection.playerHash);
    notify();
  }
  void syncNow();
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('online', onOnline);
  };
}

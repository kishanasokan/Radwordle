/**
 * A long-time player's saved data, for the two stats guards: __tests__/statsGuard.test.tsx and
 * e2e/tests/stats-guard.spec.ts.
 *
 * The values are written out here instead of being produced by lib/localStorage.ts, so a change in
 * that code can't quietly change what the guards compare against.
 */

/** Everything the site keeps about a player on their device. */
export interface PlayerData {
  localStorage: Record<string, string>;
  sessionStorage: Record<string, string>;
  /** The radiordle_pid cookie. */
  cookie: string | null;
  /** The "player" store of the radiordle_identity database. */
  indexedDB: Record<string, string>;
}

type Result = 'correct' | 'partial' | 'incorrect';

const HISTORY_DAYS = 40;
const LOST_DAYS_AGO = 18;
/** Guesses taken on each day of the history, repeating. */
const GUESSES_PER_DAY = [1, 3, 2, 2, 5, 1, 4, 3];

export const PLAYER_HASH = 'mjq8z4k1-7f3kq9x2vbn5t8w1rz6m4p';
export const ARCHIVE_WON_DAY = 5;
export const ARCHIVE_LOST_DAY = 6;
export const ARCHIVE_UNFINISHED_DAY = 7;
export const UNREADABLE_DAY = 8;

export const dayKey = (day: number) => `radiordle_game_day_${day}`;

function finishedDay(day: number, guessCount: number, won: boolean, extra: object = {}): string {
  const guesses = Array.from({ length: guessCount }, (_, i) => `Earlier guess ${i + 1}`);
  const guessResults: Result[] = guesses.map((_, i) =>
    won && i === guessCount - 1 ? 'correct' : i % 2 === 1 ? 'partial' : 'incorrect'
  );
  return JSON.stringify({
    dayNumber: day,
    guesses,
    guessResults,
    revealedHints: Math.min(guessCount - 1, 4),
    isComplete: true,
    isWon: won,
    hasPartialMatch: guessResults.includes('partial'),
    ...extra,
  });
}

/**
 * 40 dailies in a row up to yesterday: 22 wins, one loss, then a 17-win streak. Also archive games,
 * and the odd records that real players have. `today` must be at least 50.
 */
export function longTimePlayer(today: number): PlayerData {
  const saved: Record<string, string> = {
    radiordle_player_hash: PLAYER_HASH,
    radiordle_cookie_consent: 'accepted',
    radiordle_feedback_cooldown: '1767225600000',
    radiordle_statistics:
      '{"gamesPlayed":40,"gamesWon":39,"currentStreak":17,"maxStreak":22,' +
      '"guessDistribution":{"1":10,"2":9,"3":10,"4":5,"5":5},' +
      `"lastPlayedDay":${today - 1},"totalGuessTime":3127.482,"totalGuessCount":117}`,
    radiordle_archive_statistics:
      '{"gamesPlayed":2,"gamesWon":1,"guessDistribution":{"2":1}}',
  };

  for (let daysAgo = HISTORY_DAYS; daysAgo >= 1; daysAgo--) {
    const day = today - daysAgo;
    const won = daysAgo !== LOST_DAYS_AGO;
    const guessCount = won ? GUESSES_PER_DAY[daysAgo % GUESSES_PER_DAY.length] : 5;
    // The site adds isFirstSolver once a win has been sent.
    saved[dayKey(day)] = finishedDay(day, guessCount, won, won ? { isFirstSolver: false } : {});
  }

  // Saved before guessResults and hasPartialMatch existed.
  const oldest = today - HISTORY_DAYS;
  saved[dayKey(oldest)] =
    `{"dayNumber":${oldest},"guesses":["Earlier guess 1"],"revealedHints":0,"isComplete":true,"isWon":true}`;

  saved[dayKey(ARCHIVE_WON_DAY)] = finishedDay(ARCHIVE_WON_DAY, 2, true, { isFirstSolver: false });
  saved[dayKey(ARCHIVE_LOST_DAY)] = finishedDay(ARCHIVE_LOST_DAY, 5, false);
  saved[dayKey(ARCHIVE_UNFINISHED_DAY)] = JSON.stringify({
    dayNumber: ARCHIVE_UNFINISHED_DAY,
    guesses: ['Earlier guess 1', 'Earlier guess 2'],
    guessResults: ['incorrect', 'partial'],
    revealedHints: 2,
    isComplete: false,
    isWon: false,
    hasPartialMatch: true,
  });
  // Cut off halfway. The site can't read it, and must leave it as it is.
  saved[dayKey(UNREADABLE_DAY)] = `{"dayNumber":${UNREADABLE_DAY},"guesses":["Earlier gue`;

  return {
    localStorage: saved,
    sessionStorage: { radiordle_recovery_attempted: 'true' },
    cookie: PLAYER_HASH,
    indexedDB: { radiordle_player_hash: PLAYER_HASH },
  };
}

// The two functions below also run inside the browser through page.evaluate(), which sends only
// their own source. They can't use anything defined outside themselves.

/** Saves the data on this device, as an earlier visit would have. */
export async function savePlayerData(player: PlayerData): Promise<void> {
  for (const [key, value] of Object.entries(player.localStorage)) localStorage.setItem(key, value);
  for (const [key, value] of Object.entries(player.sessionStorage)) sessionStorage.setItem(key, value);
  if (player.cookie) document.cookie = `radiordle_pid=${player.cookie}; max-age=31536000; path=/; SameSite=Lax`;

  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('radiordle_identity', 1);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => request.result.createObjectStore('player');
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('player', 'readwrite');
      for (const [key, value] of Object.entries(player.indexedDB)) {
        transaction.objectStore('player').put(value, key);
      }
      transaction.onerror = () => reject(transaction.error);
      transaction.oncomplete = () => {
        db.close();
        resolve();
      };
    };
  });
}

/**
 * Reads back every piece of player data that existed before the Featured Case launch, exactly as
 * stored. New keys, such as radiordle_featured_statistics, are left out. An extra game day, or a
 * second value in the identity database, is not.
 */
export async function readPlayerData(): Promise<PlayerData> {
  const existingKey =
    /^radiordle_(statistics|archive_statistics|game_state|game_day_.*|player_hash|cookie_consent|feedback_cooldown|recovery_attempted)$/;
  const readStorage = (storage: Storage) => {
    const values: Record<string, string> = {};
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)!;
      if (existingKey.test(key)) values[key] = storage.getItem(key)!;
    }
    return values;
  };

  const identity = await new Promise<Record<string, string>>((resolve, reject) => {
    const request = indexedDB.open('radiordle_identity', 1);
    request.onupgradeneeded = () => {
      request.transaction!.abort();
      reject(new Error('The radiordle_identity database is gone'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const values: Record<string, string> = {};
      const cursorRequest = db.transaction('player', 'readonly').objectStore('player').openCursor();
      cursorRequest.onerror = () => reject(cursorRequest.error);
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (cursor) {
          values[String(cursor.key)] = cursor.value;
          cursor.continue();
        } else {
          db.close();
          resolve(values);
        }
      };
    };
  });

  return {
    localStorage: readStorage(localStorage),
    sessionStorage: readStorage(sessionStorage),
    cookie: document.cookie.match(/(?:^|; )radiordle_pid=([^;]*)/)?.[1] ?? null,
    indexedDB: identity,
  };
}

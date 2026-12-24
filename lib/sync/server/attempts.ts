import { hashKey } from './keys';

/** How many codes that don't work may be tried from one address (FEATURED_PLAN.md §9.5). */
export const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;

/**
 * When each address tried a code. lib/rateLimit.ts counts every request, and this only the failed ones.
 *
 * It is kept in this server's memory, so it is forgotten on a restart and each running copy of the server
 * counts for itself. That is enough: with 10^18 possible codes, the limit only has to stop someone from
 * keeping the server busy.
 */
const attempts = new Map<string, number[]>();

export class TooManyAttempts extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super('Too many attempts');
  }
}

/**
 * Tries a code. Null means that it didn't work, and only that counts: a whole hospital can share one
 * address. Each try takes its place before it starts, so sending many at once doesn't get around it.
 */
export async function limitAttempts<T>(address: string, tryCode: () => Promise<T | null>): Promise<T | null> {
  const now = Date.now();
  const isRecent = (time: number) => time > now - WINDOW_MS;
  if (attempts.size > 10_000) {
    for (const [key, times] of attempts) if (!times.some(isRecent)) attempts.delete(key);
  }

  const key = hashKey('address', address);
  const recent = (attempts.get(key) ?? []).filter(isRecent);
  if (recent.length >= MAX_ATTEMPTS) throw new TooManyAttempts(Math.ceil((recent[0] + WINDOW_MS - now) / 1000));
  attempts.set(key, [...recent, now]);

  let failed = false;
  try {
    const result = await tryCode();
    failed = result === null;
    return result;
  } finally {
    if (!failed) {
      const times = attempts.get(key)!;
      times.splice(times.indexOf(now), 1);
    }
  }
}

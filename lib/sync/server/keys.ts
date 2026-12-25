import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

/**
 * Device tokens and Google accounts, and how they are kept (FEATURED_PLAN.md §9.5).
 *
 * None of them is ever stored or logged as it is. The database only gets a hash made with SYNC_PEPPER,
 * which only this server knows, so neither a copy of the database nor its public functions help anyone
 * to guess one.
 */

export type KeyKind = 'device' | 'google' | 'seal';

const MIN_PEPPER_LENGTH = 32;

export function hashKey(kind: KeyKind, value: string): string {
  const pepper = process.env.SYNC_PEPPER ?? '';
  if (pepper.length < MIN_PEPPER_LENGTH) throw new Error(`SYNC_PEPPER must have at least ${MIN_PEPPER_LENGTH} characters`);
  return createHmac('sha256', pepper).update(`${kind}:${value}`).digest('hex');
}

export const makeToken = () => randomBytes(32).toString('base64url');

const CIPHER = 'aes-256-gcm';
const [IV_LENGTH, TAG_LENGTH] = [12, 16];
const getSealKey = () => Buffer.from(hashKey('seal', ''), 'hex');

/** Something for a browser to keep for a while and give back. Nobody can read or change it on the way. */
export function seal(value: object, lifeMs: number): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(CIPHER, getSealKey(), iv, { authTagLength: TAG_LENGTH });
  const text = Buffer.concat([cipher.update(JSON.stringify({ value, until: Date.now() + lifeMs })), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), text]).toString('base64url');
}

/** What was sealed, or null when it isn't from this server or its time is over. */
export function unseal(sealed: string): unknown {
  const key = getSealKey();
  const bytes = Buffer.from(sealed, 'base64url');
  try {
    const decipher = createDecipheriv(CIPHER, key, bytes.subarray(0, IV_LENGTH), { authTagLength: TAG_LENGTH });
    decipher.setAuthTag(bytes.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH));
    const text = Buffer.concat([decipher.update(bytes.subarray(IV_LENGTH + TAG_LENGTH)), decipher.final()]).toString();
    const { value, until } = JSON.parse(text);
    return Date.now() < until ? value : null;
  } catch {
    return null;
  }
}

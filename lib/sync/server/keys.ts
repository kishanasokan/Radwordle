import { createHmac, randomBytes } from 'node:crypto';

/**
 * Codes, device tokens and Google accounts, and how they are kept (FEATURED_PLAN.md §9.5).
 *
 * None of them is ever stored or logged as it is. The database only gets a hash made with SYNC_PEPPER,
 * which only this server knows, so neither a copy of the database nor its public functions help anyone
 * to guess one.
 */

export type KeyKind = 'code' | 'device' | 'google' | 'address';

const MIN_PEPPER_LENGTH = 32;

export function hashKey(kind: KeyKind, value: string): string {
  const pepper = process.env.SYNC_PEPPER ?? '';
  if (pepper.length < MIN_PEPPER_LENGTH) throw new Error(`SYNC_PEPPER must have at least ${MIN_PEPPER_LENGTH} characters`);
  return createHmac('sha256', pepper).update(`${kind}:${value}`).digest('hex');
}

/** Crockford's base32: no I, L, O or U. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const SECRET_LENGTH = 12;

/** A new code such as KISHAN-7KQ4-M2XW-9TRP. Only its last 12 characters open anything. */
export function makeCode(name: string): { code: string; key: string } {
  const secret = Array.from(randomBytes(SECRET_LENGTH), (byte) => LETTERS[byte % LETTERS.length]).join('');
  return { code: [name, ...secret.match(/.{4}/g)!].join('-'), key: hashKey('code', secret) };
}

/** The key of a code as a player typed it, or null when it can't be one. */
export function readCode(typed: string): string | null {
  const secret = typed.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '').slice(-SECRET_LENGTH);
  const isCode = secret.length === SECRET_LENGTH && [...secret].every((letter) => LETTERS.includes(letter));
  return isCode ? hashKey('code', secret) : null;
}

/** The part of a code that the player chooses: 3 to 20 letters, numbers or hyphens. Null for anything else. */
export function readCodeName(typed: unknown): string | null {
  const name = typeof typed === 'string' ? typed.trim().toUpperCase() : '';
  return /^[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$/.test(name) ? name : null;
}

export const makeToken = () => randomBytes(32).toString('base64url');

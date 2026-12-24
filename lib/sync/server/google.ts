import { createHash, randomBytes } from 'node:crypto';
import type { GoogleAccount } from './database';
import { hashKey } from './keys';

/**
 * Signing in with Google (FEATURED_PLAN.md §9.5): the authorization code flow with PKCE, a state and a
 * nonce. The site asks only which account it is. No token of Google's is kept, and of the account only a
 * hash of its ID and a shortened address.
 */

/** The buttons and routes exist only with Kishan's Google setup (§8, item 5) and while sync is on. */
export const isGoogleOn = () =>
  process.env.NEXT_PUBLIC_SYNC_ENABLED === 'true' && Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

const TIMEOUT_MS = 10 * 1000;
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/** The live site always asks Google itself. In development e2e/fixtures/fakeGoogle.mjs can stand in for it. */
function getAddresses() {
  const fake = process.env.NODE_ENV === 'production' ? undefined : process.env.FAKE_GOOGLE_URL;
  return fake
    ? { signIn: `${fake}/auth`, token: `${fake}/token` }
    : { signIn: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token' };
}

/** What has to come back from Google, and what is needed then. */
export interface StartedSignIn {
  state: string;
  nonce: string;
  verifier: string;
  /** Google compares it with the addresses in Kishan's setup, and wants the same one twice. */
  redirectUri: string;
}

const makeSecret = () => randomBytes(32).toString('base64url');

/** The address of Google's sign-in page. `origin` is the site as this player opened it. */
export function startSignIn(origin: string): { url: string; started: StartedSignIn } {
  const started = { state: makeSecret(), nonce: makeSecret(), verifier: makeSecret(), redirectUri: `${origin}/api/sync/google/callback` };
  const url = new URL(getAddresses().signIn);
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: started.redirectUri,
    response_type: 'code',
    scope: 'openid email',
    state: started.state,
    nonce: started.nonce,
    code_challenge: createHash('sha256').update(started.verifier).digest('base64url'),
    code_challenge_method: 'S256',
    // Also with only one account: on a shared computer it can be someone else's
    prompt: 'select_account',
  }).toString();
  return { url: url.toString(), started };
}

/** Which account signed in, from the code that Google sent the browser back with. */
export async function readGoogleAccount(code: string, { nonce, verifier, redirectUri }: StartedSignIn): Promise<GoogleAccount> {
  const response = await fetch(getAddresses().token, {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  });
  const answer = await response.json();
  // Such as "invalid_client", when the setup is wrong. Nothing else of the answer may reach the log
  if (!response.ok) throw new Error(`Google answered ${response.status} ${String(answer.error).slice(0, 40)}`);
  return readIdToken(answer.id_token, nonce);
}

/**
 * Checks an ID token and reads the account from it. Its signature needs no check, because it came
 * straight from Google and not through the browser.
 */
export function readIdToken(idToken: unknown, nonce: string): GoogleAccount {
  const claims = JSON.parse(Buffer.from(String(idToken).split('.')[1] ?? '', 'base64url').toString() || 'null');
  const problem =
    (!claims && 'is missing') ||
    (!ISSUERS.includes(claims.iss) && 'isn’t from Google') ||
    (claims.aud !== process.env.GOOGLE_CLIENT_ID && 'is for another site') ||
    (!(claims.exp * 1000 > Date.now()) && 'has expired') ||
    (claims.nonce !== nonce && 'belongs to another sign-in') ||
    ((typeof claims.sub !== 'string' || !claims.sub) && 'names no account');
  if (problem) throw new Error(`The ID token ${problem}`);
  return { key: hashKey('google', claims.sub), hint: shortenAddress(claims.email) };
}

const MAX_HINT_LENGTH = 60;

/** 'k•••@gmail.com': enough for the player to recognize it, and all that is kept of the address. */
export function shortenAddress(email: unknown): string {
  const [, first, domain] = (typeof email === 'string' && email.match(/^(.).*@([^@\s]+)$/u)) || [];
  if (!first) return 'Google account';
  const hint = `${first}•••@${domain}`;
  return hint.length > MAX_HINT_LENGTH ? `${hint.slice(0, MAX_HINT_LENGTH - 1)}…` : hint;
}

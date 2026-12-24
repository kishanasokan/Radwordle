import { NextResponse, type NextRequest } from 'next/server';
import { CONNECTED_COOKIE } from '../saved';
import { isSyncOn } from '../state';
import { NotConnected, type GoogleAccount } from './database';
import type { StartedSignIn } from './google';
import { seal, unseal } from './keys';
import { BadRequest } from './read';

/** The rules that every route under /api/sync follows (FEATURED_PLAN.md §9.5). */

const COOKIE = 'radiordle_sync';
const GOOGLE_COOKIE = 'radiordle_google';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;
/** For signing in at Google, and again for answering what the page asks after that. */
const SIGN_IN_SECONDS = 15 * 60;
/** Vercel takes at most 4.5 MB. Ten years of dailies and archive games are about 2 MB. */
const MAX_BODY_LENGTH = 4_000_000;

export const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (status: number, error: string) => answer({ error }, status);

/** Page scripts can't read it, and other sites can't send it along with a request of theirs. */
function setCookie(response: NextResponse, name: string, value: string, maxAge: number) {
  response.cookies.set(name, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/sync',
    maxAge,
  });
  return response;
}

/** The token is the only thing that connects a device. The other cookie tells the page that there is one. */
function setToken(response: NextResponse, token: string, maxAge: number) {
  setCookie(response, COOKIE, token, maxAge);
  response.cookies.set(CONNECTED_COOKIE, token && '1', { secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge });
  return response;
}
const removeToken = (response: NextResponse) => setToken(response, '', 0);

/** Answers, and connects this device or keeps it connected for another year. */
export const answerDevice = (token: string, body: object, status = 200) => setToken(answer(body, status), token, ONE_YEAR_SECONDS);

/** Answers a device that has just been disconnected. */
export const answerDisconnected = () => removeToken(answer({ ok: true }));

export const answerFile = (name: string, content: object) =>
  new NextResponse(JSON.stringify(content, null, 2), {
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
    },
  });

/** What the Google account opens is no longer what the page has shown, so it has to look again. */
export const hasChanged = () => fail(409, 'This has changed in the meantime.');

export function getToken(request: NextRequest): string {
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) throw new NotConnected();
  return token;
}

// ── Google ───────────────────────────────────────────────────────────────────

/**
 * What the browser keeps while the player signs in, and after that whose account it was. It is one
 * cookie, so a sign-in can't be finished twice. It is sealed, because the key of an account opens what is
 * saved with it.
 */
type GoogleCookie = { started: StartedSignIn } | { account: GoogleAccount };

export const keepGoogle = (response: NextResponse, value: GoogleCookie) =>
  setCookie(response, GOOGLE_COOKIE, seal(value, SIGN_IN_SECONDS * 1000), SIGN_IN_SECONDS);
export const forgetGoogle = (response: NextResponse) => setCookie(response, GOOGLE_COOKIE, '', 0);

export function readGoogleCookie(request: NextRequest): Partial<{ started: StartedSignIn; account: GoogleAccount }> {
  return (unseal(request.cookies.get(GOOGLE_COOKIE)?.value ?? '') as GoogleCookie | null) ?? {};
}

class NotSignedIn extends Error {}

/** The account with which the player has just signed in. */
export function getGoogleAccount(request: NextRequest): GoogleAccount {
  const { account } = readGoogleCookie(request);
  if (!account) throw new NotSignedIn();
  return account;
}

type Context = { params: Promise<Record<string, string>> };
type Handler = (request: NextRequest, context: Context) => Promise<NextResponse>;

/** For a route that only reads. */
export const syncRoute =
  (handler: Handler): Handler =>
  async (request, context) => {
    // Not "not connected": devices keep their connection until sync is back on
    if (!isSyncOn()) return fail(503, 'Sync is turned off.');
    try {
      return await handler(request, context);
    } catch (error) {
      if (error instanceof NotConnected) return removeToken(fail(401, 'This device isn’t connected.'));
      if (error instanceof NotSignedIn) return fail(410, 'This sign-in is over. Continue with Google again.');
      if (error instanceof BadRequest) return fail(400, error.message);
      console.error('Sync failed:', error instanceof Error ? error.message : error);
      return fail(502, 'Something went wrong. Try again later.');
    }
  };

/** For a route that changes something: only from the site's own pages, and only with JSON. */
export const syncChange = (handler: (request: NextRequest, body: Record<string, unknown>, context: Context) => Promise<NextResponse>): Handler =>
  syncRoute(async (request, context) => {
    if (!isFromThisSite(request)) return fail(403, 'This request came from another site.');
    if (!request.headers.get('content-type')?.startsWith('application/json')) return fail(415, 'JSON is needed.');
    const text = await request.text();
    if (text.length > MAX_BODY_LENGTH) return fail(413, 'That is too much at once.');
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail(400, 'JSON is needed.');
    return handler(request, body as Record<string, unknown>, context);
  });

function isFromThisSite(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  return origin !== null && URL.canParse(origin) && new URL(origin).host === request.headers.get('host');
}

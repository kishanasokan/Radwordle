import { NextResponse, type NextRequest } from 'next/server';
import { TooManyAttempts, limitAttempts } from './attempts';
import { NotConnected } from './database';
import { BadRequest } from './read';

/** The rules that every route under /api/sync follows (FEATURED_PLAN.md §9.5). */

const COOKIE = 'radiordle_sync';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;
/** Vercel takes at most 4.5 MB. Ten years of dailies and archive games are about 2 MB. */
const MAX_BODY_LENGTH = 4_000_000;

/** One message for every code that doesn't work, so that it says nothing about why. */
const CODE_FAILED = 'That code didn’t work. Check it and try again.';

export const answer = (body: object, status = 200, headers?: Record<string, string>) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const fail = (status: number, error: string, headers?: Record<string, string>) => answer({ error }, status, headers);

/** The token in it is the only thing that connects a device. Page scripts can't read it. */
function setCookie(response: NextResponse, token: string, maxAge: number) {
  response.cookies.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/sync',
    maxAge,
  });
  return response;
}

/** Answers, and connects this device or keeps it connected for another year. */
export const answerDevice = (token: string, body: object, status = 200) => setCookie(answer(body, status), token, ONE_YEAR_SECONDS);

/** Answers a device that has just been disconnected. */
export const answerDisconnected = () => setCookie(answer({ ok: true }), '', 0);

export const answerFile = (name: string, content: object) =>
  new NextResponse(JSON.stringify(content, null, 2), {
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
    },
  });

export const codeFailed = () => fail(404, CODE_FAILED);
export const isDeleted = () => fail(409, 'This progress was deleted. It can still be restored.');

export function getToken(request: NextRequest): string {
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) throw new NotConnected();
  return token;
}

/** Tries a code, at most 10 wrong ones per 15 minutes from one address. */
export const tryCode = <T>(request: NextRequest, attempt: () => Promise<T | null>) =>
  limitAttempts(request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown', attempt);

type Context = { params: Promise<Record<string, string>> };
type Handler = (request: NextRequest, context: Context) => Promise<NextResponse>;

/** For a route that only reads. */
export const syncRoute =
  (handler: Handler): Handler =>
  async (request, context) => {
    // Not "not connected": devices keep their connection until sync is back on
    if (process.env.NEXT_PUBLIC_SYNC_ENABLED !== 'true') return fail(503, 'Sync is turned off.');
    try {
      return await handler(request, context);
    } catch (error) {
      if (error instanceof NotConnected) return setCookie(fail(401, 'This device isn’t connected.'), '', 0);
      if (error instanceof BadRequest) return fail(400, error.message);
      if (error instanceof TooManyAttempts) return fail(429, CODE_FAILED, { 'Retry-After': String(error.retryAfterSeconds) });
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

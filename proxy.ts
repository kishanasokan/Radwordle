import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { IS_REHEARSAL } from '@/lib/rehearsal';

/** The password in front of the rehearsal (lib/rehearsal.ts). Without REHEARSAL_PASSWORD nothing opens. */

const COOKIE = 'radiordle_rehearsal';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

const HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };

const askPassword = (isWrong: boolean) => `<!DOCTYPE html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Radiordle rehearsal</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#111b38;color:#fff;font:16px system-ui}
form{display:grid;gap:14px;width:min(320px,85vw)}h1{margin:0;font-size:24px}p{margin:0;color:#ff8f85}
input,button{font:inherit;padding:14px;border:0;border-radius:12px}button{background:#f6b83c;color:#111b38;font-weight:700}</style>
<form method="post"><h1>Radiordle rehearsal</h1>${isWrong ? '<p>That isn’t the password.</p>' : ''}
<input type="password" name="password" aria-label="Password" placeholder="Password" autocomplete="current-password" required autofocus>
<button>Open</button></form></html>`;

const sign = (password: string) => createHmac('sha256', password).update('rehearsal').digest('hex');
const isSame = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function proxy(request: NextRequest) {
  if (!IS_REHEARSAL) return NextResponse.next();
  const password = process.env.REHEARSAL_PASSWORD;
  if (!password) return new NextResponse('The rehearsal has no password yet.', { status: 503, headers: HEADERS });

  const key = sign(password);
  if (isSame(request.cookies.get(COOKIE)?.value ?? '', key)) {
    const response = NextResponse.next();
    response.headers.set('X-Robots-Tag', HEADERS['X-Robots-Tag']);
    return response;
  }

  if (request.nextUrl.pathname.startsWith('/api/')) return NextResponse.json({ error: 'The password is needed first.' }, { status: 401, headers: HEADERS });

  const isForm = request.method === 'POST' && request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded');
  if (isForm) {
    const given = new URLSearchParams(await request.text()).get('password')?.trim() ?? '';
    if (isSame(sign(given), key)) {
      const response = NextResponse.redirect(request.nextUrl, { status: 303, headers: HEADERS });
      response.cookies.set(COOKIE, key, {
        httpOnly: true,
        secure: request.nextUrl.protocol === 'https:',
        sameSite: 'lax',
        path: '/',
        maxAge: ONE_YEAR_SECONDS,
      });
      return response;
    }
  }
  return new NextResponse(askPassword(Boolean(isForm)), { status: 401, headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8' } });
}

// A phone fetches the icon for its home screen without cookies
export const config = { matcher: '/((?!favicon|apple-touch-icon).*)' };

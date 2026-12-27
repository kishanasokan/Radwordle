import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { IS_REHEARSAL } from '@/lib/rehearsal';
import { supabase } from '@/lib/supabase';

/**
 * The password in front of the test site (lib/rehearsal.ts). The database knows it, so that it is not in this
 * public code. REHEARSAL_PASSWORD, the weekly challenge test site's own, only signs the cookie here: it doesn't
 * open this site, and without it nothing opens.
 */

const COOKIE = 'radiordle_rehearsal';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

const HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };

const PAGE_START = `<!DOCTYPE html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Radiordle test site</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#111b38;color:#fff;font:16px system-ui}
form{display:grid;gap:14px;width:min(320px,85vw)}h1{margin:0;font-size:24px}p{margin:0;line-height:1.5}.wrong{color:#ff8f85}
input,button{font:inherit;padding:14px;border:0;border-radius:12px}button{background:#f6b83c;color:#111b38;font-weight:700}</style>`;

const askPassword = (message = '') => `${PAGE_START}
<form method="post"><h1>Radiordle test site</h1>${message ? `<p class="wrong">${message}</p>` : ''}
<input type="password" name="password" aria-label="Password" placeholder="Password" autocomplete="current-password" required autofocus>
<button>Open</button></form></html>`;

/**
 * /start-over makes this device new to the test site, for testing a first visit. It empties only this
 * address's own storage in this browser. What was saved with Google is deleted on the Save progress page.
 */
const START_OVER = '/start-over';
const PLAYER_COOKIES = { radiordle_pid: '/', radiordle_connected: '/', radiordle_sync: '/api/sync', radiordle_google: '/api/sync' };

const START_OVER_PAGE = `${PAGE_START}
<form method="post"><h1>Start over</h1>
<p>This removes every test game and setting from this device, on the test site only. The real Radiordle isn’t touched.</p>
<button>Start over on this device</button></form>`;

const EMPTY_PAGE = `${PAGE_START}
<form><h1>Starting over…</h1></form>
<script>
localStorage.clear();
sessionStorage.clear();
const request = indexedDB.deleteDatabase('radiordle_identity');
request.onsuccess = request.onerror = () => location.replace('/');
request.onblocked = () => { document.querySelector('h1').textContent = 'Close the other test site tabs to finish'; };
</script>`;

const sign = (secret: string) => createHmac('sha256', secret).update('learn anatomy').digest('hex');
const isSame = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function startOver(isConfirmed: boolean) {
  const response = new NextResponse(isConfirmed ? EMPTY_PAGE : START_OVER_PAGE, { headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8' } });
  if (isConfirmed) for (const [name, path] of Object.entries(PLAYER_COOKIES)) response.cookies.set(name, '', { path, maxAge: 0 });
  return response;
}

export async function proxy(request: NextRequest) {
  if (!IS_REHEARSAL) return NextResponse.next();
  const secret = process.env.REHEARSAL_PASSWORD;
  if (!secret) return new NextResponse('The test site has no password yet.', { status: 503, headers: HEADERS });

  const key = sign(secret);
  if (isSame(request.cookies.get(COOKIE)?.value ?? '', key)) {
    if (request.nextUrl.pathname === START_OVER) return startOver(request.method === 'POST');
    const response = NextResponse.next();
    response.headers.set('X-Robots-Tag', HEADERS['X-Robots-Tag']);
    return response;
  }

  if (request.nextUrl.pathname.startsWith('/api/')) return NextResponse.json({ error: 'The password is needed first.' }, { status: 401, headers: HEADERS });

  const isForm = request.method === 'POST' && request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded');
  let message = '';
  if (isForm) {
    const given = new URLSearchParams(await request.text()).get('password')?.trim() ?? '';
    const { data: isRight, error } = await supabase.rpc('anatomy_password', { p_password: given });
    if (isRight === true) {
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
    message = error ? 'That couldn’t be checked. Please try again.' : 'That isn’t the password.';
  }
  return new NextResponse(askPassword(message), { status: 401, headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8' } });
}

// A phone fetches the icon for its home screen without cookies
export const config = { matcher: '/((?!favicon|apple-touch-icon).*)' };

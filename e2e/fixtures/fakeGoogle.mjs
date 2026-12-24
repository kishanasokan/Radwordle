import { createHash, randomUUID } from 'node:crypto';

/**
 * A stand-in for Google's sign-in, with two invented players. fakeSupabase.mjs serves it at /google/, so
 * its address is another one than the site's, as with the real one. The unit tests call it directly.
 *
 * It is as strict as Google about what the site sends: the client and its secret, the address to go back
 * to, a code that works once, and PKCE.
 */
export const GOOGLE_SETUP = { GOOGLE_CLIENT_ID: 'an-invented-client.example', GOOGLE_CLIENT_SECRET: 'an invented secret' };

/** The accounts on the page. The tests can also use any other address at example.com. */
const PLAYERS = ['alex@example.com', 'sam@example.com'];

/** An invented account ID, as long as a real one. */
export const makeAccountId = (email) => `1${BigInt(`0x${createHash('sha256').update(email).digest('hex')}`).toString().slice(0, 20)}`;

const CALLBACK = '/api/sync/google/callback';
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

export class FakeGoogle {
  /** Sign-ins that the site hasn't asked about yet, by their code. */
  #codes = new Map();
  /** Changes what the next ID tokens say, for the tests of what the site refuses. */
  claims = {};

  /** What is wrong with the address of a sign-in page, or null. */
  findProblem(url) {
    const params = new URL(url).searchParams;
    const wanted = { client_id: GOOGLE_SETUP.GOOGLE_CLIENT_ID, response_type: 'code', scope: 'openid email', code_challenge_method: 'S256', prompt: 'select_account' };
    const wrong = Object.keys(wanted).find((name) => params.get(name) !== wanted[name]);
    if (wrong) return `${wrong} is ${params.get(wrong)}`;
    const missing = ['state', 'nonce', 'code_challenge'].find((name) => (params.get(name) ?? '').length < 43);
    if (missing) return `${missing} is too short`;
    return URL.canParse(params.get('redirect_uri')) && new URL(params.get('redirect_uri')).pathname === CALLBACK ? null : 'redirect_uri_mismatch';
  }

  /** Where the browser goes once the player has picked an account, or cancelled with null. */
  signIn(url, email) {
    const problem = this.findProblem(url);
    if (problem) throw new Error(`The sign-in page refuses this: ${problem}`);
    const params = Object.fromEntries(new URL(url).searchParams);
    const back = new URL(params.redirect_uri);
    back.searchParams.set('state', params.state);
    if (email === null) back.searchParams.set('error', 'access_denied');
    else {
      const code = `4/${randomUUID()}`;
      this.#codes.set(code, { ...params, email });
      back.searchParams.set('code', code);
    }
    return back.toString();
  }

  /** Answers the site's own server, which has a code and wants to know whose it is. */
  token(text) {
    const sent = Object.fromEntries(new URLSearchParams(text));
    const refuse = (status, error) => ({ status, body: { error, error_description: `Refused: ${text}` } });
    if (sent.client_id !== GOOGLE_SETUP.GOOGLE_CLIENT_ID || sent.client_secret !== GOOGLE_SETUP.GOOGLE_CLIENT_SECRET) return refuse(401, 'invalid_client');
    if (sent.grant_type !== 'authorization_code') return refuse(400, 'unsupported_grant_type');
    const signIn = this.#codes.get(sent.code);
    this.#codes.delete(sent.code);
    const challenge = createHash('sha256').update(sent.code_verifier ?? '').digest('base64url');
    if (!signIn || signIn.redirect_uri !== sent.redirect_uri || signIn.code_challenge !== challenge) return refuse(400, 'invalid_grant');
    const now = Math.floor(Date.now() / 1000);
    const { email, nonce } = signIn;
    const claims = { iss: 'https://accounts.google.com', aud: sent.client_id, azp: sent.client_id, sub: makeAccountId(email), email, email_verified: true, nonce, iat: now, exp: now + 3600, ...this.claims };
    return { status: 200, body: { access_token: 'an invented access token', expires_in: 3599, scope: 'openid email', token_type: 'Bearer', id_token: `${encode({ alg: 'RS256' })}.${encode(claims)}.signature` } };
  }
}

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>body{max-width:360px;margin:15vh auto;padding:0 20px;font:16px/1.5 system-ui}a{display:block;margin:12px 0;padding:14px;border:1px solid #747775;border-radius:12px;color:#1f1f1f;text-decoration:none}</style>
</head><body><h1>${title}</h1>${body}</body></html>`;

/** Serves /google/auth and /google/token. */
export function createFakeGoogle() {
  const google = new FakeGoogle();
  return async (req, res) => {
    const url = new URL(req.url, 'http://fake');
    if (url.pathname === '/google/token' && req.method === 'POST') {
      const { status, body } = google.token(await new Response(req).text());
      res.writeHead(status, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(body));
    }
    const problem = url.pathname === '/google/auth' ? google.findProblem(url) : 'This page doesn’t exist';
    if (problem) {
      res.writeHead(400, { 'content-type': 'text/html' });
      return res.end(page('This isn’t right', escape(problem)));
    }
    const account = url.searchParams.get('account');
    if (account !== null) {
      url.searchParams.delete('account');
      res.writeHead(302, { location: google.signIn(url, account.endsWith('@example.com') ? account : null) });
      return res.end();
    }
    const link = (email, text) => `<a href="${escape(`${url.pathname}${url.search}&account=${encodeURIComponent(email)}`)}">${text}</a>`;
    res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
    res.end(page('Not the real Google', `<p>Pick an invented player to try Radiordle’s sign-in.</p>${PLAYERS.map((email) => link(email, email)).join('')}${link('', 'Cancel')}`));
  };
}

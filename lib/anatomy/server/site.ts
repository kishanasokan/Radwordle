import { createHmac } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { supabase } from '@/lib/supabase';

/**
 * Reports, totals and friend matches (ANATOMY_PLAN.md §7 and §8). They come from players without an account, so the database takes
 * them only with a key that this server alone can make. `anatomy_library` holds its hash.
 */

/** A whole library's totals are about 20 KB. */
const MAX_BODY_LENGTH = 50_000;

const makeKey = (value: string) => {
  const pepper = process.env.SYNC_PEPPER;
  if (!pepper) throw new Error('SYNC_PEPPER is missing');
  return createHmac('sha256', pepper).update(`anatomy ${value}`).digest('hex');
};

export const getSiteKey = () => makeKey('site');
/** A device's own random code, so that the database never has the code itself. */
export const hashDevice = (code: string) => makeKey(`device:${code}`);
/** The same code in a friend match, so that a match and a report can't be linked. */
export const hashPlayer = (code: string) => makeKey(`player:${code}`);

/** A device's internet address, only to limit how many matches it makes. */
export const hashAddress = (request: NextRequest) =>
  makeKey(`address:${request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown'}`);

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export class BadRequest extends Error {}

/** Calls a database function with the site's key. */
export async function callAsSite<T = object>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, { p_site_key: getSiteKey(), ...args });
  // A value that the tables don't take
  if (error && ['22023', '23514', '23502'].includes(error.code)) throw new BadRequest();
  if (error) throw new Error(`${name} failed: ${error.code} ${error.message}`);
  return data as T;
}

/** A route that takes JSON from the site's own pages only. Its handler gives the answer. */
export const siteRoute = (handle: (body: Record<string, unknown>, request: NextRequest) => Promise<object>) => async (request: NextRequest) => {
  try {
    const origin = request.headers.get('origin');
    if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get('host')) return answer({ error: 'This request came from another site.' }, 403);
    const text = await request.text();
    if (text.length > MAX_BODY_LENGTH) return answer({ error: 'That is too much at once.' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {}
    if (typeof body !== 'object' || body === null) throw new BadRequest();
    return answer(await handle(body as Record<string, unknown>, request));
  } catch (error) {
    if (error instanceof BadRequest) return answer({ error: 'This can’t be saved.' }, 400);
    console.error('Anatomy:', error instanceof Error ? error.message : error);
    return answer({ error: 'Something went wrong. Try again later.' }, 502);
  }
};

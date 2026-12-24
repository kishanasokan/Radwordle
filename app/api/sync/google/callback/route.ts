import { NextResponse, type NextRequest } from 'next/server';
import { readGoogleAccount } from '@/lib/sync/server/google';
import { forgetGoogle, keepGoogle, readGoogleCookie } from '@/lib/sync/server/route';
import { isSyncOn } from '@/lib/sync/state';

/** Google's code for this sign-in is in the address, so no cache and no next page may see that. */
const goTo = (path: string) =>
  new NextResponse(null, { status: 303, headers: { Location: path, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });

/**
 * Where Google sends the player after signing in. It connects and changes nothing: it only remembers
 * which account it was. The Save progress page then looks up what is saved with it, and asks.
 */
export async function GET(request: NextRequest) {
  if (!isSyncOn()) return goTo('/');
  const params = request.nextUrl.searchParams;
  try {
    const { started } = readGoogleCookie(request);
    // Another site sent this browser here, or the player took too long
    if (!started || params.get('state') !== started.state) return goTo('/sync?google=failed');
    if (params.get('error') === 'access_denied') return forgetGoogle(goTo('/sync?google=cancelled'));
    const account = await readGoogleAccount(params.get('code') ?? '', started);
    return keepGoogle(goTo('/sync?google=done'), { account });
  } catch (error) {
    console.error('Google sign-in failed:', error instanceof Error ? error.message : error);
    return forgetGoogle(goTo('/sync?google=failed'));
  }
}

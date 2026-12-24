import { NextRequest, NextResponse } from 'next/server';
import { getPlayerResults } from '@/lib/featured';
import { createRateLimit } from '@/lib/rateLimit';

const checkRateLimit = createRateLimit({ requests: 10, perMs: 60_000 });

/**
 * GET /api/featured-stats?hash=xxx
 *
 * How this player's finished Featured Cases went, for a browser that has lost them (lib/featuredRecovery.ts).
 * It gives the games and not the stats, because the device works those out from its saved games.
 */
export async function GET(request: NextRequest) {
  const secondsToWait = checkRateLimit(request);
  if (secondsToWait !== null) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again later.' },
      { status: 429, headers: { 'Retry-After': String(secondsToWait) } }
    );
  }

  const playerHash = request.nextUrl.searchParams.get('hash');
  if (!playerHash) {
    return NextResponse.json({ error: 'Player hash is required' }, { status: 400 });
  }
  // The same check as /api/player-stats
  if (!/^[a-z0-9-]+$/i.test(playerHash) || playerHash.length > 50) {
    return NextResponse.json({ error: 'Invalid player hash format' }, { status: 400 });
  }

  try {
    return NextResponse.json({ results: await getPlayerResults(playerHash) });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch Featured Case results' }, { status: 500 });
  }
}

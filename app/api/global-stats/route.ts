import { NextResponse } from 'next/server';
import { countGlobalStats } from '@/lib/supabase';

/**
 * GET /api/global-stats
 *
 * How many guesses all players' wins took. Vercel keeps the answer for an hour, and then gives the old one
 * while it gets a new one, so opening the Stats popup doesn't make the database count every game.
 */
export async function GET() {
  const stats = await countGlobalStats();
  // A failure is never kept, so the next visitor tries again
  if (!stats) {
    return NextResponse.json({ error: 'Failed to fetch global stats' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json(stats, {
    headers: { 'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' },
  });
}

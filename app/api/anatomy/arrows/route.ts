import { NextResponse } from 'next/server';
import { IS_REHEARSAL } from '@/lib/rehearsal';
import type { ArrowAnswer } from '@/lib/anatomy/arrowCheck';
import { listAnswers, saveAnswer } from '@/lib/anatomy/server/arrows';
import { BadRequest, siteRoute } from '@/lib/anatomy/server/site';

/** The answers of the arrow check. On the test site only. */
export async function GET() {
  if (!IS_REHEARSAL) return new Response(null, { status: 404 });
  try {
    return NextResponse.json(await listAnswers(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Arrows:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'The answers didn’t load.' }, { status: 502 });
  }
}

export const POST = siteRoute(async ({ mark, answer }) => {
  if (!IS_REHEARSAL || typeof mark !== 'string' || (answer !== null && typeof answer !== 'object')) throw new BadRequest();
  await saveAnswer(mark, answer as ArrowAnswer | null);
  return { status: 'ok' };
});

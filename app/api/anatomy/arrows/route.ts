import { NextResponse } from 'next/server';
import { IS_REHEARSAL } from '@/lib/rehearsal';
import type { ArrowAnswer, HighlightAnswer } from '@/lib/anatomy/arrowCheck';
import { listAnswers, listHighlightAnswers, saveAnswer, saveHighlightAnswer } from '@/lib/anatomy/server/arrows';
import { BadRequest, siteRoute } from '@/lib/anatomy/server/site';

/** The answers of the arrow check. On the test site only. */
export async function GET() {
  if (!IS_REHEARSAL) return new Response(null, { status: 404 });
  try {
    const [arrows, highlights] = await Promise.all([listAnswers(), listHighlightAnswers()]);
    return NextResponse.json({ arrows, highlights }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Arrows:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'The answers didn’t load.' }, { status: 502 });
  }
}

export const POST = siteRoute(async ({ mark, answer, highlight }) => {
  // One of the two: an arrow's answer or its highlight's
  const given = highlight === undefined ? answer : highlight;
  if (!IS_REHEARSAL || typeof mark !== 'string' || typeof given !== 'object') throw new BadRequest();
  if (highlight === undefined) await saveAnswer(mark, given as ArrowAnswer | null);
  else await saveHighlightAnswer(mark, given as HighlightAnswer | null);
  return { status: 'ok' };
});

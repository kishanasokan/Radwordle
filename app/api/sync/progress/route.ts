import { fetchProgress, send } from '@/lib/sync/server/database';
import { hashKey } from '@/lib/sync/server/keys';
import { BadRequest, readGames, readGuessTime } from '@/lib/sync/server/read';
import { answerDevice, getToken, syncChange, syncRoute } from '@/lib/sync/server/route';

function readAfter(after: unknown): number {
  if (!Number.isSafeInteger(after) || (after as number) < 0) throw new BadRequest('after has to be a number');
  return after as number;
}

/** What was saved after the `rev` this device has: GET /api/sync/progress?after=12 */
export const GET = syncRoute(async (request) => {
  const token = getToken(request);
  const after = readAfter(Number(request.nextUrl.searchParams.get('after') ?? 0));
  return answerDevice(token, await fetchProgress(hashKey('device', token), after));
});

/** Saves games of this device, and answers with what is new since `after`, as GET does. */
export const POST = syncChange(async (request, body) => {
  const token = getToken(request);
  const { rows, refused } = readGames(body);
  const progress = await send(hashKey('device', token), rows, readGuessTime(body.guessTime), readAfter(body.after));
  return answerDevice(token, { ...progress, refused });
});

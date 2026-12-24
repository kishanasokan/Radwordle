import { look, readAll } from '@/lib/sync/server/database';
import { readCode } from '@/lib/sync/server/keys';
import { answer, codeFailed, syncChange, tryCode } from '@/lib/sync/server/route';

/** What is saved under a code, to show both sides before the player chooses to combine them. Connects nothing. */
export const POST = syncChange(async (request, body) => {
  const progress = await tryCode(request, async () => {
    const key = readCode(String(body.code));
    return key && readAll((after) => look(key, after));
  });
  return progress ? answer(progress) : codeFailed();
});

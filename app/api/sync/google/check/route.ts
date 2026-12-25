import { look, readAll } from '@/lib/sync/server/database';
import { answer, getGoogleAccount, syncChange } from '@/lib/sync/server/route';

/** The account the player has just signed in with, and what is saved with it, or null. Connects nothing. */
export const POST = syncChange(async (request) => {
  const { key, hint } = getGoogleAccount(request);
  return answer({ googleHint: hint, saved: await readAll((after) => look(key, after)) });
});

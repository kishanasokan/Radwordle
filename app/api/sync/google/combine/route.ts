import { fetchProgressOrNull } from '@/lib/anatomy/server/progress';
import { combineProfiles } from '@/lib/sync/server/combineProfiles';
import { hashKey } from '@/lib/sync/server/keys';
import { answerDevice, forgetGoogle, getGoogleAccount, getToken, hasChanged, syncChange } from '@/lib/sync/server/route';

/** Combines what is saved with the account the player has just signed in with into this device's saved progress. */
export const POST = syncChange(async (request) => {
  const token = getToken(request);
  const { key } = getGoogleAccount(request);
  if (!(await combineProfiles(hashKey('device', token), key))) return hasChanged();
  await fetchProgressOrNull(hashKey('device', token)); // moves Learn Anatomy's along
  return forgetGoogle(answerDevice(token, { ok: true }));
});

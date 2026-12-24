import { addGoogle } from '@/lib/sync/server/database';
import { hashKey } from '@/lib/sync/server/keys';
import { answerDevice, forgetGoogle, getGoogleAccount, getToken, hasChanged, syncChange } from '@/lib/sync/server/route';

/**
 * Lets the account the player has just signed in with open this device's saved progress too. With
 * `startOver`, also when it opened progress that was deleted, which is then left behind.
 */
export const POST = syncChange(async (request, body) => {
  const token = getToken(request);
  const account = getGoogleAccount(request);
  if (!(await addGoogle(hashKey('device', token), account, body.startOver === true))) return hasChanged();
  return forgetGoogle(answerDevice(token, { googleHint: account.hint }));
});

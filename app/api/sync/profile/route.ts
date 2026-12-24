import { readCodeName } from '@/lib/sync/codeName';
import { createWithCode, createWithGoogle, deleteProfile } from '@/lib/sync/server/database';
import { hashKey, makeCode } from '@/lib/sync/server/keys';
import { readNewDevice } from '@/lib/sync/server/newDevice';
import { BadRequest } from '@/lib/sync/server/read';
import { answerDevice, answerDisconnected, forgetGoogle, getGoogleAccount, getToken, hasChanged, syncChange } from '@/lib/sync/server/route';

/**
 * Saves this device's progress under a new code, which is only ever in this one answer. With `google`,
 * under the account the player has just signed in with. `startOver` leaves what was deleted there behind.
 */
export const POST = syncChange(async (request, body) => {
  if (body.google === true) {
    const { token, device, refused } = readNewDevice(request, body);
    const progress = await createWithGoogle(device, getGoogleAccount(request), body.startOver === true);
    if (progress === 'taken' || progress === 'deleted') return hasChanged();
    return forgetGoogle(answerDevice(token, { ...progress, refused }, 201));
  }
  const name = readCodeName(body.codeName);
  if (!name) throw new BadRequest('The code needs 3 to 20 letters, numbers or hyphens.');
  const { token, device, refused } = readNewDevice(request, body);
  const { code, key } = makeCode(name);
  const progress = await createWithCode(device, { key, name });
  return answerDevice(token, { ...progress, refused, code }, 201);
});

/** Deletes the saved progress. For 30 days its code or Google account brings it back. */
export const DELETE = syncChange(async (request) => {
  await deleteProfile(hashKey('device', getToken(request)));
  return answerDisconnected();
});

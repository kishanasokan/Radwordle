import { create, deleteProfile } from '@/lib/sync/server/database';
import { hashKey } from '@/lib/sync/server/keys';
import { readNewDevice } from '@/lib/sync/server/newDevice';
import { answerDevice, answerDisconnected, forgetGoogle, getGoogleAccount, getToken, hasChanged, syncChange } from '@/lib/sync/server/route';

/**
 * Saves this device's progress with the account the player has just signed in with. `startOver` leaves
 * what was deleted there behind.
 */
export const POST = syncChange(async (request, body) => {
  const { token, device, refused } = readNewDevice(request, body);
  const progress = await create(device, getGoogleAccount(request), body.startOver === true);
  if (progress === 'taken' || progress === 'deleted') return hasChanged();
  return forgetGoogle(answerDevice(token, { ...progress, refused }, 201));
});

/** Deletes the saved progress. For 30 days its Google account brings it back. */
export const DELETE = syncChange(async (request) => {
  await deleteProfile(hashKey('device', getToken(request)));
  return answerDisconnected();
});

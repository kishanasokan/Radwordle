import { connect, removeDevice } from '@/lib/sync/server/database';
import { hashKey } from '@/lib/sync/server/keys';
import { readNewDevice } from '@/lib/sync/server/newDevice';
import { answerDevice, answerDisconnected, forgetGoogle, getGoogleAccount, getToken, hasChanged, syncChange } from '@/lib/sync/server/route';

/**
 * Connects this device to what is saved with the account the player has just signed in with. With
 * `restore`, also when that was deleted.
 */
export const POST = syncChange(async (request, body) => {
  const { token, device, refused } = readNewDevice(request, body);
  const progress = await connect(device, getGoogleAccount(request).key, body.restore === true);
  if (!progress || progress === 'deleted') return hasChanged();
  return forgetGoogle(answerDevice(token, { ...progress, refused }));
});

/** Disconnects this device. What it saved stays. */
export const DELETE = syncChange(async (request) => {
  await removeDevice(hashKey('device', getToken(request)));
  return answerDisconnected();
});

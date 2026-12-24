import { connect, removeDevice } from '@/lib/sync/server/database';
import { hashKey, readCode } from '@/lib/sync/server/keys';
import { readNewDevice } from '@/lib/sync/server/newDevice';
import { answerDevice, answerDisconnected, codeFailed, getToken, isDeleted, syncChange, tryCode } from '@/lib/sync/server/route';

/** Connects this device to the progress saved under a code. With `restore`, also when that was deleted. */
export const POST = syncChange(async (request, body) => {
  const { token, device, refused } = readNewDevice(request, body);
  const progress = await tryCode(request, async () => {
    const key = readCode(String(body.code));
    return key && connect(device, key, body.restore === true);
  });
  if (!progress) return codeFailed();
  if (progress === 'deleted') return isDeleted();
  return answerDevice(token, { ...progress, refused });
});

/** Disconnects this device. What it saved stays. */
export const DELETE = syncChange(async (request) => {
  await removeDevice(hashKey('device', getToken(request)));
  return answerDisconnected();
});

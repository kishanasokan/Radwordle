import { removeAccount } from '@/lib/sync/server/database';
import { hashKey } from '@/lib/sync/server/keys';
import { readId } from '@/lib/sync/server/read';
import { answerDevice, getToken, hasChanged, syncChange } from '@/lib/sync/server/route';

/** Takes a Google account off this device's saved progress, except the last one. Devices stay connected. */
export const DELETE = syncChange(async (request, _body, { params }) => {
  const token = getToken(request);
  if (!(await removeAccount(hashKey('device', token), readId((await params).id)))) return hasChanged();
  return answerDevice(token, { ok: true });
});

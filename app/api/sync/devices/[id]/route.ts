import { removeDevice } from '@/lib/sync/server/database';
import { hashKey } from '@/lib/sync/server/keys';
import { readId } from '@/lib/sync/server/read';
import { answerDevice, getToken, syncChange } from '@/lib/sync/server/route';

/** Disconnects another device of the same player. What it saved stays. */
export const DELETE = syncChange(async (request, _body, { params }) => {
  const token = getToken(request);
  await removeDevice(hashKey('device', token), readId((await params).id));
  return answerDevice(token, { ok: true });
});

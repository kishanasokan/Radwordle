import { removeDevice } from '@/lib/sync/server/database';
import { hashKey } from '@/lib/sync/server/keys';
import { BadRequest } from '@/lib/sync/server/read';
import { answerDevice, getToken, syncChange } from '@/lib/sync/server/route';

/** Disconnects another device of the same player. What it saved stays. */
export const DELETE = syncChange(async (request, _body, { params }) => {
  const token = getToken(request);
  const { id } = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new BadRequest('That isn’t a device.');
  await removeDevice(hashKey('device', token), id);
  return answerDevice(token, { ok: true });
});

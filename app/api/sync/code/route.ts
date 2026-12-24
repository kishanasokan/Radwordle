import { readCodeName } from '@/lib/sync/codeName';
import { setCode } from '@/lib/sync/server/database';
import { hashKey, makeCode } from '@/lib/sync/server/keys';
import { BadRequest } from '@/lib/sync/server/read';
import { answerDevice, getToken, syncChange } from '@/lib/sync/server/route';

/**
 * Changes the part of the code that the player chose. With `makeNew` the whole code is new: it is only
 * in this one answer, and the old one stops working. Connected devices stay connected.
 */
export const POST = syncChange(async (request, body) => {
  const token = getToken(request);
  const name = readCodeName(body.codeName);
  if (!name) throw new BadRequest('The code needs 3 to 20 letters, numbers or hyphens.');
  const made = body.makeNew === true ? makeCode(name) : null;
  if (!(await setCode(hashKey('device', token), name, made?.key))) throw new BadRequest('There is no code yet.');
  return answerDevice(token, { codeName: name, ...(made && { code: made.code }) });
});

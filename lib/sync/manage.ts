import { askServer, syncAgain, syncNow } from './client';
import type { Failed } from './connect';
import type { SavedProgress } from './saved';
import { forgetConnection, getConnection, hasDisconnectNews, markDisconnectNewsSeen, saveConnection } from './state';

/**
 * What a connected device can do with the saved progress (FEATURED_PLAN.md §9.7). None of it touches a
 * game or a number that this device keeps.
 */
type Changed<Answer> = { ok: true; answer: Answer } | Failed;

async function ask<Answer>(method: string, path: string, body?: object): Promise<Changed<Answer>> {
  const reply = getConnection() && (await askServer(method, path, body));
  if (reply?.status === 200) return { ok: true, answer: reply.body as Answer };
  if (reply?.status === 401) forgetConnection({ isNews: true });
  if (!getConnection()) {
    // The page that asked tells the player
    if (hasDisconnectNews()) markDisconnectNewsSeen();
    return { ok: false, reason: 'disconnected' };
  }
  if (reply?.status === 410) return { ok: false, reason: 'sign-in-again' };
  if (reply?.status === 409) return { ok: false, reason: 'changed' };
  return { ok: false, reason: path === 'code' && reply?.status === 400 ? 'wrong-name' : 'unreachable' };
}

/** The server doesn't send these again until the next fetch. */
function updateCopy(change: (saved: SavedProgress) => Partial<SavedProgress>) {
  const connection = getConnection();
  if (connection) saveConnection({ ...connection, saved: { ...connection.saved, ...change(connection.saved) } });
}

/** Changes the part of the code that the player chose. Written down as it was, the code still works. */
export async function renameCode(codeName: string): Promise<{ ok: true } | Failed> {
  const result = await ask<{ codeName: string }>('POST', 'code', { codeName });
  if (!result.ok) return result;
  updateCopy(() => ({ codeName: result.answer.codeName }));
  return { ok: true };
}

/** Makes a whole new code, which is only ever in this answer. The old one stops working, if there was one. */
export async function replaceCode(codeName = getConnection()?.saved.codeName): Promise<{ ok: true; code: string } | Failed> {
  const result = await ask<{ codeName: string; code: string }>('POST', 'code', { codeName, makeNew: true });
  if (!result.ok) return result;
  updateCopy(() => ({ codeName: result.answer.codeName }));
  return { ok: true, code: result.answer.code };
}

/**
 * Lets the Google account that the player has just signed in with open this progress too. `startOver`
 * leaves behind what the player had deleted there.
 */
export async function addGoogle({ startOver = false } = {}): Promise<{ ok: true } | Failed> {
  const result = await ask<{ googleHint: string }>('POST', 'google/add', { startOver });
  if (!result.ok) return result;
  updateCopy(() => ({ googleHint: result.answer.googleHint }));
  return { ok: true };
}

/** Combines what is saved with that Google account into this device's saved progress. Everything then opens both. */
export async function combineWithGoogle(): Promise<{ ok: true } | Failed> {
  // What is left goes first, because the server works out both streaks from what it has
  if (!(await syncNow())) return { ok: false, reason: 'unreachable' };
  const result = await ask<{ googleHint: string }>('POST', 'google/combine', {});
  if (!result.ok) return result;
  updateCopy(() => ({ googleHint: result.answer.googleHint }));
  // If the rest doesn't arrive now, it does on the next visit
  await syncAgain();
  return { ok: true };
}

/** Disconnects another device. It goes back to its own numbers, and what it saved stays. */
export async function removeDevice(id: string): Promise<{ ok: true } | Failed> {
  const result = await ask('DELETE', `devices/${id}`, {});
  if (!result.ok) return result;
  updateCopy(({ devices }) => ({ devices: devices.filter((device) => device.id !== id) }));
  return { ok: true };
}

/** Everything that is saved, as the text of a file. */
export async function getCopy(): Promise<{ ok: true; text: string } | Failed> {
  if (!(await syncNow())) return { ok: false, reason: 'unreachable' };
  const result = await ask<object>('GET', 'download');
  return result.ok ? { ok: true, text: JSON.stringify(result.answer, null, 2) } : result;
}

/** Deletes the saved progress and disconnects every device. For 30 days the code or Google account brings it back. */
export async function deleteProgress(): Promise<{ ok: true } | Failed> {
  // What is left goes first, so that all of it is there if the player brings it back
  if (!(await syncNow())) return { ok: false, reason: 'unreachable' };
  const result = await ask('DELETE', 'profile', {});
  if (!result.ok) return result;
  forgetConnection({ isNews: false });
  return { ok: true };
}

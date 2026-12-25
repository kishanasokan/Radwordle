import { askServer, syncAgain, syncNow } from './client';
import type { Failed } from './connect';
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
  return { ok: false, reason: 'unreachable' };
}

/**
 * Lets the Google account that the player has just signed in with open this progress too, beside the one
 * it has. `startOver` leaves behind what the player had deleted there.
 */
export async function addGoogle({ startOver = false } = {}): Promise<{ ok: true } | Failed> {
  const result = await ask('POST', 'google/add', { startOver });
  if (!result.ok) return result;
  // For the list of accounts. If it doesn't arrive now, it does on the next visit
  await syncAgain();
  return { ok: true };
}

/** Combines what is saved with that Google account into this device's saved progress. The accounts of both then open it. */
export async function combineWithGoogle(): Promise<{ ok: true } | Failed> {
  // What is left goes first, because the server works out both streaks from what it has
  if (!(await syncNow())) return { ok: false, reason: 'unreachable' };
  const result = await ask('POST', 'google/combine', {});
  if (!result.ok) return result;
  // If the rest doesn't arrive now, it does on the next visit
  await syncAgain();
  return { ok: true };
}

async function removeFrom(list: 'accounts' | 'devices', id: string): Promise<{ ok: true } | Failed> {
  const result = await ask('DELETE', `${list}/${id}`, {});
  if (!result.ok) return result;
  // The server doesn't send the list again until the next fetch
  const connection = getConnection();
  if (connection) {
    const { saved } = connection;
    saveConnection({ ...connection, saved: { ...saved, [list]: saved[list].filter((item) => item.id !== id) } });
  }
  return { ok: true };
}

/** One of the Google accounts can't open the progress any more. The server keeps the last one. */
export const removeAccount = (id: string) => removeFrom('accounts', id);

/** Disconnects another device. It goes back to its own numbers, and what it saved stays. */
export const removeDevice = (id: string) => removeFrom('devices', id);

/** Everything that is saved, as the text of a file. */
export async function getCopy(): Promise<{ ok: true; text: string } | Failed> {
  if (!(await syncNow())) return { ok: false, reason: 'unreachable' };
  const result = await ask<object>('GET', 'download');
  return result.ok ? { ok: true, text: JSON.stringify(result.answer, null, 2) } : result;
}

/** Deletes the saved progress and disconnects every device. For 30 days their Google account brings it back. */
export async function deleteProgress(): Promise<{ ok: true } | Failed> {
  // What is left goes first, so that all of it is there if the player brings it back
  if (!(await syncNow())) return { ok: false, reason: 'unreachable' };
  const result = await ask('DELETE', 'profile', {});
  if (!result.ok) return result;
  forgetConnection({ isNews: false });
  return { ok: true };
}

import { fetchProgress, readCounted, saveProgress } from '@/lib/anatomy/server/progress';
import type { DeviceProgress } from '@/lib/anatomy/saved';
import { NotConnected } from '@/lib/sync/server/database';
import { hashKey } from '@/lib/sync/server/keys';
import { answer, getToken, syncChange, syncRoute } from '@/lib/sync/server/route';

/**
 * Learn Anatomy in Save progress (ANATOMY_PLAN.md §7): what each of the player's devices has counted. It is
 * under /api/sync because the browser sends the device's token only there.
 *
 * It never sets or removes that token, unlike the daily's routes. Its answer could otherwise arrive after
 * the player stopped syncing, and connect the device again.
 */
async function answerDevices(getDevices: () => Promise<DeviceProgress[]>) {
  try {
    return answer({ devices: await getDevices() });
  } catch (error) {
    if (error instanceof NotConnected) return answer({ error: 'This device isn’t connected.' }, 401);
    throw error;
  }
}

export const GET = syncRoute(async (request) => answerDevices(async () => fetchProgress(hashKey('device', getToken(request)))));

/** Saves all that this device has counted so far. */
export const POST = syncChange(async (request, body) => {
  const counted = readCounted(body);
  return answerDevices(async () => saveProgress(hashKey('device', getToken(request)), counted));
});

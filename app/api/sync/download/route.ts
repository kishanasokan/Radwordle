import { fetchProgressOrNull } from '@/lib/anatomy/server/progress';
import { combineProgress } from '@/lib/sync/combine';
import { toFacts } from '@/lib/sync/saved';
import { fetchProgress, readAll } from '@/lib/sync/server/database';
import { hashKey } from '@/lib/sync/server/keys';
import { answerFile, getToken, syncRoute } from '@/lib/sync/server/route';

/** Everything that is saved, as a file for the player. */
export const GET = syncRoute(async (request) => {
  const token = hashKey('device', getToken(request));
  const [progress, anatomy] = await Promise.all([readAll((after) => fetchProgress(token, after)), fetchProgressOrNull(token)]);
  const { accounts, createdAt, devices, startingPoints, games } = progress;

  // Player IDs also open other stats (see the privacy policy), and people share files
  const hashes = [...new Set(startingPoints.map(({ playerHash }) => playerHash))];
  const withoutId = <T extends { playerHash: string }>({ playerHash, ...rest }: T) => ({ device: hashes.indexOf(playerHash) + 1, ...rest });
  return answerFile('radiordle-progress.json', {
    savedAt: Date.now(),
    createdAt,
    accounts: accounts.map(({ hint }) => hint),
    stats: combineProgress(toFacts(progress)),
    devices: devices.map(({ name, createdAt, lastSeenAt }) => ({ name, createdAt, lastSeenAt })),
    startingPoints: startingPoints.map(withoutId),
    games: games.map(withoutId),
    ...(anatomy?.length && { anatomy: anatomy.map(({ counts, bests }) => ({ counts, bests })) }),
  });
});

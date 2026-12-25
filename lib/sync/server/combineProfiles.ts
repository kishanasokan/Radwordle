import { combineProgress } from '../combine';
import { toFacts, type SavedProgress } from '../saved';
import { combine, fetchProgress, look, readAll } from './database';

/** The streaks a profile shows now, and the last day in them. */
function getStreak(progress: SavedProgress) {
  const { currentStreak, maxStreak } = combineProgress(toFacts(progress)).daily;
  const days = [
    ...progress.startingPoints.flatMap(({ daily }) => daily.lastPlayedDay ?? []),
    ...progress.games.flatMap((game) => (game.mode === 'daily' && game.finished ? game.day : [])),
  ];
  return { streak: currentStreak, best: maxStreak, last_day: days.length > 0 ? Math.max(...days) : null };
}

/**
 * Combines the profile that a Google account opens into the one of this device (FEATURED_PLAN.md §9.9). False when
 * the account opens nothing.
 *
 * Neither streak may drop: a game that one profile lost last month says nothing about the other's. So
 * both streaks go on from what they are at this moment, as when a device connects.
 */
export async function combineProfiles(token: string, key: string): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const [own, other] = await Promise.all([readAll((after) => fetchProgress(token, after)), readAll((after) => look(key, after))]);
    if (!other) return false;
    const status = await combine(token, key, { own: own.rev, other: other.rev }, [getStreak(own), getStreak(other)]);
    // A device can have sent a game in the meantime, so read them again
    if (status !== 'changed') return status === 'ok';
  }
  throw new Error('Both profiles kept changing');
}

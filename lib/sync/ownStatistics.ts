import { getArchiveStatistics, getStatistics, type ArchiveStatistics, type Statistics } from '@/lib/localStorage';
import { getOwnCases, getOwnDays } from './deviceGames';
import { getPlayLog } from './playLog';
import type { SentStart } from './saved';

const toCount = (value: unknown) => (Number.isInteger(value) && (value as number) >= 0 ? (value as number) : 0);
const toWins = (wins: Partial<Record<number, unknown>> = {}): Record<number, number> =>
  Object.fromEntries([1, 2, 3, 4, 5].map((guessCount) => [guessCount, toCount(wins?.[guessCount])]).filter(([, count]) => count > 0));

/**
 * This device's own numbers, as the server takes them. One that is missing or damaged is 0, so that it
 * can't keep the rest from being saved. It only reads.
 */
export function readOwnStatistics(): Omit<SentStart, 'playerHash'> {
  const daily: Partial<Statistics> = getStatistics() ?? {};
  const archive: Partial<ArchiveStatistics> = getArchiveStatistics() ?? {};
  const seconds = daily.totalGuessTime;
  return {
    daily: {
      gamesPlayed: toCount(daily.gamesPlayed),
      gamesWon: toCount(daily.gamesWon),
      currentStreak: toCount(daily.currentStreak),
      maxStreak: toCount(daily.maxStreak),
      guessDistribution: toWins(daily.guessDistribution),
      ...(Number.isInteger(daily.lastPlayedDay) && { lastPlayedDay: toCount(daily.lastPlayedDay) }),
    },
    archive: { gamesPlayed: toCount(archive.gamesPlayed), gamesWon: toCount(archive.gamesWon), guessDistribution: toWins(archive.guessDistribution) },
    guessTime: { seconds: Number.isFinite(seconds) ? Math.max(seconds!, 0) : 0, guesses: toCount(daily.totalGuessCount) },
  };
}

/** Whether anything was played on this device, also a game that isn't finished. If not, there is nothing to combine. */
export function hasOwnProgress(): boolean {
  const { daily, archive } = readOwnStatistics();
  return daily.gamesPlayed + archive.gamesPlayed + getOwnDays().length + getOwnCases().length + getPlayLog().length > 0;
}

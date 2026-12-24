/**
 * Statistics Recovery Module
 *
 * Handles recovering player statistics from the server when localStorage
 * has been cleared but the player_hash was preserved in cookie/IndexedDB.
 */

import {
  checkBackupStorageOnly,
  storePlayerHash,
  syncExistingHashToBackups,
} from './playerIdentity';
import { Statistics, getPlayerHash, getStatistics, saveStatistics, updateStatistics } from './localStorage';
import { getPlayLog } from './sync/playLog';
import { notify } from './sync/state';

const RECOVERY_ATTEMPTED_KEY = 'radiordle_recovery_attempted';

interface RecoveredStats {
  gamesPlayed: number;
  gamesWon: number;
  currentStreak: number;
  maxStreak: number;
  guessDistribution: { [key: number]: number };
  lastPlayedDay: number | null;
  gameStates: Array<{
    dayNumber: number;
    puzzleNumber: number;
    won: boolean;
    guessCount: number;
  }>;
}

/**
 * Checks if statistics need to be recovered and fetches from server if needed.
 * Returns true if recovery was performed, false otherwise.
 *
 * A player ID that is in the backups but not in localStorage means the browser lost its data and this
 * hasn't looked yet. So only this puts it back, once the server has answered. Until then every page load
 * tries again, also after the player has finished a new game.
 */
export async function attemptStatsRecovery(): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  try {
    // First, sync any existing hash to backups (for existing users)
    await syncExistingHashToBackups();

    // The server refused earlier in this visit. The next visit tries again
    if (sessionStorage.getItem(RECOVERY_ATTEMPTED_KEY)) return false;

    const { hasLocalStorage, backupHash: playerHash } = await checkBackupStorageOnly();
    // Nothing was lost, or this is a truly new user. A new user's ID can be saved while the backups are read
    if (hasLocalStorage || !playerHash || getPlayerHash()) return false;

    console.log('Attempting to recover stats for player:', playerHash.slice(0, 8) + '...');

    // Fetch stats from server
    const response = await fetch(`/api/player-stats?hash=${encodeURIComponent(playerHash)}`);

    if (response.status === 429 || response.status >= 500) {
      console.error('Failed to fetch stats:', response.status);
      sessionStorage.setItem(RECOVERY_ATTEMPTED_KEY, 'true');
      return false;
    }
    const recoveredStats: RecoveredStats | null = response.ok ? await response.json() : null;

    // Another tab was faster
    if (getPlayerHash()) return false;

    const wasRecovered = recoveredStats !== null && restoreStatistics(recoveredStats);

    // Restore player hash to all storage locations, even if no stats were found
    await storePlayerHash(playerHash);
    return wasRecovered;
  } catch (error) {
    // Offline, or the player went to another page. The next page tries again
    console.error('Error during stats recovery:', error);
    return false;
  }
}

/**
 * Saves the server's stats, and keeps what the player did here since the loss: the time spent on guesses,
 * and dailies that the server didn't have yet when it answered. Returns false if that would lower a number.
 */
function restoreStatistics(recovered: RecoveredStats): boolean {
  const { gamesPlayed, gamesWon, currentStreak, maxStreak, guessDistribution, lastPlayedDay, gameStates } = recovered;
  const own = getStatistics();
  const onServer = new Set((gameStates ?? []).map(({ dayNumber }) => dayNumber));
  // Cleared together with the stats, so it only has games from after the loss
  const missing = getPlayLog().filter(({ mode, day }) => mode === 'daily' && !onServer.has(day));
  if (!(gamesPlayed + missing.length >= own.gamesPlayed)) return false;

  saveStatistics({
    ...own,
    gamesPlayed,
    gamesWon,
    currentStreak,
    maxStreak,
    guessDistribution,
    lastPlayedDay: lastPlayedDay ?? undefined,
  });
  for (const { won, guessCount, day } of missing) updateStatistics(won, guessCount, day);

  const stats = getStatistics();
  if (stats.currentStreak < own.currentStreak || stats.maxStreak < own.maxStreak) {
    saveStatistics({
      ...stats,
      currentStreak: Math.max(stats.currentStreak, own.currentStreak),
      maxStreak: Math.max(stats.maxStreak, own.maxStreak),
    });
  }

  // The page may already show the numbers from before
  notify();
  return true;
}

/**
 * Forces a stats recovery attempt, ignoring the session check.
 * Useful for manual recovery triggers (e.g., a "Recover My Stats" button).
 */
export async function forceStatsRecovery(): Promise<{
  success: boolean;
  stats?: Statistics;
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return { success: false, error: 'Not in browser' };
  }

  try {
    // Check for backup hash
    const backupStatus = await checkBackupStorageOnly();
    const playerHash = backupStatus.backupHash;

    if (!playerHash) {
      return { success: false, error: 'No player identity found in backups' };
    }

    const response = await fetch(`/api/player-stats?hash=${encodeURIComponent(playerHash)}`);

    if (!response.ok) {
      if (response.status === 404) {
        return { success: false, error: 'No game history found on server' };
      }
      if (response.status === 429) {
        return { success: false, error: 'Too many requests - please try again later' };
      }
      return { success: false, error: `Server error: ${response.status}` };
    }

    const recoveredStats: RecoveredStats = await response.json();

    const stats: Statistics = {
      gamesPlayed: recoveredStats.gamesPlayed,
      gamesWon: recoveredStats.gamesWon,
      currentStreak: recoveredStats.currentStreak,
      maxStreak: recoveredStats.maxStreak,
      guessDistribution: recoveredStats.guessDistribution,
      lastPlayedDay: recoveredStats.lastPlayedDay ?? undefined,
    };

    saveStatistics(stats);
    await storePlayerHash(playerHash);

    return { success: true, stats };
  } catch (error) {
    console.error('Error during forced stats recovery:', error);
    return { success: false, error: 'Recovery failed' };
  }
}

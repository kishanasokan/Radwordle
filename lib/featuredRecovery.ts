import { hasFeaturedStatistics, restoreFeaturedGames } from './featuredStorage';
import { getPlayerHash } from './localStorage';
import { checkBackupStorageOnly } from './playerIdentity';
import { notify } from './sync/state';

/** Set on the device once the database has answered, whatever the answer was. */
const LOOKED_UP_KEY = 'radiordle_featured_looked_up';
/** Set for this visit when the server refused, so that not every page asks again. */
const REFUSED_KEY = 'radiordle_featured_recovery_refused';

/**
 * Brings back the Featured Cases of a player whose browser has lost them, from the results sent when they
 * were finished. Returns whether any came back. The daily has its own recovery (statsRecovery.ts), and
 * neither touches the other's data.
 *
 * A player who never finished a case looks the same as one who lost them all, so each device looks once.
 * It also looks if the player finished a new case before the server could answer.
 */
export async function recoverFeaturedGames(): Promise<boolean> {
  try {
    if (localStorage.getItem(LOOKED_UP_KEY) && hasFeaturedStatistics()) return false;
    if (sessionStorage.getItem(REFUSED_KEY)) return false;

    // Only looks at the ID. The daily's recovery runs while it is missing from localStorage, and puts it
    // back there
    const playerHash = getPlayerHash() ?? (await checkBackupStorageOnly()).backupHash;
    if (!playerHash) return false;

    const response = await fetch(`/api/featured-stats?hash=${encodeURIComponent(playerHash)}`);
    if (!response.ok) {
      sessionStorage.setItem(REFUSED_KEY, 'true');
      return false;
    }
    const { results } = await response.json();
    const hasRestored = restoreFeaturedGames(results);
    localStorage.setItem(LOOKED_UP_KEY, 'true');
    // The Save progress page can be open, with their number on it
    if (hasRestored) notify();
    return hasRestored;
  } catch (error) {
    // Offline, or the player went to another page. The next page tries again
    console.error('Error restoring Featured Cases:', error);
    return false;
  }
}

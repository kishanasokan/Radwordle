import type { Counts } from './storage';

/** What one device of the player has counted, as it is in Save progress. */
export interface DeviceProgress {
  isThis: boolean;
  counts: Counts;
  /** By game and filters, as `storage.ts` names them. */
  bests: Record<string, number>;
}

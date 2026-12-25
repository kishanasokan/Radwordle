'use client';

import { useSyncExternalStore } from 'react';
import type { FeaturedStatistics } from '@/lib/featuredStorage';
import type { Statistics } from '@/lib/localStorage';
import type { CombinedProgress } from '@/lib/sync/combine';
import { getDisplayFeaturedStatistics, getDisplayProgress, getDisplayStatistics } from '@/lib/sync/display';
import { getSyncChanges, subscribeToSync } from '@/lib/sync/state';

/** Goes up when the numbers to show, or the saved games, can have changed through another device. */
export const useSyncChanges = () => useSyncExternalStore(subscribeToSync, getSyncChanges, () => 0);

/** The daily stats to show (FEATURED_PLAN.md §9.6), for a component that is only ever drawn in the browser. */
export function useDisplayStatistics(): Statistics {
  useSyncChanges();
  return getDisplayStatistics();
}

/** The same for the Featured Case. `today` is for development. */
export function useDisplayFeaturedStatistics(today?: number): FeaturedStatistics {
  useSyncChanges();
  return getDisplayFeaturedStatistics(today);
}

/** The daily, the archive and the Featured Case together. */
export function useDisplayProgress(): CombinedProgress {
  useSyncChanges();
  return getDisplayProgress();
}

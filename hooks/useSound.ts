'use client';

import { useSyncExternalStore } from 'react';
import { isSoundOn, playSound, subscribeToSound, toggleSound } from '@/lib/sound';

/**
 * Sound for a component.
 *
 * Call `play` only from something the player just did, never from an effect that also runs for a
 * restored or synced game. Those must stay silent, and `play` can't tell the difference.
 */
export function useSound() {
  // The server can't know the saved choice, so the page starts with the default: on
  const soundOn = useSyncExternalStore(subscribeToSound, isSoundOn, () => true);
  return { soundOn, play: playSound, toggleSound };
}

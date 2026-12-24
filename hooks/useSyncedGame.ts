'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getGameState, type GameState } from '@/lib/localStorage';
import { forgetOpenGame, noteDay } from '@/lib/sync/client';
import { holdGame } from '@/lib/sync/deviceGames';
import { subscribeToSync } from '@/lib/sync/state';

const isFurther = (saved: GameState | null, shown: GameState) =>
  saved !== null && !shown.isComplete && (saved.isComplete || saved.guesses.length > shown.guesses.length);

/**
 * Connects a daily or archive game to sync (FEATURED_PLAN.md §9.6). It listens to what the game reports
 * anyway, and the game itself knows nothing of it.
 *
 * - `onChange`: give it every state the game reports, the first one included. A game counts as finished
 *   only when it goes from unfinished to finished here, never when an old result is opened.
 * - `reloads`: the game's `key`. It goes up when the game went further on another device and the player
 *   hasn't guessed on this page. The game then starts over from what is saved.
 */
export function useSyncedGame(dayNumber: number, isArchive: boolean) {
  const mode = isArchive ? 'archive' : 'daily';
  const [reloads, setReloads] = useState(0);
  /** What the game last reported. Null until it has started. */
  const shown = useRef<GameState | null>(null);
  const openedAt = useRef(0);
  const isResumed = useRef(false);
  const letGo = useRef<(() => void) | null>(null);

  const reloadIfBehind = useCallback(() => {
    if (!shown.current || letGo.current || !isFurther(getGameState(dayNumber), shown.current)) return;
    shown.current = null;
    setReloads((count) => count + 1);
  }, [dayNumber]);

  useEffect(() => subscribeToSync(reloadIfBehind), [reloadIfBehind]);
  useEffect(
    () => () => {
      letGo.current?.();
      letGo.current = null;
      forgetOpenGame(mode, dayNumber);
    },
    [mode, dayNumber]
  );

  const onChange = useCallback(
    (state: GameState) => {
      const before = shown.current;
      shown.current = state;
      if (!before) {
        openedAt.current = Date.now();
        isResumed.current = state.guesses.length > 0;
        noteDay(state, mode, { hasNewGuess: false, seconds: null });
        // It can have arrived while the page was starting
        reloadIfBehind();
        return;
      }
      if (state.guesses.length <= before.guesses.length) return;
      letGo.current ??= holdGame('day', dayNumber);
      const seconds = isResumed.current ? null : (Date.now() - openedAt.current) / 1000;
      noteDay(state, mode, { hasNewGuess: true, seconds });
    },
    [mode, dayNumber, reloadIfBehind]
  );

  return { reloads, onChange };
}

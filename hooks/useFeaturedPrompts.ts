'use client';

import { useEffect, useState } from 'react';
import { getCookieConsent } from '@/components/CookieConsent';
import { getFeaturedGame, getFeaturedGames, getFeaturedPrompts, saveFeaturedPrompts } from '@/lib/featuredStorage';
import { getDayNumber, isFeaturedLive } from '@/lib/gameLogic';
import { getDisplayFeaturedStatistics, getDisplayStatistics } from '@/lib/sync/display';
import { getConnection } from '@/lib/sync/state';
import type { CaseIntro } from '@/types/featured';
import { useSyncChanges } from './useDisplayStatistics';
import { useSound } from './useSound';

/** `feature` tells about the Featured Case itself, once. `reminder` tells about a new case. */
export type Prompt = 'feature' | 'reminder';

/**
 * When nothing else is open: the player just arrived at a daily they still have to play and hasn't
 * touched it, or they closed its results.
 */
export type Moment = 'arrival' | 'results';

/** A second tap on the button that closed the results card must not close the popup as well. */
const DELAY_MS = 500;
/** On arrival, a connected device first hears from the others: the case can have been played there. */
const SYNCED_WITHIN_MS = 60 * 1000;

/** The popup for this player now, or null for none. Every rule except "nothing else is open" is here. */
function choosePrompt({ case_number, release_day }: CaseIntro, moment: Moment): Prompt | null {
  // Not over the cookie banner
  if (getCookieConsent() !== 'accepted') return null;
  // Not on a first visit: at most today's daily has been finished then
  if (getDisplayStatistics().gamesPlayed < 2) return null;
  // The page can be from before Sunday. A device whose clock runs behind can say the case isn't out yet
  if (!isFeaturedLive(release_day, Math.max(getDayNumber(), release_day))) return null;
  // Already opened: there is nothing left to tell
  if (getFeaturedGame(case_number)) return null;

  const { featureSeen, lastReminderCase, remindersOff } = getFeaturedPrompts();
  // Whoever has opened a case before knows what it is
  const isNew = !featureSeen && getDisplayFeaturedStatistics().played === 0 && getFeaturedGames().length === 0;
  if (isNew) return moment === 'results' ? 'feature' : null;
  if (remindersOff || case_number <= lastReminderCase) return null;
  const connection = getConnection();
  if (moment === 'arrival' && connection && Date.now() - connection.syncedAt > SYNCED_WITHIN_MS) return null;
  return 'reminder';
}

/**
 * The popups that tell daily players about the Featured Case (FEATURED_PLAN.md §6.12).
 *
 * The weekly reminder comes as soon as the player arrives, or else after the daily's results. The one
 * about the Featured Case itself only comes after the results. A popup counts as seen when it appears,
 * so there is at most one per case, and so per visit.
 */
export function useFeaturedPrompts(intro: CaseIntro | null | undefined, moment: Moment | null) {
  const { play } = useSound();
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [weeklyStreak, setWeeklyStreak] = useState(0);
  const [remindersOff, setRemindersOff] = useState(false);
  const syncChanges = useSyncChanges();

  useEffect(() => {
    if (!intro || !moment || prompt) return;
    const next = choosePrompt(intro, moment);
    if (!next) return;
    // Meanwhile the browser fetches what the popup shows first
    if (intro.strip) new Image().src = intro.strip.url;
    const timer = setTimeout(() => {
      const seen = { ...getFeaturedPrompts(), lastReminderCase: intro.case_number };
      if (next === 'feature') seen.featureSeen = true;
      // One that can't be remembered would come back every time
      if (!saveFeaturedPrompts(seen)) return;
      setWeeklyStreak(getDisplayFeaturedStatistics().weeklyStreak);
      setPrompt(next);
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [intro, moment, prompt, syncChanges]);

  return {
    prompt,
    weeklyStreak,
    remindersOff,
    toggleReminders: () => {
      play('tap');
      saveFeaturedPrompts({ ...getFeaturedPrompts(), remindersOff: !remindersOff });
      setRemindersOff(!remindersOff);
    },
    close: () => {
      play('tap');
      setPrompt(null);
    },
  };
}

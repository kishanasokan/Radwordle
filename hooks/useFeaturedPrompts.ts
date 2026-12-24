'use client';

import { useEffect, useState } from 'react';
import { getCookieConsent } from '@/components/CookieConsent';
import { getFeaturedGame, getFeaturedPrompts, saveFeaturedPrompts } from '@/lib/featuredStorage';
import { getDayNumber, isFeaturedLive } from '@/lib/gameLogic';
import { getDisplayFeaturedStatistics, getDisplayStatistics } from '@/lib/sync/display';
import type { CaseIntro } from '@/types/featured';
import { useSound } from './useSound';

/** `feature` tells about the Featured Case itself, once. `reminder` tells about a new case. */
export type Prompt = 'feature' | 'reminder';

/** A second tap on the button that closed the results card must not close the popup as well. */
const DELAY_MS = 500;

/** The popup for this player now, or null for none. Every rule except "nothing else is open" is here. */
function choosePrompt({ case_number, release_day }: CaseIntro): Prompt | null {
  // Not over the cookie banner
  if (getCookieConsent() !== 'accepted') return null;
  // Not on a first visit: only today's daily has been finished then
  if (getDisplayStatistics().gamesPlayed < 2) return null;
  // The page can be from before Sunday. A device whose clock runs behind can say the case isn't out yet
  if (!isFeaturedLive(release_day, Math.max(getDayNumber(), release_day))) return null;
  // Already opened: there is nothing left to tell
  if (getFeaturedGame(case_number)) return null;

  const { featureSeen, lastReminderCase, remindersOff } = getFeaturedPrompts();
  if (!featureSeen && getDisplayFeaturedStatistics().played === 0) return 'feature';
  return !remindersOff && case_number > lastReminderCase ? 'reminder' : null;
}

/**
 * The popups that tell daily players about the Featured Case (FEATURED_PLAN.md §6.12).
 *
 * `isMoment` is true once the player has closed the results of today's daily, while nothing else is
 * open. A popup counts as seen when it appears, so there is at most one per case, and so per visit.
 */
export function useFeaturedPrompts(intro: CaseIntro | null | undefined, isMoment: boolean) {
  const { play } = useSound();
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [weeklyStreak, setWeeklyStreak] = useState(0);
  const [remindersOff, setRemindersOff] = useState(false);

  useEffect(() => {
    if (!intro || !isMoment || prompt) return;
    const next = choosePrompt(intro);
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
  }, [intro, isMoment, prompt]);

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

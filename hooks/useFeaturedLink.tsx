'use client';

import { useSyncExternalStore, type ComponentProps } from 'react';
import type Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useWipeLink, type WipeLinkProps } from '@/hooks/useWipeLink';
import { getFeaturedGame, subscribeToFeaturedRestores } from '@/lib/featuredStorage';
import { easternDay, isFeaturedLive } from '@/lib/gameLogic';
import type { NewestCase } from '@/types/featured';

const HREF = '/featured';

export type FeaturedLinkProps = WipeLinkProps & Pick<ComponentProps<typeof Link>, 'prefetch' | 'onPointerEnter' | 'onFocus'>;
export type FeaturedCardLinkProps = FeaturedLinkProps & { dot?: string };

/** Whether to remind the player of this week's case. One from an earlier week needs no reminder. */
function isUnplayed({ case_number, release_day }: NewestCase): boolean {
  // A device whose clock runs behind can say that the case isn't out yet. This runs with every guess,
  // and getDayNumber is slow.
  return isFeaturedLive(release_day, Math.max(easternDay(Date.now()), release_day)) && !getFeaturedGame(case_number)?.finished;
}

/**
 * Looks again when another tab saves a game, when lost games are put back, and when the browser brings
 * back a page as it was left.
 */
function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener('pageshow', onChange);
  const unsubscribe = subscribeToFeaturedRestores(onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener('pageshow', onChange);
    unsubscribe();
  };
}

/**
 * The way from the daily pages to the Featured Case (FEATURED_PLAN.md §6.9, §6.10).
 *
 * - `action`: the header's button (TopBar), with a dot until this week's case is finished.
 * - `cardLink`: the results card's link (TextLink), with the same dot.
 * - `link`: for any other link that leads there.
 * - `isLeaving`: a wipe to it has begun (useWipeLink).
 *
 * Without a case there is nowhere to go, so then there are no links.
 */
export function useFeaturedLink(newestCase: NewestCase | null | undefined) {
  const router = useRouter();
  const { link: wipeLink, isLeaving } = useWipeLink(HREF, 'purple');
  const hasDot = useSyncExternalStore(
    subscribe,
    () => !!newestCase && isUnplayed(newestCase),
    // The server can't know what was played
    () => false
  );

  if (!newestCase) return {};

  // The page and its guess list are only downloaded by those who are about to go there
  const prefetch = () => router.prefetch(HREF);
  const link: FeaturedLinkProps = { ...wipeLink, prefetch: false, onPointerEnter: prefetch, onFocus: prefetch };
  const dot = hasDot ? 'not played yet' : undefined;

  return {
    link,
    cardLink: { ...link, dot },
    action: { ...link, variant: 'purple' as const, label: 'Featured Case', shortLabel: 'Featured', dot },
    isLeaving,
  };
}

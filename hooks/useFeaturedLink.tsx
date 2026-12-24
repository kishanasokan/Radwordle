'use client';

import { useEffect, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getFeaturedGame, subscribeToFeaturedRestores } from '@/lib/featuredStorage';
import { easternDay, isFeaturedLive } from '@/lib/gameLogic';
import type { NewestCase } from '@/types/featured';

const HREF = '/featured';
/** The purple covers the page after 550 ms (globals.css). */
const WIPE_MS = 560;

export type FeaturedLinkProps = { href: string } & Pick<ComponentProps<typeof Link>, 'prefetch' | 'onClick' | 'onPointerEnter' | 'onFocus'>;

/** `old` is a case from an earlier week: no new one came out, or this page was made before it did. */
type Status = 'old' | 'played' | 'unplayed';

function readStatus({ case_number, release_day }: NewestCase): Status {
  // A device whose clock runs behind can say that the case isn't out yet
  // Runs with every guess, and getDayNumber is slow
  if (!isFeaturedLive(release_day, Math.max(easternDay(Date.now()), release_day))) return 'old';
  return getFeaturedGame(case_number)?.finished ? 'played' : 'unplayed';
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
 * - `action`: the header's button (TopBar), with this week's number and a dot until it is finished.
 * - `link`: for any other link that leads there.
 * - `wipe`: must be on the page. A click grows purple from the link until it covers everything, and
 *   /featured opens under the same purple and fades it out (FeaturedShell).
 *
 * Without a case there is nowhere to go, so then there is no `action` and no `link`.
 */
export function useFeaturedLink(newestCase: NewestCase | null | undefined) {
  const router = useRouter();
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const status = useSyncExternalStore(
    subscribe,
    () => (newestCase ? readStatus(newestCase) : 'old'),
    // The server can't know what was played
    () => (newestCase ? 'played' : 'old')
  );

  useEffect(() => {
    if (!origin) return;
    const timer = setTimeout(() => router.push(HREF), WIPE_MS);
    const uncover = () => setOrigin(null);
    window.addEventListener('pageshow', uncover);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', uncover);
    };
  }, [origin, router]);

  if (!newestCase) return {};

  // The page and its guess list are only downloaded by those who are about to go there
  const prefetch = () => router.prefetch(HREF);
  const link: FeaturedLinkProps = {
    href: HREF,
    prefetch: false,
    onPointerEnter: prefetch,
    onFocus: prefetch,
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (opensElsewhere || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      event.preventDefault();
      const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
      setOrigin((current) => current ?? { x: left + width / 2, y: top + height / 2 });
    },
  };

  return {
    link,
    action: {
      ...link,
      variant: 'purple' as const,
      label: status === 'old' ? 'Featured Case' : `Featured Case #${newestCase.case_number}`,
      shortLabel: 'Featured',
      dot: status === 'unplayed' ? 'not played yet' : undefined,
    },
    wipe:
      origin &&
      createPortal(
        <div
          aria-hidden="true"
          data-testid="featured-wipe"
          className="actual-size fixed inset-0 z-[210] bg-wipe animate-wipe"
          style={{ '--x': `${origin.x}px`, '--y': `${origin.y}px` } as CSSProperties}
        />,
        document.body
      ),
  };
}

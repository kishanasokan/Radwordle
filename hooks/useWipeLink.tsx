'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

/** When the circle covers the page. The animations in globals.css end just before. */
const COVERED_MS = { purple: 560, navy: 270 };
const LOOK = { purple: 'bg-wipe animate-wipe', navy: 'bg-wipe-back animate-wipe-back' };
/** The circle's size before it is scaled up. Small, so that it takes next to no memory. */
const SIZE = 512;

export type WipeLinkProps = { href: string } & Pick<ComponentProps<typeof Link>, 'onClick'>;

/**
 * A link between the daily and the Featured Case (FEATURED_PLAN.md §6.9). A click grows a circle from the
 * link until it covers the page, and then opens `href`.
 *
 * - `purple` leads to the Featured Case, which opens under the same purple and fades it out (FeaturedShell).
 * - `navy` leads back to the daily, in half the time. The daily knows nothing about it, so that a normal
 *   visit doesn't pay for it: the page that is left behind leaves a cover that fades out by itself.
 *
 * `wipe` must be on the page. Reduced motion and "open in a new tab" skip it.
 */
export function useWipeLink(href: string, color: keyof typeof LOOK) {
  const router = useRouter();
  const [circle, setCircle] = useState<CSSProperties | null>(null);
  const isCovered = useRef(false);

  useEffect(() => {
    if (!circle) return;
    const timer = setTimeout(() => {
      isCovered.current = true;
      router.push(href);
    }, COVERED_MS[color]);
    const uncover = () => {
      isCovered.current = false;
      setCircle(null);
    };
    // The browser can bring this page back as it was left
    window.addEventListener('pageshow', uncover);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', uncover);
    };
  }, [circle, color, href, router]);

  // A layout effect, because the next page is on the screen before other effects are cleaned up
  useLayoutEffect(
    () => () => {
      if (color !== 'navy' || !isCovered.current) return;
      const cover = document.createElement('div');
      cover.ariaHidden = 'true';
      cover.className = 'fixed inset-0 z-[210] bg-wipe-back pointer-events-none animate-uncover';
      cover.addEventListener('animationend', () => cover.remove());
      document.body.append(cover);
    },
    [color]
  );

  const link: WipeLinkProps = {
    href,
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (opensElsewhere || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      event.preventDefault();
      const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
      // Far enough from any point of the page, also when a phone is turned meanwhile
      const radius = Math.hypot(window.innerWidth, window.innerHeight) * 1.06;
      const next = {
        width: SIZE,
        height: SIZE,
        left: left + width / 2 - SIZE / 2,
        top: top + height / 2 - SIZE / 2,
        '--cover': radius / (SIZE / 2),
      };
      setCircle((current) => current ?? next);
    },
  };

  return {
    link,
    wipe:
      circle &&
      createPortal(
        <div aria-hidden="true" data-testid="wipe" className="actual-size fixed inset-0 z-[210] overflow-hidden">
          <div className={`absolute rounded-full ${LOOK[color]}`} style={circle} />
        </div>,
        document.body
      ),
  };
}

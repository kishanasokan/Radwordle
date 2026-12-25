'use client';

import { startTransition, useEffect, useRef, useState, type ComponentProps, type MouseEvent } from 'react';
import type Link from 'next/link';
import { useRouter } from 'next/navigation';

/** The next page opens when the circle has covered this one, or after this long if the browser never says so. */
const COVERED_WITHIN_MS = 600;
const COLOR = { purple: 'bg-wipe', navy: 'bg-wipe-back' };
/** The circle's size before it is scaled up. Small, so that it takes next to no memory. */
const SIZE = 512;

export type WipeLinkProps = { href: string } & Pick<ComponentProps<typeof Link>, 'onClick'>;

/** What lies over the page. It is outside React, so that it stays in place while one page replaces the other. */
let cover: HTMLElement | null = null;

/** Whether this page is opening under the cover of a wipe. */
export const isOpeningCovered = () => cover !== null;

function removeCover() {
  cover?.remove();
  cover = null;
}

/** Grows a circle from the middle of the link until it covers the page. */
function growCover(link: Element, color: string, onCovered: () => void) {
  const { left, top, width, height } = link.getBoundingClientRect();
  // Far enough from any point of the page
  const radius = Math.hypot(window.innerWidth, window.innerHeight) * 1.06;
  const circle = document.createElement('div');
  circle.className = `absolute rounded-full will-change-transform animate-wipe ${color}`;
  circle.style.width = circle.style.height = `${SIZE}px`;
  circle.style.left = `${left + width / 2 - SIZE / 2}px`;
  circle.style.top = `${top + height / 2 - SIZE / 2}px`;
  circle.style.setProperty('--cover', String(radius / (SIZE / 2)));
  circle.addEventListener('animationend', onCovered);

  removeCover();
  cover = document.createElement('div');
  cover.ariaHidden = 'true';
  cover.dataset.testid = 'wipe';
  cover.className = 'actual-size fixed inset-0 z-[210] overflow-hidden';
  cover.append(circle);
  document.body.append(cover);
}

/** The circle has covered the page. A flat colour takes over, which is the lightest thing to fade. */
function fillCover(color: string) {
  cover?.classList.add(color);
  cover?.replaceChildren();
}

/** Fades the cover once the page under it has been drawn, because drawing it could hold up the fade. */
function fadeCover() {
  const fading = cover;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      // Gone, or a new wipe has begun
      if (!fading || fading !== cover) return;
      fading.classList.add('pointer-events-none', 'animate-uncover');
      fading.addEventListener('animationend', () => fading === cover && removeCover());
    })
  );
}

/**
 * A link between the daily and the Featured Case (FEATURED_PLAN.md §6.9). A click grows a circle from the
 * link until it covers the page, opens `href`, and fades: `purple` on the way to the Featured Case, and
 * `navy` on the way back to the daily.
 *
 * It must be smooth on any phone. So the circle starts without React drawing the page again, only its
 * scale and opacity change, and the slow part, one page replacing the other, happens while it stands still.
 *
 * `isLeaving` is true from soon after the click. Reduced motion and "open in a new tab" skip the wipe.
 */
export function useWipeLink(href: string, color: keyof typeof COLOR) {
  const router = useRouter();
  const [isLeaving, setIsLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stage = useRef<'here' | 'growing' | 'covered'>('here');

  useEffect(() => {
    const stay = () => {
      if (stage.current === 'here') return;
      clearTimeout(timer.current);
      stage.current = 'here';
      removeCover();
      setIsLeaving(false);
    };
    // The browser can bring this page back as it was left
    window.addEventListener('pageshow', stay);
    return () => {
      window.removeEventListener('pageshow', stay);
      if (stage.current === 'covered') fadeCover();
      else stay();
      stage.current = 'here';
    };
  }, []);

  const link: WipeLinkProps = {
    href,
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (opensElsewhere || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      event.preventDefault();
      if (stage.current !== 'here') return;
      const open = () => {
        if (stage.current !== 'growing') return;
        clearTimeout(timer.current);
        stage.current = 'covered';
        fillCover(COLOR[color]);
        router.push(href);
      };
      stage.current = 'growing';
      growCover(event.currentTarget, COLOR[color], open);
      timer.current = setTimeout(open, COVERED_WITHIN_MS);
      startTransition(() => setIsLeaving(true));
    },
  };

  return { link, isLeaving };
}

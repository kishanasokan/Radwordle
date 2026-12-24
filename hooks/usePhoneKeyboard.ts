'use client';

import { useEffect, type RefObject } from 'react';

/** No keyboard is shorter than this. A smaller change is only the browser's own bars. */
const KEYBOARD_HEIGHT = 120;
/** When the keyboard leaves less than this, the header and title make way, so the picture keeps its room. */
const LOW_HEIGHT = 560;
/** A tap on Submit takes the focus before it counts as a tap. Moving the button in between would lose it. */
const SETTLE_MS = 250;

/**
 * Keeps the phone game inside what the on-screen keyboard leaves of the screen (FEATURED_PLAN.md §11.5).
 *
 * Android and Safari 27.3 make the page shorter themselves (`interactiveWidget` in app/layout.tsx).
 * Older iPhones slide the whole page up instead, which pushes the picture off the top. So while the
 * player types, this puts the size and place of the visible part on `page`:
 *
 * - `--visible-height` and `--visible-top`, in px. Unset when no one is typing.
 * - `data-typing`, while the keyboard is open and that part is low.
 *
 * It writes to the element itself, so the game doesn't render again while the keyboard moves.
 *
 * @param isOver Pass whether the game is over: the guess box then disappears without losing the focus first.
 */
export function usePhoneKeyboard(page: RefObject<HTMLElement | null>, isOver: boolean) {
  useEffect(() => {
    const element = page.current;
    const view = window.visualViewport;
    if (!element || !view) return;
    let settle: ReturnType<typeof setTimeout>;
    // The visible part without the keyboard: the tallest it has been at this width
    let full = { width: 0, height: 0 };

    const update = () => {
      clearTimeout(settle);
      // Zooming in with two fingers also makes the visible part smaller. That isn't the keyboard.
      const height = Math.round(view.height * view.scale);
      const width = window.innerWidth;
      full = { width, height: width === full.width ? Math.max(full.height, height) : height };
      const focused = document.activeElement;
      const isTyping =
        width < 640 && focused instanceof HTMLInputElement && element.contains(focused);

      if (isTyping) {
        element.style.setProperty('--visible-height', `${height}px`);
        element.style.setProperty('--visible-top', `${view.scale > 1.01 ? 0 : Math.round(view.pageTop)}px`);
        element.toggleAttribute('data-typing', height < Math.min(LOW_HEIGHT, full.height - KEYBOARD_HEIGHT));
      } else if (element.style.getPropertyValue('--visible-height')) {
        element.style.removeProperty('--visible-height');
        element.style.removeProperty('--visible-top');
        element.removeAttribute('data-typing');
        // Some iPhones leave the page slid up after the keyboard closes
        window.scrollTo(0, 0);
      }
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof HTMLInputElement) update();
    };
    const onBlur = () => {
      clearTimeout(settle);
      settle = setTimeout(update, SETTLE_MS);
    };

    update();
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    element.addEventListener('focusin', onFocus);
    element.addEventListener('focusout', onBlur);
    return () => {
      clearTimeout(settle);
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
      element.removeEventListener('focusin', onFocus);
      element.removeEventListener('focusout', onBlur);
    };
  }, [page, isOver]);
}

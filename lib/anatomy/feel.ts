const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Shakes something that was refused, starting again each time. What was typed stays. */
export function shake(element: Element | null) {
  if (!element?.animate || isStill()) return;
  element.animate([{}, { translate: '-6px' }, { translate: '6px' }, { translate: '-3px' }, {}], { duration: 300, easing: 'ease-in-out' });
}

/** Enter in a box gives the same press as a finger on its button. */
export function press(form: HTMLElement | null) {
  const button = form?.querySelector('[type="submit"]');
  if (!button?.animate || isStill()) return;
  button.animate([{ translate: '0 3px' }, {}], { duration: 160, easing: 'ease-out' });
}

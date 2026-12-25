import type { ComponentProps } from 'react';

/**
 * Panel: a flat box with a 2px border, for menus and dropdowns.
 *
 * - `floating` adds the one soft shadow the new look allows, for a panel that sits over the page.
 * - `card` is for a section of a page. It has the popups' darker surface, because the edge of a quiet
 *   button can't be seen on the menus' one.
 */
interface PanelProps extends ComponentProps<'div'> {
  floating?: boolean;
  card?: boolean;
}

export default function Panel({ floating = false, card = false, className = '', ...rest }: PanelProps) {
  return (
    <div
      {...rest}
      className={`rounded-2xl border-2 border-line text-white ${card ? 'bg-bar' : 'bg-panel'} ${floating ? 'shadow-float' : ''} ${className}`}
    />
  );
}

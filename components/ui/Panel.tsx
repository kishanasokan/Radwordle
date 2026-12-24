import type { ComponentProps } from 'react';

/**
 * Panel: a flat box with a 2px border, for menus, dropdowns and groups of settings.
 *
 * `floating` adds the one soft shadow the new look allows, for a panel that sits over the page.
 */
interface PanelProps extends ComponentProps<'div'> {
  floating?: boolean;
}

export default function Panel({ floating = false, className = '', ...rest }: PanelProps) {
  return (
    <div
      {...rest}
      className={`rounded-2xl border-2 border-line bg-panel text-white ${floating ? 'shadow-float' : ''} ${className}`}
    />
  );
}

import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

/**
 * Button: a flat face on a solid 4px bottom edge, which it presses into.
 *
 * Amber is the main action, purple leads to the Featured Case, pale leads to a page about the case on
 * another site, red deletes something, white is for Google's logo, quiet is everything else. While `aria-disabled`, a button keeps
 * the focus and does nothing. Renders a `<Link>` when `href` is given. Sizes are final on-screen sizes, whatever the page zoom.
 *
 * Only the face moves. The outer element keeps its place, so the button can't slip out from under
 * the pointer while it is pressed.
 */
const VARIANTS = {
  amber: { face: 'bg-amber text-ink', edge: 'before:bg-amber-edge' },
  purple: { face: 'bg-purple text-white', edge: 'before:bg-purple-edge' },
  pale: { face: 'bg-pale text-pale-ink', edge: 'before:bg-pale-edge' },
  red: { face: 'bg-error text-white', edge: 'before:bg-error-edge' },
  white: { face: 'bg-white text-[#1f1f1f]', edge: 'before:bg-[#9aa3b5]' },
  quiet: { face: 'bg-quiet text-white', edge: 'before:bg-quiet-edge' },
};

/** Height of the face. The edge adds 4px, so even `sm` is 44px in all. */
const SIZES = {
  sm: 'h-10 px-3 text-[14px]',
  md: 'h-11 px-4 text-[15px]',
  lg: 'h-12 px-5 text-[16px]',
};

interface ButtonStyle {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  icon?: ReactNode;
}

type ButtonProps = ButtonStyle &
  (({ href: string } & ComponentProps<typeof Link>) | ({ href?: undefined } & ComponentProps<'button'>));

export default function Button({
  variant = 'amber',
  size = 'md',
  icon,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const { face, edge } = VARIANTS[variant];
  const outerClass =
    'actual-size group relative inline-block pb-1 rounded-xl cursor-pointer select-none touch-manipulation ' +
    'before:absolute before:inset-x-0 before:top-1 before:bottom-0 before:rounded-xl ' +
    'disabled:opacity-50 disabled:pointer-events-none aria-disabled:opacity-50 aria-disabled:pointer-events-none ' +
    `${edge} ${className}`;

  const inner = (
    <span
      className={
        'relative flex items-center justify-center gap-2 rounded-xl font-baloo-2 font-bold whitespace-nowrap ' +
        'transition-transform duration-[80ms] group-active:translate-y-1 ' +
        'motion-reduce:group-active:translate-y-0 motion-reduce:group-active:brightness-90 ' +
        `${face} ${SIZES[size]}`
      }
    >
      {icon}
      {children}
    </span>
  );

  if (rest.href !== undefined) {
    return (
      <Link {...rest} className={outerClass}>
        {inner}
      </Link>
    );
  }
  return (
    <button type="button" {...rest} className={outerClass}>
      {inner}
    </button>
  );
}

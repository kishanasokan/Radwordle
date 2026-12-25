import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * IconButton: a 44 × 44 control with only an icon, for the header and for closing things.
 *
 * Renders a `<Link>` when `href` is given. The size is the final on-screen size, whatever the page
 * zoom.
 */
interface IconButtonProps {
  children: ReactNode;
  /** The name for screen readers and the tooltip. */
  label: string;
  /** No fill or border, for a close button. */
  plain?: boolean;
  href?: string;
  /** False for a page that few players open. */
  prefetch?: boolean;
  onClick?: () => void;
  className?: string;
}

export default function IconButton({ children, label, plain = false, href, prefetch, onClick, className = '' }: IconButtonProps) {
  const classes =
    'actual-size flex items-center justify-center flex-shrink-0 w-11 h-11 rounded-xl cursor-pointer touch-manipulation ' +
    'active:translate-y-px motion-reduce:active:translate-y-0 ' +
    (plain ? 'text-muted hover:text-white ' : 'text-white bg-panel hover:bg-hover border-2 border-bar-button-line ') +
    className;

  if (href) {
    return (
      <Link href={href} prefetch={prefetch} title={label} aria-label={label} className={classes}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className={classes}>
      {children}
    </button>
  );
}

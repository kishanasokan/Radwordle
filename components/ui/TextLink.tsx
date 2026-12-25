import Link from 'next/link';
import type { ComponentProps } from 'react';
import { ArrowRight } from 'lucide-react';

/**
 * TextLink: a quiet link with an arrow, for where to go next at the end of a results card. On the
 * daily card purple leads to the Featured Case. On the Featured Case's own card amber leads back to the daily.
 */
const TONES = { purple: 'text-[#c9b2f5]', amber: 'text-amber' };

interface TextLinkProps extends Omit<ComponentProps<typeof Link>, 'children'> {
  tone: keyof typeof TONES;
  children: string;
  /** Puts a yellow dot on the link, as on the header's button. This is what the dot says to screen readers. */
  dot?: string;
}

export default function TextLink({ tone, children, dot, ...rest }: TextLinkProps) {
  return (
    <Link
      {...rest}
      aria-label={dot && `${children}, ${dot}`}
      className={
        'flex items-center gap-[7px] min-h-11 rounded-xl font-baloo-2 font-bold text-[16px] touch-manipulation ' +
        `hover:underline underline-offset-4 active:translate-y-px motion-reduce:active:translate-y-0 ${TONES[tone]}`
      }
    >
      <span className="relative">
        {children}
        {dot && <span className="absolute top-0 -right-2 size-2 rounded-full bg-warning" />}
      </span>
      <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
    </Link>
  );
}

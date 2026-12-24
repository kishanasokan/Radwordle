import Link from 'next/link';
import type { ComponentProps } from 'react';
import { ArrowRight } from 'lucide-react';

/**
 * TextLink: a quiet link with an arrow, for where to go next at the end of a results card. On the
 * daily card purple leads to the Featured Case. On the Featured Case's own card amber leads back to the daily.
 */
const TONES = { purple: 'text-[#c9b2f5]', amber: 'text-amber' };

interface TextLinkProps extends ComponentProps<typeof Link> {
  tone: keyof typeof TONES;
}

export default function TextLink({ tone, children, ...rest }: TextLinkProps) {
  return (
    <Link
      {...rest}
      className={
        'flex items-center gap-[7px] min-h-11 rounded-xl font-baloo-2 font-bold text-[16px] touch-manipulation ' +
        `hover:underline underline-offset-4 active:translate-y-px motion-reduce:active:translate-y-0 ${TONES[tone]}`
      }
    >
      {children}
      <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
    </Link>
  );
}

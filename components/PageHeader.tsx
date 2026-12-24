import type { ComponentProps } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import HeaderBar from './HeaderBar';

/** The header of the pages around the game, such as About: the way back, and the wordmark. */
interface PageHeaderProps extends Omit<ComponentProps<typeof HeaderBar>, 'left'> {
  backLabel?: string;
}

export default function PageHeader({ backLabel = 'Back to Game', ...rest }: PageHeaderProps) {
  return (
    <HeaderBar
      {...rest}
      left={
        <Link
          href="/"
          prefetch={false}
          className={
            'flex items-center justify-center gap-2 h-11 min-w-11 max-sm:-ml-2.5 rounded-xl sm:px-3.5 sm:border-2 sm:border-line ' +
            'sm:bg-panel sm:hover:bg-hover font-baloo-2 font-bold text-[15px] text-white touch-manipulation ' +
            'active:translate-y-px motion-reduce:active:translate-y-0'
          }
        >
          <ArrowLeft size={20} aria-hidden="true" />
          <span className="max-sm:sr-only">{backLabel}</span>
        </Link>
      }
    />
  );
}

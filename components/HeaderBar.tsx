import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';

/**
 * HeaderBar: the solid bar at the top of every page, with the wordmark in the middle. 72px tall, or
 * 64px on phones, or 52px when `compact`. Its colours follow `data-mode`.
 */
interface HeaderBarProps {
  left?: ReactNode;
  right?: ReactNode;
  /** The page's name, instead of the wordmark under 1024px. */
  title?: string;
  /** Lower on phones, for a page that needs the room. */
  compact?: boolean;
}

export default function HeaderBar({ left, right, title, compact = false }: HeaderBarProps) {
  return (
    <header className="actual-size relative z-[60] flex-shrink-0 pt-[env(safe-area-inset-top)] bg-bar sm:border-b-2 border-bar-line">
      <div className={`grid grid-cols-[1fr_auto_1fr] items-center gap-2 ${compact ? 'h-[52px]' : 'h-16'} px-5 sm:h-[70px] sm:gap-4 sm:px-4 lg:px-7`}>
        <div className="flex gap-2">{left}</div>

        {title && <h1 className="lg:hidden font-baloo-2 font-extrabold text-white text-[26px] sm:text-[28px] leading-none">{title}</h1>}
        <Link
          href="/"
          // Without this, the home page downloads its own data a second time.
          prefetch={false}
          aria-label="Radiordle home"
          className={
            'flex items-center gap-1.5 h-11 rounded-xl font-baloo-2 font-extrabold text-white text-[22px] sm:text-[28px] ' +
            `leading-none tracking-[-0.4px] ${title ? 'max-lg:hidden' : ''}`
          }
        >
          <Image
            src="/logo.webp"
            alt=""
            width={40}
            height={36}
            className="w-[30px] h-[27px] sm:w-10 sm:h-9 object-contain"
          />
          Radiordle
        </Link>

        <div className="flex items-center justify-end gap-2">{right}</div>
      </div>
    </header>
  );
}

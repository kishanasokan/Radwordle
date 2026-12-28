'use client';

import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import Link from 'next/link';
import { LayoutGrid } from 'lucide-react';
import { useSound } from '@/hooks/useSound';
import AnatomyIcon from './anatomy/AnatomyIcon';
import Panel from './ui/Panel';

type Mode = 'daily' | 'featured' | 'anatomy';
type LinkProps = Omit<ComponentProps<typeof Link>, 'className' | 'children'>;

/**
 * The Mode button on the far right of the header, with the three ways to play (ANATOMY_PLAN.md §4). Its
 * yellow dot says that this week's Featured Case hasn't been played. It takes the colours of the page.
 */
interface ModeButtonProps {
  current: Mode;
  /** The way to the Featured Case (useFeaturedLink). Without a case, it isn't in the list. */
  featured?: LinkProps;
  /** Puts a yellow dot on the button and on the Featured Case. This is what the dot says to screen readers. */
  dot?: string;
  /** The daily's streak, under its name. */
  streak?: number;
  /** Back to Learn Anatomy's menu, from its other screens. They share one page, so the link alone does nothing. */
  onAnatomyMenu?: () => void;
}

interface RowProps extends LinkProps {
  icon: ReactNode;
  label: string;
  isBeta?: boolean;
  about: string;
  dot?: string;
  isCurrent: boolean;
  className: string;
}

/** One of the modes. */
function Row({ icon, label, isBeta, about, dot, isCurrent, className, ...link }: RowProps) {
  return (
    <Link
      prefetch={false}
      {...link}
      aria-current={isCurrent ? 'page' : undefined}
      aria-label={dot ? `${label}, ${dot}` : label}
      className={`flex min-h-[54px] w-full items-center gap-3 rounded-[11px] px-3 py-1.5 touch-manipulation hover:brightness-105 ${className}`}
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block font-baloo-2 text-[17px] font-bold leading-[1.15]">
          {label}
          {isBeta && <span className="ml-1.5 inline-block rounded-[7px] bg-amber px-[7px] pb-0.5 pt-[3px] align-[2px] text-[12px] leading-none text-ink">Beta</span>}
        </span>
        <span className="block text-[13px] leading-[1.3]">{about}</span>
      </span>
      {dot && <span className="size-4 shrink-0 rounded-full bg-warning" />}
    </Link>
  );
}

export default function ModeButton({ current, featured, dot, streak = 0, onAnatomyMenu }: ModeButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { play } = useSound();

  const close = () => {
    play('tap');
    setIsOpen(false);
    // The item that had the focus is about to disappear
    button.current?.focus();
  };

  return (
    <div
      className="actual-size sm:relative"
      onKeyDown={(event) => {
        if (isOpen && event.key === 'Escape') close();
      }}
      // Tabbing past the list closes it
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={isOpen}
        aria-label={dot ? 'Mode, new Featured Case' : 'Mode'}
        onClick={() => {
          play('tap');
          setIsOpen(!isOpen);
        }}
        className={
          'relative flex h-11 cursor-pointer touch-manipulation items-center gap-2 rounded-xl border-2 px-3 font-baloo-2 text-[15px] font-bold ' +
          'active:translate-y-px motion-reduce:active:translate-y-0 ' +
          (current === 'anatomy' ? 'border-white bg-white text-[#a51a2c]' : 'border-bar-button-line bg-panel text-white hover:bg-hover')
        }
      >
        <LayoutGrid size={20} aria-hidden="true" />
        Mode
        {dot && <span className="absolute -right-1.5 -top-1.5 size-4 rounded-full border-2 border-bar bg-warning" />}
      </button>
      {isOpen && (
        <>
          <div className="fixed inset-0 bg-black/60" onClick={close} aria-hidden="true" />
          <Panel
            floating
            role="group"
            aria-label="Modes"
            className={`absolute right-3 top-full mt-1.5 flex w-[264px] animate-rise flex-col gap-1.5 p-2 sm:right-0 ${current === 'anatomy' ? 'border-white bg-white' : ''}`}
          >
            <Row
              href="/"
              isCurrent={current === 'daily'}
              onClick={() => setIsOpen(false)}
              className="bg-amber text-ink"
              icon={<AnatomyIcon name="chest" size={26} />}
              label="Daily"
              about={streak > 1 ? `${streak} day streak` : 'A new puzzle every day'}
            />
            {featured && (
              <Row
                {...featured}
                dot={dot}
                isCurrent={current === 'featured'}
                className="bg-purple text-white"
                icon={<AnatomyIcon name="neuro" size={26} />}
                label="Featured Case"
                about={dot ? 'New case this week' : 'A full case every week'}
              />
            )}
            <Row
              href="/anatomy"
              isCurrent={current === 'anatomy'}
              onClick={(event) => {
                setIsOpen(false);
                // A new tab still opens as a link
                if (!onAnatomyMenu || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                onAnatomyMenu();
              }}
              className="bg-[#cf2439] text-white"
              icon={<AnatomyIcon name="card" size={26} />}
              label="Learn Anatomy"
              isBeta
              about="Name what’s highlighted"
            />
          </Panel>
        </>
      )}
    </div>
  );
}

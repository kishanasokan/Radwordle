'use client';

import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Archive, BarChart3, CloudUpload, Download, Info, Menu, MessageCircle } from 'lucide-react';
import { useSound } from '@/hooks/useSound';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Panel from './ui/Panel';
import SoundButton from './ui/SoundButton';

/**
 * The header of every game page (FEATURED_PLAN.md §11.3).
 *
 * - From 640px: 72px tall. Archive, Stats and Save progress on the left, as icons only up to 1180px
 *   wide. Sound, About, Feedback and the action on the right.
 * - Phones: 64px tall. A menu on the left and the action on the right. The sound button isn't here:
 *   it sits beside "What's the Diagnosis?".
 *
 * Its colours follow `data-mode`, so the Featured Case uses the same header.
 */
interface TopBarProps {
  onStats: () => void;
  onFeedback: () => void;
  /** Where Save progress leads. Left out until that page exists (S04), and then there is no button. */
  saveProgressHref?: string;
  /** The button on the far right: Featured Case on the daily (C13), Daily puzzle on the Featured Case (C06). */
  action?: {
    href: string;
    variant: ComponentProps<typeof Button>['variant'];
    label: string;
    /** Used where the full label doesn't fit. */
    shortLabel: string;
  };
}

/** A link when it has an address, otherwise a button. */
function Control({ href, ...rest }: { href?: string; onClick?: () => void; className: string; title?: string; children: ReactNode }) {
  return href ? <Link href={href} {...rest} /> : <button type="button" {...rest} />;
}

interface ItemProps {
  icon: ReactNode;
  label: string;
  href?: string;
  onClick?: () => void;
  /** Amber text, for the items that stand out. */
  highlight?: boolean;
}

/** A button on the left of the desktop bar. */
function BarItem({ icon, label, highlight, ...rest }: ItemProps) {
  return (
    <Control
      {...rest}
      title={label}
      className={
        'flex items-center justify-center gap-2 h-11 min-w-11 lg:px-3.5 rounded-xl border-2 border-line bg-panel ' +
        'hover:bg-hover font-baloo-2 font-bold text-[15px] cursor-pointer touch-manipulation ' +
        `active:translate-y-px motion-reduce:active:translate-y-0 ${highlight ? 'text-amber' : 'text-white'}`
      }
    >
      {icon}
      <span className="sr-only min-[1181px]:not-sr-only">{label}</span>
    </Control>
  );
}

/** A row of the phone menu. */
function MenuItem({ icon, label, highlight, ...rest }: ItemProps) {
  return (
    <Control
      {...rest}
      className={
        'flex items-center gap-3 w-full h-[50px] px-[18px] font-baloo-2 font-bold text-[16px] cursor-pointer ' +
        `touch-manipulation hover:bg-hover focus-visible:-outline-offset-2 ${highlight ? 'text-amber' : 'text-white'}`
      }
    >
      {icon}
      {label}
    </Control>
  );
}

export default function TopBar({ onStats, onFeedback, saveProgressHref, action }: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const { play } = useSound();

  const openStats = () => {
    play('tap');
    onStats();
  };
  const openFeedback = () => {
    play('tap');
    onFeedback();
  };
  const closeMenu = () => {
    setMenuOpen(false);
    // The item that had the focus is about to disappear
    if (menuButton.current?.parentElement?.contains(document.activeElement)) menuButton.current.focus();
  };
  const dismissMenu = () => {
    play('tap');
    closeMenu();
  };

  return (
    <header className="actual-size relative z-[60] flex-shrink-0 pt-[env(safe-area-inset-top)] bg-bar sm:border-b-2 border-bar-line">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 h-16 px-5 sm:h-[70px] sm:gap-4 sm:px-4 lg:px-7">
        <div className="flex gap-2">
          <div
            className="sm:hidden -ml-2.5"
            onKeyDown={(e) => {
              if (menuOpen && e.key === 'Escape') dismissMenu();
            }}
            // Tabbing past the menu closes it
            onBlur={(e) => {
              if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setMenuOpen(false);
            }}
          >
            <button
              ref={menuButton}
              type="button"
              aria-label="Menu"
              aria-expanded={menuOpen}
              onClick={() => {
                play('tap');
                setMenuOpen(!menuOpen);
              }}
              className="flex items-center justify-center w-11 h-11 rounded-xl text-white cursor-pointer touch-manipulation"
            >
              <Menu size={24} />
            </button>
            {menuOpen && (
              <>
                {/* A tap anywhere else closes the menu */}
                <div className="fixed inset-0" onClick={dismissMenu} aria-hidden="true" />
                <Panel floating className="absolute left-4 top-full mt-1 w-[234px] py-2 overflow-hidden animate-rise">
                  <MenuItem highlight icon={<Archive size={20} />} label="Archive" href="/archive" onClick={dismissMenu} />
                  {saveProgressHref && (
                    <MenuItem icon={<CloudUpload size={20} />} label="Save progress" href={saveProgressHref} onClick={dismissMenu} />
                  )}
                  <MenuItem highlight icon={<Download size={20} />} label="Install" href="/install" onClick={dismissMenu} />
                  <MenuItem icon={<BarChart3 size={20} />} label="Stats" onClick={() => { closeMenu(); openStats(); }} />
                  <MenuItem icon={<Info size={20} />} label="About" href="/about" onClick={dismissMenu} />
                  <MenuItem icon={<MessageCircle size={20} />} label="Feedback" onClick={() => { closeMenu(); openFeedback(); }} />
                </Panel>
              </>
            )}
          </div>
          <div className="hidden sm:flex gap-2">
            <BarItem highlight icon={<Archive size={20} />} label="Archive" href="/archive" />
            <BarItem icon={<BarChart3 size={20} />} label="Stats" onClick={openStats} />
            {saveProgressHref && (
              <BarItem icon={<CloudUpload size={20} />} label="Save progress" href={saveProgressHref} />
            )}
          </div>
        </div>

        <Link
          href="/"
          // Without this, the home page downloads its own data a second time.
          prefetch={false}
          aria-label="Radiordle home"
          className="flex items-center gap-1.5 h-11 rounded-xl font-baloo-2 font-extrabold text-white text-[22px] sm:text-[28px] leading-none tracking-[-0.4px]"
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

        <div className="flex items-center justify-end gap-2">
          <div className="hidden sm:flex gap-2">
            <SoundButton />
            <IconButton label="About" href="/about">
              <Info size={20} />
            </IconButton>
            <IconButton label="Feedback" onClick={openFeedback}>
              <MessageCircle size={20} />
            </IconButton>
          </div>
          {action && (
            <>
              {/* The padding lines the button's face up with its neighbours, not its pressed edge */}
              <span className="pt-1 sm:hidden">
                <Button size="sm" variant={action.variant} href={action.href} aria-label={action.label}>
                  {action.shortLabel}
                </Button>
              </span>
              <span className="hidden pt-1 sm:block">
                <Button variant={action.variant} href={action.href} aria-label={action.label}>
                  <span className="md:hidden">{action.shortLabel}</span>
                  <span className="hidden md:inline">{action.label}</span>
                </Button>
              </span>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

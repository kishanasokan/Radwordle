'use client';

import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import Link from 'next/link';
import { Archive, BarChart3, CloudUpload, Download, Info, Menu, MessageCircle, RefreshCw } from 'lucide-react';
import { useConnection } from '@/hooks/useConnection';
import { useSound } from '@/hooks/useSound';
import { isSyncOn } from '@/lib/sync/state';
import HeaderBar from './HeaderBar';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Panel from './ui/Panel';
import SoundButton from './ui/SoundButton';

/**
 * The header of every game page (FEATURED_PLAN.md §11.3).
 *
 * - From 640px: 72px tall. Archive, Stats and Save progress on the left, as icons only up to 1180px
 *   wide. Sound, About, Feedback and the action on the right.
 * - Phones: 64px tall, or 52px when `compact`. A menu on the left and the action on the right. The sound button isn't here:
 *   it sits beside "What's the Diagnosis?".
 * - Save progress is there until this device is synced. After that, a small icon button leads to its page
 *   (in the phone menu, a plain row).
 *
 * Its colours follow `data-mode`, so the Featured Case uses the same header. Pages without a game have
 * PageHeader instead.
 */
interface TopBarProps {
  onStats: () => void;
  onFeedback: () => void;
  /** The button on the far right of the Featured Case: Daily puzzle. */
  action?: ActionProps;
  /** The Mode button, which has that place on the daily. */
  mode?: ReactNode;
  /** Lower on phones, for the Featured Case. */
  compact?: boolean;
}

interface ActionProps extends Omit<ComponentProps<typeof Link>, 'children' | 'className' | 'href'> {
  href: string;
  variant: ComponentProps<typeof Button>['variant'];
  label: string;
  /** Used where the full label doesn't fit. */
  shortLabel: string;
  /** Puts a yellow dot on the button. This is what the dot says to screen readers. */
  dot?: string;
}

/** A link when it has an address, otherwise a button. */
function Control({ href, prefetch, ...rest }: { href?: string; prefetch?: boolean; onClick?: () => void; className: string; title?: string; children: ReactNode }) {
  return href ? <Link href={href} prefetch={prefetch} {...rest} /> : <button type="button" {...rest} />;
}

interface ItemProps {
  icon: ReactNode;
  label: string;
  href?: string;
  /** False for a page that few players open. */
  prefetch?: boolean;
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
        'flex items-center justify-center gap-2 h-11 min-w-11 lg:px-3.5 rounded-xl border-2 border-bar-button-line bg-panel ' +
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

/** The button on the far right, in the size and words that fit. */
function Action({ label, shortLabel, dot, compact, ...rest }: ActionProps & { compact?: boolean }) {
  const name = dot ? `${label}, ${dot}` : label;
  const yellowDot = dot && <span className="absolute -top-1 -right-1 size-3.5 rounded-full border-2 border-bar bg-warning" />;
  return (
    <>
      {/* The padding lines the button's face up with its neighbours, not its pressed edge. The compact bar has no room for it */}
      <span className={`sm:hidden ${compact ? '' : 'pt-1'}`}>
        <Button size="sm" aria-label={name} {...rest}>
          {shortLabel}
          {yellowDot}
        </Button>
      </span>
      <span className="hidden pt-1 sm:block">
        <Button aria-label={name} {...rest}>
          <span className="md:hidden">{shortLabel}</span>
          <span className="hidden md:inline">{label}</span>
          {yellowDot}
        </Button>
      </span>
    </>
  );
}

export default function TopBar({ onStats, onFeedback, action, mode, compact }: TopBarProps) {
  // The server can't know whether this device is synced, so either button comes a moment after the page
  const connection = useConnection();
  // Without sync there is no such page
  const saveProgress = isSyncOn() && connection === null && {
    href: '/sync',
    prefetch: false,
    label: 'Save progress',
    icon: <CloudUpload size={20} />,
  };
  const syncStatus = isSyncOn() && connection && { href: '/sync', prefetch: false, label: 'Sync status' };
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
    <HeaderBar
      compact={compact}
      left={
        <>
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
                  {saveProgress && <MenuItem highlight {...saveProgress} onClick={dismissMenu} />}
                  <MenuItem highlight icon={<Download size={20} />} label="Install" href="/install" onClick={dismissMenu} />
                  <MenuItem icon={<BarChart3 size={20} />} label="Stats" onClick={() => { closeMenu(); openStats(); }} />
                  {syncStatus && <MenuItem icon={<RefreshCw size={20} />} {...syncStatus} onClick={dismissMenu} />}
                  <MenuItem icon={<Info size={20} />} label="About" href="/about" onClick={dismissMenu} />
                  <MenuItem icon={<MessageCircle size={20} />} label="Feedback" onClick={() => { closeMenu(); openFeedback(); }} />
                </Panel>
              </>
            )}
          </div>
          <div className="hidden sm:flex gap-2">
            <BarItem highlight icon={<Archive size={20} />} label="Archive" href="/archive" />
            <BarItem icon={<BarChart3 size={20} />} label="Stats" onClick={openStats} />
            {saveProgress && <BarItem highlight {...saveProgress} />}
            {syncStatus && (
              <IconButton {...syncStatus}>
                <RefreshCw size={20} />
              </IconButton>
            )}
          </div>
        </>
      }
      right={
        <>
          <div className="hidden sm:flex gap-2">
            <SoundButton />
            <IconButton label="About" href="/about" prefetch={false}>
              <Info size={20} />
            </IconButton>
            <IconButton label="Feedback" onClick={openFeedback}>
              <MessageCircle size={20} />
            </IconButton>
          </div>
          {action && <Action {...action} compact={compact} />}
          {mode}
        </>
      }
    />
  );
}

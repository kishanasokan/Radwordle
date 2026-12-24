'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { BarChart3, Info, MessageCircle, Archive, Menu, Download } from 'lucide-react';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Panel from './ui/Panel';

/**
 * Top navigation bar.
 *
 * Renders two layouts side by side and lets CSS pick one — matching the app's
 * existing dual-layout convention so SSR and the `:visible` e2e selectors keep
 * working:
 *   - Desktop (>= sm): Stats / About / Feedback on the left, centered wordmark,
 *     amber Archives button on the right.
 *   - Mobile (< sm): hamburger menu (Install / About / Feedback / Stats),
 *     centered wordmark, amber Archive button.
 */
interface TopBarProps {
  onStats: () => void;
  onFeedback: () => void;
}

function Wordmark({ iconSize, textClass }: { iconSize: number; textClass: string }) {
  return (
    <Link
      href="/"
      // Without this, the home page downloads its own data a second time.
      prefetch={false}
      aria-label="Radiordle home"
      className="flex items-center gap-1"
    >
      <span className="relative block flex-shrink-0" style={{ width: iconSize, height: iconSize }}>
        <Image src="/logo.webp" alt="Radiordle" fill className="object-contain" />
      </span>
      <span className={`font-baloo-2 font-extrabold text-white tracking-tight leading-none ${textClass}`}>
        Radiordle
      </span>
    </Link>
  );
}

export default function TopBar({ onStats, onFeedback }: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      {/* ---- Desktop bar ---- */}
      <div className="hidden sm:flex items-center px-8 h-[84px] flex-shrink-0 z-[60] bg-bar border-b-2 border-bar-line">
        <div className="flex-1 flex items-center justify-start gap-2">
          <button
            type="button"
            onClick={onStats}
            title="Stats"
            aria-label="Stats"
            className="actual-size flex items-center gap-2 h-11 px-3.5 rounded-xl text-[15px] font-baloo-2 font-bold
                       text-white bg-panel hover:bg-hover border-2 border-line cursor-pointer"
          >
            <BarChart3 size={20} />
            <span>Stats</span>
          </button>
          <IconButton label="About" href="/about">
            <Info size={22} />
          </IconButton>
          <IconButton label="Feedback" onClick={onFeedback}>
            <MessageCircle size={21} />
          </IconButton>
        </div>

        <Wordmark iconSize={46} textClass="text-[1.9rem]" />

        <div className="flex-1 flex items-center justify-end">
          <Button href="/archive" icon={<Archive size={20} />}>
            Archives
          </Button>
        </div>
      </div>

      {/* ---- Mobile bar ---- */}
      <div className="relative flex sm:hidden flex-col flex-shrink-0 z-[60]">
        <div className="flex items-center justify-between px-3 h-14 bg-bar border-b-2 border-bar-line">
          <IconButton label="Menu" onClick={() => setMenuOpen((m) => !m)}>
            <Menu size={22} />
          </IconButton>
          <Wordmark iconSize={34} textClass="text-[1.45rem]" />
          <Button href="/archive" size="sm" icon={<Archive size={17} />}>
            Archive
          </Button>
        </div>

        {menuOpen && (
          <>
            {/* Click-away layer */}
            <div className="fixed inset-0 z-[55]" onClick={() => setMenuOpen(false)} aria-hidden="true" />
            <Panel floating className="absolute left-3 top-[60px] z-[61] min-w-[190px] overflow-hidden animate-rise">
              <Link
                href="/install"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-3 w-full px-4 py-3 text-left text-accent-light font-baloo-2 font-bold
                           border-b-2 border-line hover:bg-hover"
              >
                <Download size={18} />
                Install
              </Link>
              <Link
                href="/about"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-3 w-full px-4 py-3 text-left text-white font-baloo-2 font-semibold
                           border-b-2 border-line hover:bg-hover"
              >
                <span className="text-white/80">
                  <Info size={18} />
                </span>
                About
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onFeedback();
                }}
                className="flex items-center gap-3 w-full px-4 py-3 text-left text-white font-baloo-2 font-semibold
                           border-b-2 border-line hover:bg-hover"
              >
                <span className="text-white/80">
                  <MessageCircle size={18} />
                </span>
                Feedback
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onStats();
                }}
                className="flex items-center gap-3 w-full px-4 py-3 text-left text-white font-baloo-2 font-semibold
                           hover:bg-hover"
              >
                <span className="text-white/80">
                  <BarChart3 size={18} />
                </span>
                Stats
              </button>
            </Panel>
          </>
        )}
      </div>
    </>
  );
}

'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useConnection } from '@/hooks/useConnection';
import { useDisplayFeaturedStatistics } from '@/hooks/useDisplayStatistics';
import { useSound } from '@/hooks/useSound';
import { getFeaturedPrompts, saveFeaturedPrompts } from '@/lib/featuredStorage';
import { Statistics } from '@/lib/localStorage';
import { getGlobalStats, calculatePercentileBeat, GlobalStats } from '@/lib/supabase';
import { isSyncOn } from '@/lib/sync/state';
import { FeaturedDistribution, FeaturedStatRow } from './featured/FeaturedNumbers';
import HowYouCompare, { winRate } from './HowYouCompare';
import Button from './ui/Button';
import GuessDistribution from './ui/GuessDistribution';
import ModalShell from './ui/ModalShell';
import StatRow from './ui/StatRow';
import ViewSwitch from './ui/ViewSwitch';

/** Someone who has played this much has something to lose. */
const MIN_GAMES_TO_SAVE = 5;

type View = 'daily' | 'featured';

const VIEWS: { value: View; label: string; purple?: boolean }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'featured', label: 'Featured Case', purple: true },
];

/** The same setting as "Turn off weekly reminders" on the reminder itself (FEATURED_PLAN.md §6.12). */
function ReminderSwitch() {
  const { play } = useSound();
  const [isOn, setIsOn] = useState(() => !getFeaturedPrompts().remindersOff);
  const toggle = () => {
    play('tap');
    if (saveFeaturedPrompts({ ...getFeaturedPrompts(), remindersOff: isOn })) setIsOn(!isOn);
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      onClick={toggle}
      className="flex items-center justify-between gap-4 w-full min-h-[52px] px-4 py-2 rounded-xl border-2 border-line bg-ground text-left font-baloo-2 font-bold text-[16px] leading-tight cursor-pointer touch-manipulation"
    >
      Weekly reminders
      <span aria-hidden="true" className={`shrink-0 w-12 h-7 p-1 rounded-full transition-colors ${isOn ? 'bg-purple' : 'bg-line'}`}>
        <span className={`block size-5 rounded-full bg-white transition-transform ${isOn ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

/** The weekly Featured Case has its own games, streak and six guesses. Nothing here counts for the daily. */
function FeaturedStats() {
  const stats = useDisplayFeaturedStatistics();
  return (
    <>
      <FeaturedStatRow stats={stats} />
      <section>
        <h3 className="mb-3 text-center font-baloo-2 font-bold text-[16px] leading-none text-muted">Guess Distribution</h3>
        {stats.played > 0 ? (
          <FeaturedDistribution stats={stats} />
        ) : (
          <p className="text-center text-[14px] text-muted">Finish a Featured Case to see your distribution!</p>
        )}
      </section>
      <ReminderSwitch />
    </>
  );
}

interface StatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: Statistics;
  /** Whether a Featured Case is out. Until then nothing here mentions it. */
  hasFeatured?: boolean;
}

export default function StatsModal({ isOpen, onClose, stats, hasFeatured = false }: StatsModalProps) {
  const { play } = useSound();
  const isConnected = !!useConnection();
  const [view, setView] = useState<View>('daily');
  // The popup keeps its height when the view changes, so the switch stays under the pointer
  const content = useRef<HTMLDivElement>(null);
  const [minHeight, setMinHeight] = useState<string>();
  const [globalStats, setGlobalStats] = useState<GlobalStats | null>(null);
  const [percentileBeat, setPercentileBeat] = useState<number | null>(null);

  // Fetch global stats when modal opens
  useEffect(() => {
    if (isOpen) {
      getGlobalStats().then((global) => {
        setGlobalStats(global);
        if (global && stats.guessDistribution) {
          const percentile = calculatePercentileBeat(
            stats.guessDistribution,
            global.guessDistribution
          );
          setPercentileBeat(percentile);
        }
      });
    }
  }, [isOpen, stats.guessDistribution]);

  if (!isOpen) return null;

  const show = (next: View) => {
    play('tap');
    setMinHeight(getComputedStyle(content.current!).height); // to a fraction of a pixel, unlike offsetHeight
    setView(next);
  };
  const close = () => {
    setView('daily');
    setMinHeight(undefined);
    onClose();
  };

  return (
    // In the Featured Case's colours while its stats are open
    <div data-mode={view === 'featured' ? 'featured' : undefined}>
      <ModalShell onClose={close} maxWidthClass="max-w-[460px]" ariaLabel="Your statistics">
        <div ref={content} style={{ minHeight }} className="flex flex-col gap-[22px] sm:gap-6 sm:low:gap-4 font-sans">
          <h2 className="text-center font-baloo-2 font-extrabold text-[27px] sm:text-[32px] leading-[1.05]">Your Statistics</h2>

          {hasFeatured && <ViewSwitch label="Game" options={VIEWS} value={view} onChange={show} />}

          {view === 'featured' ? (
            <FeaturedStats />
          ) : (
            <>
              <StatRow
                stats={[
                  { label: 'Played', value: stats.gamesPlayed },
                  { label: 'Win %', value: winRate(stats) },
                  { label: 'Streak', value: stats.currentStreak },
                  { label: 'Max Streak', value: stats.maxStreak },
                ]}
              />

              <section>
                <h3 className="mb-3 text-center font-baloo-2 font-bold text-[16px] leading-none text-muted">Guess Distribution</h3>
                {stats.gamesPlayed > 0 ? (
                  <GuessDistribution distribution={stats.guessDistribution} />
                ) : (
                  <p className="text-center text-[14px] text-muted">Play a game to see your distribution!</p>
                )}
              </section>

              {stats.gamesWon > 0 && (
                <HowYouCompare
                  stats={stats}
                  percentileBeat={percentileBeat}
                  basis="based on guess count"
                  placeholder={globalStats === null ? 'Loading global stats...' : 'Not enough data yet'}
                />
              )}
            </>
          )}

          {/* The only way to the page once this device is synced */}
          {isSyncOn() && (isConnected || stats.gamesPlayed >= MIN_GAMES_TO_SAVE) && (
            <p className="text-center text-[14px] leading-[1.5] text-muted">
              {isConnected ? 'This device is synced.' : 'Playing on another device?'}{' '}
              <Link href="/sync" prefetch={false} className="inline-block py-3 -my-3 underline underline-offset-2 hover:text-white">
                {isConnected ? 'Manage sync' : 'Save your progress'}
              </Link>
            </p>
          )}

          <Button size="lg" variant="quiet" onClick={close} className="mt-auto">
            Close
          </Button>
        </div>
      </ModalShell>
    </div>
  );
}

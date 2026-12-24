'use client';

import { useState, useEffect } from 'react';
import { Statistics } from '@/lib/localStorage';
import { getGlobalStats, calculatePercentileBeat, GlobalStats } from '@/lib/supabase';
import HowYouCompare, { winRate } from './HowYouCompare';
import Button from './ui/Button';
import GuessDistribution from './ui/GuessDistribution';
import ModalShell from './ui/ModalShell';
import StatRow from './ui/StatRow';

interface StatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: Statistics;
}

export default function StatsModal({ isOpen, onClose, stats }: StatsModalProps) {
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

  return (
    <ModalShell onClose={onClose} maxWidthClass="max-w-[460px]" ariaLabel="Your statistics">
      <div className="flex flex-col gap-[22px] sm:gap-6 sm:low:gap-4 font-sans">
        <h2 className="text-center font-baloo-2 font-extrabold text-[27px] sm:text-[32px] leading-[1.05]">Your Statistics</h2>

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

        <Button size="lg" variant="quiet" onClick={onClose}>
          Close
        </Button>
      </div>
    </ModalShell>
  );
}

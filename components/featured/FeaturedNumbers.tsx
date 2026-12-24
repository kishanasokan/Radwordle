import type { FeaturedStatistics } from '@/lib/featuredStorage';
import GuessDistribution from '../ui/GuessDistribution';
import StatRow from '../ui/StatRow';

/** The player's Featured Case numbers, the same in the results card and the stats popup (FEATURED_PLAN.md §6.5). */
export function FeaturedStatRow({ stats }: { stats: FeaturedStatistics }) {
  return (
    <StatRow
      stats={[
        { label: 'Played', value: stats.played },
        { label: 'Win %', value: stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0 },
        { label: 'Weekly streak', value: stats.weeklyStreak },
        { label: 'Best streak', value: stats.bestWeeklyStreak },
      ]}
    />
  );
}

interface FeaturedDistributionProps {
  stats: FeaturedStatistics;
  /** The row to show in green: the game just won. */
  highlight?: number | null;
  /** When the first bar starts to grow, in milliseconds. */
  delay?: number;
}

export function FeaturedDistribution({ stats, ...rest }: FeaturedDistributionProps) {
  return (
    <GuessDistribution
      distribution={Object.fromEntries(stats.distribution.map((count, i) => [i + 1, count]))}
      maxGuesses={stats.distribution.length}
      {...rest}
    />
  );
}

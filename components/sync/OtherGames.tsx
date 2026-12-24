import StatRow from '@/components/ui/StatRow';
import type { CombinedProgress } from '@/lib/sync/combine';

const count = (value: number, one: string) => (value > 0 ? [{ label: value === 1 ? one : `${one}s`, value }] : []);

/** Goes under the daily's numbers, which leave these games out, so that nobody thinks they are lost. */
export default function OtherGames({ archive, featured }: Pick<CombinedProgress, 'archive' | 'featured'>) {
  const stats = [...count(archive.gamesPlayed, 'Archive game'), ...count(featured.played, 'Featured Case')];
  return stats.length > 0 && <StatRow stats={stats} />;
}

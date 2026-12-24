import Panel from '@/components/ui/Panel';
import StatRow from '@/components/ui/StatRow';
import type { CombinedProgress } from '@/lib/sync/combine';

const count = (number: number, one: string) => (number > 0 ? [`${number} ${one}${number === 1 ? '' : 's'}`] : []);

/** What one of two sides brings. The archive and the Featured Case are named too, so that neither is left out unnoticed. */
export default function ProgressSide({ title, daily, archive, featured }: { title: string } & CombinedProgress) {
  const others = [...count(archive.gamesPlayed, 'archive game'), ...count(featured.played, 'Featured Case')];
  return (
    <Panel card className="flex flex-col gap-3.5 px-3 py-5">
      <h2 className="text-center font-baloo-2 font-bold text-[16px] leading-[1.2] text-muted break-words">{title}</h2>
      <StatRow
        stats={[
          { label: 'Played', value: daily.gamesPlayed },
          { label: 'Streak', value: daily.currentStreak },
        ]}
      />
      {others.length > 0 && <p className="text-center text-[14px] leading-[1.4] text-muted">Also {others.join(' and ')}</p>}
    </Panel>
  );
}

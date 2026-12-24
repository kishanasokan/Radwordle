import Panel from '@/components/ui/Panel';
import StatRow from '@/components/ui/StatRow';
import type { CombinedProgress } from '@/lib/sync/combine';
import OtherGames from './OtherGames';

/** What one of two sides brings. */
export default function ProgressSide({ title, daily, archive, featured }: { title: string } & CombinedProgress) {
  return (
    <Panel card className="flex flex-col gap-4 px-3 py-5">
      <h2 className="text-center font-baloo-2 font-bold text-[16px] leading-[1.2] text-muted break-words">{title}</h2>
      <StatRow
        stats={[
          { label: 'Played', value: daily.gamesPlayed },
          { label: 'Streak', value: daily.currentStreak },
        ]}
      />
      <OtherGames archive={archive} featured={featured} />
    </Panel>
  );
}

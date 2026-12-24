import ViewSwitch from '../ui/ViewSwitch';

export type Filter = 'all' | 'daily' | 'featured';

const OPTIONS: { value: Filter; label: string; purple?: boolean }[] = [
  { value: 'all', label: 'All' },
  { value: 'daily', label: 'Daily' },
  { value: 'featured', label: 'Featured Case', purple: true },
];

/** Chooses between the dailies, the Featured Cases and both. */
export default function ArchiveFilter({ value, onChange }: { value: Filter; onChange: (value: Filter) => void }) {
  return <ViewSwitch label="Show" options={OPTIONS} value={value} onChange={onChange} />;
}

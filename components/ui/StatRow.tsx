/**
 * StatRow: a few numbers side by side, with a thin line between them (FEATURED_PLAN.md §11.9).
 */
interface StatRowProps {
  stats: { label: string; value: number | string }[];
  /** For numbers that matter less than the player's own. */
  small?: boolean;
}

export default function StatRow({ stats, small = false }: StatRowProps) {
  return (
    <div className="flex w-full text-center">
      {stats.map(({ label, value }) => (
        <div key={label} className="flex-1 flex flex-col items-center gap-[5px] not-first:border-l-2 border-line">
          <p className={`font-baloo-2 font-extrabold leading-none ${small ? 'text-[18px]' : 'text-[26px] sm:text-[30px]'}`}>{value}</p>
          <p className="font-sans text-[12px] sm:text-[13px] leading-[1.2] text-muted">{label}</p>
        </div>
      ))}
    </div>
  );
}

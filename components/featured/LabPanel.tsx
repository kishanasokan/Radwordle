import { readLabValue, type LabStatus } from '@/lib/labs';
import type { FeaturedLabPanel, FeaturedLabValue } from '@/types/featured';

const STATUS: Record<LabStatus, { name: string; arrow: string; text: string; dot: string }> = {
  low: { name: 'Low', arrow: '↓', text: 'text-[#8fb8ff]', dot: 'bg-[#8fb8ff]' },
  normal: { name: 'Normal', arrow: '', text: 'text-[#8fd3b9]', dot: 'bg-[#8fd3b9]' },
  high: { name: 'High', arrow: '↑', text: 'text-[#ff9b8a]', dot: 'bg-[#ff9b8a]' },
};

function LabRow({ lab }: { lab: FeaturedLabValue }) {
  const { result, unit, status, range, note, track } = readLabValue(lab);
  const look = status && STATUS[status];

  return (
    <li className="flex flex-col gap-1">
      {/* A long result moves to a line of its own instead of squeezing the test's name */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="min-w-0 text-[13px] font-semibold">{lab.test}</span>
        <span className="ml-auto flex min-w-0 items-baseline gap-1 text-right">
          <span className={`min-w-0 text-[17px] font-bold leading-[1.25] tabular-nums ${look?.text ?? ''}`}>{result}</span>
          {unit && <span className="whitespace-nowrap text-[11px] text-muted">{unit}</span>}
          {/* A normal number keeps the arrow's space, so the numbers line up. Words never have an arrow */}
          {(look || unit) && (
            <span aria-hidden="true" className={`w-3.5 flex-shrink-0 text-[13px] font-bold ${look?.text ?? ''}`}>
              {look?.arrow}
            </span>
          )}
          {look && <span className="sr-only">{look.name}</span>}
        </span>
      </div>
      {track && (
        <div className="flex items-center gap-2">
          <div aria-hidden="true" data-testid="lab-track" className="relative h-1.5 flex-1 rounded-full bg-white/10">
            <div className="absolute inset-y-0 rounded-full bg-[#8fd3b9]/35" style={{ left: `${track.from}%`, right: `${100 - track.to}%` }} />
            <div
              className={`absolute -top-[3px] h-3 w-3 -translate-x-1/2 rounded-full border-2 border-bar ${look?.dot ?? 'bg-white'}`}
              style={{ left: `${track.dot}%` }}
            />
          </div>
          <span className="min-w-16 text-right text-[11px] leading-none tabular-nums text-dim">
            <span className="sr-only">Normal range </span>
            {range}
          </span>
        </div>
      )}
      {!track && range && <p className="text-[11px] leading-[1.35] text-dim">Ref: {range}</p>}
      {note && <p className="text-[11px] leading-[1.35] text-dim">{track ? note : `Ref: ${note}`}</p>}
    </li>
  );
}

/**
 * The lab results of one stage, grouped by panel (FEATURED_PLAN.md §6.8). It keeps its own dark
 * surface and colours, so it reads the same inside a green, yellow or red clue bubble.
 */
export default function LabPanel({ panels }: { panels: FeaturedLabPanel[] }) {
  return (
    <div role="group" aria-label="Lab results" className="flex flex-col gap-3 rounded-xl border-2 border-line bg-bar px-3 py-2.5 text-left text-white">
      {panels.map((panel) => (
        <div key={panel.id} className="flex flex-col gap-2">
          <h3 className="text-[11px] font-semibold uppercase leading-[1.35] tracking-[.6px] text-dim">{panel.name}</h3>
          <ul className="flex flex-col gap-2">
            {panel.values.map((lab) => (
              <LabRow key={lab.id} lab={lab} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

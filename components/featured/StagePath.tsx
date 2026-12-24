import type { FeaturedStage } from '@/hooks/useFeaturedGame';
import type { FeaturedSeries } from '@/types/featured';

/** Names of studies that are clear in one short word. The first word of most labels is one. */
const STUDIES: Record<string, string> = { Fluoroscopy: 'Fluoro' };
const OTHER_PICTURES = { pathology: 'Slide', gross: 'Specimen', single: 'Photo', stack: 'Images' };

/** "CT Axial C+ arterial phase" is "CT". There is room for one word under a node, also with six of them on a phone. */
function shortLabel({ label, kind }: FeaturedSeries): string {
  if (kind === 'pathology' || kind === 'gross') return OTHER_PICTURES[kind];
  const study = label.match(/^(X-ray|XR|CT|MRI|MRA|Ultrasound|Fluoroscopy|DSA|PET|SPECT|Nuclear|ERCP|Mammography)\b(-CT|\/CT)?/)?.[0];
  return study ? (STUDIES[study] ?? study) : OTHER_PICTURES[kind];
}

/** What a stage was about, or null when it had nothing in it. */
function stageLabel({ pictures, clue, hint, captions, labPanels }: FeaturedStage): string | null {
  if (pictures.length > 0) return shortLabel(pictures[0]);
  if (clue || hint || captions.length > 0) return 'Clue';
  return labPanels.length > 0 ? 'Labs' : null;
}

interface StagePathProps {
  /** The stages the player reached, in order. */
  stages: FeaturedStage[];
  won: boolean;
  /** When the line starts to draw, in milliseconds. */
  delay: number;
}

/** On screen, in pixels. Less when six of them don't fit. */
const NODE_WIDTH = 62;
const DRAW_MS = 460;

/** The way through the case: one node for each stage the player saw (FEATURED_PLAN.md §6.5). */
export default function StagePath({ stages, won, delay }: StagePathProps) {
  const labels = stages.map(stageLabel).filter((label) => label !== null);
  const last = labels.length - 1;
  // The line goes from the middle of the first node to the middle of the last
  const inset = `${50 / labels.length}%`;

  return (
    <div role="img" aria-label={`Stages you saw: ${labels.join(', ')}`} className="relative flex self-center max-w-full" style={{ width: labels.length * NODE_WIDTH }}>
      <span
        className="absolute top-1.5 h-0.5 bg-teal origin-left animate-draw"
        style={{ left: inset, right: inset, animationDelay: `${delay}ms` }}
      />
      {labels.map((label, i) => (
        <span
          key={i}
          className="relative flex-1 min-w-0 flex flex-col items-center gap-1.5 animate-node"
          style={{ animationDelay: `${delay + (last > 0 ? (i / last) * DRAW_MS : 0)}ms` }}
        >
          <span
            className={`size-3.5 rounded-full border-2 ${i < last ? 'border-teal bg-bar' : won ? 'border-ring-success bg-ring-success' : 'border-ring-error bg-ring-error'}`}
          />
          <span className={`text-[12px] sm:text-[13px] leading-none whitespace-nowrap ${i < last ? 'text-muted' : 'text-white'}`}>{label}</span>
        </span>
      ))}
    </div>
  );
}

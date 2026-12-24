import type { FeaturedStage } from '@/hooks/useFeaturedGame';
import type { FeaturedGuess, FeaturedSeries } from '@/types/featured';
import { RESULT } from '../ui/Bubble';

/** Names of studies that are clear in one short word. The first word of most labels is one. */
const STUDIES: Record<string, string> = { Fluoroscopy: 'Fluoro', Mammography: 'Mammo', Ultrasound: 'US' };
const OTHER_PICTURES = { pathology: 'Slide', gross: 'Specimen', single: 'Photo', stack: 'Images' };

/** "CT Axial C+ arterial phase" is "CT". There is room for one word under a square, also with six of them on a phone. */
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

const SQUARE = { correct: 'bg-success text-white', partial: 'bg-warning text-ink', incorrect: 'bg-error text-white' };

interface GuessPathProps {
  guesses: FeaturedGuess[];
  /** The stages of the case, in order. Each guess was made at the stage with the same number. */
  stages: FeaturedStage[];
  /** How many squares there are. The ones after the last guess stay blank. */
  maxGuesses: number;
  /** When the first square turns over, and the time between two of them, in milliseconds. */
  delay: number;
  step: number;
}

/** The way through the case: a square for each guess, over the name of what the player had just seen (FEATURED_PLAN.md §6.5). */
export default function GuessPath({ guesses, stages, maxGuesses, delay, step }: GuessPathProps) {
  const labels = guesses.map((_, i) => stageLabel(stages[i]));
  const spoken = guesses.map(({ result }, i) => [labels[i], RESULT[result].text.toLowerCase()].filter(Boolean).join(' '));

  return (
    <div role="img" aria-label={`Your guesses: ${spoken.join(', ')}`} className="flex justify-center">
      {Array.from({ length: maxGuesses }, (_, i) => {
        const result = guesses[i]?.result;
        return (
          <span key={i} className="flex-1 min-w-0 max-w-[62px] flex flex-col items-center gap-1.5">
            <span
              className={`flex items-center justify-center size-[34px] rounded-[9px] ${result ? `animate-flip ${SQUARE[result]}` : 'bg-white/10'}`}
              style={{ animationDelay: `${delay + i * step}ms` }}
            >
              {result && RESULT[result].icon}
            </span>
            {labels[i] && <span className="text-[12px] sm:text-[13px] leading-none whitespace-nowrap text-muted">{labels[i]}</span>}
          </span>
        );
      })}
    </div>
  );
}

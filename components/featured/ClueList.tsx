'use client';

import { useLayoutEffect, useRef } from 'react';
import type { FeaturedStage } from '@/hooks/useFeaturedGame';
import Bubble from '../ui/Bubble';
import LabPanel from './LabPanel';

interface ClueListProps {
  /** The open stages, oldest first, as useFeaturedGame gives them. */
  stages: FeaturedStage[];
  guessCount: number;
  over: boolean;
}

/** How much of the list shows above the last guess once the game is over: the gap and the edge of the clue above. */
const PEEK = 26;

const newImages = ({ pictures }: FeaturedStage) =>
  `New image${pictures.length > 1 ? 's' : ''}: ${pictures.map(({ label }) => label).join(', ')}`;

const isEmpty = ({ clue, hint, pictures, captions, labPanels }: FeaturedStage) =>
  !clue && !hint && !pictures.length && !captions.length && !labPanels.length;

/** What a stage gives the player to read. */
function StageContent({ stage }: { stage: FeaturedStage }) {
  const { clue, hint, pictures, captions, labPanels } = stage;
  const onlyPictures = pictures.length > 0 && !clue && !hint && !captions.length && !labPanels.length;
  return (
    <div className="flex flex-col gap-2">
      {clue && <p>{clue}</p>}
      {hint && <p>{hint}</p>}
      {onlyPictures && <p>{newImages(stage)}</p>}
      {captions.map(({ label, text }) => (
        <p key={label}>
          <span className="font-semibold">{label}:</span> {text}
        </p>
      ))}
      {labPanels.length > 0 && <LabPanel panels={labPanels} />}
    </div>
  );
}

/** The newest stage in words, for screen readers. */
function announce(stage: FeaturedStage): string {
  if (isEmpty(stage)) return '';
  const parts = [
    stage.hint,
    stage.pictures.length > 0 && newImages(stage),
    ...stage.captions.map(({ label, text }) => `${label}: ${text}`),
    stage.labPanels.length > 0 && 'New lab results',
  ];
  return `Clue ${stage.order + 1}: ${parts.filter(Boolean).join('. ')}`;
}

/**
 * The clues of the case, newest first, each with the guess made after it (FEATURED_PLAN.md §6.3).
 * Every stage has one bubble. A stage with nothing in it gets one only once it holds a guess.
 */
export default function ClueList({ stages, guessCount, over }: ClueListProps) {
  const list = useRef<HTMLOListElement>(null);
  const newest = over ? guessCount - 1 : guessCount;
  const shown = stages.filter((stage) => stage.guess || !isEmpty(stage)).reverse();

  const lastGuessed = shown.findIndex(({ order }) => order === newest);

  // Shows the new clue, or the last guess once the rest of the case has opened above it
  useLayoutEffect(() => {
    if (!guessCount || !list.current) return;
    const bubble = list.current.children[lastGuessed] as HTMLElement | undefined;
    list.current.scrollTop = over && bubble ? bubble.offsetTop - PEEK : 0;
  }, [guessCount, lastGuessed, over]);

  return (
    <>
      <ol
        ref={list}
        aria-label="Clues and guesses, newest first"
        // The sides are wider than the bubbles, so one that nudges sideways isn't cut off
        className={
          'relative flex flex-col gap-2.5 flex-1 min-h-[108px] keyboard:min-h-[62px] -mx-2.5 px-2.5 pb-4 overflow-x-hidden overflow-y-auto max-sm:overscroll-contain ' +
          '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-none sm:min-h-0 sm:overflow-visible'
        }
      >
        {shown.map((stage) => (
          <Bubble
            key={stage.order}
            state={stage.guess?.result ?? (stage.order === newest && !over ? 'current' : 'open')}
            marker={stage.order + 1}
            label={`Clue ${stage.order + 1}`}
            guess={stage.guess?.name.trim()}
            animate={guessCount > 0}
            // Beside a tall lab card, the number and the icon stay at the top
            className={`flex-shrink-0 ${stage.labPanels.length ? 'items-start!' : ''}`}
          >
            <StageContent stage={stage} />
          </Bubble>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">
        {guessCount > 0 && !over && announce(stages[newest])}
      </p>
    </>
  );
}

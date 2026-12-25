'use client';

import { useLayoutEffect, useRef } from 'react';
import { FEATURED_GUESSES, type FeaturedStage } from '@/hooks/useFeaturedGame';
import Bubble, { type BubbleState } from '../ui/Bubble';
import LabPanel from './LabPanel';

interface ClueListProps {
  /** The open stages, oldest first, as useFeaturedGame gives them. */
  stages: FeaturedStage[];
  guessCount: number;
  /** How many of the guesses a saved game already had. Their bubbles stay still. */
  resumedGuesses: number;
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

/** The stage to look at: the one being guessed from, or the last guess once the game is over. */
const getNewest = ({ guessCount, over }: ClueListProps) => (over ? guessCount - 1 : guessCount);

/** Whether a guess of this visit coloured or opened the bubble. */
const isNewBubble = ({ guessCount, resumedGuesses }: ClueListProps, order: number) => guessCount > resumedGuesses && order >= resumedGuesses;

/** Under 1024px: newest first, and only the stages that have something to show. */
function OpenClues(props: ClueListProps) {
  const { stages, guessCount, over } = props;
  const list = useRef<HTMLOListElement>(null);
  const newest = getNewest(props);
  const shown = stages.filter((stage) => stage.guess || !isEmpty(stage)).reverse();

  const lastGuessed = shown.findIndex(({ order }) => order === newest);

  // Shows the new clue, or the last guess once the rest of the case has opened above it
  useLayoutEffect(() => {
    if (!guessCount || !list.current) return;
    const bubble = list.current.children[lastGuessed] as HTMLElement | undefined;
    list.current.scrollTop = over && bubble ? bubble.offsetTop - PEEK : 0;
  }, [guessCount, lastGuessed, over]);

  return (
    <ol
      ref={list}
      aria-label="Clues and guesses, newest first"
      // The sides are wider than the bubbles, so one that nudges sideways isn't cut off
      className={
        'relative flex flex-col gap-2.5 flex-1 min-h-[126px] keyboard:min-h-[62px] -mx-2.5 px-2.5 pb-4 overflow-x-hidden overflow-y-auto max-sm:overscroll-contain ' +
        '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-none sm:min-h-0 sm:overflow-visible lg:hidden'
      }
    >
      {shown.map((stage) => (
        <Bubble
          key={stage.order}
          state={stage.guess?.result ?? (stage.order === newest && !over ? 'current' : 'open')}
          marker={stage.order + 1}
          label={`Clue ${stage.order + 1}`}
          guess={stage.guess?.name.trim()}
          // The colour and the icon say how it went, and GuessBar's list marks the names already guessed
          hideGuessOnPhones={!isEmpty(stage)}
          animate={isNewBubble(props, stage.order)}
          // Beside a tall lab card, the number and the icon stay at the top
          className={`flex-shrink-0 ${stage.labPanels.length ? 'items-start!' : ''}`}
        >
          <StageContent stage={stage} />
        </Bubble>
      ))}
    </ol>
  );
}

/**
 * From 1024px: all six stages from the start, oldest first. They share the height of the column, and
 * the blank ones give up theirs first, so a new clue doesn't move the page.
 */
function AllClues(props: ClueListProps) {
  const { stages, guessCount, over } = props;
  const list = useRef<HTMLOListElement>(null);
  const newest = getNewest(props);

  // When the clues don't fit, shows the end of the newest one, or its start if it is taller than the list
  useLayoutEffect(() => {
    const bubble = list.current?.children[newest] as HTMLElement | undefined;
    if (!guessCount || !list.current || !bubble) return;
    const end = bubble.offsetTop + bubble.offsetHeight - list.current.clientHeight;
    list.current.scrollTop = Math.min(end, bubble.offsetTop);
  }, [guessCount, newest]);

  return (
    <ol
      ref={list}
      aria-label="Clues and guesses"
      // Wider than the bubbles: on the left so a nudge isn't cut off, on the right for the scrollbar
      className={
        'relative grid gap-2.5 low:gap-2 auto-rows-[minmax(min-content,1fr)] flex-1 min-h-0 -ml-2.5 pl-2.5 -mr-4 pr-2 ' +
        'overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable] max-lg:hidden'
      }
    >
      {Array.from({ length: FEATURED_GUESSES }, (_, order) => {
        const stage = stages[order] as FeaturedStage | undefined;
        let state: BubbleState = 'empty';
        if (stage?.guess) state = stage.guess.result;
        else if (stage && !over) state = 'current';
        else if (stage && !isEmpty(stage)) state = 'open';

        return (
          <Bubble
            key={order}
            state={state}
            marker={order + 1}
            label={`Clue ${order + 1}`}
            guess={stage?.guess?.name.trim()}
            animate={isNewBubble(props, order)}
            className={state === 'empty' ? 'min-h-10! py-0!' : `low:py-1! ${stage?.labPanels.length ? 'items-start! py-2.5!' : ''}`}
          >
            {stage && <StageContent stage={stage} />}
          </Bubble>
        );
      })}
    </ol>
  );
}

/**
 * The clues of the case, one bubble per stage, each with the guess made after it (FEATURED_PLAN.md
 * §6.3, §6.4). Phones and desktops order them differently, so each has its own list, and only one shows.
 */
export default function ClueList(props: ClueListProps) {
  const { stages, guessCount, resumedGuesses, over } = props;
  return (
    <>
      <OpenClues {...props} />
      <AllClues {...props} />
      <p className="sr-only" aria-live="polite">
        {guessCount > resumedGuesses && !over && announce(stages[getNewest(props)])}
      </p>
    </>
  );
}

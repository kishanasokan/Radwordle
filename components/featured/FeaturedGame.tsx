'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FEATURED_GUESSES, useFeaturedGame } from '@/hooks/useFeaturedGame';
import { useSound } from '@/hooks/useSound';
import { useWipeLink } from '@/hooks/useWipeLink';
import type { Condition } from '@/lib/supabase';
import type { FeaturedCase, FeaturedGuess, FeaturedSeries } from '@/types/featured';
import Button from '../ui/Button';
import SoundButton from '../ui/SoundButton';
import ClueList from './ClueList';
import FeaturedResultsModal from './FeaturedResultsModal';
import FeaturedShell from './FeaturedShell';
import FullScreenView from './FullScreenView';
import GuessBar from './GuessBar';
import PicturePath from './PicturePath';
import PictureViewer from './PictureViewer';
import StudyRow from './StudyRow';

const TOAST_MS = 2600;
/** The new clue's sound follows the guess's, and the results give the last bubble time to land. As on the daily. */
const HINT_SOUND_MS = 200;
const RESULTS_MS = 900;

const TOASTS: Record<FeaturedGuess['result'], { text: string; className: string }> = {
  correct: { text: 'Correct!', className: 'bg-success text-white' },
  partial: { text: 'Close! You’re on the right track', className: 'bg-warning text-ink' },
  incorrect: { text: 'Not quite - try again', className: 'bg-error text-white' },
};

/** Whether a stage has anything in it. An empty one opens without a sound. */
const hasContent = ({ series, hints, lab_panels }: FeaturedCase, stage: number) =>
  [...series, ...hints, ...lab_panels].some(({ stage_order }) => stage_order === stage) ||
  series.some(({ caption, caption_stage_order }) => caption && caption_stage_order === stage);

interface FeaturedGameProps {
  featuredCase: FeaturedCase;
  conditions: Condition[];
  /** A short line above the case, such as "New case on Sunday". */
  notice?: string;
  /** Where the images are, when not at the site's own address. */
  imageBase?: string;
  /** Development only: the day to play as. */
  today?: number;
  /** A case that isn't out yet. The game isn't saved or sent. */
  preview?: boolean;
}

/**
 * A Featured Case to play (FEATURED_PLAN.md §6.3, §6.4). Give it the case number as its `key`.
 *
 * On phones the page is as tall as the screen: the picture and the guess bar stay in place, and the
 * clues scroll between them. From 640px the page itself scrolls. From 1024px there are two columns, and
 * the whole case fits the window.
 */
export default function FeaturedGame({ featuredCase, conditions, notice, imageBase, today, preview }: FeaturedGameProps) {
  const { case_number, series, answer, citation, radiopaedia_url } = featuredCase;
  const { guesses, resumedGuesses, won, over, stage, stages, picture, slice, isOpen, isNew, isGuessed, submitGuess, showPicture, showSlice } =
    useFeaturedGame(featuredCase, conditions, { today, preview });
  const { play } = useSound();
  const { link: dailyLink } = useWipeLink('/', 'navy');
  const [fullScreen, setFullScreen] = useState(false);
  const [toast, setToast] = useState<FeaturedGuess['result'] | null>(null);
  // A case finished on an earlier visit opens on its results, as the daily does
  const [resultsOpened, setResultsOpened] = useState<boolean | null>(null);
  const showResults = resultsOpened ?? (over && guesses.length === resumedGuesses);
  /** Whether a guess of this visit opened the stage. What a saved game had open already stays still. */
  const isJustOpened = (order: number) => guesses.length > resumedGuesses && order > resumedGuesses;

  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hintSoundTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const resultsTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(toastTimer.current);
      clearTimeout(hintSoundTimer.current);
      clearTimeout(resultsTimer.current);
    },
    []
  );

  /** Also from the button, which is there during the wait. */
  const openResults = () => {
    clearTimeout(resultsTimer.current);
    setToast(null);
    setFullScreen(false); // it would lie over the results
    setResultsOpened(true);
    play('results');
  };

  const guess: typeof submitGuess = (text) => {
    const result = submitGuess(text);
    if (!result || result === 'unlisted' || result === 'repeat') return result;

    setToast(result);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
    clearTimeout(hintSoundTimer.current);
    if (result === 'correct' || guesses.length + 1 === FEATURED_GUESSES) {
      play(result === 'correct' ? 'correct' : 'lose');
      resultsTimer.current = setTimeout(openResults, RESULTS_MS);
    } else {
      play(result === 'partial' ? 'close' : 'wrong');
      if (hasContent(featuredCase, stage + 1)) hintSoundTimer.current = setTimeout(() => play('hint'), HINT_SOUND_MS);
    }
    return result;
  };

  const pick = (next: FeaturedSeries) => {
    play('tap');
    showPicture(next);
  };
  const setFullScreenWithTap = (open: boolean) => {
    play('tap');
    setFullScreen(open);
  };

  const viewer = picture && {
    series: picture,
    slice,
    onSliceChange: showSlice,
    imageBase,
  };
  const openPictures = series.filter((other) => isOpen(other.stage_order));

  return (
    <FeaturedShell caseNumber={case_number} dailyLink={dailyLink} onStats={over ? openResults : undefined}>
      {/* From 1024px: the picture with its row of studies on the left, and on the right a column of the
          same height with the title, the six stages and the guess bar. It fits a window of 640px high;
          a lower one scrolls. Under 1024px both `contents` columns fall away, and it is one column. */}
      <main className="actual-size flex-1 min-h-0 flex flex-col px-5 pt-2 keyboard:pt-[max(8px,env(safe-area-inset-top))] sm:px-7 sm:pt-5 lg:py-5 lg:low:py-3.5 lg:justify-center lg:items-center">
        <div
          className={
            'flex-1 min-h-0 flex flex-col w-full sm:max-w-[660px] sm:mx-auto ' +
            'lg:grid lg:flex-none lg:w-auto lg:max-w-none lg:h-[calc(var(--picture)+94px)] lg:gap-x-10 ' +
            'lg:grid-cols-[var(--picture)_minmax(0,520px)] lg:grid-rows-[minmax(0,1fr)] ' +
            '[--picture:min(49vw,650px,max(100vh,640px)-242px)] low:[--picture:min(49vw,650px,max(100vh,640px)-230px)]'
          }
        >
          <div className="contents lg:relative lg:flex lg:flex-col lg:gap-3.5">
            {notice && (
              <p className="flex-shrink-0 mb-1.5 text-center text-[13px] font-semibold leading-[1.2] text-muted keyboard:hidden lg:hidden">
                {notice}
              </p>
            )}
            {picture && viewer && (
              <>
                <div className="flex-shrink-0 sm:mb-2.5 keyboard:hidden lg:hidden">
                  <PicturePath series={series} current={picture} isOpen={isOpen} isJustOpened={isJustOpened} onPick={pick} />
                </div>
                {/* 5:4 across the page. On a low screen it gives up some height, so a clue still has room below it */}
                <div
                  className={
                    'w-full aspect-[5/4] max-sm:shrink-[999] max-sm:min-h-[110px] ' +
                    'sm:flex-shrink-0 sm:w-[max(320px,min(100%,125vh-500px))] sm:self-center lg:w-full lg:aspect-square'
                  }
                >
                  <PictureViewer {...viewer} ring={guesses.at(-1)?.result} onExpand={() => setFullScreenWithTap(true)} />
                </div>
                <div className="max-lg:hidden">
                  <StudyRow series={series} current={picture} isOpen={isOpen} isJustOpened={isJustOpened} isNew={isNew} onPick={pick} />
                </div>
              </>
            )}

            <div
              role="status"
              className="fixed inset-x-4 bottom-[104px] sm:bottom-auto sm:top-[190px] lg:absolute lg:top-10 z-[70] flex justify-center pointer-events-none"
            >
              {toast && (
                <span
                  key={guesses.length}
                  className={`px-[18px] py-2.5 rounded-xl shadow-float animate-pop font-baloo-2 font-bold text-[14px] sm:text-[18px] leading-[1.2] text-center ${TOASTS[toast].className}`}
                >
                  {TOASTS[toast].text}
                </span>
              )}
            </div>
          </div>

          <section className="contents lg:col-start-2 lg:flex lg:flex-col lg:gap-3.5 lg:min-h-0">
            <div className="relative flex-shrink-0 flex items-center justify-between gap-3 my-3 sm:my-4 lg:my-0 keyboard:my-1.5">
              <h2 className="flex-shrink-0 w-full sm:w-auto text-center sm:text-left font-baloo-2 font-extrabold text-[20px] sm:text-[30px] leading-6 sm:leading-[1.1] keyboard:hidden">What&apos;s the Diagnosis?</h2>
              {/* Wider screens have this button in the header. Here it is outside the flow, so the text stays centered */}
              <span className="sm:hidden absolute top-1/2 -right-2.5 -translate-y-1/2 keyboard:hidden">
                <SoundButton plain />
              </span>
              {notice && <p className="max-lg:hidden text-right text-[14px] font-semibold leading-[1.2] text-muted">{notice}</p>}
            </div>

            <ClueList stages={stages} guessCount={guesses.length} resumedGuesses={resumedGuesses} over={over} />

            {/* On desktop it stays as tall as the guess bar when the case ends, so the clues don't move */}
            <footer
              className={
                'relative z-20 flex-shrink-0 mt-auto pb-[max(12px,env(safe-area-inset-bottom))] bg-ground sm:sticky sm:bottom-0 sm:pb-5 ' +
                'before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-gradient-to-t before:from-ground before:to-transparent before:pointer-events-none ' +
                'lg:relative lg:mt-0 lg:pb-0 lg:min-h-[83px] lg:before:hidden'
              }
            >
              {over ? (
                <>
                  <div className="flex items-center justify-between gap-3.5">
                    <p className="text-[14px] lg:text-[15px] leading-[1.4] text-muted">
                      {won ? `Solved in ${guesses.length}.` : `The answer was ${answer.trim()}.`}
                    </p>
                    <Button size="lg" onClick={openResults} className="flex-shrink-0">
                      See results
                    </Button>
                  </div>
                  <p className="mt-1 lg:mt-0 text-center lg:text-left text-[10px] lg:text-[12px] leading-[1.4] text-[#c9b2f5]">
                    <a href={radiopaedia_url} target="_blank" rel="noopener" className="inline-block py-1.5 underline">
                      {citation}
                    </a>
                    <span className="max-lg:hidden"> · CC BY-NC-SA 3.0</span>
                  </p>
                </>
              ) : (
                <GuessBar conditions={conditions} guessNumber={guesses.length + 1} isGuessed={isGuessed} onGuess={guess} />
              )}
            </footer>
          </section>
        </div>
      </main>

      {fullScreen && viewer && (
        <FullScreenView
          onClose={() => setFullScreenWithTap(false)}
          footer={
            openPictures.length > 1 && (
              <div className="flex flex-wrap justify-center gap-2 p-3">
                {openPictures.map((other) => (
                  <Button
                    key={other.picture_no}
                    size="sm"
                    variant={other === picture ? 'purple' : 'quiet'}
                    aria-pressed={other === picture}
                    onClick={() => pick(other)}
                  >
                    {other.label}
                  </Button>
                ))}
              </div>
            )
          }
        >
          <PictureViewer {...viewer} expanded />
        </FullScreenView>
      )}

      {/* Outside the page, so it isn't affected by the page's layout or size */}
      {showResults &&
        createPortal(
          <FeaturedResultsModal
            featuredCase={featuredCase}
            guesses={guesses}
            won={won}
            stages={stages}
            animate={resultsOpened !== null}
            today={today}
            dailyLink={dailyLink}
            onClose={() => {
              play('tap');
              setResultsOpened(false);
            }}
          />,
          document.body
        )}
    </FeaturedShell>
  );
}

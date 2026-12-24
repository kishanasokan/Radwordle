'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Copy, ExternalLink, Share2 } from 'lucide-react';
import { readFinishedDays } from '@/lib/archive';
import { getChosenSystem, getDaySystems, getUnfinishedDays } from '@/lib/archiveSystems';
import { checkAnswer, getDayNumber, MAX_GUESSES } from '@/lib/gameLogic';
import { puzzleOf } from '@/lib/organSystems';
import { calculatePuzzlePercentile, getGlobalStats, getPuzzleGuessDistribution, type GlobalStats } from '@/lib/supabase';
import { useDisplayStatistics } from '@/hooks/useDisplayStatistics';
import type { FeaturedCardLinkProps } from '@/hooks/useFeaturedLink';
import { useSound } from '@/hooks/useSound';
import RandomPuzzleButton from './archive/RandomPuzzleButton';
import HowYouCompare, { winRate } from './HowYouCompare';
import Button from './ui/Button';
import GuessDistribution from './ui/GuessDistribution';
import ModalShell from './ui/ModalShell';
import StatRow from './ui/StatRow';
import TextLink from './ui/TextLink';

/**
 * ResultsModal: the results card of a finished daily or archive game (FEATURED_PLAN.md §11.9).
 *
 * It only reads. The game was saved and sent at the last guess, before this opens.
 */
interface ResultsModalProps {
  isWon: boolean;
  guessCount: number;
  guesses: string[];
  /** The results saved with the game. They stay right if the answer is renamed later. */
  guessResults?: GuessResult[];
  correctAnswer: string;
  citation?: string | null;
  learnLink?: string | null;
  /** Optional plain-language blurb about the condition (collapsible section). */
  description?: string | null;
  dayNumber: number;
  puzzleNumber: number;
  isArchive: boolean;
  /** Left out while no Featured Case is out, and then there is no link to it. */
  featuredLink?: FeaturedCardLinkProps;
  onClose: () => void;
  onCopied: () => void;
}

type GuessResult = ReturnType<typeof checkAnswer>;

const SQUARE = { correct: 'bg-success', partial: 'bg-warning', incorrect: 'bg-error' };
const SPOKEN = { correct: 'correct', partial: 'close', incorrect: 'incorrect' };

/** One square per guess, in the colour of its result. They flip in one after another. */
function ResultSquares({ results }: { results: GuessResult[] }) {
  return (
    <div role="img" aria-label={`Your guesses: ${results.map((r) => SPOKEN[r]).join(', ')}`} className="flex justify-center gap-[7px]">
      {Array.from({ length: MAX_GUESSES }, (_, i) => (
        <span
          key={i}
          className={`w-[26px] h-[26px] sm:w-[30px] sm:h-[30px] rounded-lg animate-flip ${results[i] ? SQUARE[results[i]] : 'bg-line'}`}
          style={{ animationDelay: `${80 + i * 70}ms` }}
        />
      ))}
    </div>
  );
}

/** "About this condition", closed until tapped. */
function ConditionAbout({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const { play } = useSound();
  return (
    <div className="-my-1.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          play('tap');
          setOpen(!open);
        }}
        className="flex items-center gap-1.5 min-h-11 mx-auto px-2.5 rounded-xl font-semibold text-[14px] text-muted hover:text-white cursor-pointer touch-manipulation"
      >
        About this condition
        <ChevronDown size={16} className={open ? 'rotate-180' : ''} />
      </button>
      {open && <p className="max-w-[440px] mx-auto pb-1.5 text-center text-[15px] leading-[1.55] text-white/85">{text}</p>}
    </div>
  );
}

/** Another past puzzle, from the organ system that the player chose in the archive, if any. */
function AnotherRandomPuzzle() {
  const [system] = useState(getChosenSystem);
  const [hasPuzzlesLeft] = useState(() => {
    const today = getDayNumber();
    return getUnfinishedDays(today, readFinishedDays(today), system, getDaySystems()).length > 0;
  });
  return (
    <RandomPuzzleButton size="lg" variant="quiet" hasPuzzlesLeft={hasPuzzlesLeft} className="col-span-2">
      {/* With a system there is no room for "random" on a phone */}
      {system ? `Another ${puzzleOf(system)}` : 'Another random puzzle'}
    </RandomPuzzleButton>
  );
}

export default function ResultsModal({
  isWon,
  guessCount,
  guesses,
  guessResults,
  correctAnswer,
  citation,
  learnLink,
  description,
  dayNumber,
  puzzleNumber,
  isArchive,
  featuredLink,
  onClose,
  onCopied,
}: ResultsModalProps) {
  const stats = useDisplayStatistics();
  const [globalStats, setGlobalStats] = useState<GlobalStats | null>(null);
  const [percentileBeat, setPercentileBeat] = useState<number | null>(null);

  // Fetch puzzle-specific guess distribution and calculate percentile for this puzzle
  useEffect(() => {
    // Only tells "Loading" from "Not enough data yet"
    getGlobalStats().then((global) => {
      setGlobalStats(global);
    });

    // Percentile: compare user's guess count on THIS puzzle vs this puzzle's distribution
    if (isWon) {
      getPuzzleGuessDistribution(puzzleNumber).then((result) => {
        if (result) {
          const percentile = calculatePuzzlePercentile(guessCount, result.distribution, result.totalAttempts);
          setPercentileBeat(percentile);
        }
      });
    }
  }, [puzzleNumber, guessCount, isWon]);

  // Games saved before results were kept have guesses without one
  const results = useMemo(
    () => (guessResults?.length === guesses.length ? guessResults : guesses.map((guess) => checkAnswer(guess, correctAnswer))),
    [guesses, guessResults, correctAnswer]
  );

  // Build the shareable emoji-grid text (used by both Share and Copy).
  const buildShareText = useCallback(() => {
    const emojiGrid = results
      .map((result) => {
        if (result === 'correct') return '🟩';
        if (result === 'partial') return '🟨';
        return '🟥'; // Red for incorrect guesses
      })
      .join('');
    const unusedBoxes = '⬛'.repeat(MAX_GUESSES - results.length);
    const fullGrid = emojiGrid + unusedBoxes;
    const displayDay = dayNumber + 1;
    const prefix = isArchive ? '🩻 Radiordle Archive Day' : '🩻 Radiordle Day';
    return `${prefix} ${displayDay} ${isWon ? guessCount : 'X'}/${MAX_GUESSES}\n${fullGrid}\nhttps://radiordle.org`;
  }, [results, dayNumber, isWon, guessCount, isArchive]);

  // Copy to clipboard with a resilient fallback for iOS Safari / older browsers.
  const copyResults = useCallback(() => {
    const shareText = buildShareText();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareText).then(
        () => { onCopied(); },
        () => { onCopied(); }
      );
    } else {
      try {
        const textArea = document.createElement('textarea');
        textArea.value = shareText;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        onCopied();
      } catch {
        // Silent fail
      }
    }
  }, [buildShareText, onCopied]);

  // Native share sheet where available (mobile), otherwise fall back to copy.
  const shareResults = useCallback(() => {
    const shareText = buildShareText();
    if (typeof navigator !== 'undefined' && navigator.share) {
      navigator.share({ title: 'Radiordle', text: shareText }).catch(() => {});
    } else {
      copyResults();
    }
  }, [buildShareText, copyResults]);

  const learnMore = learnLink?.startsWith('http') ? learnLink : null;

  return (
    <ModalShell
      onClose={onClose}
      maxWidthClass="max-w-[560px]"
      showClose
      ariaLabel="Game results"
      testId="results-modal"
    >
      <div className="flex flex-col gap-[22px] sm:gap-6 sm:low:gap-3 font-sans">
        <div className="flex flex-col gap-3.5 text-center">
          <h2 className="font-baloo-2 font-extrabold text-[27px] sm:text-[32px] leading-[1.05]">
            {isWon ? '🎉 Congratulations!' : '😔 Game Over'}
          </h2>
          <ResultSquares results={results} />
        </div>

        <div className="flex flex-col gap-1.5 text-center">
          <p className="text-[14px] text-muted">The correct answer was</p>
          <p className="font-baloo-2 font-extrabold text-[23px] sm:text-[28px] leading-[1.15] text-amber text-balance break-words">
            {correctAnswer}
          </p>
          {citation && <p className="text-[12px] leading-[1.4] italic text-dim break-words">{citation}</p>}
        </div>

        {description && <ConditionAbout text={description} />}

        <div>
          {isArchive && (
            <p className="mb-3 text-center text-[13px] italic text-muted">Archive puzzles are not included in your statistics.</p>
          )}
          <StatRow
            stats={[
              { label: 'Played', value: stats.gamesPlayed },
              { label: 'Win %', value: winRate(stats) },
              { label: 'Streak', value: stats.currentStreak },
              { label: 'Max Streak', value: stats.maxStreak },
            ]}
          />
        </div>

        <section>
          <h3 className="mb-3 text-center font-baloo-2 font-bold text-[16px] leading-none text-muted">Guess Distribution</h3>
          <GuessDistribution distribution={stats.guessDistribution} highlight={isWon ? guessCount : null} />
        </section>

        {isWon && (
          <HowYouCompare
            stats={stats}
            percentileBeat={percentileBeat}
            basis="on this puzzle"
            placeholder={globalStats === null ? 'Loading stats...' : 'Not enough data yet'}
          />
        )}

        {/* Phones: Share and Copy side by side, Learn More below them. Wider: Share on top. */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
          <Button size="lg" icon={<Share2 size={17} />} onClick={shareResults} className={learnMore ? 'sm:col-span-2' : ''}>
            Share
          </Button>
          <Button size="lg" variant="quiet" icon={<Copy size={16} />} onClick={copyResults}>
            Copy
          </Button>
          {learnMore && (
            <Button size="lg" variant="pale" href={learnMore} target="_blank" rel="noopener noreferrer" className="max-sm:col-span-2">
              Learn More
              <ExternalLink size={16} aria-hidden="true" />
            </Button>
          )}
          {isArchive && <AnotherRandomPuzzle />}
        </div>

        <div className="flex justify-center gap-8 pt-1.5 border-t-2 border-bar-line">
          {featuredLink && (
            <TextLink tone="purple" {...featuredLink}>
              Featured Case
            </TextLink>
          )}
          <TextLink tone="amber" href="/archive">
            Archive
          </TextLink>
        </div>
      </div>
    </ModalShell>
  );
}

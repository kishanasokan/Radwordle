'use client';

import { startTransition, useState, useCallback, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ZoomIn } from 'lucide-react';
import { Puzzle, Hint, Condition } from '@/lib/supabase';
import DailyStackViewer from './DailyStackViewer';
import GameClient from './GameClient';
import GuessBubbles from './GuessBubbles';
import PageBackground from './PageBackground';
import { PhoneScanRulers, PhoneScanSpace } from './PhoneScan';
import TopBar from './TopBar';
import SoundButton from './ui/SoundButton';
import StatsModal from './StatsModal';
import FeedbackModal from './FeedbackModal';
import ImageZoomModal from './ImageZoomModal';
import FeaturedPopup from './featured/FeaturedPopup';
import { useSyncChanges } from '@/hooks/useDisplayStatistics';
import { useFeaturedLink } from '@/hooks/useFeaturedLink';
import { useFeaturedPrompts } from '@/hooks/useFeaturedPrompts';
import { usePhoneKeyboard } from '@/hooks/usePhoneKeyboard';
import { useSound } from '@/hooks/useSound';
import { useSyncedGame } from '@/hooks/useSyncedGame';
import type { DailyStack } from '@/lib/dailyStack';
import { GameState, Statistics } from '@/lib/localStorage';
import { getDisplayStatistics } from '@/lib/sync/display';
import type { CaseIntro, NewestCase } from '@/types/featured';

interface GamePageProps {
  puzzle: Puzzle;
  hints: Hint[];
  conditions: Condition[];
  dayNumber: number;
  isArchive: boolean;
  /** The Featured Case to link to. Without one, nothing on the page mentions it. */
  newestCase?: NewestCase | null;
  /** This week's case, for the popups that tell daily players about it. */
  caseIntro?: CaseIntro | null;
  /** The scan to scroll through. Without one the page shows the puzzle's image. */
  stack?: DailyStack | null;
  /** Where the images of a scan are, when not at the site's own address. */
  imageBase?: string;
}

export default function GamePage({ puzzle, hints, conditions, dayNumber, isArchive, newestCase, caseIntro, stack, imageBase }: GamePageProps) {
  const featured = useFeaturedLink(newestCase);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showZoom, setShowZoom] = useState(false);
  const [zoomKey, setZoomKey] = useState(0);
  const zoomClosedAt = useRef(0);
  const { play } = useSound();
  const [resultsClosed, setResultsClosed] = useState(false);
  const handleResultsClose = useCallback(() => setResultsClosed(true), []);
  const closeStats = () => {
    play('tap');
    setShowStats(false);
  };
  const closeFeedback = () => {
    play('tap');
    setShowFeedback(false);
  };
  const openZoom = () => {
    if (!puzzle.image_url) return;
    play('tap');
    setZoomKey((k) => k + 1);
    setShowZoom(true);
  };
  const handleZoomClose = useCallback(() => {
    play('tap');
    zoomClosedAt.current = Date.now();
    setShowZoom(false);
  }, [play]);
  const [stats, setStats] = useState<Statistics>({
    gamesPlayed: 0,
    gamesWon: 0,
    currentStreak: 0,
    maxStreak: 0,
    guessDistribution: {},
  });

  // Load stats on mount and when game state changes, here or on another device
  const syncChanges = useSyncChanges();
  useEffect(() => {
    // Wrap in Promise to avoid synchronous setState in effect. The transition lets the result of the
    // last guess show first.
    Promise.resolve().then(() => {
      startTransition(() => setStats(getDisplayStatistics()));
    });
  }, [gameState?.isComplete, syncChanges]);

  // How many guesses a restored game already had, so only new ones animate and are read out
  const [restoredGuesses, setRestoredGuesses] = useState<number | null>(null);
  const { reloads, onChange: onSyncedChange } = useSyncedGame(dayNumber, isArchive);
  /** Which start of the game that was: it starts over when it arrives from another device. */
  const loadedGame = useRef<number | null>(null);

  // The annotated image is only downloaded once the player is about to guess
  const [guessBoxFocused, setGuessBoxFocused] = useState(false);

  const handleGameStateChange = useCallback((state: GameState) => {
    setGameState(state);
    if (loadedGame.current !== reloads) {
      setRestoredGuesses(state.guesses.length);
      loadedGame.current = reloads;
    }
    onSyncedChange(state);
  }, [reloads, onSyncedChange]);

  const guessCount = gameState?.guesses.length ?? 0;
  const hasNewGuess = restoredGuesses !== null && guessCount > restoredGuesses;

  const pageRef = useRef<HTMLDivElement>(null);
  usePhoneKeyboard(pageRef, gameState?.isComplete ?? false);

  // When a popup about the Featured Case may come. Never while the player is guessing
  const isUncovered = !showStats && !showFeedback && !showZoom && !featured.isLeaving;
  const isUntouched = gameState !== null && !gameState.isComplete && !hasNewGuess && !guessBoxFocused;
  const moment = resultsClosed ? 'results' : isUntouched ? 'arrival' : null;
  const prompts = useFeaturedPrompts(caseIntro, !isArchive && isUncovered ? moment : null);
  // The daily can arrive finished from another device while the popup is open. Its results come first then
  const isBehindResults = !!gameState?.isComplete && !resultsClosed;

  // Determine image border color based on first guess result
  // The first guess is made with only the image, so it reflects how helpful the image was
  const firstGuessResult = gameState?.guessResults[0];
  let imageBorderColor = 'border-line';
  if (firstGuessResult === 'correct') {
    imageBorderColor = 'border-ring-success';
  } else if (firstGuessResult === 'partial') {
    imageBorderColor = 'border-ring-warning';
  } else if (firstGuessResult === 'incorrect') {
    imageBorderColor = 'border-ring-error';
  }

  // Annotated image: show after first guess if a valid URL is provided
  const annotatedImageUrl = puzzle.annotated_image_url?.startsWith('http')
    ? puzzle.annotated_image_url
    : null;
  const showAnnotated = !!annotatedImageUrl && guessCount >= 1;

  // Active image URL for zoom modal — show whichever version is currently displayed
  const activeImageUrl = showAnnotated && annotatedImageUrl
    ? annotatedImageUrl
    : puzzle.image_url;

  // The hint this player just unlocked, for screen readers
  const newHint = hasNewGuess && !gameState?.isComplete ? hints[guessCount - 1] : undefined;

  return (
    <div className="relative min-h-[var(--full-vh)] sm:overflow-x-clip">
      <PageBackground label={`Day ${dayNumber + 1}`} />

      {/* On phones this is exactly as tall as the screen, or as what the keyboard leaves of it
          (usePhoneKeyboard). The picture, title and guess bar stay put, and only the bubbles scroll.
          If even the smallest picture doesn't fit, such as on a split screen, all of it scrolls. */}
      <div
        ref={pageRef}
        className={
          'group/page relative z-10 flex flex-col sm:min-h-[var(--full-vh)] ' +
          'max-sm:top-[var(--visible-top,0px)] max-sm:h-[var(--visible-height,var(--full-vh))] ' +
          'max-sm:overflow-x-hidden max-sm:overflow-y-auto data-typing:touch-pinch-zoom data-typing:[&>header]:hidden'
        }
      >
        {/* Top navigation bar */}
        <TopBar
          onStats={() => setShowStats(true)}
          onFeedback={() => setShowFeedback(true)}
          action={featured.action}
        />

        {/* From 1024px: the picture on the left, and on the right a column of the same height with
            the title, the five guesses and the guess bar. It fits a 1280 × 720 window; a lower one
            scrolls instead of squeezing the picture. Narrower: the same parts in one column.
            Sizes here are final on-screen sizes, so plain vh and vw are right. */}
        <main
          className={
            'actual-size flex-1 min-h-0 flex flex-col items-center px-5 pt-[18px] ' +
            'group-data-typing/page:pt-[max(10px,env(safe-area-inset-top))] group-data-typing/page:pb-2 ' +
            'sm:px-7 sm:pt-6 sm:justify-center ' +
            (isArchive ? 'pb-[max(24px,env(safe-area-inset-bottom))] sm:max-lg:pb-0 lg:pb-6' : '')
          }
          onFocus={(e) => { if (e.target instanceof HTMLInputElement) setGuessBoxFocused(true); }}
        >
          <div
            className={
              'relative flex flex-col gap-[18px] w-full max-sm:flex-1 max-sm:min-h-0 group-data-typing/page:gap-2.5 ' +
              'sm:gap-4 max-w-[660px] ' +
              'lg:grid lg:w-auto lg:max-w-none lg:h-[var(--picture)] lg:gap-x-11 ' +
              'lg:grid-cols-[var(--picture)_minmax(0,520px)] lg:grid-rows-[auto_minmax(0,1fr)_auto] ' +
              '[--picture:min(49vw,640px,max(100vh,640px)-136px)]'
            }
          >
            <PhoneScanRulers />

            {/* The picture. On phones it is 4:3, and gives up height first when the screen is low, so
                there is always room to read a hint. */}
            <div
              className={
                'max-sm:w-full max-sm:aspect-[4/3] max-sm:shrink-[999] max-sm:min-h-[110px] group-data-typing/page:min-h-[88px] ' +
                'sm:shrink-0 sm:w-[max(320px,min(100%,100vh-400px))] sm:self-center lg:w-auto lg:self-auto lg:row-span-3'
              }
            >
              {stack ? (
                <div className="w-full max-sm:h-full sm:aspect-square">
                  <DailyStackViewer
                    stack={stack}
                    ring={firstGuessResult}
                    showMarks={guessCount >= 1}
                    isFullScreen={showZoom}
                    onFullScreenChange={(isOpen) => (isOpen ? openZoom() : handleZoomClose())}
                    imageBase={imageBase}
                  />
                </div>
              ) : (
                <div
                  className={`relative w-full max-sm:h-full sm:aspect-square bg-black rounded-[18px] overflow-hidden border-3 ${imageBorderColor} cursor-pointer`}
                  onClick={() => { if (Date.now() - zoomClosedAt.current > 300) openZoom(); }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openZoom(); } }}
                  aria-label="Click to zoom image"
                >
                  {puzzle.image_url ? (
                    <Image
                      src={puzzle.image_url}
                      alt={`Puzzle ${puzzle.puzzle_number}`}
                      fill
                      className="object-contain"
                      priority
                      sizes="(max-width: 639px) 100vw, 660px"
                    />
                  ) : (
                    <div className="flex items-center justify-center h-full text-white">
                      <p>No image available</p>
                    </div>
                  )}
                  {/* Annotated image overlay — requested when the guess box is first
                      focused (or the game already has a guess), fades in after first guess */}
                  {annotatedImageUrl && (guessBoxFocused || showAnnotated) && (
                    <div className={`absolute inset-0 bg-black transition-opacity duration-300 ${showAnnotated ? 'opacity-100' : 'opacity-0'}`}>
                      <Image
                        src={annotatedImageUrl}
                        alt={`Puzzle ${puzzle.puzzle_number} annotated`}
                        fill
                        loading="eager"
                        className="object-contain"
                        sizes="(max-width: 639px) 100vw, 660px"
                      />
                    </div>
                  )}
                  {/* Zoom indicator icon */}
                  {puzzle.image_url && (
                    <div className="absolute bottom-[11px] right-[11px] flex items-center justify-center w-[34px] h-[34px] rounded-[10px] bg-[rgba(10,14,28,0.8)] text-white pointer-events-none">
                      <ZoomIn size={19} />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Question. On phones it is centered and the sound button sits at the end of its line, outside the
                flow so it can't push the text aside. Wider screens have the button in the header. */}
            <div className="relative shrink-0 flex items-center justify-between w-full gap-3 group-data-typing/page:hidden">
              <h2 className="w-full sm:w-auto text-center sm:text-left text-[22px] sm:text-[30px] leading-7 sm:leading-[1.1] text-white font-extrabold font-baloo-2">
                What&apos;s the Diagnosis?
              </h2>
              <span className="sm:hidden absolute top-1/2 -right-2.5 -translate-y-1/2">
                <SoundButton plain />
              </span>
            </div>

            {/* On phones this is the room between the title and the guess bar, never less than two or three
                lines of a hint. It reaches the edges of the screen, so a nudge isn't cut off. */}
            <div className="sm:contents relative flex flex-col flex-[1_1_96px] min-h-12 -mx-5">
              <GuessBubbles
                game={gameState}
                hints={hints}
                answer={puzzle.answer}
                restoredGuesses={restoredGuesses ?? 0}
              />
              <PhoneScanSpace label={`Day ${dayNumber + 1}`} />
            </div>
            <p className="sr-only" aria-live="polite">
              {newHint && `Hint ${guessCount}: ${newHint.hint_text || newHint.image_caption}`}
            </p>

            {/* Input and Submit */}
            <GameClient
              key={reloads}
              conditions={conditions}
              dayNumber={dayNumber}
              puzzleNumber={puzzle.puzzle_number}
              correctAnswer={puzzle.answer}
              citation={puzzle.citation}
              learnLink={puzzle.learn_link}
              description={puzzle.condition_description}
              isArchive={isArchive}
              featuredLink={featured.cardLink}
              onResultsClose={handleResultsClose}
              onGameStateChange={handleGameStateChange}
            />
          </div>
        </main>

        {/* Google shows Radiordle's name and logo when players sign in only if the home page has this link.
            It is as high as the space that other games have there. */}
        {!isArchive && (
          <footer className="actual-size shrink-0 flex justify-center pb-[max(0px,env(safe-area-inset-bottom)-14px)] sm:pb-0 group-data-typing/page:hidden">
            <Link href="/privacy" prefetch={false} className="px-3 text-[13px] leading-6 max-sm:pt-1.5 max-sm:leading-[18px] text-muted underline-offset-2 hover:underline">
              Privacy Policy
            </Link>
          </footer>
        )}
      </div>

      {/* Stats Modal - Rendered outside z-10 content container to ensure it overlays everything */}
      <StatsModal
        isOpen={showStats}
        onClose={closeStats}
        stats={stats}
        hasFeatured={!!newestCase}
      />

      {/* Feedback Modal */}
      <FeedbackModal
        isOpen={showFeedback}
        onClose={closeFeedback}
        pageContext={isArchive ? `archive/day-${dayNumber}` : `day-${dayNumber}`}
      />

      {/* Image Zoom Modal — key forces fresh remount on each open */}
      {showZoom && !stack && activeImageUrl && (
        <ImageZoomModal
          key={zoomKey}
          onClose={handleZoomClose}
          imageUrl={activeImageUrl}
          altText={`Puzzle ${puzzle.puzzle_number}${showAnnotated ? ' annotated' : ''}`}
        />
      )}

      {prompts.prompt && !isBehindResults && caseIntro && featured.link && (
        <FeaturedPopup
          variant={prompts.prompt}
          intro={caseIntro}
          link={featured.link}
          weeklyStreak={prompts.weeklyStreak}
          remindersOff={prompts.remindersOff}
          onToggleReminders={prompts.toggleReminders}
          onClose={prompts.close}
        />
      )}

    </div>
  );
}

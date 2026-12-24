'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import Image from 'next/image';
import { ZoomIn } from 'lucide-react';
import { Puzzle, Hint, Condition } from '@/lib/supabase';
import GameClient from './GameClient';
import GuessBubbles from './GuessBubbles';
import PageBackground from './PageBackground';
import TopBar from './TopBar';
import SoundButton from './ui/SoundButton';
import StatsModal from './StatsModal';
import FeedbackModal from './FeedbackModal';
import ImageZoomModal from './ImageZoomModal';
import { useSound } from '@/hooks/useSound';
import { GameState, getStatistics, Statistics } from '@/lib/localStorage';

interface GamePageProps {
  puzzle: Puzzle;
  hints: Hint[];
  conditions: Condition[];
  dayNumber: number;
  isArchive: boolean;
}

export default function GamePage({ puzzle, hints, conditions, dayNumber, isArchive }: GamePageProps) {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showZoom, setShowZoom] = useState(false);
  const [zoomKey, setZoomKey] = useState(0);
  const zoomClosedAt = useRef(0);
  const { play } = useSound();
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

  // Load stats on mount and when game state changes
  useEffect(() => {
    // Wrap in Promise to avoid synchronous setState in effect
    Promise.resolve().then(() => {
      setStats(getStatistics());
    });
  }, [gameState?.isComplete]);

  // How many guesses a restored game already had, so only new ones animate and are read out
  const [restoredGuesses, setRestoredGuesses] = useState<number | null>(null);
  const gameLoaded = useRef(false);
  // The mobile hints scroll region — auto-scrolled to the newest hint on reveal.
  const hintsScrollRef = useRef<HTMLDivElement>(null);

  // The annotated image is only downloaded once the player is about to guess
  const [guessBoxFocused, setGuessBoxFocused] = useState(false);

  const handleGameStateChange = useCallback((state: GameState) => {
    setGameState(state);
    if (!gameLoaded.current) {
      setRestoredGuesses(state.guesses.length);
      gameLoaded.current = true;
    }
  }, []);

  const guessCount = gameState?.guesses.length ?? 0;
  const hasNewGuess = restoredGuesses !== null && guessCount > restoredGuesses;

  // When a new hint is revealed during play, scroll the mobile hints region to
  // the newest one so a hint that lands below the fold isn't missed. It doesn't
  // run on initial load of a restored mid-game.
  useEffect(() => {
    if (!hasNewGuess) return;
    const el = hintsScrollRef.current;
    // scrollTo is unimplemented in jsdom — call defensively to keep tests green.
    el?.scrollTo?.({ top: el.scrollHeight, behavior: 'smooth' });
  }, [guessCount, hasNewGuess]);

  // Determine which hints to show based on game state
  // Show all hints when game is complete, otherwise only show revealed hints
  const visibleHints = gameState
    ? (gameState.isComplete ? hints : hints.slice(0, gameState.revealedHints))
    : [];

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
    <div
      className="relative overflow-hidden h-[100dvh] sm:overflow-x-clip sm:overflow-y-visible sm:h-auto"
      style={{ minHeight: 'var(--full-vh)' }}
    >
      <PageBackground label={`Day ${dayNumber + 1}`} />

      {/* Content. On phones this is a locked viewport-height flex column (image
          pinned top, input in-flow at bottom, hints scroll between) so the
          keyboard can't push the image out of frame. */}
      <div className="relative z-10 flex flex-col h-full sm:h-auto" style={{ minHeight: 'var(--full-vh)' }}>
        {/* Top navigation bar */}
        <TopBar
          onStats={() => setShowStats(true)}
          onFeedback={() => setShowFeedback(true)}
        />

        {/* From 1024px: the picture on the left, and on the right a column of the same height with
            the title, the five guesses and the guess bar. It fits a 1280 × 720 window; a lower one
            scrolls instead of squeezing the picture. From 640px: the same parts in one column.
            Sizes here are final on-screen sizes, so plain vh and vw are right. */}
        <main
          className="actual-size flex-1 min-h-0 flex flex-col items-center px-4 pt-2 sm:px-7 sm:py-6 sm:justify-center max-lg:sm:pb-0"
          onFocus={(e) => { if (e.target instanceof HTMLInputElement) setGuessBoxFocused(true); }}
        >
          <div
            className={
              'contents sm:relative sm:flex sm:flex-col sm:gap-4 sm:w-full max-w-[660px] ' +
              'lg:grid lg:w-auto lg:max-w-none lg:h-[var(--picture)] lg:gap-x-11 ' +
              'lg:grid-cols-[var(--picture)_minmax(0,520px)] lg:grid-rows-[auto_minmax(0,1fr)_auto] ' +
              '[--picture:min(49vw,640px,max(100vh,640px)-136px)]'
            }
          >
            {/* The picture. On phones it is pinned at the top of the column (shrink-0 keeps it
                full-size; it never scrolls away). */}
            <div className="w-full mb-3 pb-2 shrink-0 sm:m-0 sm:p-0 sm:w-[max(320px,min(100%,100vh-400px))] sm:self-center lg:w-auto lg:self-auto lg:row-span-3">
              <div
                className={`relative w-full aspect-[16/9] sm:aspect-square bg-black rounded-lg sm:rounded-[18px] overflow-hidden border-2 sm:border-3 ${imageBorderColor} cursor-pointer`}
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
            </div>

            {/* Question. On phones the sound button shares its line; wider screens have it in the header.
                Its negative margins keep the line as tall as the text. */}
            <div className="shrink-0 flex items-center justify-between w-full gap-3 mb-2 sm:m-0">
              <h2 className="text-xl sm:text-[30px] sm:leading-[1.1] text-white font-bold sm:font-extrabold font-baloo-2">
                What&apos;s the Diagnosis?
              </h2>
              <span className="sm:hidden -my-2 -mr-2.5">
                <SoundButton plain />
              </span>
            </div>

            <GuessBubbles
              className="max-sm:hidden"
              game={gameState}
              hints={hints}
              answer={puzzle.answer}
              restoredGuesses={restoredGuesses ?? 0}
            />
            <p className="sr-only" aria-live="polite">
              {newHint && `Hint ${guessCount}: ${newHint.hint_text || newHint.image_caption}`}
            </p>

            {/* Hints Display on phones, until D06 — only show revealed hints. This is the
                flex-1 scroll region: it takes the slack between the pinned image
                and the bottom input, and scrolls internally once the revealed
                hints outgrow that space (keeping image + input fixed in frame). */}
            {visibleHints.length > 0 && (
              <div ref={hintsScrollRef} className="sm:hidden w-full space-y-2.5 mb-4 flex-1 min-h-0 overflow-y-auto">
                {visibleHints.map((hint, index) => {
                  // Hints are revealed after a guess. The guess that revealed this hint is at index.
                  // To color the hint based on the NEXT guess after it was revealed, we look at index + 1.
                  // If there's no next guess yet, the hint stays blue.
                  const nextGuessResult = gameState?.guessResults[index + 1];

                  // Determine the color and text color based on the next guess result
                  let hintStyle = '';
                  let textColor = 'text-white';

                  if (nextGuessResult === 'correct') {
                    // Green for correct guess
                    hintStyle = 'bg-success';
                    textColor = 'text-white';
                  } else if (nextGuessResult === 'partial') {
                    // Yellow for partial match
                    hintStyle = 'bg-warning';
                    textColor = 'text-black';
                  } else if (nextGuessResult === 'incorrect') {
                    // Red for incorrect guess
                    hintStyle = 'bg-error';
                    textColor = 'text-white';
                  } else {
                    // Default blue if no next guess yet
                    hintStyle = 'bg-hint-default/70';
                    textColor = 'text-white';
                  }

                  // Only animate hints that were revealed after the initial load
                  const isNewHint = hasNewGuess && index >= (restoredGuesses ?? 0);

                  return (
                    <div
                      key={hint.id}
                      className={`relative ${hintStyle} ${textColor} rounded-xl px-5 py-3.5 transition-colors duration-300 border border-white/10 shadow-md${isNewHint ? ' animate-hint-reveal' : ''}`}
                    >
                      <div className="flex items-start gap-3">
                        <span className="flex-shrink-0 w-7 h-7 rounded-full bg-white/20 flex items-center justify-center text-sm font-bold font-baloo-2">
                          {index + 1}
                        </span>
                        <p className="text-base leading-snug pt-0.5">
                          {hint.hint_text || hint.image_caption || `Hint ${index + 1}`}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Input and Submit */}
            <GameClient
              conditions={conditions}
              dayNumber={dayNumber}
              puzzleNumber={puzzle.puzzle_number}
              correctAnswer={puzzle.answer}
              citation={puzzle.citation}
              learnLink={puzzle.learn_link}
              description={puzzle.condition_description}
              isArchive={isArchive}
              onGameStateChange={handleGameStateChange}
            />
          </div>
        </main>
      </div>

      {/* Stats Modal - Rendered outside z-10 content container to ensure it overlays everything */}
      <StatsModal
        isOpen={showStats}
        onClose={closeStats}
        stats={stats}
      />

      {/* Feedback Modal */}
      <FeedbackModal
        isOpen={showFeedback}
        onClose={closeFeedback}
        pageContext={isArchive ? `archive/day-${dayNumber}` : `day-${dayNumber}`}
      />

      {/* Image Zoom Modal — key forces fresh remount on each open */}
      {showZoom && activeImageUrl && (
        <ImageZoomModal
          key={zoomKey}
          onClose={handleZoomClose}
          imageUrl={activeImageUrl}
          altText={`Puzzle ${puzzle.puzzle_number}${showAnnotated ? ' annotated' : ''}`}
        />
      )}
    </div>
  );
}

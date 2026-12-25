'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Condition } from '@/lib/supabase';
import { getCookieConsent } from './CookieConsent';
import DiagnosisAutocomplete from './DiagnosisAutocomplete';
import ResultsModal from './ResultsModal';
import Button from './ui/Button';
import Toast from './ui/Toast';
import { checkAnswer } from '@/lib/gameLogic';
import { MAX_GUESSES } from '@/lib/gameLogic';
import {
  getGameState,
  saveGameState,
  updateStatistics,
  updateArchiveStatistics,
  updateGuessTimeStatistics,
  type GameState,
} from '@/lib/localStorage';
import { getOrCreatePlayerHash } from '@/lib/playerIdentity';
import { submitGameResult } from '@/lib/supabase';
import type { FeaturedCardLinkProps } from '@/hooks/useFeaturedLink';
import { useSound } from '@/hooks/useSound';

/** The new hint's sound follows the guess's, and the results card gives the last bubble time to land. */
const HINT_SOUND_MS = 200;
const RESULTS_MS = 900;

// Toast feedback types
type ToastType = 'correct' | 'partial' | 'incorrect' | 'copied' | null;

interface GameClientProps {
  conditions: Condition[];
  dayNumber: number;
  puzzleNumber: number;
  correctAnswer: string;
  citation?: string | null;
  learnLink?: string | null;
  /** Optional "About this condition" blurb for the results modal. */
  description?: string | null;
  isArchive: boolean;
  /** Where the results card's Featured Case link leads. Left out while no case is out. */
  featuredLink?: FeaturedCardLinkProps;
  /** The player closed the results card. */
  onResultsClose?: () => void;
  onGameStateChange: (state: GameState) => void;
  onTypingStateChange?: (isTyping: boolean) => void;
}

// Toast messages for different result types
const TOAST_MESSAGES: Record<Exclude<ToastType, null>, string> = {
  correct: 'Correct!',
  partial: "Close! You're on the right track",
  incorrect: 'Not quite - try again',
  copied: 'Results copied to clipboard!',
};

export default function GameClient({
  conditions,
  dayNumber,
  puzzleNumber,
  correctAnswer,
  citation,
  learnLink,
  description,
  isArchive,
  featuredLink,
  onResultsClose,
  onGameStateChange,
  onTypingStateChange,
}: GameClientProps) {
  // Lazy initialize game state from localStorage
  const [gameState, setGameState] = useState<GameState | null>(() => {
    const savedState = getGameState(dayNumber);
    if (savedState) {
      return savedState;
    }
    // Initialize new game state
    return {
      dayNumber,
      guesses: [],
      guessResults: [],
      revealedHints: 0,
      isComplete: false,
      isWon: false,
      hasPartialMatch: false,
    };
  });
  const [showModal, setShowModal] = useState(() => gameState?.isComplete || false);
  const [toast, setToast] = useState<ToastType>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hintSoundTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const resultsTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { play } = useSound();
  // Always start false to avoid SSR/client hydration mismatch, then check localStorage after mount
  const [consentGiven, setConsentGiven] = useState(false);
  const consentFallbackFired = useRef(false);

  // Check consent after hydration, then poll for changes
  useEffect(() => {
    // Immediate check after mount (avoids hydration mismatch since useState always starts false)
    if (getCookieConsent() === 'accepted') {
      setConsentGiven(true);
      return;
    }
    // Poll for consent changes (banner dismissal)
    const interval = setInterval(() => {
      if (getCookieConsent() === 'accepted') {
        setConsentGiven(true);
      }
    }, 500);
    return () => clearInterval(interval);
  }, [consentGiven]);

  // Separate one-shot fallback that survives effect re-runs (strict mode, hydration)
  useEffect(() => {
    if (consentGiven || consentFallbackFired.current) return;
    const fallbackTimeout = setTimeout(() => {
      consentFallbackFired.current = true;
      setConsentGiven(true);
    }, 5000);
    return () => clearTimeout(fallbackTimeout);
  }, [consentGiven]);
  const guessStartTime = useRef<number>(0);
  const gameStartTime = useRef<number>(0);
  const playerHashRef = useRef<string | null>(null);

  // Initialize timing refs and player hash on mount
  useEffect(() => {
    const now = Date.now();
    guessStartTime.current = now;
    gameStartTime.current = now;

    getOrCreatePlayerHash().then((hash) => {
      playerHashRef.current = hash;
    });
  }, []);

  // Notify parent of initial game state
  useEffect(() => {
    Promise.resolve().then(() => {
      if (gameState) {
        onGameStateChange(gameState);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only on mount, intentionally excluding gameState/onGameStateChange

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) {
        clearTimeout(toastTimeoutRef.current);
      }
      clearTimeout(hintSoundTimer.current);
      clearTimeout(resultsTimer.current);
    };
  }, []);

  // Show toast notification
  const showToast = useCallback((type: ToastType) => {
    // Clear any existing timeout
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }

    setToast(type);

    // Auto-dismiss. When the game ends, the results card takes over sooner
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 2000);
  }, []);

  /** Opens the results card, unless the player already did: the button is there during the wait. */
  const openResults = useCallback(() => {
    clearTimeout(resultsTimer.current);
    setToast(null);
    setShowModal(true);
    play('results');
  }, [play]);

  const handleSubmit = useCallback(
    (diagnosis: string) => {
      if (!gameState || gameState.isComplete) return;

      // Track guess time (time since last guess or game start)
      const guessTimeSeconds = (Date.now() - guessStartTime.current) / 1000;
      updateGuessTimeStatistics(guessTimeSeconds);
      // Reset timer for next guess
      guessStartTime.current = Date.now();

      const result = checkAnswer(diagnosis, correctAnswer);
      const newGuesses = [...gameState.guesses, diagnosis];
      const newGuessResults = [...gameState.guessResults, result];

      // Show toast feedback for the guess result
      showToast(result);

      let newState: GameState;

      if (result === 'correct') {
        // Win condition
        newState = {
          ...gameState,
          guesses: newGuesses,
          guessResults: newGuessResults,
          isComplete: true,
          isWon: true,
        };
        if (isArchive) {
          updateArchiveStatistics(true, newGuesses.length);
        } else {
          updateStatistics(true, newGuesses.length, dayNumber);
        }
        // Submit to global analytics
        const totalSolveTime = (Date.now() - gameStartTime.current) / 1000;
        submitGameResult({
          puzzle_number: puzzleNumber,
          won: true,
          guess_count: newGuesses.length,
          hints_used: gameState.revealedHints,
          guesses: newGuesses,
          player_hash: playerHashRef.current,
          solve_time_seconds: totalSolveTime,
        }).then((submitResult) => {
          // Save the first solver status to localStorage (data still tracked, UI hidden)
          const updatedState: GameState = {
            ...newState,
            isFirstSolver: submitResult.isFirstSolver,
          };
          saveGameState(updatedState);
          setGameState(updatedState);
        });
      } else if (newGuesses.length >= MAX_GUESSES) {
        // Loss condition
        newState = {
          ...gameState,
          guesses: newGuesses,
          guessResults: newGuessResults,
          isComplete: true,
          isWon: false,
        };
        if (isArchive) {
          updateArchiveStatistics(false, newGuesses.length);
        } else {
          updateStatistics(false, newGuesses.length, dayNumber);
        }
        // Submit to global analytics
        submitGameResult({
          puzzle_number: puzzleNumber,
          won: false,
          guess_count: newGuesses.length,
          hints_used: gameState.revealedHints,
          guesses: newGuesses,
          player_hash: playerHashRef.current,
        });
      } else {
        // Incorrect or partial - reveal next hint
        const isPartial = result === 'partial';
        newState = {
          ...gameState,
          guesses: newGuesses,
          guessResults: newGuessResults,
          revealedHints: gameState.revealedHints + 1,
          hasPartialMatch: gameState.hasPartialMatch || isPartial,
        };
      }

      setGameState(newState);
      saveGameState(newState);
      onGameStateChange(newState);

      // Everything is saved and sent by now. What follows is only for show.
      if (newState.isComplete) {
        play(newState.isWon ? 'correct' : 'lose');
        resultsTimer.current = setTimeout(openResults, RESULTS_MS);
      } else {
        play(result === 'partial' ? 'close' : 'wrong');
        clearTimeout(hintSoundTimer.current);
        hintSoundTimer.current = setTimeout(() => play('hint'), HINT_SOUND_MS);
      }
    },
    [gameState, correctAnswer, onGameStateChange, isArchive, dayNumber, puzzleNumber, showToast, openResults, play]
  );

  const handleDropdownStateChange = useCallback((isOpen: boolean) => {
    onTypingStateChange?.(isOpen);
  }, [onTypingStateChange]);

  const handleCloseModal = useCallback(() => {
    play('tap');
    setShowModal(false);
    onResultsClose?.();
  }, [play, onResultsClose]);

  if (!gameState) return null;

  return (
    <>
      {/* The result of a guess, over the top of the picture */}
      {toast && toast !== 'copied' && (
        <div className="absolute top-3 inset-x-3 z-20 sm:max-lg:fixed sm:max-lg:top-20 sm:max-lg:inset-x-4 sm:max-lg:z-[200] lg:inset-x-4 lg:top-4 lg:col-start-1 lg:col-end-2 lg:row-start-1 flex justify-center pointer-events-none">
          {/* The key gives another message a new box, instead of resizing the one on screen */}
          <Toast key={toast} tone={toast}>{TOAST_MESSAGES[toast]}</Toast>
        </div>
      )}

      {/* The guess bar, or the way back to the results. Both are equally tall, so nothing moves when the
          game ends. From 640px to 1023px the bubbles scroll past behind it. */}
      <div className="shrink-0 sm:max-lg:sticky sm:max-lg:bottom-0 z-10 sm:max-lg:pt-3 sm:max-lg:pb-5 bg-ground lg:col-start-2 lg:row-start-3">
        {gameState.isComplete ? (
          <div className="flex items-center justify-between gap-3.5 min-h-[76px] sm:h-[83px]">
            <p className="text-[13px] sm:text-[15px] leading-[1.4] text-white/80">
              {gameState.isWon ? `Solved in ${gameState.guesses.length}.` : `The answer was ${correctAnswer.trim()}.`}
            </p>
            <Button size="lg" onClick={openResults} className="flex-shrink-0">
              View Results
            </Button>
          </div>
        ) : (
          <DiagnosisAutocomplete
            conditions={conditions}
            onSubmit={handleSubmit}
            onDropdownStateChange={handleDropdownStateChange}
            previousGuesses={gameState.guesses}
            disabled={!consentGiven}
            current={gameState.guesses.length + 1}
            total={MAX_GUESSES}
          />
        )}
      </div>

      {/* Outside the page, so it isn't affected by the page's layout or size */}
      {showModal &&
        createPortal(
          <ResultsModal
            isWon={gameState.isWon}
            guessCount={gameState.guesses.length}
            guesses={gameState.guesses}
            guessResults={gameState.guessResults}
            correctAnswer={correctAnswer}
            citation={citation}
            learnLink={learnLink}
            description={description}
            dayNumber={dayNumber}
            puzzleNumber={puzzleNumber}
            isArchive={isArchive}
            featuredLink={featuredLink}
            onClose={handleCloseModal}
            onCopied={() => showToast('copied')}
          />,
          document.body
        )}
      {toast === 'copied' &&
        createPortal(
          <div className="actual-size fixed top-20 inset-x-4 z-[200] flex justify-center pointer-events-none">
            <Toast tone="neutral">{TOAST_MESSAGES.copied}</Toast>
          </div>,
          document.body
        )}
    </>
  );
}

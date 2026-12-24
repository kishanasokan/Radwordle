'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePhoneKeyboard } from '@/hooks/usePhoneKeyboard';
import { useSound } from '@/hooks/useSound';
import { isOpeningCovered, type WipeLinkProps } from '@/hooks/useWipeLink';
import FeedbackModal from '../FeedbackModal';
import PageBackground from '../PageBackground';
import FeaturedHeader from './FeaturedHeader';

interface FeaturedShellProps {
  caseNumber: number;
  /** The way back to the daily, with the navy wipe. */
  dailyLink: WipeLinkProps;
  /** Opens the player's stats. Left out until the case is finished, and then Stats says so. */
  onStats?: () => void;
  /** The game, below the header. */
  children?: ReactNode;
}

/**
 * The frame of every Featured Case page: the purple theme, the header, the scan layer at the sides
 * and the purple that fades out as the page opens. It has the same height rules as the daily: on
 * phones exactly the screen, or what the keyboard leaves of it, and at least the whole window from 640px.
 *
 * `data-mode` must stay on the page's outermost element. globals.css looks for it there to turn the
 * space around the page purple as well.
 */
export default function FeaturedShell({ caseNumber, dailyLink, onStats, children }: FeaturedShellProps) {
  const { play } = useSound();
  const page = useRef<HTMLDivElement>(null);
  /** From the daily the wipe already covers the page, and fades by itself. */
  const [hasOwnCover] = useState(() => !isOpeningCovered());
  usePhoneKeyboard(page, !!onStats);
  const [showFeedback, setShowFeedback] = useState(false);
  // Counts the taps, so that another tap shows the message for its full time again
  const [statsNotice, setStatsNotice] = useState(0);

  useEffect(() => {
    if (!statsNotice) return;
    const timer = setTimeout(() => setStatsNotice(0), 2600);
    return () => clearTimeout(timer);
  }, [statsNotice]);

  const closeFeedback = () => {
    play('tap');
    setShowFeedback(false);
  };

  return (
    <div
      data-mode="featured"
      className="relative min-h-[var(--full-vh)] sm:overflow-x-clip text-white"
    >
      <PageBackground featured label={`Case ${caseNumber}`} />

      {/* With the keyboard open, the header and the purple bar make way for the picture. If even the
          smallest picture doesn't fit, such as on a split screen, all of it scrolls. */}
      <div
        ref={page}
        className={
          'relative z-10 flex flex-col sm:min-h-[var(--full-vh)] ' +
          'max-sm:top-[var(--visible-top,0px)] max-sm:h-[var(--visible-height,var(--full-vh))] ' +
          'max-sm:overflow-x-hidden max-sm:overflow-y-auto data-typing:touch-pinch-zoom data-typing:[&>header]:hidden data-typing:[&>h1]:hidden'
        }
      >
        <FeaturedHeader
          caseNumber={caseNumber}
          dailyLink={dailyLink}
          onStats={onStats ?? (() => setStatsNotice((taps) => taps + 1))}
          onFeedback={() => setShowFeedback(true)}
        />
        {children}
      </div>

      <div
        role="status"
        className="actual-size fixed inset-x-4 bottom-[104px] sm:bottom-auto sm:top-[124px] z-[70] flex justify-center pointer-events-none"
      >
        {statsNotice > 0 && (
          <span className="px-[18px] py-2.5 rounded-xl border-2 border-line bg-panel shadow-float animate-rise font-baloo-2 font-bold text-[14px] sm:text-[16px] leading-[1.2] text-center">
            Your stats will appear once you finish the case
          </span>
        )}
      </div>

      <FeedbackModal isOpen={showFeedback} onClose={closeFeedback} pageContext={`featured/case-${caseNumber}`} />

      {/* The colour of the wipe, for a visit that doesn't come from the daily */}
      {hasOwnCover && (
        <div aria-hidden="true" data-testid="entry-overlay" className="fixed inset-0 z-[110] bg-wipe pointer-events-none animate-enter" />
      )}
    </div>
  );
}

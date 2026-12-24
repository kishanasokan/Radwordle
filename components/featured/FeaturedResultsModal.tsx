'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Copy, ExternalLink, Share2 } from 'lucide-react';
import { useDisplayFeaturedStatistics } from '@/hooks/useDisplayStatistics';
import { FEATURED_GUESSES, type FeaturedStage } from '@/hooks/useFeaturedGame';
import type { WipeLinkProps } from '@/hooks/useWipeLink';
import { getCaseStats } from '@/lib/featured';
import { copyText, featuredShareText, shareText } from '@/lib/share';
import { calculatePuzzlePercentile } from '@/lib/supabase';
import type { FeaturedCase, FeaturedCaseStats, FeaturedGuess, FeaturedSeries } from '@/types/featured';
import Button from '../ui/Button';
import ModalShell from '../ui/ModalShell';
import TextLink from '../ui/TextLink';
import { FeaturedDistribution, FeaturedStatRow } from './FeaturedNumbers';
import GuessPath from './GuessPath';
import NextCaseCountdown from './NextCaseCountdown';

/** The reveal: the squares, then the rest of the card one group after another (§6.5, §11.6). */
const FIRST_SQUARE_MS = 80;
const SQUARE_MS = 70;
const REST_AFTER_SQUARES_MS = 120;
const GROUP_MS = 80;

const COPY_LABELS = { idle: 'Copy', copied: 'Copied!', failed: 'Couldn’t copy' };
const COPIED_MS = 1600;

/** How everyone else did on this case. The player's own game counts too, so one game says nothing. */
function Community({ caseNumber, guessCount, won }: { caseNumber: number; guessCount: number; won: boolean }) {
  const [stats, setStats] = useState<FeaturedCaseStats | null>();
  useEffect(() => {
    let isCurrent = true;
    getCaseStats(caseNumber)
      .catch(() => null)
      .then((result) => isCurrent && setStats(result));
    return () => {
      isCurrent = false;
    };
  }, [caseNumber]);

  if (stats === undefined) return 'Loading stats...';
  if (!stats || stats.timesPlayed < 2) return 'Not enough data yet';
  const { guessDistribution, timesPlayed, wins } = stats;
  if (!won) return <><strong>{Math.round((wins / timesPlayed) * 100)}%</strong> of players solved this case</>;
  const beaten = calculatePuzzlePercentile(guessCount, guessDistribution, timesPlayed);
  return beaten === null ? 'Not enough data yet' : <>You beat <strong>{beaten}%</strong> of players on this case</>;
}

/** A link in the small print. Its padding makes it easier to tap without moving the lines apart. */
function CreditLink({ href, children }: { href: string | null; children: ReactNode }) {
  if (!href) return children;
  return (
    <a href={href} target="_blank" rel="noopener" className="py-1.5 underline hover:text-white">
      {children}
    </a>
  );
}

/** Who made a picture that isn't from this case. Its license asks for all of this, so it is never left out. */
function PictureCredit({ picture }: { picture: FeaturedSeries }) {
  const { label, source_credit, source_url, source_license, source_license_url } = picture;
  const credit = source_credit ?? 'Source';
  // Most credits name their license, and then that is the link to it
  const at = source_license ? credit.indexOf(source_license) : -1;
  const [before, after] = at < 0 ? [credit, ''] : [credit.slice(0, at), credit.slice(at + source_license!.length)];
  return (
    <li>
      {label}: <CreditLink href={source_url}>{before.trimEnd()}</CreditLink>{' '}
      {source_license && <CreditLink href={source_license_url}>{source_license}</CreditLink>}
      {after}
    </li>
  );
}

interface FeaturedResultsModalProps {
  featuredCase: FeaturedCase;
  guesses: FeaturedGuess[];
  won: boolean;
  /** Every stage of the case. The card names the ones the player guessed at. */
  stages: FeaturedStage[];
  /** False for a game finished on an earlier visit: its card is simply there. */
  animate: boolean;
  /** Development only: the day to play as. */
  today?: number;
  /** The way back to the daily, with the navy wipe. */
  dailyLink: WipeLinkProps;
  onClose: () => void;
}

/**
 * The results card of a finished Featured Case (FEATURED_PLAN.md §6.5). It only reads: the game was saved
 * and sent at the last guess, before this opens.
 */
export default function FeaturedResultsModal({ featuredCase, guesses, won, stages, animate, today, dailyLink, onClose }: FeaturedResultsModalProps) {
  const { case_number, answer, citation, radiopaedia_url, series } = featuredCase;
  const stats = useDisplayFeaturedStatistics(today);
  const [copyState, setCopyState] = useState<keyof typeof COPY_LABELS>('idle');
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const results = guesses.map((guess) => guess.result);
  const credited = series.filter((picture) => picture.source_credit || picture.source_url);

  const text = featuredShareText(case_number, results, won, FEATURED_GUESSES);
  const copy = async () => {
    setCopyState((await copyText(text)) ? 'copied' : 'failed');
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopyState('idle'), COPIED_MS);
  };
  const share = async () => {
    if (!(await shareText(text))) await copy();
  };

  const restMs = FIRST_SQUARE_MS + (guesses.length - 1) * SQUARE_MS + REST_AFTER_SQUARES_MS;
  const groupMs = (group: number) => restMs + group * GROUP_MS;
  const appears = (group: number) => ({ style: { animationDelay: `${groupMs(group)}ms` } });

  return (
    <ModalShell onClose={onClose} showClose ariaLabel="Featured Case results" maxWidthClass="max-w-[358px] sm:max-w-[560px]">
      <div className={`flex flex-col gap-[18px] sm:gap-5 sm:low:gap-3 font-sans ${animate ? '' : '**:animate-none!'}`}>
        <div className="flex flex-col gap-2 text-center">
          <p className="font-baloo-2 font-bold text-[14px] leading-none text-[#c9b2f5]">Radiopaedia Featured Case · #{case_number}</p>
          <p className="mt-1.5 text-[14px] sm:text-[15px] leading-[1.2] text-muted">
            {won ? `Solved in ${guesses.length} of ${FEATURED_GUESSES}` : 'Game Over · The answer was'}
          </p>
          <h2 className="font-baloo-2 font-extrabold text-[32px] sm:text-[40px] sm:low:text-[34px] leading-[1.1] text-balance break-words">{answer.trim()}</h2>
          <p className="text-[12px] leading-[1.4] italic text-muted text-balance break-words">{citation}</p>
        </div>

        <GuessPath guesses={guesses} stages={stages} maxGuesses={FEATURED_GUESSES} delay={FIRST_SQUARE_MS} step={SQUARE_MS} />

        <div className="on-white flex flex-col gap-4 sm:low:gap-3 px-3 py-4 sm:px-5 sm:low:py-3 rounded-2xl animate-reveal" {...appears(0)}>
          <p className="text-center text-[15px] leading-[1.4] text-balance">
            <Community caseNumber={case_number} guessCount={guesses.length} won={won} />
          </p>
          <FeaturedStatRow stats={stats} />
          <section>
            <h3 className="mb-3 text-center font-baloo-2 font-bold text-[16px] leading-none text-muted">Guess Distribution</h3>
            <FeaturedDistribution stats={stats} highlight={won ? guesses.length : null} delay={groupMs(0)} />
          </section>
        </div>

        {/* Phones: Share and Copy side by side, Full case below them. Wider: Share on top. */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 animate-reveal" {...appears(1)}>
          <Button size="lg" icon={<Share2 size={17} />} onClick={share} className="sm:col-span-2">
            Share
          </Button>
          <Button size="lg" variant="quiet" icon={<Copy size={16} />} onClick={copy}>
            <span aria-live="polite">{COPY_LABELS[copyState]}</span>
          </Button>
          <Button size="lg" variant="pale" href={radiopaedia_url} target="_blank" rel="noopener" className="max-sm:col-span-2">
            Full case
            <ExternalLink size={16} aria-hidden="true" />
          </Button>
        </div>

        <div className="flex flex-col gap-2 animate-reveal" {...appears(2)}>
          <div className="flex justify-center gap-8 pt-1.5 border-t-2 border-bar-line">
            {/* The home page is only fetched when it is opened */}
            <TextLink tone="amber" {...dailyLink} prefetch={false}>
              Daily puzzle
            </TextLink>
            <TextLink tone="purple" href="/archive">
              Archive
            </TextLink>
          </div>
          <NextCaseCountdown />
          {credited.length > 0 && (
            <ul aria-label="Picture credits" className="flex flex-col gap-1.5 text-center text-[12px] leading-[1.5] text-muted break-words">
              {credited.map((picture) => (
                <PictureCredit key={picture.picture_no} picture={picture} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

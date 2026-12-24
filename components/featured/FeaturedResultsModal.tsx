'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Copy, ExternalLink, Share2 } from 'lucide-react';
import { FEATURED_GUESSES, type FeaturedStage } from '@/hooks/useFeaturedGame';
import { getCaseStats } from '@/lib/featured';
import { getFeaturedStatistics } from '@/lib/featuredStorage';
import { copyText, featuredShareText, shareText } from '@/lib/share';
import { calculatePuzzlePercentile } from '@/lib/supabase';
import type { FeaturedCase, FeaturedCaseStats, FeaturedGuess, FeaturedSeries } from '@/types/featured';
import Button from '../ui/Button';
import GuessDistribution from '../ui/GuessDistribution';
import ModalShell from '../ui/ModalShell';
import StatRow from '../ui/StatRow';
import TextLink from '../ui/TextLink';
import NextCaseCountdown from './NextCaseCountdown';
import StagePath from './StagePath';

const SQUARE = { correct: 'bg-success', partial: 'bg-warning', incorrect: 'bg-error' };
const SPOKEN = { correct: 'correct', partial: 'close', incorrect: 'incorrect' };

/** The reveal: the squares, then the path, and the rest of the card one group after another (§6.5, §11.6). */
const FIRST_SQUARE_MS = 80;
const SQUARE_MS = 70;
const PATH_AFTER_SQUARES_MS = 120;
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
  if (!won) return <><strong className="text-white">{Math.round((wins / timesPlayed) * 100)}%</strong> of players solved this case</>;
  const beaten = calculatePuzzlePercentile(guessCount, guessDistribution, timesPlayed);
  return beaten === null ? 'Not enough data yet' : <>You beat <strong className="text-white">{beaten}%</strong> of players on this case</>;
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
  /** Every stage of the case. The card shows the ones the player reached. */
  stages: FeaturedStage[];
  /** False for a game finished on an earlier visit: its card is simply there. */
  animate: boolean;
  /** Development only: the day to play as. */
  today?: number;
  onClose: () => void;
}

/**
 * The results card of a finished Featured Case (FEATURED_PLAN.md §6.5). It only reads: the game was saved
 * and sent at the last guess, before this opens.
 */
export default function FeaturedResultsModal({ featuredCase, guesses, won, stages, animate, today, onClose }: FeaturedResultsModalProps) {
  const { case_number, answer, citation, radiopaedia_url, series } = featuredCase;
  const [stats] = useState(() => getFeaturedStatistics(today));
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

  const pathMs = FIRST_SQUARE_MS + (guesses.length - 1) * SQUARE_MS + PATH_AFTER_SQUARES_MS;
  const groupMs = (group: number) => pathMs + group * GROUP_MS;
  const appears = (group: number) => ({ style: { animationDelay: `${groupMs(group)}ms` } });

  return (
    <ModalShell onClose={onClose} showClose ariaLabel="Featured Case results" maxWidthClass="max-w-[358px] sm:max-w-[560px]">
      <div className={`flex flex-col gap-[18px] sm:gap-5 sm:low:gap-3 font-sans ${animate ? '' : '**:animate-none!'}`}>
        <div className="flex flex-col items-center gap-3 sm:gap-3.5 sm:low:gap-2.5 text-center">
          <p className="font-baloo-2 font-bold text-[14px] leading-none text-[#c9b2f5]">Radiopaedia Featured Case · #{case_number}</p>
          <h2 className="font-baloo-2 font-extrabold text-[27px] sm:text-[32px] leading-[1.05]">{won ? 'Congratulations!' : 'Game Over'}</h2>
          <div role="img" aria-label={`Your guesses: ${results.map((result) => SPOKEN[result]).join(', ')}`} className="flex gap-[7px]">
            {Array.from({ length: FEATURED_GUESSES }, (_, i) => (
              <span
                key={i}
                className={`size-[26px] sm:size-[30px] rounded-lg ${results[i] ? `animate-flip ${SQUARE[results[i]]}` : 'bg-white/10'}`}
                style={{ animationDelay: `${FIRST_SQUARE_MS + i * SQUARE_MS}ms` }}
              />
            ))}
          </div>
        </div>

        <StagePath stages={stages.slice(0, guesses.length)} won={won} delay={pathMs} />

        <div className="max-sm:hidden animate-reveal" {...appears(1)}>
          <NextCaseCountdown />
        </div>

        <div className="flex flex-col gap-1.5 text-center animate-reveal" {...appears(2)}>
          <p className="text-[14px] text-muted">The correct answer was</p>
          <p className="font-baloo-2 font-extrabold text-[23px] sm:text-[28px] leading-[1.15] text-[#c9b2f5] text-balance break-words">{answer.trim()}</p>
          <p className="text-[12px] leading-[1.4] italic text-muted text-balance break-words">{citation}</p>
        </div>

        <div className="animate-reveal" {...appears(3)}>
          <StatRow
            stats={[
              { label: 'Played', value: stats.played },
              { label: 'Win %', value: stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0 },
              { label: 'Weekly streak', value: stats.weeklyStreak },
              { label: 'Best streak', value: stats.bestWeeklyStreak },
            ]}
          />
        </div>

        <section className="animate-reveal" {...appears(4)}>
          <h3 className="mb-3 text-center font-baloo-2 font-bold text-[16px] leading-none text-muted">Guess Distribution</h3>
          <GuessDistribution
            distribution={Object.fromEntries(stats.distribution.map((count, i) => [i + 1, count]))}
            maxGuesses={FEATURED_GUESSES}
            highlight={won ? guesses.length : null}
            delay={groupMs(4)}
          />
        </section>

        <p
          className="px-3 py-2.5 rounded-2xl border-2 border-line bg-panel-2 text-center text-[15px] leading-[1.4] text-white/85 text-balance animate-reveal"
          {...appears(5)}
        >
          <Community caseNumber={case_number} guessCount={guesses.length} won={won} />
        </p>

        {/* Phones: Share and Copy side by side, Full case below them. Wider: Share on top. */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 animate-reveal" {...appears(6)}>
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

        <div className="flex flex-col gap-2 animate-reveal" {...appears(7)}>
          <div className="flex justify-center gap-8 pt-1.5 border-t-2 border-bar-line">
            {/* The home page is only fetched when it is opened */}
            <TextLink tone="amber" href="/" prefetch={false}>
              Daily puzzle
            </TextLink>
            <TextLink tone="purple" href="/archive">
              Archive
            </TextLink>
          </div>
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

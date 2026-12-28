'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { TIER_NAMES, type AllProgress } from '@/lib/anatomy/badges';
import { structureOf, type Library } from '@/lib/anatomy/library';
import { highlightUrl, imageUrl } from '@/lib/anatomy/pictures';
import { feetText, headHeight, tallerThan } from '@/lib/anatomy/pet';
import { isRight, type Answered } from '@/lib/anatomy/session';
import { BODY_SYSTEMS, SYSTEM_NAMES, systemOf } from '@/lib/anatomy/systems';
import { inSentence, SHARE_ADDRESS, type End } from '@/lib/anatomy/wording';
import { copyText, shareText } from '@/lib/share';
import type { AnatomyHighlight, AnatomyMark } from '@/types/anatomy';
import HighlightLayer from './HighlightLayer';
import LearnMore from './LearnMore';
import Medal from './Medal';
import Skeleton from './pet/Skeleton';
import SeeInReview from './SeeInReview';
import Meter, { progressText } from './Meter';
import styles from './anatomy.module.css';

/** Makes the arrow larger in a small picture. */
const THUMB_ZOOM = 0.35;

/** The marked image, small, with its arrow and highlight. */
function Thumb({ library, mark }: { library: Library; mark: AnatomyMark }) {
  const scan = library.scans.get(mark.scan)!;
  const [highlight, setHighlight] = useState<AnatomyHighlight | null>(null);
  useEffect(() => {
    let isGone = false;
    fetch(highlightUrl(library.base, scan, mark))
      .then((response) => response.json())
      .then((loaded) => !isGone && setHighlight(loaded))
      .catch(() => {}); // The name beside it says enough
    return () => {
      isGone = true;
    };
  }, [library, scan, mark]);
  return (
    <span className={styles.thumb}>
      {/* eslint-disable-next-line @next/next/no-img-element -- already the right size, and seen a moment ago */}
      <img src={imageUrl(library.base, scan, mark.image)} alt="" className="h-full w-full object-contain" />
      {highlight && <HighlightLayer scan={scan} highlight={highlight} image={mark.image} showHighlight zoom={THUMB_ZOOM} />}
    </span>
  );
}

interface GameDoneProps {
  library: Library;
  end: End;
  /** Streak and Blitz: how high the skeleton got. */
  tower?: { count: number; isBest: boolean };
  /** In place of the score, with a friend. */
  chart?: ReactNode;
  log: Answered[];
  /** With the counts of this game in it. */
  progress: AllProgress;
  /** Below the buttons, about playing again with a friend. */
  note?: string | null;
  onAgain: () => void;
  onMenu: () => void;
  /** Opens a missed structure in Review mode. */
  onReview: (mark: AnatomyMark) => void;
}

/** The end of a game: the score, what it added to the badges, what was missed, and where the scans come from. */
export default function GameDone({ library, end, tower, chart, log, progress, note, onAgain, onMenu, onReview }: GameDoneProps) {
  const [isCopied, setIsCopied] = useState(false);
  const wrong = log.filter((answered) => !isRight(answered));
  const gains = BODY_SYSTEMS.map((system) => ({
    system,
    gain: log.filter((answered) => isRight(answered) && systemOf(structureOf(library, answered.mark)) === system).length,
  })).filter(({ gain }) => gain > 0);
  const scans = [...new Set(log.map(({ mark }) => mark.scan))].map((id) => library.scans.get(id)!);

  const share = async () => {
    const text = `Radiordle · Learn Anatomy${end.shareName && `, ${end.shareName}`}
${end.shareScore}
${SHARE_ADDRESS}`;
    if (!(await shareText(text))) setIsCopied(await copyText(text));
  };

  return (
    <main className={styles.main}>
      <div className={styles.done}>
        <section className={`${styles.card} animate-rise`}>
          <h1 className={`${styles.title} text-[30px]`}>{end.title}</h1>
          {chart}
          <p className={chart && !end.says ? 'sr-only' : ''}>
            <span className={`${styles.title} ${chart ? 'hidden' : 'flex'} items-end justify-center gap-4 text-[92px] !leading-[0.9]`}>
              {tower && (
                <span className={styles.endPet}>
                  <Skeleton mood={tower.isBest ? 'wow' : 'calm'} act={tower.isBest ? 'party' : 'wave'} />
                </span>
              )}
              {end.score}
            </span>
            <span className="text-[#75545a]" role="status">
              {end.says}
            </span>
            {tower && tower.count > 0 && (
              <span className={`${styles.title} block pt-2 text-[18px]`}>
                {feetText(headHeight(tower.count))}. {tallerThan(tower.count)}.
              </span>
            )}
          </p>

          {gains.length > 0 && (
            <ul className="flex flex-col gap-3.5" aria-label="Badges">
              {gains.map(({ system, gain }) => (
                <li key={system} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className={`${styles.title} flex-1 text-left text-[17px]`}>
                    {SYSTEM_NAMES[system]} +{gain}
                  </span>
                  <span className="text-[14px] tabular-nums text-[#75545a]">{progressText(progress[system])}</span>
                  {progress[system].tier > 0 && (
                    <span className={`${styles.banner} ${styles[`tier${progress[system].tier}`]}`}>
                      <Medal size={18} />
                      {TIER_NAMES[progress[system].tier]}
                    </span>
                  )}
                  <Meter progress={progress[system]} />
                </li>
              ))}
            </ul>
          )}

          {wrong.length > 0 && (
            <div className="text-left">
              <h2 className={`${styles.title} mb-2 text-[18px]`}>Missed</h2>
              <ul className="flex max-h-[320px] flex-col gap-2 overflow-y-auto" tabIndex={wrong.length > 3 ? 0 : undefined}>
                {wrong.map(({ mark, said, note: why }, i) => (
                  <li key={i} className={styles.missed}>
                    <Thumb library={library} mark={mark} />
                    <span className="min-w-0 flex-1 leading-[1.35]">
                      <strong>{structureOf(library, mark).name}</strong>
                      <br />
                      <span className="text-[14px] text-[#75545a]">{why ?? (said ? `You said ${inSentence(said)}` : 'Answer shown')}</span>
                    </span>
                    <span className={styles.missedLinks}>
                      <SeeInReview name={structureOf(library, mark).name} onClick={() => onReview(mark)} />
                      <LearnMore structure={structureOf(library, mark)} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <button type="button" className={styles.button} onClick={onAgain}>
              Play again
            </button>
            <div className="flex gap-3">
              <button type="button" className={`${styles.button} ${styles.light} flex-1`} onClick={share}>
                <span aria-live="polite">{isCopied ? 'Copied' : 'Share'}</span>
              </button>
              <button type="button" className={`${styles.button} ${styles.light} flex-1`} onClick={onMenu}>
                Anatomy menu
              </button>
            </div>
          </div>

          {note && (
            <p role="status" className="font-semibold">
              {note}
            </p>
          )}

          <details className="text-left text-[13px] text-[#75545a]">
            <summary className="min-h-11 cursor-pointer py-3 text-center font-semibold">Image credits</summary>
            <ul className="flex flex-col gap-2">
              {scans.map(({ id, title, credit, link, licence, changed }) => (
                <li key={id}>
                  <a href={link} target="_blank" rel="noopener noreferrer" className="underline">
                    {title}
                  </a>
                  : {credit}. {licence}. {changed}
                </li>
              ))}
            </ul>
          </details>
        </section>
      </div>
    </main>
  );
}

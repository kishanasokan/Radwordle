'use client';

import { useEffect, useState } from 'react';
import { TIER_NAMES, type AllProgress } from '@/lib/anatomy/badges';
import { structureOf, type Library } from '@/lib/anatomy/library';
import { highlightUrl, imageUrl } from '@/lib/anatomy/pictures';
import { isRight, scoreOf, type Session } from '@/lib/anatomy/session';
import { BODY_SYSTEMS, SYSTEM_NAMES, systemOf } from '@/lib/anatomy/systems';
import { inSentence, SHARE_ADDRESS } from '@/lib/anatomy/wording';
import { copyText, shareText } from '@/lib/share';
import type { AnatomyHighlight, AnatomyMark } from '@/types/anatomy';
import HighlightLayer from './HighlightLayer';
import Medal from './Medal';
import Meter, { progressText } from './Meter';
import styles from './anatomy.module.css';

/** The marked image, small, with its highlight. */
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
      {highlight && <HighlightLayer scan={scan} highlight={highlight} image={mark.image} markedImage={mark.image} />}
    </span>
  );
}

const GAME_NAMES = { streak: 'Streak', blitz: 'Blitz' };
const TITLES = { learn: 'Nice session!', streak: 'Streak over', blitz: 'Time’s up!' };

interface GameDoneProps {
  library: Library;
  session: Session;
  /** With the counts of this game in it. */
  progress: AllProgress;
  /** With these filters, this game included. */
  best: number;
  onAgain: () => void;
  onMenu: () => void;
}

/** The end of a game: the score, what it added to the badges, what was missed, and where the scans come from. */
export default function GameDone({ library, session, progress, best, onAgain, onMenu }: GameDoneProps) {
  const [isCopied, setIsCopied] = useState(false);
  const { game, log } = session;
  const score = scoreOf(session);
  const wrong = log.filter((answered) => !isRight(answered));
  const gains = BODY_SYSTEMS.map((system) => ({
    system,
    gain: log.filter((answered) => isRight(answered) && systemOf(structureOf(library, answered.mark)) === system).length,
  })).filter(({ gain }) => gain > 0);
  const scans = [...new Set(log.map(({ mark }) => mark.scan))].map((id) => library.scans.get(id)!);
  const says = { learn: `right, ${wrong.length} wrong`, streak: 'in a row', blitz: 'correct in 1 minute' }[game];

  const share = async () => {
    const text = `Radiordle · Learn Anatomy${game === 'learn' ? '' : `, ${GAME_NAMES[game]}`}\n${score} ${says}\n${SHARE_ADDRESS}`;
    if (!(await shareText(text))) setIsCopied(await copyText(text));
  };

  return (
    <main className={styles.main}>
      <div className={styles.done}>
        <section className={`${styles.card} animate-rise`}>
          <h1 className={`${styles.title} text-[30px]`}>{TITLES[game]}</h1>
          <p>
            <span className={`${styles.title} block text-[92px] !leading-[0.9]`}>{score}</span>
            <span className="text-[#75545a]">
              {says}
              {game !== 'learn' && `. Best ${best}`}
            </span>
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
              <ul className="flex max-h-[216px] flex-col gap-2 overflow-y-auto" tabIndex={wrong.length > 3 ? 0 : undefined}>
                {wrong.map(({ mark, said }, i) => (
                  <li key={i} className={styles.missed}>
                    <Thumb library={library} mark={mark} />
                    <span className="leading-[1.35]">
                      <strong>{structureOf(library, mark).name}</strong>
                      <br />
                      <span className="text-[14px] text-[#75545a]">{said ? `You said ${inSentence(said)}` : 'Answer shown'}</span>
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

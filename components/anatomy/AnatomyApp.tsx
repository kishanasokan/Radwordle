'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { GameStart } from '@/hooks/useAnatomyGame';
import { useFeaturedLink } from '@/hooks/useFeaturedLink';
import { usePhoneKeyboard } from '@/hooks/usePhoneKeyboard';
import { firstScan, reviewOf, type ReviewStart } from '@/lib/anatomy/review';
import { getProgress } from '@/lib/anatomy/badges';
import { sendTotals } from '@/lib/anatomy/feedback';
import { loadLibrary, type Library, type LibrarySource } from '@/lib/anatomy/library';
import { scoreOf, type Session } from '@/lib/anatomy/session';
import { getBest, getCounts, getSettings } from '@/lib/anatomy/storage';
import { startAnatomySync, syncAnatomy } from '@/lib/anatomy/sync';
import { START_FILTERS } from '@/lib/anatomy/systems';
import { endOfGame } from '@/lib/anatomy/wording';
import { getSyncChanges, subscribeToSync } from '@/lib/sync/state';
import type { AnatomyMark } from '@/types/anatomy';
import type { NewestCase } from '@/types/featured';
import HeaderBar from '../HeaderBar';
import ModeButton from '../ModeButton';
import SoundButton from '../ui/SoundButton';
import AnatomyGame from './AnatomyGame';
import AnatomyMenu from './AnatomyMenu';
import AnatomyReview from './AnatomyReview';
import FriendMatch from './FriendMatch';
import FriendSetup from './FriendSetup';
import GameDone from './GameDone';
import styles from './anatomy.module.css';

type Screen = { name: 'menu' } | { name: 'game'; start: GameStart; id: number } | { name: 'done'; start: GameStart; session: Session } | { name: 'friend'; code: string | null };

const BACK_TO = { menu: 'Learn Anatomy', game: 'Back to the game', done: 'Back to the score', friend: 'Back to the score' };

interface AnatomyAppProps {
  source: LibrarySource;
  newestCase?: NewestCase | null;
  /** The code in a friend's link. */
  invite?: string;
}

/** Learn Anatomy: the menu, the game and its end, on one page (ANATOMY_PLAN.md §4). */
export default function AnatomyApp({ source: { base, path, takenOut, plain, isFriendOff }, newestCase, invite }: AnatomyAppProps) {
  const [library, setLibrary] = useState<Library | null>(null);
  const [isFailed, setIsFailed] = useState(false);
  const [screen, setScreen] = useState<Screen>(invite ? { name: 'friend', code: invite } : { name: 'menu' });
  /** Review mode lies over the screen, which is there again afterwards as it was. */
  const [review, setReview] = useState<ReviewStart | null>(null);
  const featured = useFeaturedLink(newestCase);
  const page = useRef<HTMLDivElement>(null);
  usePhoneKeyboard(page, screen.name !== 'game' && screen.name !== 'friend');

  const takenOutIds = takenOut?.join();
  const plainIds = plain?.join();
  const load = useCallback(() => {
    loadLibrary({ base, path, takenOut: takenOutIds?.split(','), plain: plainIds?.split(',') }).then(setLibrary, () => setIsFailed(true));
  }, [base, path, takenOutIds, plainIds]);
  useEffect(load, [load]);

  // Draws the numbers again when those of another device arrive
  useSyncExternalStore(subscribeToSync, getSyncChanges, () => 0);
  useEffect(startAnatomySync, []);
  // Also what an earlier visit couldn't send
  useEffect(() => {
    const send = () => void sendTotals();
    send();
    document.addEventListener('visibilitychange', send);
    return () => document.removeEventListener('visibilitychange', send);
  }, []);

  const begin = (start: GameStart) => setScreen({ name: 'game', start, id: Date.now() });
  const toMenu = () => {
    setScreen({ name: 'menu' });
    if (window.location.pathname !== '/anatomy') window.history.replaceState(null, '', '/anatomy');
  };
  /** The address becomes the match's, so that loading the page again comes back to it. */
  const toMatch = (code: string) => {
    setScreen({ name: 'friend', code });
    window.history.replaceState(null, '', `/a/${code}`);
  };
  const send = () => {
    void syncAnatomy();
    void sendTotals();
  };
  const level = () => (getSettings().filters ?? START_FILTERS).level;
  const seeInReview = (mark: AnatomyMark) => setReview(reviewOf(library!, mark, level()));
  const header = <HeaderBar left={<SoundButton />} right={<ModeButton current="anatomy" featured={featured.link} dot={featured.dot} onAnatomyMenu={toMenu} />} />;

  return (
    <div ref={page} data-mode="anatomy" className={`${styles.page} actual-size`}>
      <div className="contents" inert={review !== null}>
      {library && screen.name === 'game' ? (
        <AnatomyGame
          key={screen.id}
          library={library}
          start={screen.start}
          onEnd={(session) => {
            setScreen({ name: 'done', start: screen.start, session });
            send();
          }}
          onQuit={toMenu}
          onReview={seeInReview}
          isBehind={review !== null}
        />
      ) : library && screen.name === 'friend' && screen.code ? (
        <FriendMatch key={screen.code} library={library} code={screen.code} header={header} onPlayed={send} onMatch={toMatch} onNew={() => setScreen({ name: 'friend', code: null })} onMenu={toMenu} onReview={seeInReview} />
      ) : (
        <>
          {header}
          {library && screen.name === 'done' ? (
            <GameDone
              library={library}
              end={endOfGame(screen.session, getBest(screen.start.game, screen.start.filters))}
              tower={screen.start.game === 'learn' ? undefined : { count: scoreOf(screen.session), isBest: scoreOf(screen.session) > 0 && scoreOf(screen.session) === getBest(screen.start.game, screen.start.filters) }}
              log={screen.session.log}
              progress={getProgress(library, getCounts())}
              onAgain={() => begin({ ...screen.start, first: undefined })}
              onMenu={toMenu}
              onReview={seeInReview}
            />
          ) : library && screen.name === 'friend' ? (
            <FriendSetup library={library} startFilters={getSettings().filters ?? START_FILTERS} onMade={toMatch} onJoin={toMatch} onBack={toMenu} />
          ) : library ? (
            <AnatomyMenu library={library} startFilters={getSettings().filters ?? START_FILTERS} onStart={begin} onFriend={isFriendOff ? undefined : () => setScreen({ name: 'friend', code: null })} onReview={(from) => setReview({ scan: firstScan(library)!, level: from })} />
          ) : (
            <main className={`${styles.main} flex flex-col items-center justify-center gap-4 p-5 text-center`} aria-busy={!isFailed}>
              <h1 className={`${styles.title} text-[30px]`}>Learn Anatomy</h1>
              {isFailed && (
                <>
                  <p role="alert">The scans didn’t load. Check your connection.</p>
                  <button
                    type="button"
                    className={styles.button}
                    onClick={() => {
                      setIsFailed(false);
                      load();
                    }}
                  >
                    Try again
                  </button>
                </>
              )}
            </main>
          )}
        </>
      )}
      </div>
      {library && review && <AnatomyReview library={library} start={review} backTo={BACK_TO[screen.name]} onBack={() => setReview(null)} />}
    </div>
  );
}

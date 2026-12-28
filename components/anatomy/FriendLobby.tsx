'use client';

import { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { MatchTurn } from '@/lib/anatomy/friend';
import { cleanName, friendName, NAME_LENGTH, readFilters, type MatchState } from '@/lib/anatomy/match';
import { getSettings, saveSettings } from '@/lib/anatomy/storage';
import { LEVEL_NAMES, SCAN_NAMES, SYSTEM_NAMES } from '@/lib/anatomy/systems';
import { MATCH_NAMES, minutesText } from '@/lib/anatomy/wording';
import { copyText, shareText } from '@/lib/share';
import styles from './anatomy.module.css';

interface FriendLobbyProps {
  match: MatchState;
  isOffline: boolean;
  /** Whether the server answered. */
  ask: (turn: MatchTurn) => Promise<boolean>;
  onBack: () => void;
}

/** Where the two players wait for each other. The host sends the code or the link, and it starts once both are ready. */
export default function FriendLobby({ match, isOffline, ask, onBack }: FriendLobbyProps) {
  const [isCopied, setIsCopied] = useState(false);
  const [name, setName] = useState(() => getSettings().name ?? '');
  const { code, game, marks, seconds, me, players, friend_left, is_ready } = match;
  const isHost = me === 1;
  const filters = readFilters(match.filters);
  const link = `${window.location.origin}/a/${code}`;
  /** Ready shows at once. The last press counts, also when it comes before the server has answered. */
  const [wish, setWish] = useState<boolean | null>(null);
  const wished = useRef(false);
  const isAsking = useRef(false);
  const isReady = wish ?? is_ready[me - 1];
  const toggleReady = async () => {
    wished.current = !(isAsking.current ? wished.current : isReady);
    setWish(wished.current);
    if (isAsking.current) return;
    isAsking.current = true;
    let sent: boolean;
    do {
      sent = wished.current;
      await ask({ action: 'ready', code, isReady: sent });
    } while (sent !== wished.current);
    isAsking.current = false;
    setWish(null);
  };
  const isFriendReady = is_ready[2 - me];
  const isFriendHere = players === 2 && !friend_left;
  const friend = friendName(match);
  const friendSays = players === 1 ? 'Waiting…' : friend_left ? 'Away' : isFriendReady ? 'Ready' : 'Not ready';

  const about = [
    MATCH_NAMES[game],
    ...(game === 'battle' ? [`${marks.length} structures`, `${seconds} seconds each`] : [minutesText(seconds)]),
    ...(filters ? [SYSTEM_NAMES[filters.system], filters.scan === 'any' ? 'Any scan' : SCAN_NAMES[filters.scan], LEVEL_NAMES[filters.level]] : []),
  ];

  const saveName = () => {
    const clean = cleanName(name);
    setName(clean);
    if (clean === match.names[me - 1]) return;
    saveSettings({ name: clean });
    void ask({ action: 'name', code, name: clean });
  };

  return (
    <main className={styles.main}>
      <div className={styles.done}>
        <section className={`${styles.card} animate-rise !text-left`}>
          <h1 className={`${styles.title} text-[30px]`}>Play a friend</h1>
          <p>
            <strong>{game === 'battle' ? 'The first to name each structure gets the point.' : 'The most points before the time is up wins.'}</strong> A wrong answer takes a point away.
            {game === 'battle' && ' A close one doesn’t.'}
            <br />
            {about.join(' · ')}
          </p>
          {isHost && (
            <div className="flex flex-col gap-2">
              <span>Send your friend the room code or the link. They work for 24 hours.</span>
              <div className={styles.linkRow}>
                <span>
                  <b className={styles.code}>{code}</b>
                  {link.replace(/^https?:\/\//, '')}
                </span>
                {'share' in navigator && (
                  <button type="button" className={`${styles.button} ${styles.light}`} onClick={() => shareText(link)}>
                    Share
                  </button>
                )}
                <button type="button" className={styles.button} aria-label={isCopied ? 'Copied' : 'Copy the link'} onClick={async () => setIsCopied(await copyText(link))}>
                  <span aria-live="polite">{isCopied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          )}
          <ul className={styles.players} aria-label="Players">
            <li data-ready={isReady || undefined}>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  (document.activeElement as HTMLElement | null)?.blur();
                }}
              >
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  onBlur={saveName}
                  maxLength={NAME_LENGTH}
                  aria-label="Your name"
                  placeholder="Your name"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="done"
                />
              </form>
              <span>{isReady ? 'Ready' : 'Not ready'}</span>
            </li>
            <li data-ready={(isFriendHere && isFriendReady) || undefined}>
              <strong>{friend}</strong>
              <span role="status">{friendSays}</span>
            </li>
          </ul>
          {isOffline && <p role="alert">No connection. Trying again…</p>}
          <p role="status">{isReady ? `Starts as soon as ${friend === 'Friend' ? 'your friend' : friend} is ready.` : 'It starts when you’re both ready.'}</p>
          <div className="flex gap-3">
            <button type="button" className={`${styles.button} ${styles.light}`} onClick={onBack}>
              Back
            </button>
            <button
              type="button"
              className={`${styles.button} ${isReady ? styles.isReady : ''} flex-1`}
              aria-pressed={isReady}
              onClick={toggleReady}
            >
              {isReady && <Check size={22} strokeWidth={3} aria-hidden="true" />}
              {isReady ? 'You’re ready' : 'Ready'}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}

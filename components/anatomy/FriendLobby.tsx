'use client';

import { useState } from 'react';
import { readFilters, type MatchState } from '@/lib/anatomy/match';
import { LEVEL_NAMES, SCAN_NAMES, SYSTEM_NAMES } from '@/lib/anatomy/systems';
import { MATCH_NAMES } from '@/lib/anatomy/wording';
import { copyText, shareText } from '@/lib/share';
import styles from './anatomy.module.css';

interface FriendLobbyProps {
  match: MatchState;
  isOffline: boolean;
  /** Whether it worked. */
  onStart: () => Promise<boolean>;
  onBack: () => void;
}

/** Where the two players wait for each other. The host sends the link and starts the match. */
export default function FriendLobby({ match, isOffline, onStart, onBack }: FriendLobbyProps) {
  const [isCopied, setIsCopied] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const { code, game, marks, seconds, me, players, friend_left } = match;
  const isHost = me === 1;
  const filters = readFilters(match.filters);
  const link = `${window.location.origin}/a/${code}`;
  const isFriendHere = players === 2 && !friend_left;

  const about = [
    MATCH_NAMES[game],
    ...(game === 'battle' ? [`${marks.length} structures`, `${seconds} seconds each`] : [`${seconds} seconds`]),
    ...(filters ? [SYSTEM_NAMES[filters.system], filters.scan === 'any' ? 'Any scan' : SCAN_NAMES[filters.scan], LEVEL_NAMES[filters.level]] : []),
  ];

  return (
    <main className={styles.main}>
      <div className={styles.done}>
        <section className={`${styles.card} animate-rise !text-left`}>
          <h1 className={`${styles.title} text-[30px]`}>Play a friend</h1>
          <p>
            <strong>{game === 'battle' ? 'The first to name each structure gets the point.' : 'The most right in 60 seconds wins.'}</strong>
            <br />
            {about.join(' · ')}
          </p>
          {isHost && (
            <div className="flex flex-col gap-2">
              <span>Send this link to a friend. It works for 24 hours.</span>
              <div className={styles.linkRow}>
                <span>{link.replace(/^https?:\/\//, '')}</span>
                {'share' in navigator && (
                  <button type="button" className={`${styles.button} ${styles.light}`} onClick={() => shareText(link)}>
                    Share
                  </button>
                )}
                <button type="button" className={styles.button} onClick={async () => setIsCopied(await copyText(link))}>
                  <span aria-live="polite">{isCopied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          )}
          <dl className={styles.players}>
            <dt>You</dt>
            <dd>Ready</dd>
            <dt>Friend</dt>
            <dd role="status">{isFriendHere ? 'Ready' : players === 2 ? 'Away' : 'Waiting…'}</dd>
          </dl>
          {isOffline && <p role="alert">No connection. Trying again…</p>}
          {!isHost && <p>Your friend starts the match.</p>}
          <div className="flex gap-3">
            <button type="button" className={`${styles.button} ${styles.light} ${isHost ? '' : 'flex-1'}`} onClick={onBack}>
              Back
            </button>
            {isHost && (
              <button
                type="button"
                className={`${styles.button} flex-1`}
                disabled={!isFriendHere || isStarting}
                onClick={async () => {
                  setIsStarting(true);
                  if (!(await onStart())) setIsStarting(false);
                }}
              >
                Start
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

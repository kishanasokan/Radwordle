'use client';

import { useState } from 'react';
import { CODE_LENGTH, readCode } from '@/lib/anatomy/match';
import styles from './anatomy.module.css';

/** For a friend who got the code instead of the link. A pasted link works too. */
export default function JoinWithCode({ onJoin }: { onJoin: (code: string) => void }) {
  const [code, setCode] = useState('');
  const isWhole = code.length === CODE_LENGTH;
  return (
    <form
      className={styles.joinRow}
      onSubmit={(event) => {
        event.preventDefault();
        if (isWhole) onJoin(code);
      }}
    >
      <label htmlFor="room-code">Got a room code?</label>
      <input
        id="room-code"
        value={code}
        onChange={(event) => setCode(readCode(event.target.value))}
        placeholder="ABC234"
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
      />
      <button type="submit" className={styles.button} disabled={!isWhole}>
        Join
      </button>
    </form>
  );
}

import type { CSSProperties } from 'react';
import styles from './anatomy.module.css';

const COLORS = ['#fbbf24', '#cf2439', '#fff', '#407763'];

/** Scraps of paper from the middle, for the few moments that earned it. Put it in something positioned. */
export default function Scraps() {
  return (
    <span className={styles.scraps} aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => {
        const turn = i * 2.4;
        const far = 110 + ((i * 53) % 110);
        return <i key={i} style={{ '--x': `${Math.round(Math.cos(turn) * far)}px`, '--y': `${Math.round(Math.sin(turn) * far)}px`, '--turn': `${((i * 137) % 500) - 250}deg`, background: COLORS[i % COLORS.length] } as CSSProperties} />;
      })}
    </span>
  );
}

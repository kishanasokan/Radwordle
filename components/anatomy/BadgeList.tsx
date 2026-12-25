import type { AllProgress } from '@/lib/anatomy/badges';
import { TIER_NAMES } from '@/lib/anatomy/badges';
import { BODY_SYSTEMS, SYSTEM_NAMES, systemOf } from '@/lib/anatomy/systems';
import type { AnatomyStructure } from '@/types/anatomy';
import AnatomyIcon from './AnatomyIcon';
import Medal from './Medal';
import Meter from './Meter';
import styles from './anatomy.module.css';

/** Every body system with its badge and the way to the next one. Beside Learn on wide screens. */
export default function BadgeList({ progress, glow }: { progress: AllProgress; /** The structure just answered right. */ glow?: AnatomyStructure }) {
  const glowing = glow && systemOf(glow);
  return (
    <ul className={styles.rows}>
      {BODY_SYSTEMS.map((system) => (
        <li key={system} className={styles.badgeRow} data-glow={system === glowing || undefined}>
          <span className={styles.organ}>
            <AnatomyIcon name={system} size={26} />
          </span>
          <div>
            <h3 className={styles.title}>{SYSTEM_NAMES[system]}</h3>
            <Meter progress={progress[system]} />
          </div>
          <span className={`${styles.medal} ${styles[`tier${progress[system].tier}`]}`}>
            <Medal size={18} />
            <span className="sr-only">{TIER_NAMES[progress[system].tier]}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

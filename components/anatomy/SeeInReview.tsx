import { ScanSearch } from 'lucide-react';
import styles from './anatomy.module.css';

/** After a miss: opens the structure in Review mode, on the same scan with everything else named. */
export default function SeeInReview({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.learnMore} onClick={onClick}>
      <ScanSearch size={18} aria-hidden="true" />
      See in Review
      <span className="sr-only"> at {name}</span>
    </button>
  );
}

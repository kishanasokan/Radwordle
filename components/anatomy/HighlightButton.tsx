import { useSyncExternalStore } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { Picture } from '@/lib/anatomy/pictures';
import styles from './anatomy.module.css';

interface HighlightButtonProps {
  picture: Picture;
  isOn: boolean;
  onToggle: () => void;
}

/** Shows or hides the colored area. The arrow always stays. Not there for small things that only have an arrow. */
export default function HighlightButton({ picture, isOn, onToggle }: HighlightButtonProps) {
  const highlight = useSyncExternalStore(picture.subscribe, () => picture.highlight, () => null);
  if (highlight && !highlight.outlines) return null;
  return (
    <button type="button" aria-pressed={isOn} onClick={onToggle} className={styles.onScan}>
      {isOn ? <Eye size={20} aria-hidden="true" /> : <EyeOff size={20} aria-hidden="true" />}
      Highlight
      <span className={styles.wideOnly} aria-hidden="true">
        <span className="opacity-80">(H)</span>
      </span>
    </button>
  );
}

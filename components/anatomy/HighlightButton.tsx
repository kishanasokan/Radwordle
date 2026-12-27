import { useSyncExternalStore } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { Picture } from '@/lib/anatomy/pictures';
import styles from './anatomy.module.css';

interface HighlightToggleProps {
  isOn: boolean;
  onToggle: () => void;
  className?: string;
}

/** Shows or hides the colored area. A question's arrow always stays. */
export function HighlightToggle({ isOn, onToggle, className = '' }: HighlightToggleProps) {
  return (
    <button type="button" aria-pressed={isOn} onPointerDown={(event) => event.stopPropagation()} onClick={onToggle} className={`${styles.onScan} ${className}`}>
      {isOn ? <Eye size={20} aria-hidden="true" /> : <EyeOff size={20} aria-hidden="true" />}
      Highlight
      <span className={styles.wideOnly} aria-hidden="true">
        <span className="opacity-80">(H)</span>
      </span>
    </button>
  );
}

interface HighlightButtonProps extends HighlightToggleProps {
  picture: Picture;
}

/** The toggle for a question. Not there for small things that only have an arrow. */
export default function HighlightButton({ picture, ...toggle }: HighlightButtonProps) {
  const highlight = useSyncExternalStore(picture.subscribe, () => picture.highlight, () => null);
  return highlight && !highlight.outlines ? null : <HighlightToggle {...toggle} />;
}

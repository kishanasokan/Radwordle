import { Volume2, VolumeX } from 'lucide-react';
import { useSound } from '@/hooks/useSound';
import styles from './anatomy.module.css';

/** The site's sound setting, on a scoreboard. */
export default function SoundToggle() {
  const { soundOn, toggleSound } = useSound();
  return (
    <button type="button" className={styles.plain} onClick={toggleSound} aria-label={soundOn ? 'Turn sound off' : 'Turn sound on'}>
      {soundOn ? <Volume2 size={24} /> : <VolumeX size={24} />}
    </button>
  );
}

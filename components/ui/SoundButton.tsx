'use client';

import { Volume2, VolumeX } from 'lucide-react';
import { useSound } from '@/hooks/useSound';
import IconButton from './IconButton';

/** Turns all game sounds on or off with one tap, and remembers it on this device. */
export default function SoundButton({ plain, className }: { plain?: boolean; className?: string }) {
  const { soundOn, toggleSound } = useSound();
  return (
    <IconButton label={soundOn ? 'Turn sound off' : 'Turn sound on'} onClick={toggleSound} plain={plain} className={className}>
      {soundOn ? <Volume2 size={22} /> : <VolumeX size={22} className="text-dim" />}
    </IconButton>
  );
}

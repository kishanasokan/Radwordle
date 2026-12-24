'use client';

import { useTransition, type ComponentProps } from 'react';
import { useRouter } from 'next/navigation';
import { Shuffle } from 'lucide-react';
import { pickRandomDay } from '@/lib/archiveSystems';
import Button from '../ui/Button';

interface RandomPuzzleButtonProps extends Pick<ComponentProps<typeof Button>, 'variant' | 'size'> {
  /** Whether there is a puzzle left to pick, in the chosen organ system if there is one. */
  hasPuzzlesLeft: boolean;
  className?: string;
  children: string;
}

/** Opens a past puzzle that the player hasn't finished. It is picked at the click, so it is never out of date. */
export default function RandomPuzzleButton({ hasPuzzlesLeft, className = '', children, ...rest }: RandomPuzzleButtonProps) {
  const router = useRouter();
  // While the puzzle is on its way, a second click must not open another
  const [isOpening, startOpening] = useTransition();

  const open = () => {
    const day = pickRandomDay();
    if (day !== null) startOpening(() => router.push(`/archive/${day}`));
  };

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <Button {...rest} icon={<Shuffle size={17} aria-hidden="true" />} disabled={!hasPuzzlesLeft || isOpening} onClick={open}>
        {children}
      </Button>
      {!hasPuzzlesLeft && <p className="text-center text-[13px] leading-[1.3] text-muted">You’ve finished every puzzle here</p>}
    </div>
  );
}

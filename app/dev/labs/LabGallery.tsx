'use client';

import { useState } from 'react';
import LabPanel from '@/components/featured/LabPanel';
import Bubble, { type BubbleState } from '@/components/ui/Bubble';
import Button from '@/components/ui/Button';
import type { SampleCard } from './sampleCards';

const STATES: { name: string; state: BubbleState }[] = [
  { name: 'No guess', state: 'current' },
  { name: 'Not quite', state: 'incorrect' },
  { name: 'Close', state: 'partial' },
  { name: 'Correct', state: 'correct' },
];

/** Lab cards on their own, inside clue bubbles as wide as on the game page. There is no game here. */
export default function LabGallery({ cards }: { cards: SampleCard[] }) {
  const [chosen, setChosen] = useState(0);
  const { state } = STATES[chosen];

  return (
    <main data-mode="featured" className="min-h-screen bg-ground text-white">
      <div className="actual-size mx-auto max-w-[1120px] px-5 py-5">
        <h1 className="font-baloo-2 text-[24px] font-extrabold leading-tight">Lab results card</h1>
        <p className="mt-2 text-[14px] text-muted">Bubble color after a guess</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {STATES.map(({ name }, i) => (
            <Button key={name} size="sm" variant={i === chosen ? 'purple' : 'quiet'} aria-pressed={i === chosen} onClick={() => setChosen(i)}>
              {name}
            </Button>
          ))}
        </div>
        <ul className="mt-6 grid grid-cols-1 items-start gap-x-10 gap-y-6 lg:grid-cols-[520px_520px]">
          {cards.map(({ title, panels }) => (
            <li key={title}>
              <h2 className="mb-2 text-[14px] font-semibold text-muted">{title}</h2>
              <ol>
                <Bubble state={state} marker={4} label="Clue 4" guess="Invented diagnosis">
                  <div className="py-1">
                    <LabPanel panels={panels} />
                  </div>
                </Bubble>
              </ol>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}

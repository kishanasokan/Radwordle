'use client';

import { useState, type ReactNode } from 'react';
import { Archive, BarChart3, BookOpen, Copy, ImageIcon, Info, Menu, MessageCircle, Share2, X } from 'lucide-react';
import Bubble from '@/components/ui/Bubble';
import Button from '@/components/ui/Button';
import GuessDistribution from '@/components/ui/GuessDistribution';
import IconButton from '@/components/ui/IconButton';
import ModalShell from '@/components/ui/ModalShell';
import Panel from '@/components/ui/Panel';
import SoundButton from '@/components/ui/SoundButton';
import StatRow from '@/components/ui/StatRow';
import Toast from '@/components/ui/Toast';
import ViewSwitch from '@/components/ui/ViewSwitch';
import { useSound } from '@/hooks/useSound';
import { SOUNDS, type SoundName } from '@/lib/sound';

const SURFACES = [
  ['ground', 'Page'],
  ['bar', 'Header, pop-ups'],
  ['bar-line', 'Header line'],
  ['panel', 'Menus, dropdown'],
  ['panel-2', 'Open bubble'],
  ['line', 'Borders'],
  ['hover', 'Hover'],
  ['muted', 'Quiet text'],
  ['dim', 'Empty numbers'],
];
const FIXED = [
  ['amber', 'Main action'],
  ['purple', 'Featured Case'],
  ['color-success', 'Correct'],
  ['color-warning', 'Close'],
  ['color-error', 'Wrong'],
];

const Section = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => (
  <section className="space-y-3">
    <h3 className="font-baloo-2 font-bold text-[20px] leading-tight">{title}</h3>
    {note && <p className="text-[14px] text-muted">{note}</p>}
    {children}
  </section>
);

const Swatches = ({ colors }: { colors: string[][] }) => (
  <ul className="grid grid-cols-3 sm:grid-cols-5 gap-x-2 gap-y-3">
    {colors.map(([token, use]) => (
      <li key={token} className="text-[12px] leading-tight text-muted">
        <span className="block h-11 mb-1.5 rounded-xl border-2 border-line" style={{ background: `var(--${token})` }} />
        {use}
      </li>
    ))}
  </ul>
);

const picture = <ImageIcon size={19} />;

/** Three steps of an invented game, so the animations can be replayed. */
function LiveBubbles() {
  const [step, setStep] = useState(0);
  return (
    <>
      <ol className="space-y-2.5" aria-live="polite">
        {step === 0 && (
          <Bubble key="first" state="current" marker={picture} label="First guess">
            Make your first guess from the image
          </Bubble>
        )}
        {step > 0 && (
          <Bubble key="first-done" state="incorrect" marker={picture} label="First guess" guess="Renal abscess" animate={step === 1}>
            First guess, from the image
          </Bubble>
        )}
        {step < 1 && <Bubble state="empty" marker={1} label="Hint 1" />}
        {step === 1 && (
          <Bubble key="hint1" state="current" marker={1} label="Hint 1" animate>
            58-year-old with poorly controlled type 2 diabetes
          </Bubble>
        )}
        {step > 1 && (
          <Bubble key="hint1-done" state="partial" marker={1} label="Hint 1" guess="Acute pyelonephritis" animate={step === 2}>
            58-year-old with poorly controlled type 2 diabetes
          </Bubble>
        )}
        {step < 2 && <Bubble state="empty" marker={2} label="Hint 2" />}
        {step === 2 && (
          <Bubble key="hint2" state="current" marker={2} label="Hint 2" animate>
            Four days of fever, vomiting and left flank pain
          </Bubble>
        )}
        {step === 3 && (
          <Bubble key="hint2-done" state="correct" marker={2} label="Hint 2" guess="Emphysematous pyelonephritis" animate>
            Four days of fever, vomiting and left flank pain
          </Bubble>
        )}
      </ol>
      <Button variant="quiet" onClick={() => setStep((step + 1) % 4)}>
        {['Wrong guess', 'Close guess', 'Correct guess', 'Start again'][step]}
      </Button>
    </>
  );
}

const SOUND_LABELS: Record<SoundName, string> = {
  tap: 'Tap',
  wrong: 'Not quite',
  close: 'Close',
  hint: 'New hint',
  correct: 'Correct',
  lose: 'Out of guesses',
  results: 'Results',
};

function Sounds() {
  const { play } = useSound();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <SoundButton />
      {(Object.keys(SOUNDS) as SoundName[]).map((name) => (
        <Button key={name} variant="quiet" onClick={() => play(name)}>
          {SOUND_LABELS[name]}
        </Button>
      ))}
    </div>
  );
}

function Theme({ mode, title }: { mode?: 'featured'; title: string }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [view, setView] = useState('daily');

  return (
    <main data-mode={mode} className="flex-1 min-w-0 bg-ground text-white px-5 py-8 sm:px-10">
      <div className="max-w-[540px] mx-auto space-y-10">
        <h2 className="font-baloo-2 font-extrabold text-[30px] leading-tight">{title}</h2>

        <Section title="Colors">
          <Swatches colors={SURFACES} />
          <Swatches colors={FIXED} />
        </Section>

        <Section title="Buttons" note="Press one: it moves down into its edge.">
          <div className="flex flex-wrap gap-3">
            <Button icon={<Share2 size={17} />}>Share</Button>
            <Button variant="purple">Featured Case</Button>
            <Button variant="quiet" icon={<Copy size={16} />}>
              Copy
            </Button>
            <Button variant="pale" icon={<BookOpen size={17} />}>
              Learn More
            </Button>
            <Button variant="red">Delete</Button>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
            <Button disabled>Disabled</Button>
          </div>
        </Section>

        <Section title="Icon buttons">
          <div className="flex gap-2">
            <IconButton label="Menu">
              <Menu size={22} />
            </IconButton>
            <IconButton label="About">
              <Info size={22} />
            </IconButton>
            <IconButton label="Feedback">
              <MessageCircle size={21} />
            </IconButton>
            <IconButton label="Close" plain>
              <X size={22} />
            </IconButton>
          </div>
        </Section>

        <Section title="Sounds" note="The first button turns them all on or off.">
          <Sounds />
        </Section>

        <Section title="Bubbles" note="Every state a hint can be in.">
          <ol className="space-y-2.5">
            <Bubble state="incorrect" marker={picture} label="First guess" guess="Renal abscess">
              First guess, from the image
            </Bubble>
            <Bubble state="partial" marker={1} label="Hint 1" guess="Acute pyelonephritis">
              58-year-old with poorly controlled type 2 diabetes
            </Bubble>
            <Bubble state="correct" marker={2} label="Hint 2" guess="Emphysematous pyelonephritis">
              Four days of fever, vomiting and left flank pain
            </Bubble>
            <Bubble state="current" marker={3} label="Hint 3">
              Urine culture grows E. coli
            </Bubble>
            <Bubble state="open" marker={4} label="Hint 4">
              There is gas inside the left kidney
            </Bubble>
            <Bubble state="empty" marker={5} label="Hint 5" />
          </ol>
        </Section>

        <Section title="Bubbles in motion" note="Tap the button to play each step.">
          <LiveBubbles />
        </Section>

        <Section title="Switch">
          <ViewSwitch
            label="Example"
            options={[
              { value: 'daily', label: 'Daily' },
              { value: 'featured', label: 'Featured Case', purple: true },
            ]}
            value={view}
            onChange={setView}
          />
        </Section>

        <Section title="Statistics">
          <Panel card className="p-5 space-y-6">
            <StatRow
              stats={[
                { label: 'Played', value: 40 },
                { label: 'Win %', value: 98 },
                { label: 'Streak', value: 17 },
                { label: 'Max Streak', value: 22 },
              ]}
            />
            <GuessDistribution distribution={{ 1: 6, 2: 14, 3: 11, 4: 6, 5: 2 }} highlight={3} />
          </Panel>
        </Section>

        <Section title="Messages">
          <div className="flex flex-wrap gap-3">
            <Toast tone="correct">Correct!</Toast>
            <Toast tone="partial">Close!</Toast>
            <Toast tone="incorrect">Not quite - try again</Toast>
            <Toast tone="neutral">Results copied to clipboard!</Toast>
          </div>
        </Section>

        <Section title="Menu">
          <Panel floating className="w-[230px] py-2 font-baloo-2 font-bold text-[16px]">
            {[
              { name: 'Archive', icon: <Archive size={18} />, color: 'text-amber' },
              { name: 'Stats', icon: <BarChart3 size={18} />, color: '' },
              { name: 'About', icon: <Info size={18} />, color: '' },
            ].map(({ name, icon, color }) => (
              <button key={name} type="button" className={`flex items-center gap-3 w-full min-h-11 px-4 cursor-pointer hover:bg-hover ${color}`}>
                {icon}
                {name}
              </button>
            ))}
          </Panel>
        </Section>

        <Section title="Pop-up">
          <Button variant="quiet" onClick={() => setModalOpen(true)}>
            Open a pop-up
          </Button>
          {modalOpen && (
            <ModalShell showClose ariaLabel="Example pop-up" onClose={() => setModalOpen(false)}>
              <h2 className="text-[28px] font-extrabold text-center mb-3">Congratulations!</h2>
              <p className="font-sans text-[15px] leading-relaxed text-center text-muted mb-5">
                Results, stats and feedback all open in this frame.
              </p>
              <Button size="lg" className="w-full" onClick={() => setModalOpen(false)}>
                Done
              </Button>
            </ModalShell>
          )}
        </Section>
      </div>
    </main>
  );
}

export default function UiGallery() {
  return (
    <div className="actual-size flex flex-col lg:flex-row min-h-screen">
      <Theme title="Daily" />
      <Theme mode="featured" title="Featured Case" />
    </div>
  );
}

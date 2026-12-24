'use client';

import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Check, CloudCheck, CloudUpload, Download } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useConnection } from '@/hooks/useConnection';
import { useSound } from '@/hooks/useSound';
import { downloadText } from '@/lib/share';
import { connectWithCode, createCode, disconnect, lookUpCode, type Failed } from '@/lib/sync/connect';
import { deleteProgress, getCopy, removeDevice, renameCode, replaceCode } from '@/lib/sync/manage';
import { readOwnStatistics } from '@/lib/sync/ownStatistics';
import type { SavedProgress, SyncDevice } from '@/lib/sync/saved';
import ChooseProgress from './ChooseProgress';
import CodeName from './CodeName';
import Confirm from './Confirm';
import Connected, { type ConnectedAction } from './Connected';
import NewCode from './NewCode';
import NotConnected from './NotConnected';
import Step from './Step';
import { describeStats, FAILURES, formatDay, KEPT_MS } from './words';

type StepState =
  /** Whatever this device is: connected or not. */
  | { name: 'home'; notice?: string }
  | { name: 'create' }
  | { name: 'choose'; code: string; saved: SavedProgress }
  /** The only time that a code is shown, so nothing but the player's own button takes this away. */
  | { name: 'code'; code: string; isReplaced: boolean }
  | { name: 'rename' | 'replace' | 'disconnect' }
  | { name: 'delete'; hasCopy?: boolean }
  | { name: 'remove'; device: SyncDevice };

/** Whether a step is for a connected device. The others are for both. */
const FOR_CONNECTED: Partial<Record<StepState['name'], boolean>> = {
  create: false, choose: false, rename: true, replace: true, disconnect: true, delete: true, remove: true,
};
const HOME: StepState = { name: 'home' };

/**
 * The Save progress page (FEATURED_PLAN.md §9.7): one step at a time, in one column. What the device and
 * the server do is in lib/sync/connect.ts and manage.ts. The Google buttons come with S05.
 */
export default function SavePage() {
  const connection = useConnection();
  const { play } = useSound();
  const [step, setStep] = useState<StepState>(HOME);
  const [hasMoved, setHasMoved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isRunning = useRef(false);

  const go = (next: StepState) => {
    setStep(next);
    setHasMoved(true);
    setProblem(null);
  };
  /** For a button that only opens or closes a step. */
  const open = (next: StepState) => {
    if (isRunning.current) return;
    play('tap');
    go(next);
  };
  /** One request at a time. When it fails, the step stays and says why. */
  const run = async <Result extends { ok: true }>(request: () => Promise<Result | Failed>, onDone: (result: Result) => void) => {
    if (isRunning.current) return;
    isRunning.current = true;
    setIsBusy(true);
    setProblem(null);
    const result = await request();
    isRunning.current = false;
    setIsBusy(false);
    if (result.ok) onDone(result as Result);
    else if ((result as Failed).reason === 'disconnected') go({ name: 'home', notice: FAILURES.disconnected });
    else setProblem(FAILURES[(result as Failed).reason]);
  };

  // The server can't know what this device is
  if (connection === undefined) return null;

  // Another tab can have connected or disconnected this device. During a request the step waits for its end
  const isFor = FOR_CONNECTED[step.name];
  const shown = isFor === undefined || isFor === (connection !== null) || isBusy ? step : HOME;
  const same = { isBusy, problem, onBack: () => open(HOME) };
  const frame = (title: string, children: ReactNode, rest: Partial<ComponentProps<typeof Step>> = {}) => (
    <Step key={`${shown.name} ${shown.name === 'home' && connection !== null}`} title={title} takesFocus={hasMoved} {...rest}>
      {children}
    </Step>
  );
  const ownStats = () => describeStats(readOwnStatistics().daily);

  switch (shown.name) {
    case 'home':
      return connection
        ? frame('Your progress is saved', (
            <Connected connection={connection} onAction={(action: ConnectedAction) => open(typeof action === 'string' ? { name: action } : { name: 'remove', device: action.remove })} />
          ), { icon: <CloudCheck size={30} />, notice: shown.notice })
        : frame('Save your progress', (
            <NotConnected
              isBusy={isBusy}
              problem={problem}
              onCreate={() => open({ name: 'create' })}
              onCode={(code) => run(() => lookUpCode(code), ({ saved }) => go({ name: 'choose', code, saved }))}
            />
          ), { icon: <CloudUpload size={30} />, notice: shown.notice });

    case 'create':
      return frame('Create a code', (
        <CodeName
          {...same}
          action="Create my code"
          busyAction="Saving your progress…"
          onSubmit={(name) => run(() => createCode(name), ({ code }) => go({ name: 'code', code, isReplaced: false }))}
        >
          Pick a word you’ll recognize, such as a nickname. We add 12 characters that keep it safe.
        </CodeName>
      ));

    case 'code':
      return frame(shown.isReplaced ? 'Your new sync code' : 'Your sync code', (
        <NewCode
          code={shown.code}
          onDone={() => open({ name: 'home', notice: shown.isReplaced ? 'Your old code doesn’t work any more.' : 'This device is connected.' })}
        />
      ));

    case 'choose': {
      const { code, saved } = shown;
      return frame(saved.deletedAt === null ? 'Combine your progress?' : 'Bring your progress back?', (
        <ChooseProgress
          {...same}
          saved={saved}
          onChoose={(onlySaved) =>
            run(
              () => connectWithCode(code, { onlySaved, restore: saved.deletedAt !== null }),
              () => go({ name: 'home', notice: 'This device is connected.' })
            )
          }
        />
      ));
    }

    case 'rename':
      return frame('Change your code', (
        <CodeName
          {...same}
          current={connection?.saved.codeName ?? ''}
          action="Save"
          busyAction="Saving…"
          onSubmit={(name) => run(() => renameCode(name), () => go({ name: 'home', notice: `Your code now starts with ${name}.` }))}
        >
          Only this part changes. The last 12 characters stay the same, so a code you wrote down keeps working.
        </CodeName>
      ));

    case 'replace':
      return frame('Make a new code?', (
        <Confirm
          {...same}
          action="Make a new code"
          busyAction="Making a new code…"
          // An answer that got lost can have ended the old code
          problem={problem && `${problem} Your old code may not work any more, so make a new one then.`}
          onConfirm={() => run(replaceCode, ({ code }) => go({ name: 'code', code, isReplaced: true }))}
        >
          <p>Your old code stops working right away.</p>
          <p>Devices that are connected stay connected.</p>
        </Confirm>
      ));

    case 'remove': {
      const { id, name } = shown.device;
      return frame(`Remove ${name}?`, (
        <Confirm
          {...same}
          action="Remove"
          busyAction="Removing…"
          onConfirm={() => run(() => removeDevice(id), () => go({ name: 'home', notice: `${name} was removed.` }))}
        >
          <p>That device goes back to its own stats. The games it saved stay in your progress.</p>
          <p>Your code can connect it again. If someone else has that device or your code, make a new code too.</p>
        </Confirm>
      ));
    }

    case 'disconnect':
      return frame('Disconnect this device?', (
        <Confirm
          {...same}
          action="Disconnect"
          busyAction="Disconnecting…"
          onConfirm={() => run(disconnect, () => go({ name: 'home', notice: 'This device is disconnected and shows its own stats again.' }))}
        >
          <p>This device goes back to its own stats: {ownStats()}. Your saved progress stays.</p>
          <p>Days you finished on another device stay marked as played here. To connect again, you need your code.</p>
          {connection?.saved.devices.length === 1 && (
            <p>
              <strong>This is your only connected device.</strong> If you’ve lost your code, make a new one first. Without it, nobody can open your saved progress.
            </p>
          )}
        </Confirm>
      ));

    case 'delete':
      return frame('Delete saved progress?', (
        <Confirm
          {...same}
          isRed
          action="Delete saved progress"
          busyAction="Deleting…"
          onConfirm={() =>
            run(deleteProgress, () =>
              go({ name: 'home', notice: `Your saved progress is deleted. Until ${formatDay(Date.now() + KEPT_MS)}, your code can bring it back.` })
            )
          }
        >
          <p>Every device goes back to its own stats, and your combined numbers are lost. This device: {ownStats()}.</p>
          <p>For 30 days, typing your code here brings everything back. After that it’s erased.</p>
          <p>You can keep a copy of your games and stats as a file. The site can’t read it back in.</p>
          <Button
            variant="quiet"
            icon={shown.hasCopy ? <Check size={18} aria-hidden="true" /> : <Download size={18} aria-hidden="true" />}
            aria-disabled={isBusy}
            onClick={() =>
              run(getCopy, ({ text }) => {
                downloadText('radiordle-progress.json', text, 'application/json');
                setStep({ name: 'delete', hasCopy: true });
              })
            }
          >
            {shown.hasCopy ? 'Copy downloaded' : 'Download a copy'}
          </Button>
        </Confirm>
      ));
  }
}

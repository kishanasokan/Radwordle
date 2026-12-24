'use client';

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Check, CloudCheck, CloudUpload, Download } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useConnection } from '@/hooks/useConnection';
import { useSound } from '@/hooks/useSound';
import { downloadText } from '@/lib/share';
import { connectWithCode, connectWithGoogle, createCode, createWithGoogle, disconnect, lookUpCode, lookUpGoogle, startGoogle, type Failed } from '@/lib/sync/connect';
import { addGoogle, combineWithGoogle, deleteProgress, getCopy, removeDevice, renameCode, replaceCode } from '@/lib/sync/manage';
import { readOwnStatistics } from '@/lib/sync/ownStatistics';
import type { SavedProgress, SyncDevice } from '@/lib/sync/saved';
import { getConnection } from '@/lib/sync/state';
import BackFromGoogle from './BackFromGoogle';
import ChooseProgress from './ChooseProgress';
import CodeName from './CodeName';
import CombineProfiles from './CombineProfiles';
import Confirm from './Confirm';
import Connected, { type ConnectedAction } from './Connected';
import NewCode from './NewCode';
import NotConnected from './NotConnected';
import SaveWithGoogle from './SaveWithGoogle';
import Step from './Step';
import { describeKeys, describeStats, FAILURES, formatDay, GOOGLE_FAILURES, KEPT_MS } from './words';

type StepState =
  /** Whatever this device is: connected or not. */
  | { name: 'home'; notice?: string }
  | { name: 'create' }
  /** Without a code, a Google account opened it. */
  | { name: 'choose'; saved: SavedProgress; code?: string; hint?: string }
  /** Back from Google, and asking the server what is saved with the account. */
  | { name: 'google' }
  /** Nothing is, and this device isn't connected. */
  | { name: 'save-google'; hint: string }
  /** The account opens other progress than the one this device is connected to. */
  | { name: 'combine'; hint: string; saved: SavedProgress }
  /** The only time that a code is shown, so nothing but the player's own button takes this away. */
  | { name: 'code'; code: string; title?: string; doneNotice?: string }
  | { name: 'rename' | 'replace' | 'add-code' | 'disconnect' }
  | { name: 'delete'; hasCopy?: boolean }
  | { name: 'remove'; device: SyncDevice };

/** Whether a step is for a connected device. The others are for both. */
const FOR_CONNECTED: Partial<Record<StepState['name'], boolean>> = {
  create: false, choose: false, 'save-google': false,
  combine: true, rename: true, replace: true, 'add-code': true, disconnect: true, delete: true, remove: true,
};
const HOME: StepState = { name: 'home' };
const CONNECTED: StepState = { name: 'home', notice: 'This device is connected.' };
const describeAdded = (hint: string) => `${hint} can open your progress now.`;

/** The page as it opens. Google sends the player back to /sync?google=done, or with what went wrong. */
function getFirstStep(): StepState {
  const result = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('google');
  if (result === 'done') return { name: 'google' };
  return result && Object.hasOwn(GOOGLE_FAILURES, result) ? { name: 'home', notice: GOOGLE_FAILURES[result] } : HOME;
}

/**
 * The Save progress page (FEATURED_PLAN.md §9.7): one step at a time, in one column. What the device and
 * the server do is in lib/sync/connect.ts and manage.ts. Without `hasGoogle` nothing mentions Google.
 */
export default function SavePage({ hasGoogle }: { hasGoogle: boolean }) {
  const connection = useConnection();
  const { play } = useSound();
  const [step, setStep] = useState(() => (hasGoogle ? getFirstStep() : HOME));
  const [hasMoved, setHasMoved] = useState(step !== HOME);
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
    if (result.ok) return onDone(result as Result);
    const { reason } = result as Failed;
    if (reason === 'disconnected' || reason === 'sign-in-again') go({ name: 'home', notice: FAILURES[reason] });
    // Such as after an answer that got lost: the account may already have this progress
    else if (reason === 'changed' && step.name !== 'google') go({ name: 'google' });
    else setProblem(FAILURES[reason]);
  };

  const goToGoogle = () => {
    if (isRunning.current) return;
    play('tap');
    void run(startGoogle, () => {});
  };
  /** Finds out what is saved with the account that has just signed in, and asks what to do with it. */
  const lookUpAccount = () =>
    void run(lookUpGoogle, ({ hint, saved }) => {
      const own = getConnection()?.saved;
      if (!own) return go(saved ? { name: 'choose', hint, saved } : { name: 'save-google', hint });
      // createdAt is all that tells two profiles apart on a device
      if (saved && saved.createdAt !== own.createdAt) return go({ name: 'combine', hint, saved });
      void run(addGoogle, () => go({ name: 'home', notice: describeAdded(hint) }));
    });

  // Without ?google=…, opening the page again doesn't start anything
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('google')) window.history.replaceState(null, '', window.location.pathname);
  }, []);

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
  const keys = connection ? describeKeys(connection.saved) : '';

  switch (shown.name) {
    case 'home':
      return connection
        ? frame('Your progress is saved', (
            <Connected
              connection={connection}
              hasGoogle={hasGoogle}
              isBusy={isBusy}
              problem={problem}
              onAction={(action: ConnectedAction) => open(typeof action === 'string' ? { name: action } : { name: 'remove', device: action.remove })}
              onGoogle={goToGoogle}
            />
          ), { icon: <CloudCheck size={30} />, notice: shown.notice })
        : frame('Save your progress', (
            <NotConnected
              hasGoogle={hasGoogle}
              isBusy={isBusy}
              problem={problem}
              onGoogle={goToGoogle}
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
          onSubmit={(name) => run(() => createCode(name), ({ code }) => go({ name: 'code', code }))}
        >
          Pick a word you’ll recognize, such as a nickname. We add 12 characters that keep it safe.
        </CodeName>
      ));

    case 'code':
      return frame(shown.title ?? 'Your sync code', (
        <NewCode
          code={shown.code}
          onDone={() => open(shown.doneNotice ? { name: 'home', notice: shown.doneNotice } : CONNECTED)}
        />
      ));

    case 'google':
      return frame('Continue with Google', <BackFromGoogle {...same} onLookUp={lookUpAccount} />);

    case 'save-google':
      return frame('Save your progress with Google?', (
        <SaveWithGoogle {...same} hint={shown.hint} onSave={() => run(createWithGoogle, () => go(CONNECTED))} onOtherAccount={goToGoogle} />
      ));

    case 'combine': {
      const { hint, saved } = shown;
      return frame(saved.deletedAt === null ? 'Combine both?' : 'Bring this progress back?', connection && (
        <CombineProfiles
          {...same}
          own={connection.saved}
          other={saved}
          hint={hint}
          onCombine={() => run(combineWithGoogle, () => go({ name: 'home', notice: 'Everything is combined now.' }))}
          onStartOver={() => run(() => addGoogle({ startOver: true }), () => go({ name: 'home', notice: describeAdded(hint) }))}
        />
      ));
    }

    case 'choose': {
      const { code, hint, saved } = shown;
      const onDone = () => go(CONNECTED);
      return frame(saved.deletedAt === null ? 'Combine your progress?' : 'Bring your progress back?', (
        <ChooseProgress
          {...same}
          saved={saved}
          hint={hint}
          onChoose={(onlySaved) => {
            const options = { onlySaved, restore: saved.deletedAt !== null };
            void run(() => (code === undefined ? connectWithGoogle(options) : connectWithCode(code, options)), onDone);
          }}
          onStartOver={code === undefined && saved.deletedAt !== null ? () => run(() => createWithGoogle({ startOver: true }), onDone) : undefined}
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

    case 'add-code':
      return frame('Create a code', (
        <CodeName
          {...same}
          action="Create my code"
          busyAction="Making your code…"
          onSubmit={(name) => run(() => replaceCode(name), ({ code }) => go({ name: 'code', code, doneNotice: 'Your code can open your progress now.' }))}
        >
          Pick a word you’ll recognize, such as a nickname. We add 12 characters that keep it safe.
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
          onConfirm={() => run(() => replaceCode(), ({ code }) => go({ name: 'code', code, title: 'Your new sync code', doneNotice: 'Your old code doesn’t work any more.' }))}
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
          <p>
            You can connect it again with {keys}.{connection?.saved.codeName && ' If someone else has that device or your code, make a new code too.'}
          </p>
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
          <p>Days you finished on another device stay marked as played here. To connect again, you need {keys}.</p>
          {connection?.saved.devices.length === 1 && !connection.saved.googleHint && (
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
              go({ name: 'home', notice: `Your saved progress is deleted. Until ${formatDay(Date.now() + KEPT_MS)}, ${keys} can bring it back.` })
            )
          }
        >
          <p>Every device goes back to its own stats, and your combined numbers are lost. This device: {ownStats()}.</p>
          <p>For 30 days, you can bring everything back here with {keys}. After that it’s erased.</p>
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

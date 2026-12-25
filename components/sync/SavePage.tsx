'use client';

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Check, CloudCheck, CloudUpload, Download } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useConnection } from '@/hooks/useConnection';
import { useSound } from '@/hooks/useSound';
import { downloadText } from '@/lib/share';
import { connectWithGoogle, createWithGoogle, disconnect, lookUpGoogle, startGoogle, type Failed } from '@/lib/sync/connect';
import { addGoogle, combineWithGoogle, deleteProgress, getCopy, removeAccount, removeDevice } from '@/lib/sync/manage';
import { hasOwnProgress, readOwnStatistics } from '@/lib/sync/ownStatistics';
import type { SavedProgress, SyncAccount, SyncDevice } from '@/lib/sync/saved';
import { getConnection } from '@/lib/sync/state';
import AddAccount from './AddAccount';
import BackFromGoogle from './BackFromGoogle';
import ChooseProgress from './ChooseProgress';
import CombineProfiles from './CombineProfiles';
import Confirm from './Confirm';
import Connected, { type ConnectedAction } from './Connected';
import NotConnected from './NotConnected';
import SaveWithGoogle from './SaveWithGoogle';
import Step from './Step';
import { describeAccounts, describeStats, FAILURES, formatDay, GOOGLE_FAILURES, KEPT_MS } from './words';

type StepState =
  /** Whatever this device is: connected or not. */
  | { name: 'home'; notice?: string }
  /** The account has saved progress, and this device has games of its own. */
  | { name: 'choose'; hint: string; saved: SavedProgress }
  /** The account has nothing saved yet. */
  | { name: 'save'; hint: string }
  /** Back from Google: asks the server what is saved with the account, and syncs when there is nothing to choose. */
  | { name: 'google' }
  /** The account opens other progress than the one this device is connected to. */
  | { name: 'combine'; hint: string; saved: SavedProgress }
  | { name: 'add-account' | 'disconnect' }
  | { name: 'delete'; hasCopy?: boolean }
  | { name: 'remove'; device: SyncDevice }
  | { name: 'remove-account'; account: SyncAccount };

/** Whether a step is for a connected device. The others are for both. */
const FOR_CONNECTED: Partial<Record<StepState['name'], boolean>> = {
  choose: false, save: false,
  combine: true, 'add-account': true, disconnect: true, delete: true, remove: true, 'remove-account': true,
};
const HOME: StepState = { name: 'home' };
const describeSynced = (hint: string) => `This device is synced with ${hint}.`;
const describeAdded = (hint: string) => `${hint} can open your progress now.`;

/** The page as it opens. Google sends the player back to /sync?google=done, or with what went wrong. */
function getFirstStep(): StepState {
  const result = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('google');
  if (result === 'done') return { name: 'google' };
  return result && Object.hasOwn(GOOGLE_FAILURES, result) ? { name: 'home', notice: GOOGLE_FAILURES[result] } : HOME;
}

/**
 * The Save progress page (FEATURED_PLAN.md §9.7): one step at a time, in one column. What the device and
 * the server do is in lib/sync/connect.ts and manage.ts.
 */
export default function SavePage() {
  const connection = useConnection();
  const { play } = useSound();
  const [step, setStep] = useState(getFirstStep);
  const [hasMoved, setHasMoved] = useState(step !== HOME);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isRunning = useRef(false);
  /** The player saves with an account that had nothing, so whatever it has after a lost answer is from this device. */
  const isNewAccount = useRef(false);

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
    if (reason === 'disconnected' || reason === 'already-connected' || reason === 'sign-in-again') go({ name: 'home', notice: FAILURES[reason] });
    // Such as after an answer that got lost: the account may already have this progress
    else if (reason === 'changed' && ['save', 'choose', 'combine'].includes(step.name)) go({ name: 'google' });
    else setProblem(FAILURES[reason]);
  };

  const goToGoogle = () => {
    if (isRunning.current) return;
    play('tap');
    void run(startGoogle, () => {});
  };
  /** Finds out what is saved with the account that has just signed in. Asks only when there is something to choose. */
  const lookUpAccount = () =>
    void run(lookUpGoogle, ({ hint, saved }) => {
      const own = getConnection()?.saved;
      if (!own) {
        const onDone = () => go({ name: 'home', notice: describeSynced(hint) });
        if (!saved) return go({ name: 'save', hint });
        if (isNewAccount.current || (saved.deletedAt === null && !hasOwnProgress())) return void run(() => connectWithGoogle({ onlySaved: false }), onDone);
        return go({ name: 'choose', hint, saved });
      }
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
  const accounts = connection ? describeAccounts(connection.saved) : '';

  switch (shown.name) {
    case 'home':
      return connection
        ? frame('Your progress is saved', (
            <Connected
              connection={connection}
              onAction={(action: ConnectedAction) => {
                if (typeof action === 'string') return open({ name: action });
                open('remove' in action ? { name: 'remove', device: action.remove } : { name: 'remove-account', account: action.removeAccount });
              }}
            />
          ), { icon: <CloudCheck size={30} />, notice: shown.notice })
        : frame('Save your progress', (
            <NotConnected isBusy={isBusy} problem={problem} onGoogle={goToGoogle} />
          ), { icon: <CloudUpload size={30} />, notice: shown.notice });

    case 'google':
      return frame('Continue with Google', <BackFromGoogle {...same} onLookUp={lookUpAccount} />);

    case 'add-account':
      return frame('Use another account too', <AddAccount {...same} onGoogle={goToGoogle} />);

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

    case 'save': {
      const { hint } = shown;
      const save = () => {
        isNewAccount.current = true;
        void run(createWithGoogle, () => go({ name: 'home', notice: describeSynced(hint) }));
      };
      return frame('Save your progress with Google?', <SaveWithGoogle {...same} hint={hint} onSave={save} onOtherAccount={goToGoogle} />);
    }

    case 'choose': {
      const { hint, saved } = shown;
      const onDone = () => go({ name: 'home', notice: describeSynced(hint) });
      return frame(saved.deletedAt === null ? 'Combine your progress?' : 'Bring your progress back?', (
        <ChooseProgress
          {...same}
          saved={saved}
          hint={hint}
          onChoose={(onlySaved) => run(() => connectWithGoogle({ onlySaved, restore: saved.deletedAt !== null }), onDone)}
          onStartOver={() => run(() => createWithGoogle({ startOver: true }), onDone)}
        />
      ));
    }

    case 'remove-account': {
      const { id, hint } = shown.account;
      return frame(`Remove ${hint}?`, (
        <Confirm
          {...same}
          action="Remove"
          busyAction="Removing…"
          onConfirm={() => run(() => removeAccount(id), () => go({ name: 'home', notice: `${hint} was removed.` }))}
        >
          <p>That account can’t open your progress any more. Your games, your stats and your synced devices stay.</p>
        </Confirm>
      ));
    }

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
          <p>You can sync it again with {accounts}.</p>
        </Confirm>
      ));
    }

    case 'disconnect':
      return frame('Stop syncing this device?', (
        <Confirm
          {...same}
          action="Stop syncing"
          busyAction="Stopping…"
          onConfirm={() => run(disconnect, () => go({ name: 'home', notice: 'This device has stopped syncing and shows its own stats again.' }))}
        >
          <p>This device goes back to its own stats: {ownStats()}. Your saved progress stays.</p>
          <p>Days you finished on another device stay marked as played here. To sync again, continue with {accounts}.</p>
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
              go({ name: 'home', notice: `Your saved progress is deleted. Until ${formatDay(Date.now() + KEPT_MS)}, ${accounts} can bring it back.` })
            )
          }
        >
          <p>Every device goes back to its own stats, and your combined numbers are lost. This device: {ownStats()}.</p>
          <p>For 30 days, you can bring everything back here with {accounts}. After that it’s erased.</p>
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

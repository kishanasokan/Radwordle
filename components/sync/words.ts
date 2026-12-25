import type { Failure } from '@/lib/sync/connect';
import type { SavedProgress } from '@/lib/sync/saved';

/** What the Save progress page says about times, numbers and things that go wrong. */

export const FAILURES: Record<Failure, string> = {
  unreachable: 'Can’t reach the server. Your games are safe on this device. Try again later.',
  storage: 'This browser is out of space or doesn’t let sites save anything, so it can’t sync. Nothing has changed.',
  'already-connected': 'This device is already synced.',
  'sign-in-again': 'That sign-in has run out. Continue with Google again.',
  changed: 'Your saved progress has changed in the meantime. Try again.',
  disconnected: 'This device isn’t synced any more. To see your saved progress, sync it again.',
};

/** What Google sent the player back with, when that isn't an account. */
export const GOOGLE_FAILURES: Record<string, string> = {
  cancelled: 'You didn’t sign in with Google. Nothing has changed.',
  failed: 'Signing in with Google didn’t work. Nothing has changed. Try again.',
};

/** What opens the saved progress on another device, or after this one stops syncing or the progress is deleted. */
export const describeAccounts = ({ accounts }: Pick<SavedProgress, 'accounts'>) =>
  accounts.length > 1 ? 'one of your Google accounts' : 'your Google account';

const MINUTE = 60 * 1000;
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 24 * 60 * MINUTE],
  ['hour', 60 * MINUTE],
  ['minute', MINUTE],
];
const format = new Intl.RelativeTimeFormat('en-US');

/** "2 minutes ago". The clocks of the server and this device can differ, so the future is "just now" too. */
export function timeAgo(time: number, now: number): string {
  const unit = UNITS.find(([, length]) => now - time >= length);
  return unit ? format.format(-Math.floor((now - time) / unit[1]), unit[0]) : 'just now';
}

export const formatDay = (time: number) => new Date(time).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

/** How long deleted progress can be brought back. */
export const KEPT_MS = 30 * 24 * 60 * MINUTE;

export const describeStats = ({ gamesPlayed, currentStreak }: { gamesPlayed: number; currentStreak: number }) =>
  `${gamesPlayed} played, streak ${currentStreak}`;

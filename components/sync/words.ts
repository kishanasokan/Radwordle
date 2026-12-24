import type { Failure } from '@/lib/sync/connect';

/** What the Save progress page says about times, numbers and things that go wrong. */

export const FAILURES: Record<Failure, string> = {
  unreachable: 'Can’t reach the server. Your games are safe on this device. Try again later.',
  storage: 'This browser is out of space or doesn’t let sites save anything, so it can’t connect. Nothing has changed.',
  'wrong-code': 'That code didn’t work. Check it and try again.',
  deleted: 'This progress was deleted. Type the code again to bring it back.',
  'too-many-tries': 'That was too many tries. Wait 15 minutes, then try again.',
  'wrong-name': 'Use 3 to 20 letters, numbers or hyphens. Start and end with a letter or number.',
  'already-connected': 'This device is already connected.',
  disconnected: 'This device isn’t connected any more. To see your saved progress, type your code.',
};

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

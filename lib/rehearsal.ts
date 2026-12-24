/**
 * The launch rehearsal: the finished site on a private address, for testing on real devices. It has its own
 * copy of the database, so nothing played there reaches real players. It differs from the live site in three
 * ways:
 * - Its days run ahead, so that the day in FIRST_DAY is the launch Sunday.
 * - The archive also opens puzzles that aren't out yet.
 * - A password is needed to open it (proxy.ts).
 *
 * All of this is only on the rehearsal's own branch, which must never be merged. next.config.ts makes sure
 * that the branch can't be built for the live website or with the live database.
 */
export const IS_REHEARSAL = process.env.NEXT_PUBLIC_REHEARSAL === '1';

/** The real date, in New York, that is played as the launch Sunday. */
const FIRST_DAY = '2026-12-24';
const LAUNCH_SUNDAY = '2027-01-17';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const DAYS_AHEAD = IS_REHEARSAL ? (Date.parse(LAUNCH_SUNDAY) - Date.parse(FIRST_DAY)) / DAY_MS : 0;

/** Later than any puzzle. */
const NO_LIMIT = 100_000;

/** The last day whose puzzles can be opened: today, and in the rehearsal any day. */
export const lastOpenDay = (today: number) => (IS_REHEARSAL ? NO_LIMIT : today);

import { dayNumberToDate, weekStart } from '@/lib/gameLogic';
import type { CaseStatus } from './caseDatabase';
import { PuzzleFileError } from './loadPuzzles';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DAY_ZERO = Date.UTC(2025, 11, 29);

/** `Sun, Jan 17, 2027` */
export const formatDay = (day: number) =>
  dayNumberToDate(day).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

/** The day number of a Sunday written as `2027-01-17`. */
export function parseSunday(text: string): number {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(text) ? Date.parse(`${text}T00:00:00Z`) : NaN;
  // The second check catches dates such as 2027-02-30, which would move on to March.
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== text) {
    throw new PuzzleFileError(`"${text}" isn't a date. Write it as 2027-01-17.`);
  }
  const day = (time - DAY_ZERO) / MS_PER_DAY;
  if (weekStart(day) !== day) throw new PuzzleFileError(`${formatDay(day)} isn't a Sunday. The Sunday before it is ${formatDay(weekStart(day))}.`);
  return day;
}

/** Out already, so its date and number must never change. */
export const isOut = (item: CaseStatus, today: number) => item.status === 'retired' || (item.status === 'scheduled' && item.release_day! <= today);

export interface ScheduleRow {
  item: CaseStatus;
  /** Also the case number. */
  week: number;
  day: number;
  change: 'out' | 'same' | 'new' | 'moved';
}

export interface SchedulePlan {
  /** In order of date. */
  rows: ScheduleRow[];
  /** Cases that get no date, with the reason. */
  left: { item: CaseStatus; reason: string }[];
}

/**
 * Gives each uploaded case the Sunday and number of its week. Before the first case is out, the start can
 * be any Sunday from today on. After that it must stay the same, so later batches keep counting from it.
 */
export function planSchedule(cases: CaseStatus[], weeks: Map<number, number>, startDay: number, today: number): SchedulePlan {
  const out = cases.filter((item) => isOut(item, today));
  const known = out.find((item) => item.release_day !== null && item.case_number !== null);
  if (known) {
    const usedStart = known.release_day! - (known.case_number! - 1) * 7;
    if (usedStart !== startDay) {
      throw new PuzzleFileError(`Case #${known.case_number} is already out, counted from ${formatDay(usedStart)}. Use that date as the start.`);
    }
  } else if (startDay < today) {
    throw new PuzzleFileError(`${formatDay(startDay)} has passed. Choose a Sunday from today on.`);
  }

  const rows: ScheduleRow[] = out.map((item) => ({ item, week: item.case_number!, day: item.release_day!, change: 'out' }));
  const left: SchedulePlan['left'] = [];
  const taken = new Map(rows.map((row) => [row.week, row.item]));
  for (const item of cases.filter((entry) => !isOut(entry, today))) {
    const week = weeks.get(item.catalog_n);
    if (week === undefined) {
      left.push({ item, reason: "isn't in puzzles.json" });
      continue;
    }
    const other = taken.get(week);
    if (other) throw new PuzzleFileError(`Cases ${codeOf(other)} and ${codeOf(item)} both have week ${week}. Correct the week in puzzles.json.`);
    const day = startDay + (week - 1) * 7;
    if (day < today) {
      left.push({ item, reason: `its Sunday, ${formatDay(day)}, has passed. Give it a later week in puzzles.json` });
      continue;
    }
    taken.set(week, item);
    const isSame = item.status === 'scheduled' && item.release_day === day && item.case_number === week;
    rows.push({ item, week, day, change: isSame ? 'same' : item.status === 'scheduled' ? 'moved' : 'new' });
  }
  return { rows: rows.sort((a, b) => a.day - b.day), left };
}

export const codeOf = (item: Pick<CaseStatus, 'catalog_n'>) => `c${String(item.catalog_n).padStart(3, '0')}`;

/** The coming Sundays with their cases, and a warning for each of the first four that is empty. */
export function describeSundays(cases: CaseStatus[], today: number): string[] {
  const byDay = new Map(cases.filter((item) => item.status === 'scheduled' || item.status === 'retired').map((item) => [item.release_day, item]));
  const describe = (day: number) => {
    const item = byDay.get(day);
    return `${formatDay(day)}  ${item ? `#${item.case_number}  ${codeOf(item)}  ${item.radiopaedia_title}` : '(empty)'}`;
  };

  const current = weekStart(today);
  const next = Array.from({ length: 8 }, (_, i) => current + 7 * (i + 1));
  const emptySoon = next.slice(0, 4).filter((day) => !byDay.has(day));
  return [
    `This week:  ${describe(current)}`,
    '',
    'Next 8 Sundays:',
    ...next.map((day) => `  ${describe(day)}`),
    '',
    `${cases.filter((item) => item.status === 'draft' || item.status === 'ready').length} uploaded, not scheduled.`,
    ...emptySoon.map((day) => `WARNING: no case on ${formatDay(day)}.`),
  ];
}

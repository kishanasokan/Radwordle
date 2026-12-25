import type { FeaturedLabValue } from '@/types/featured';
import { clamp } from './viewer';

export type LabStatus = 'low' | 'normal' | 'high';

/** One lab result, ready to draw. */
export interface LabReading {
  /** The result as printed: "13.1", "<2" or "Pending". */
  result: string;
  unit: string;
  /** Null when the case gives no normal range that the result can be compared with. */
  status: LabStatus | null;
  /** The normal range beside the track, such as "4.5–11.0" or "< 5". */
  range: string | null;
  /** The case's own words about the range: "Negative", "Adult male range". */
  note: string | null;
  /** In percent of the track's width. Null when there is nothing to draw. */
  track: { dot: number; from: number; to: number } | null;
}

/** A number with a limit sign, such as "< 5" or "≥60", and nothing else. */
const LIMIT = /^([<>≤≥])\s*(\d+(?:\.\d+)?)$/;

function readLimit(text: string | null) {
  const [, sign, number] = text?.trim().match(LIMIT) ?? [];
  return sign ? { sign, below: sign === '<' || sign === '≤', strict: sign === '<' || sign === '>', number: Number(number) } : null;
}

/** The puzzle files spell units on a plain keyboard: "x10^3/uL" is shown as "×10³/µL". */
export function prettyUnit(unit: string): string {
  return unit
    .replace(/^x10\^(\d+)/, (_, power: string) => '×10' + [...power].map((digit) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)]).join(''))
    .replace(/(^|\/)u(?=g|L|mol|I?U)/g, '$1µ');
}

/** Both ends with the same number of decimals, "12.0–15.5", because the database drops the zero. A 0 stays 0. */
function rangeText(low: number, high: number): string {
  const decimals = Math.max(...[low, high].map((end) => String(end).split('.')[1]?.length ?? 0));
  return [low, high].map((end) => (end === 0 ? '0' : end.toFixed(decimals))).join('–');
}

// The normal range is always the same middle part of the track, so the zones of a panel line up.
const ZONE = { from: 30, to: 70 };

export function readLabValue(lab: FeaturedLabValue): LabReading {
  const limit = readLimit(lab.ref_text);
  const low = lab.ref_low ?? (limit && !limit.below ? limit.number : null);
  const high = lab.ref_high ?? (limit?.below ? limit.number : null);

  // The lowest and highest the true value can be. For "<2" that is 0 and just under 2.
  const bound = lab.value === null ? readLimit(lab.value_text) : null;
  const least = lab.value ?? (bound ? (bound.below ? 0 : bound.number) : null);
  const most = lab.value ?? (bound ? (bound.below ? bound.number : Infinity) : null);

  let status: LabStatus | null = null;
  let track: LabReading['track'] = null;
  if (least !== null && most !== null && (low !== null || high !== null)) {
    // At the very end of the range, "<2" is below one that starts at 2, and 5 is above one of "< 5"
    const lowAtEnd = (bound?.below && bound.strict) || (limit && !limit.below && limit.strict);
    const highAtEnd = (bound && !bound.below && bound.strict) || (limit?.below && limit.strict);
    const isLow = low !== null && (most < low || (most === low && lowAtEnd));
    const isHigh = high !== null && (least > high || (least === high && highAtEnd));
    const isNormal = (low === null || least >= low) && (high === null || most <= high);
    status = isLow ? 'low' : isHigh ? 'high' : isNormal ? 'normal' : null;

    const start = low ?? Math.min(0, high!);
    const width = (high ?? 2 * start) - start || 1;
    const at = ZONE.from + ((ZONE.to - ZONE.from) * ((least + most) / 2 - start)) / width;
    track = { dot: clamp(at, 2, 98), from: ZONE.from, to: high === null ? 100 : ZONE.to };
  }
  // The database can hold a flag of its own, which wins
  if (lab.flag) status = lab.flag.startsWith('L') ? 'low' : 'high';

  let range: string | null = null;
  if (limit) range = `${limit.sign} ${limit.number}`;
  else if (low !== null && high !== null) range = rangeText(low, high);
  else if (low !== null) range = `≥ ${low}`;
  else if (high !== null) range = `≤ ${high}`;

  return {
    result: lab.value === null ? (lab.value_text ?? '') : String(lab.value),
    unit: prettyUnit(lab.unit ?? ''),
    status,
    range,
    note: limit ? null : lab.ref_text,
    track,
  };
}

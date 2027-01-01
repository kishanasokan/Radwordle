import { describe, expect, it } from 'vitest';
import { readDailyStack } from '@/lib/dailyStack';

const stack = { prefix: 'daily/p0519', count: 46, start: 30, width: 630, height: 630, marks: [] };
const arrow = { type: 'arrow', x: 0.39, y: 0.685, rotation: 270 };
const circle = { type: 'circle', x: 0.4, y: 0.5, width: 0.3, height: 0.2 };

describe('readDailyStack', () => {
  it('reads a scan with its marks', () => {
    expect(readDailyStack({ ...stack, marks: [arrow, circle] })).toEqual({ ...stack, marks: [arrow, circle] });
  });

  it('has no marks when none are given', () => {
    expect(readDailyStack({ ...stack, marks: undefined })?.marks).toEqual([]);
  });

  it('leaves out a mark that is wrong and keeps the rest', () => {
    const wrong = [{ ...arrow, x: 39 }, { ...arrow, rotation: '270' }, { ...circle, width: undefined }, { type: 'star', x: 0, y: 0 }, null];
    expect(readDailyStack({ ...stack, marks: [...wrong, arrow] })?.marks).toEqual([arrow]);
  });

  it.each([
    ['nothing', undefined],
    ['null, for a puzzle with one image', null],
    ['no folder', { ...stack, prefix: '' }],
    ['a single image', { ...stack, count: 1, start: 0 }],
    ['an opening image past the end', { ...stack, start: 46 }],
    ['no size', { ...stack, width: 0 }],
  ])('gives null for %s', (_, value) => {
    expect(readDailyStack(value)).toBeNull();
  });
});

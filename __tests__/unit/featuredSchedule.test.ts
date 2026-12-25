import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CaseStatus } from '@/scripts/featured/caseDatabase';
import { describeSundays, parseSunday, planSchedule } from '@/scripts/featured/schedulePlan';
import { getDatabaseSettings, getStorageSettings } from '@/scripts/featured/settings';

const START = 384; // Sunday, January 17, 2027
const TODAY = 360;

const item = (catalogN: number, rest: Partial<CaseStatus> = {}): CaseStatus => ({
  id: `id-${catalogN}`, catalog_n: catalogN, radiopaedia_title: `Case ${catalogN}`, status: 'draft', release_day: null, case_number: null, ...rest,
});
const onSunday = (catalogN: number, week: number, start = START) => item(catalogN, { status: 'scheduled', case_number: week, release_day: start + (week - 1) * 7 });

const WEEKS = new Map([[901, 1], [902, 2], [903, 3]]);
const summary = (cases: CaseStatus[], start: number, today: number) =>
  planSchedule(cases, WEEKS, start, today).rows.map((row) => [row.item.catalog_n, row.week, row.day, row.change]);

describe('the start date', () => {
  it('is a Sunday', () => {
    expect(parseSunday('2027-01-17')).toBe(START);
    expect(parseSunday('2026-01-04')).toBe(6);
    // Clocks change on this one.
    expect(parseSunday('2027-03-14')).toBe(440);
    expect(() => parseSunday('2027-01-18')).toThrow("Mon, Jan 18, 2027 isn't a Sunday. The Sunday before it is Sun, Jan 17, 2027.");
  });

  it.each(['17-01-2027', '2027-02-30', 'soon', ''])('refuses %j', (text) => {
    expect(() => parseSunday(text)).toThrow("isn't a date");
  });

  it('cannot be in the past, but can be today', () => {
    expect(() => planSchedule([item(901)], WEEKS, START, START + 1)).toThrow('has passed');
    expect(summary([item(901)], START, START)).toEqual([[901, 1, START, 'new']]);
  });
});

describe('planning', () => {
  it('counts the Sundays from the week in the file, also when one is missing', () => {
    expect(summary([item(903), item(901)], START, TODAY)).toEqual([[901, 1, START, 'new'], [903, 3, START + 14, 'new']]);
  });

  it('moves cases that are not out yet', () => {
    expect(summary([onSunday(901, 1), onSunday(902, 2)], START + 7, TODAY)).toEqual([[901, 1, START + 7, 'moved'], [902, 2, START + 14, 'moved']]);
    expect(summary([onSunday(901, 1), item(902)], START, TODAY)).toEqual([[901, 1, START, 'same'], [902, 2, START + 7, 'new']]);
  });

  it('keeps the first start once a case is out, and never moves that case', () => {
    const today = START + 2;
    const cases = [onSunday(901, 1), onSunday(902, 2), item(903)];
    expect(summary(cases, START, today)).toEqual([[901, 1, START, 'out'], [902, 2, START + 7, 'same'], [903, 3, START + 14, 'new']]);
    expect(() => planSchedule(cases, WEEKS, START + 7, today)).toThrow('Case #1 is already out, counted from Sun, Jan 17, 2027');
  });

  it('leaves out a case whose Sunday was missed, or that is not in the file', () => {
    const { rows, left } = planSchedule([onSunday(901, 1), item(902), item(999)], WEEKS, START, START + 8);
    expect(rows.map((row) => row.item.catalog_n)).toEqual([901]);
    expect(left.map(({ item: { catalog_n }, reason }) => [catalog_n, reason])).toEqual([
      [902, 'its Sunday, Sun, Jan 24, 2027, has passed. Give it a later week in puzzles.json'],
      [999, "isn't in puzzles.json"],
    ]);
  });

  it('refuses two cases in one week', () => {
    expect(() => planSchedule([item(901), item(902)], new Map([[901, 1], [902, 1]]), START, TODAY)).toThrow('Cases c901 and c902 both have week 1');
  });
});

describe('status', () => {
  it('shows 8 Sundays and warns about the first four only', () => {
    const lines = describeSundays([onSunday(901, 1), onSunday(902, 2), onSunday(903, 4), item(904)], START);
    expect(lines[0]).toBe('This week:  Sun, Jan 17, 2027  #1  c901  Case 901');
    expect(lines.filter((line) => line.startsWith('  '))).toHaveLength(8);
    expect(lines).toContain('1 uploaded, not scheduled.');
    expect(lines.filter((line) => line.startsWith('WARNING'))).toEqual([
      'WARNING: no case on Sun, Jan 31, 2027.',
      'WARNING: no case on Sun, Feb 14, 2027.',
    ]);
  });
});

describe('settings', () => {
  const previous = process.cwd();
  let dir: string;
  const write = (file: string, settings: Record<string, string>) =>
    fs.writeFileSync(path.join(dir, file), Object.entries(settings).map(([name, value]) => `${name}=${value}`).join('\n'));
  const DATABASE = { SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_SERVICE_ROLE_KEY: 'secret-value' };
  const STORAGE = { R2_ACCOUNT_ID: 'account', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'secret-value', R2_BUCKET: 'bucket' };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-'));
    process.chdir(dir);
  });
  afterEach(() => {
    process.chdir(previous);
    fs.rmSync(dir, { recursive: true });
  });

  it('refuses a database that is not on this computer without --live', () => {
    write('.env.featured.local', { ...DATABASE, SUPABASE_URL: 'https://example.supabase.co' });
    expect(() => getDatabaseSettings(false)).toThrow("isn't on this computer");
    write('.env.featured.local', DATABASE);
    expect(getDatabaseSettings(false).url).toBe('http://127.0.0.1:54321');
  });

  it('reads the live settings only from their own file', () => {
    write('.env.featured.local', DATABASE);
    expect(() => getDatabaseSettings(true)).toThrow('.env.featured.live needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY');
  });

  it('names what is missing without showing any value', () => {
    write('.env.featured.local', { R2_SECRET_ACCESS_KEY: 'secret-value' });
    expect(() => getStorageSettings(false)).toThrow(/^\.env\.featured\.local needs R2_ACCESS_KEY_ID, R2_BUCKET\. See plan §5\.3\.$/);
  });

  it('uses Cloudflare, or a test server on this computer, and never a mix', () => {
    write('.env.featured.local', STORAGE);
    expect(getStorageSettings(false)).toMatchObject({ endpoint: 'https://account.r2.cloudflarestorage.com', bucket: 'bucket' });
    write('.env.featured.local', { ...STORAGE, R2_ENDPOINT: 'http://127.0.0.1:9000' });
    expect(() => getStorageSettings(false)).toThrow('only together');
    write('.env.featured.local', { ...STORAGE, R2_ENDPOINT: 'https://example.com', IMAGE_BASE: 'http://127.0.0.1:9000/bucket' });
    expect(() => getStorageSettings(false)).toThrow('must be on this computer');
    write('.env.featured.live', { ...STORAGE, R2_ENDPOINT: 'http://127.0.0.1:9000', IMAGE_BASE: 'http://127.0.0.1:9000/bucket' });
    expect(() => getStorageSettings(true)).toThrow('only for a local test');
  });
});

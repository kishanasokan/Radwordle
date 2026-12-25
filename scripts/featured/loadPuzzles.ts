import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import type { z } from 'zod';
import { checkLicense, checkPuzzle, isSkipped, sameName, type Problem } from './checkPuzzle';
import { findImages, readCaseFolders, type PictureFiles } from './imageFolders';
import { toCaseContent, type CaseContent } from './payload';
import { catalogRowSchema, puzzleSchema, sourceSchema, type ImageSource, type Puzzle } from './puzzleSchema';

/** A whole file is missing or unreadable, so nothing can be checked. The message is for people. */
export class PuzzleFileError extends Error {}

export interface LoadedPicture extends PictureFiles {
  /** Images left after skip_slices, in scroll order. */
  keptImages: string[];
}

export interface LoadedCase {
  /** Null only when the number itself is wrong in puzzles.json. */
  week: number | null;
  catalogN: number | null;
  /** "W01 c037", or the place in the file when those numbers are wrong. */
  name: string;
  title: string;
  problems: Problem[];
  /** False when there is an error or images are missing. Never upload a case that isn't ready. */
  ready: boolean;
  /** The checked puzzle. Null when a field has the wrong form. */
  puzzle: Puzzle | null;
  pictures: LoadedPicture[];
  /** What goes into the database. Null when any of the three files has a mistake in this case. */
  content: CaseContent | null;
}

export interface LoadedPuzzles {
  cases: LoadedCase[];
  /** Things that belong to no single case. */
  warnings: string[];
}

type RawRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is RawRecord => typeof value === 'object' && value !== null && !Array.isArray(value);

function readDataFile(dataDir: string, name: string): string {
  const file = path.join(dataDir, name);
  if (!fs.existsSync(file)) {
    throw new PuzzleFileError(`${name} isn't in ${dataDir}. Put it there, or correct FEATURED_DATA_DIR in .env.local.`);
  }
  return fs.readFileSync(file, 'utf8');
}

function readJsonList(dataDir: string, name: string): unknown[] {
  let data: unknown;
  try {
    data = JSON.parse(readDataFile(dataDir, name));
  } catch (error) {
    if (error instanceof PuzzleFileError) throw error;
    throw new PuzzleFileError(`${name} isn't valid JSON: ${(error as Error).message}. Undo the last edit, or look for a missing comma or quote.`);
  }
  if (!Array.isArray(data)) throw new PuzzleFileError(`${name} must be a list that starts with [ and ends with ].`);
  return data;
}

/** Reads a CSV file with a header line. Every value is text. */
export function readCsv(dataDir: string, name: string, columns: string[] = []): Record<string, string>[] {
  const text = readDataFile(dataDir, name);
  let header: string[] = [];
  let rows: Record<string, string>[];
  try {
    rows = parse(text, { bom: true, columns: (names: string[]) => (header = names), skip_empty_lines: true });
  } catch (error) {
    throw new PuzzleFileError(`${name} can't be read: ${(error as Error).message}`);
  }
  const missing = columns.filter((column) => !header.includes(column));
  if (missing.length > 0) throw new PuzzleFileError(`${name} has no column named ${missing.join(' or ')}.`);
  return rows;
}

/** Turns a path such as series → 1 → stage into "picture 2, stage". */
function fieldInWords(raw: unknown, fieldPath: PropertyKey[]): string {
  const words: string[] = [];
  let value = raw;
  let list = '';
  for (const key of fieldPath) {
    value = isRecord(value) || Array.isArray(value) ? (value as RawRecord)[key as string] : undefined;
    if (typeof key !== 'number') {
      list = String(key);
      words.push(list);
      continue;
    }
    // A single number inside a range: the range is already named.
    if (!isRecord(value) && !Array.isArray(value)) continue;
    const item = isRecord(value) ? value : {};
    const names: Record<string, string> = {
      series: `picture ${item.picture_no ?? key + 1}`,
      captions: `caption ${key + 1}`,
      hints: `hint for stage ${item.stage}`,
      hint_options: `hint option ${item.option_no ?? key + 1}`,
      labs: `lab panel "${item.panel ?? key + 1}"`,
      values: `result "${item.test ?? key + 1}"`,
    };
    // The list's own name was just added; the item's name says it better.
    words.splice(-1, 1, names[list] ?? `${list} range ${key + 1}`);
  }
  return words.join(', ');
}

/** Checks the form of one record. Every message names the field and the file to correct. */
function parseRecord<Schema extends z.ZodType>(schema: Schema, raw: unknown, file: string, prefix = ''): { data: z.output<Schema> | null; problems: Problem[] } {
  const result = schema.safeParse(raw);
  if (result.success) return { data: result.data, problems: [] };
  const problems = result.error.issues.map((issue): Problem => ({
    level: 'error',
    field: prefix + (fieldInWords(raw, issue.path) || 'entry'),
    message: `${issue.message}. Correct it in ${file}.`,
  }));
  return { data: null, problems };
}

/** The entry for a picture: by its number, or by label when the entry has no number. */
function findSource(sources: unknown[], catalogN: number, picture: Puzzle['series'][number]): RawRecord[] {
  const ofCase = sources.filter(isRecord).filter((source) => Number(source.catalog_n) === catalogN);
  const byNumber = ofCase.filter((source) => source.picture_no != null && Number(source.picture_no) === picture.picture_no);
  if (byNumber.length > 0) return byNumber;
  return ofCase.filter((source) => source.picture_no == null && typeof source.label === 'string' && sameName(source.label, picture.label));
}

function loadSources(puzzle: Puzzle, rawSources: unknown[]): { sources: Map<number, ImageSource>; problems: Problem[] } {
  const file = 'pathology_sources.json';
  const sources = new Map<number, ImageSource>();
  const problems: Problem[] = [];
  const claimed = new Set<RawRecord>();

  for (const picture of puzzle.series.filter((item) => item.needs_source)) {
    const number = picture.picture_no;
    const found = findSource(rawSources, puzzle.catalog_n, picture);
    if (found.length !== 1) {
      const message = found.length === 0
        ? `has no entry in ${file}. Add its source page, license and credit there.`
        : `has ${found.length} entries in ${file}. Keep one, and give it the picture number.`;
      problems.push({ level: 'error', field: `picture ${number}, source`, message });
      continue;
    }
    if (claimed.has(found[0])) {
      problems.push({ level: 'error', field: `picture ${number}, source`, message: `shares its entry in ${file} with another picture. Give each its own entry with a picture number.` });
      continue;
    }
    claimed.add(found[0]);
    const { data, problems: mistakes } = parseRecord(sourceSchema, found[0], file, `picture ${number}, source, `);
    problems.push(...mistakes);
    if (data) {
      sources.set(number, data);
      problems.push(...checkLicense(data, number));
    }
  }
  return { sources, problems };
}

function loadCatalogRow(puzzle: Puzzle, catalog: RawRecord[]) {
  const file = 'radiopaedia_featured_catalog.csv';
  const rows = catalog.filter((row) => Number(row.n) === puzzle.catalog_n);
  if (rows.length !== 1) {
    const message = `${file} has ${rows.length === 0 ? 'no row' : `${rows.length} rows`} with n = ${puzzle.catalog_n}. It needs exactly one.`;
    return { data: null, problems: [{ level: 'error', field: 'catalog_n', message } satisfies Problem] };
  }
  const { data, problems } = parseRecord(catalogRowSchema, rows[0], file, 'catalog, ');
  if (data && data.rid !== puzzle.rid) {
    problems.push({ level: 'error', field: 'rid', message: `is ${puzzle.rid}, but row ${puzzle.catalog_n} of ${file} has ${data.rid}. One of them is a different case.` });
  }
  if (data?.co_author_credit?.endsWith(':')) {
    problems.push({ level: 'warning', field: 'co_author_credit', message: `is "${data.co_author_credit}" with no names after it. Add the names in ${file}.` });
  }
  return { data, problems };
}

/** Values that more than one puzzle uses, with the names of those puzzles. */
function findShared(rawPuzzles: unknown[], names: string[], field: string): Map<string, string[]> {
  const users = new Map<string, string[]>();
  rawPuzzles.forEach((raw, i) => {
    if (!isRecord(raw) || raw[field] == null) return;
    const value = String(raw[field]).trim();
    users.set(value, [...(users.get(value) ?? []), names[i]]);
  });
  return new Map([...users].filter(([, list]) => list.length > 1));
}

function nameOf(raw: unknown, index: number) {
  const { week, catalog_n: catalogN, title } = isRecord(raw) ? raw : {};
  const known = (value: unknown): number | null => (Number.isInteger(value) ? (value as number) : null);
  const name = known(week) !== null && known(catalogN) !== null
    ? `W${String(week).padStart(2, '0')} c${String(catalogN).padStart(3, '0')}`
    : `Puzzle ${index + 1} in the file`;
  return { week: known(week), catalogN: known(catalogN), name, title: typeof title === 'string' ? title : '' };
}

/**
 * Reads the local puzzle folder and checks every case. It changes nothing and needs no database.
 * A mistake in one puzzle never hides the others.
 */
export function loadPuzzles(dataDir: string): LoadedPuzzles {
  const rawPuzzles = readJsonList(dataDir, 'puzzles.json');
  const rawSources = readJsonList(dataDir, 'pathology_sources.json');
  const catalog = readCsv(dataDir, 'radiopaedia_featured_catalog.csv');
  const casesDir = path.join(dataDir, 'cases');
  const caseFolders = readCaseFolders(casesDir);

  const identities = rawPuzzles.map(nameOf);
  const names = identities.map((identity) => identity.name);
  const shared = ['week', 'catalog_n', 'rid'].map((field) => ({ field, values: findShared(rawPuzzles, names, field) }));

  const cases = rawPuzzles.map((raw, i): LoadedCase => {
    const { data: puzzle, problems } = parseRecord(puzzleSchema, raw, 'puzzles.json');
    for (const { field, values } of shared) {
      const users = values.get(String(isRecord(raw) ? raw[field] : '').trim());
      if (users) problems.push({ level: 'error', field, message: `is used by more than one puzzle: ${users.join(', ')}. Give each its own.` });
    }
    if (!puzzle) return { ...identities[i], problems, ready: false, puzzle, pictures: [], content: null };

    const { data: catalogRow, problems: catalogProblems } = loadCatalogRow(puzzle, catalog);
    const { sources, problems: sourceProblems } = loadSources(puzzle, rawSources);
    problems.push(...checkPuzzle(puzzle), ...catalogProblems, ...sourceProblems);
    const correct = !problems.some((problem) => problem.level === 'error');

    const images = findImages(puzzle, casesDir, caseFolders.byNumber.get(puzzle.catalog_n) ?? []);
    problems.push(...images.problems);

    return {
      ...identities[i],
      problems,
      ready: !problems.some((problem) => problem.level === 'error' || problem.level === 'missing'),
      puzzle,
      pictures: images.pictures.map((files, index) => ({
        ...files,
        keptImages: files.images.filter((_, image) => !isSkipped(puzzle.series[index], image + 1)),
      })),
      content: correct && catalogRow ? toCaseContent(puzzle, catalogRow, sources) : null,
    };
  });

  const known = new Set(identities.map((identity) => identity.catalogN));
  const strangers = [...[...caseFolders.byNumber].filter(([number]) => !known.has(number)).flatMap(([, list]) => list), ...caseFolders.unnumbered];
  return { cases, warnings: strangers.map((name) => `The folder cases/${name} matches no puzzle and won't be used.`) };
}

/** Picks cases by week (`W01`), by catalog number (`c037`) or `all`. */
export function selectCases(cases: LoadedCase[], which: string): LoadedCase[] {
  if (which.toLowerCase() === 'all') return cases;
  const [, letter, digits] = which.match(/^([wc])(\d+)$/i) ?? [];
  if (!letter) throw new PuzzleFileError(`"${which}" isn't a week (W01), a case (c037) or all.`);
  const field = letter.toLowerCase() === 'w' ? 'week' : 'catalogN';
  const found = cases.filter((item) => item[field] === Number(digits));
  if (found.length === 0) throw new PuzzleFileError(`puzzles.json has no puzzle ${which}.`);
  return found;
}

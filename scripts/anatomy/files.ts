import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { BodyArea, CloseHint, Level, ScanType, StructureGroup } from '@/types/anatomy';
import { PuzzleFileError } from '../featured/loadPuzzles';

/**
 * The files the library is made from (ANATOMY_PLAN.md §5). They stay in a folder outside this public repo:
 *
 *   names.json                  the structure list
 *   sets.json                   structures to learn together, if there are any
 *   review.json                 the scans Review mode offers, if there are any
 *   library/<scan>/marks.json   a scan's record and its marks
 *   library/<scan>/outlines.json   outlines on every image, for Review mode, if someone made them
 *   library/<scan>/000.webp …   its images, uncropped, in scroll order
 */

const text = z.string().trim().min(1);

const CLOSE_HINTS = ['area', 'whole', 'branch', 'group', 'kind', 'part', 'general', 'sibling', 'place', 'like'] as const satisfies CloseHint[];

const nameSchema = z.object({
  id: text,
  name: text,
  guess_only: z.boolean(),
  body_systems: z.array(z.string()),
  left_right_matters: z.boolean(),
  difficulty: z.string().optional(),
  suggested: z.string().optional(),
  also_correct: z.array(text),
  spelling_variants: z.array(text),
  learn_more: z.string().regex(/^https:\/\/radiopaedia\.org\/(articles|cases)\/[\w-]/, 'must be a case or an article on radiopaedia.org').optional(),
  learn_more_kind: z.string().optional(),
  close: z.array(z.object({ id: text, why: z.enum(['too broad', 'part of it', 'near']), hint: z.enum(CLOSE_HINTS).optional() })),
});

const setSchema = z.object({ id: text, name: text, body_system: z.string(), structures: z.array(text).min(1) });

const point = z.tuple([z.number(), z.number()]);

const AREAS = ['head', 'face', 'neck', 'spine', 'chest', 'abdomen', 'pelvis', 'shoulder', 'elbow', 'hand', 'knee', 'leg', 'foot'] as const satisfies BodyArea[];

const reviewSchema = z.object({ scan: text, area: z.enum(AREAS), reach: z.int().min(0).max(5).optional() });

const outlinesSchema = z.record(z.string().regex(/^\d+$/), z.array(z.array(point).min(3)).min(1));

/** Another image of the scan where the structure can be seen. */
const spotSchema = z.object({ image: z.int().min(0), tip: point, from: point, status: z.string().optional(), unsure: z.boolean().optional() });

const markSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{6,16}$/),
  name_id: text,
  status: z.string(),
  image: z.int().min(0),
  /** The images a question scrolls through. Without them it depends on the outlines. */
  first: z.int().min(0).optional(),
  last: z.int().min(0).optional(),
  tip: point.optional(),
  from: point.optional(),
  /** On every image where the structure can be seen. A question shows those it scrolls through, and Review mode all. */
  outlines: outlinesSchema.optional(),
  more: z.array(spotSchema).optional(),
  /** The question is about all of a large structure, so its outline's edge shows from the start. */
  show_whole: z.boolean().optional(),
  /** Structures that are fair names for the exact spot of the arrow. */
  part_at_tip: z.array(text).optional(),
  /** False keeps it in Review mode only. */
  ask: z.boolean().optional(),
});

const scanSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{6,16}$/),
  title: text,
  modality: z.string(),
  width: z.int().positive(),
  height: z.int().positive(),
  credit: text,
  link: z.url({ protocol: /^https?$/ }),
  licence: text,
  changed: text,
  /** Whether someone looked at outlines.json. */
  outlines_status: z.string().optional(),
});

const scanFileSchema = z.object({ scan: scanSchema, marks: z.array(z.unknown()) });

export type NameEntry = z.infer<typeof nameSchema>;
export type SetEntry = z.infer<typeof setSchema>;
export type ReviewEntry = z.infer<typeof reviewSchema>;
export type MarkEntry = z.infer<typeof markSchema>;
export type Ring = [x: number, y: number][];

export interface ScanEntry {
  scan: z.infer<typeof scanSchema> & { type: ScanType };
  marks: MarkEntry[];
  /** Full paths, in scroll order. */
  images: string[];
  /** From outlines.json, by structure and then by image. */
  outlines?: Record<string, Record<string, Ring[]>>;
  /** For how many images around it a spot counts in Review mode. */
  reach?: number;
}

export interface AnatomyFiles {
  names: NameEntry[];
  sets: SetEntry[];
  review: ReviewEntry[];
  scans: ScanEntry[];
  /** Everything that must be put right first, each with the file it is in. */
  problems: string[];
}

const TYPES: Record<string, ScanType> = { CT: 'ct', MRI: 'mr', 'X-ray': 'xr', Fluoro: 'fl', Ultrasound: 'us' };

const GROUPS: Record<string, StructureGroup> = {
  Neuro: 'neuro',
  'Head and neck': 'hn',
  Cardiac: 'card',
  Chest: 'chest',
  GI: 'gi',
  GU: 'gu',
  Vascular: 'vasc',
  Spine: 'spine',
  Bones: 'bone',
  Muscles: 'muscle',
  Joints: 'joint',
  'Major organs': 'major',
};

/** The first three are Kishan's words for now, and the others the ones before them. */
const LEVELS: Record<string, Level | 'locked'> = { normal: 0, hard: 1, locked: 'locked', 'pre-med': 0, 'medical student': 1, resident: 'locked' };

export const groupsOf = (entry: NameEntry) => entry.body_systems.map((system) => GROUPS[system]);
export const groupOf = (set: SetEntry) => GROUPS[set.body_system];
/** Locked structures stay in names.json, so that one word brings them back, but the site has only their names. */
export const isLocked = (entry: NameEntry) => LEVELS[entry.difficulty ?? ''] === 'locked';
export const levelOf = (entry: NameEntry): Level | undefined => {
  const level = LEVELS[entry.difficulty ?? ''];
  return level === 'locked' ? undefined : level;
};

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new PuzzleFileError(`${file} can't be read: ${(error as Error).message}`);
  }
}

const issues = (error: z.ZodError) => error.issues.map(({ path: at, message }) => `${at.join('.') || 'file'}: ${message}`);

function checkNames(value: unknown, problems: string[]): NameEntry[] {
  const parsed = z.array(nameSchema).safeParse(value);
  if (!parsed.success) {
    problems.push(...issues(parsed.error).map((issue) => `names.json  ${issue}`));
    return [];
  }
  const ids = new Set<string>();
  for (const entry of parsed.data) {
    const problem = (message: string) => problems.push(`names.json  ${entry.id}: ${message}`);
    if (ids.has(entry.id)) problem('is there twice');
    ids.add(entry.id);
    if (entry.guess_only) continue;
    if (LEVELS[entry.difficulty ?? ''] === undefined) problem(`"${entry.difficulty ?? ''}" isn't a difficulty`);
    if (entry.body_systems.length === 0) problem('has no body system');
    for (const system of entry.body_systems) if (!GROUPS[system]) problem(`"${system}" isn't a body system`);
    if (entry.body_systems[0] === 'Major organs') problem('needs its own body system before Major organs');
  }
  for (const entry of parsed.data) {
    for (const { id } of entry.close) if (!ids.has(id)) problems.push(`names.json  ${entry.id}: "${id}" in close isn't in the list`);
  }
  return parsed.data;
}

function checkSets(value: unknown, names: Map<string, NameEntry>, problems: string[]): SetEntry[] {
  const parsed = z.array(setSchema).safeParse(value);
  if (!parsed.success) {
    problems.push(...issues(parsed.error).map((issue) => `sets.json  ${issue}`));
    return [];
  }
  const ids = new Set<string>();
  for (const { id, body_system, structures } of parsed.data) {
    const problem = (message: string) => problems.push(`sets.json  ${id}: ${message}`);
    if (ids.has(id)) problem('is there twice');
    ids.add(id);
    if (!GROUPS[body_system]) problem(`"${body_system}" isn't a body system`);
    for (const structure of structures) {
      if (!names.has(structure)) problem(`"${structure}" isn't in names.json`);
      else if (names.get(structure)!.guess_only) problem(`"${structure}" is only a name to type`);
    }
  }
  return parsed.data;
}

function checkReview(value: unknown, scans: ScanEntry[], problems: string[]): ReviewEntry[] {
  const parsed = z.array(reviewSchema).safeParse(value);
  if (!parsed.success) {
    problems.push(...issues(parsed.error).map((issue) => `review.json  ${issue}`));
    return [];
  }
  const taken = new Set<string>();
  for (const { scan: id, area, reach } of parsed.data) {
    const entry = scans.find(({ scan }) => scan.id === id);
    if (!entry || entry.marks.length === 0) {
      problems.push(`review.json  ${id} ${entry ? 'has no marks' : "isn't in the library"}`);
      continue;
    }
    const place = `${entry.scan.type} ${area}`;
    if (taken.has(place)) problems.push(`review.json  ${id}: there already is a ${entry.scan.modality} of the ${area}`);
    taken.add(place);
    entry.reach = reach;
  }
  return parsed.data;
}

/** Outlines on all images of a scan. Without `drafts` only those that someone approved. */
function readOutlines(folder: string, isApproved: boolean, images: number, problem: (message: string) => void): ScanEntry['outlines'] {
  const file = path.join(folder, 'outlines.json');
  if (!isApproved || !fs.existsSync(file)) return undefined;
  const parsed = z.record(text, outlinesSchema).safeParse(readJson(file));
  if (!parsed.success) {
    issues(parsed.error).slice(0, 5).forEach((issue) => problem(`outlines.json  ${issue}`));
    return undefined;
  }
  for (const [id, outlines] of Object.entries(parsed.data)) {
    if (Object.keys(outlines).some((image) => Number(image) >= images)) problem(`outlines.json  ${id} has an outline on an image that isn’t there`);
  }
  return parsed.data;
}

function readScan(folder: string, names: Map<string, NameEntry>, drafts: boolean, problems: string[]): ScanEntry | null {
  const name = path.basename(folder);
  const problem = (message: string) => problems.push(`${name}  ${message}`);
  const file = scanFileSchema.safeParse(readJson(path.join(folder, 'marks.json')));
  if (!file.success) {
    issues(file.error).forEach(problem);
    return null;
  }
  const { scan } = file.data;
  const type = TYPES[scan.modality];
  if (!type) problem(`"${scan.modality}" isn't a scan type`);
  if (scan.id !== name) problem(`has the id ${scan.id}`);

  const images = fs.readdirSync(folder).filter((image) => /\.(webp|png|jpe?g)$/i.test(image)).sort();
  if (images.length === 0) problem('has no images');
  images.forEach((image, i) => {
    if (Number.parseInt(image, 10) !== i) problem(`image ${i} is missing, or ${image} has the wrong number`);
  });

  const marks: MarkEntry[] = [];
  for (const value of file.data.marks) {
    const parsed = markSchema.safeParse(value);
    if (!parsed.success) {
      const id = (value as { id?: unknown } | null)?.id;
      issues(parsed.error).forEach((issue) => problem(`mark ${id ?? '?'}  ${issue}`));
      continue;
    }
    const mark = parsed.data;
    const wrong = (message: string) => problem(`mark ${mark.id}  ${message}`);
    const structure = names.get(mark.name_id);
    if (!structure) wrong(`"${mark.name_id}" isn't in names.json`);
    else if (structure.guess_only) wrong(`${structure.name} is only a name to type, not an answer`);
    else if (isLocked(structure)) continue;
    else if (structure.suggested === 'leave out') {
      if (drafts) continue;
      wrong(`${structure.name} was left out of the list`);
    }
    if (mark.status !== 'approved' && !drafts) wrong(`isn't approved (${mark.status})`);
    if (mark.image >= images.length) wrong(`is on image ${mark.image}, which isn't there`);

    if (!mark.outlines && !mark.tip) wrong('needs outlines or an arrow');
    if (mark.tip && (!mark.from || (!mark.from[0] && !mark.from[1]))) wrong('has an arrow without a direction');
    if (mark.outlines) {
      if (!mark.outlines[mark.image]) wrong(`has no outline on its own image ${mark.image}`);
      if (Object.keys(mark.outlines).some((image) => Number(image) >= images.length)) wrong('has an outline on an image that isn’t there');
    }
    if (mark.show_whole && !mark.outlines?.[mark.image]) wrong('has show_whole without an outline');
    for (const id of mark.part_at_tip ?? []) {
      if (!names.has(id)) wrong(`"${id}" in part_at_tip isn't in names.json`);
      if (id === mark.name_id) wrong('has its own name in part_at_tip');
    }
    const points = [...(mark.tip ? [mark.tip] : []), ...Object.values(mark.outlines ?? {}).flat(2)];
    // Each place was looked at on its own, like a mark
    mark.more = mark.more?.filter(({ unsure, status }) => !unsure && (drafts || status === 'approved'));
    points.push(...(mark.more ?? []).map(({ tip }) => tip));
    if (mark.more?.some(({ image }) => image >= images.length)) wrong('is also on an image that isn’t there');
    if (points.some(([x, y]) => x < -1 || y < -1 || x > scan.width + 1 || y > scan.height + 1)) wrong('is partly outside the image');
    marks.push(mark);
  }
  const outlines = readOutlines(folder, drafts || scan.outlines_status === 'approved', images.length, problem);
  return { scan: { ...scan, type }, marks, images: images.map((image) => path.join(folder, image)), outlines };
}

/** Reads everything and changes nothing. With `drafts`, marks that nobody has approved yet are taken too. */
export function readAnatomyFiles(dataDir: string, drafts = false): AnatomyFiles {
  const library = path.join(dataDir, 'library');
  if (!fs.existsSync(library)) throw new PuzzleFileError(`${library} isn't there. It holds one folder for each scan.`);
  const problems: string[] = [];
  const names = checkNames(readJson(path.join(dataDir, 'names.json')), problems);
  const byId = new Map(names.map((entry) => [entry.id, entry]));
  const setsFile = path.join(dataDir, 'sets.json');
  const sets = fs.existsSync(setsFile) ? checkSets(readJson(setsFile), byId, problems) : [];
  const folders = fs.readdirSync(library, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  const scans = folders.map((folder) => readScan(path.join(library, folder), byId, drafts, problems)).filter((scan) => scan !== null);

  const seen = new Set<string>();
  for (const { scan, marks } of scans) {
    for (const { id } of marks) {
      if (seen.has(id)) problems.push(`${scan.id}  mark ${id}  is there twice`);
      seen.add(id);
    }
  }
  const reviewFile = path.join(dataDir, 'review.json');
  const review = fs.existsSync(reviewFile) ? checkReview(readJson(reviewFile), scans, problems) : [];
  return { names, sets, review, scans, problems };
}

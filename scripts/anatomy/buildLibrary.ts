import { createHash } from 'node:crypto';
import type { AnatomyLibrary, AnatomyStructure, CloseReason } from '@/types/anatomy';
import { PuzzleFileError } from '../featured/loadPuzzles';
import { groupOf, groupsOf, isLocked, levelOf, type AnatomyFiles, type NameEntry } from './files';
import { processScan, type ProcessedScan } from './processScan';

const WHY: Record<string, CloseReason> = { 'too broad': 'broad', 'part of it': 'part', near: 'near' };

/** Kinds of `learn_more` page that are about something larger or smaller. */
const WIDER_PAGES = ['wider article', 'labelled case, part of it'];

export const toStructure = (entry: NameEntry): AnatomyStructure => ({
  id: entry.id,
  name: entry.name,
  also: [...entry.also_correct, ...entry.spelling_variants],
  ...(entry.left_right_matters && { sided: true }),
  close: entry.close.map(({ id, why, hint }) => (hint ? [id, WHY[why], hint] : [id, WHY[why]])),
  ...(!entry.guess_only && !isLocked(entry) && { groups: groupsOf(entry), level: levelOf(entry) }),
  ...(entry.learn_more && { learnMore: entry.learn_more }),
  ...(entry.learn_more && entry.learn_more_kind && WIDER_PAGES.includes(entry.learn_more_kind) && { learnMoreIsWider: true }),
});

export interface BuiltLibrary {
  /** Names the library file. It comes from the contents, so any change gives a new one. */
  version: string;
  library: AnatomyLibrary;
  /** Every file of the library, by its full name. The library file itself is last. */
  files: ProcessedScan['files'];
}

export const libraryKey = (version: string) => `anatomy/library/${version}.json`;

/** Puts the whole library into one file, with the images and highlights beside it. Refuses incomplete files. */
export async function buildLibrary({ names, sets, review, scans, problems }: AnatomyFiles, onScan?: (done: number, total: number) => void): Promise<BuiltLibrary> {
  if (problems.length > 0) throw new PuzzleFileError(`Nothing was built. Put these right first:\n${problems.join('\n')}`);
  const library: AnatomyLibrary = { structures: names.map(toStructure), sets: sets.map((set) => ({ id: set.id, name: set.name, group: groupOf(set), structures: [...new Set(set.structures)] })), scans: [], marks: [], review: review.map(({ scan, area }) => ({ scan, area })) };
  const files: BuiltLibrary['files'] = new Map();
  let done = 0;
  // One scan at a time: a stack can take over 1 GB of memory
  for (const entry of scans) {
    if (entry.marks.length > 0) {
      const processed = await processScan(entry);
      library.scans.push(processed.scan);
      library.marks.push(...processed.marks);
      for (const [key, make] of processed.files) files.set(key, make);
    }
    onScan?.(++done, scans.length);
  }
  if (library.marks.length === 0) throw new PuzzleFileError('There are no marks to build a library from.');
  const body = Buffer.from(JSON.stringify(library));
  const version = createHash('sha256').update(body).digest('hex').slice(0, 12);
  files.set(libraryKey(version), async () => body);
  return { version, library, files };
}

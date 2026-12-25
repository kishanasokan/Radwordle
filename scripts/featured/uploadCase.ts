import type { CaseDatabase, FullCase } from './caseDatabase';
import { findDifferences } from './differences';
import type { ImageStore } from './imageStore';
import type { LoadedCase } from './loadPuzzles';
import { checkAddresses, uploadImages } from './uploadImages';

export interface UploadTools {
  db: CaseDatabase;
  store: ImageStore;
  /** Where the images are read back from. Left out, it is the site's own address. */
  imageBase?: string;
  /** Asks a person. True only for a clear yes. */
  confirm(question: string): Promise<boolean>;
  log(line: string): void;
}

export type UploadOutcome = 'saved' | 'unchanged' | 'skipped';

/**
 * Uploads one ready case. The order matters: every image goes up, then some are opened at the players'
 * address, and only then is the database touched. Stopping at any point leaves no broken case behind.
 */
export async function uploadCase(item: LoadedCase, { db, store, imageBase, confirm, log }: UploadTools): Promise<UploadOutcome> {
  const { content, puzzle } = item;
  if (!item.ready || !content || !puzzle) throw new Error(`${item.name} isn't ready.`);
  const stored = await db.readCase(puzzle.catalog_n);

  const { state, added } = await uploadImages(item, store, stored?.full.case.storage_token ?? null);
  await checkAddresses(state, puzzle.series.map((picture) => picture.picture_no), imageBase);
  log(`  ${added === 0 ? 'Images: nothing new to upload' : `Images: ${added} uploaded`}. They load at the site's address.`);

  const full: FullCase = {
    ...content,
    case: {
      ...content.case,
      // The database keeps the first token it was given.
      storage_token: stored?.full.case.storage_token ?? state.storage_token,
      preview_path: state.preview?.path ?? null,
      condition_description: stored?.full.case.condition_description ?? null,
      editor_notes: stored?.full.case.editor_notes ?? null,
    },
    series: content.series.map((picture) => {
      const { storage_prefix, slice_count, start_slice, width, height } = state.pictures[picture.picture_no];
      return { ...picture, storage_prefix, slice_count, start_slice, width, height };
    }),
  };

  const newName = await db.isNewName(content.case.answer);
  if (stored) {
    const { text, images } = findDifferences(stored.full, full);
    if (text.length + images.length === 0 && !newName) {
      log('  Database: already up to date.');
      return 'unchanged';
    }
    if (text.length > 0 && (stored.status === 'scheduled' || stored.status === 'retired')) {
      log(`  This case is ${stored.status} as #${stored.case_number}. Its text would change:`);
      text.forEach((line) => log(`    ${line}`));
      if (!(await confirm('  Save these changes?'))) {
        log('  Database: not changed.');
        return 'skipped';
      }
    }
  }

  if (newName) {
    await db.addName(content.case.answer);
    log(`  Guess list: added "${content.case.answer}".`);
  }
  await db.saveCase(full);
  log('  Database: saved.');
  return 'saved';
}

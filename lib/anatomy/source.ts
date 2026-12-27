import { IMAGE_BASE } from '@/lib/featuredImages';
import { supabase } from '@/lib/supabase';
import { IS_REHEARSAL } from '@/lib/rehearsal';
import { takenOutHere } from './server/arrows';
import type { LibrarySource } from './library';

/** What the API answers when a function isn't in the database. */
const NO_FUNCTION = 'PGRST202';

/**
 * Where the library of this site is, or null while there is none. In development it comes from this computer
 * (`app/dev/anatomy/files`). The live site has one when `anatomy_library` names it (A15).
 */
export async function findLibrary(): Promise<LibrarySource | null> {
  if (process.env.NODE_ENV !== 'production') return { base: '/dev/anatomy/files', path: 'anatomy/library/current.json' };

  const { data, error } = await supabase.rpc('anatomy_current', {}, { get: true });
  if (error && error.code !== NO_FUNCTION) {
    // A build goes on without it, and the page looks again a minute later. After that an error keeps the page as it was
    if (process.env.NEXT_PHASE !== 'phase-production-build') throw new Error(`anatomy_current failed: ${error.code} ${error.message}`);
    return null;
  }
  if (!data) return null;
  // The test site leaves out what Kishan's check of the arrows says (`/arrows`)
  const takenOut = IS_REHEARSAL ? await takenOutHere(data.path) : data.taken_out;
  return { base: IMAGE_BASE, path: data.path, takenOut };
}

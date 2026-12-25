import type { LibrarySource } from './library';

/**
 * Where the library of this site is, or null while there is none. In development it comes from this computer
 * (`app/dev/anatomy/files`). The live site gets one with the `anatomy_library` table, once the real marks are
 * uploaded (A15).
 */
export async function findLibrary(): Promise<LibrarySource | null> {
  if (process.env.NODE_ENV !== 'production') return { base: '/dev/anatomy/files', path: 'anatomy/library/current.json' };
  return null;
}

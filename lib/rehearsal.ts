/**
 * The test site: the live site's code on a private address. It shows the same puzzles on the same days, but saves
 * everything in its own part of the database, so nothing played there reaches real players.
 * A password is needed to open it (proxy.ts).
 *
 * All of this is only on the test site's own branch, which must never be merged. next.config.ts makes sure
 * that the branch can't be built for the live website.
 */
export const IS_REHEARSAL = process.env.NEXT_PUBLIC_REHEARSAL === '1';

/**
 * Makes every Supabase client use the schema `rehearsal`. It has the live site's names, reads the live
 * puzzles and results, and keeps what is saved to itself. It answers only with the key, which is in the
 * browser code and so behind the password too. The schema has to be under Exposed schemas in Supabase.
 */
export const DATABASE_OPTIONS = IS_REHEARSAL
  ? { db: { schema: 'rehearsal' as 'public' }, global: { headers: { 'x-rehearsal-key': process.env.NEXT_PUBLIC_REHEARSAL_KEY ?? '' } } }
  : {};

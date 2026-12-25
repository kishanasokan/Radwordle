import { FAKE_SUPABASE_URL } from './fakeSupabaseAddress';

/**
 * Fails the run if any test tried to change a table it shouldn't, or tried to reach an address
 * outside this machine, such as the live database. fakeSupabase.mjs has already refused it.
 */
export default async function globalTeardown() {
  const response = await fetch(`${FAKE_SUPABASE_URL}/__violations`);
  const violations: string[] = await response.json();
  if (violations.length > 0) {
    throw new Error(
      `The browser tests tried something they must never do:\n${[...new Set(violations)].map((v) => `  - ${v}`).join('\n')}`
    );
  }
}

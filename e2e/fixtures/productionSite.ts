import { spawn } from 'node:child_process';
import { FAKE_SUPABASE_URL } from './fakeSupabaseAddress';

const PORT = 3100;
export const PRODUCTION_URL = `http://localhost:${PORT}`;

/**
 * Builds the site and serves it as the live site is served, on the same made-up data as the other
 * tests. The dev server never prefetches links, so it can't show what a real visit downloads.
 * Returns a function that stops it.
 */
export async function startProductionSite(): Promise<() => void> {
  let output = '';
  let exited = false;
  const site = spawn(`pnpm exec next build && pnpm exec next start -p ${PORT}`, {
    shell: true,
    detached: true, // its own process group, so stop() also ends the server that the shell started
    env: {
      ...process.env,
      NODE_ENV: 'production', // Playwright sets "test"
      NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fake-anon-key',
    },
  });
  site.stdout.on('data', (data) => (output += data));
  site.stderr.on('data', (data) => (output += data));
  site.on('exit', () => (exited = true));

  const stop = () => {
    if (!exited && site.pid) process.kill(-site.pid);
  };

  const deadline = Date.now() + 170_000;
  while (!output.includes('Ready in')) {
    if (exited || Date.now() > deadline) {
      stop();
      throw new Error(`The production site didn't start:\n${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return stop;
}

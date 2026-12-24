import { execFileSync, spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export interface Site {
  name: string;
  dir: string;
  port: number;
}

export const urlOf = ({ port }: Site) => `http://localhost:${port}`;

/** Not the browser tests' port, so a leftover of theirs is never measured by mistake. */
const DATABASE_PORT = 54398;

/** The made-up data's annotated picture is always at port 3000, for both sites. */
const HERE_PORT = 3000;
const BASE_PORT = 3001;

/** Built and served as the live site is, on made-up data, with everything that ships turned on. */
const SITE_ENV = {
  ...process.env,
  NODE_ENV: 'production' as const,
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${DATABASE_PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fake-anon-key',
  NEXT_PUBLIC_SYNC_ENABLED: 'true',
  SYNC_PEPPER: 'an invented pepper for made-up data only',
  GOOGLE_CLIENT_ID: 'an-invented-client.example',
  GOOGLE_CLIENT_SECRET: 'an invented secret',
};

const running: number[] = [];

/** Starts a command in its own process group and waits until it prints `ready`. */
async function start(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, ready: string) {
  const child = spawn(command, args, { cwd, env, detached: true });
  if (child.pid) running.push(child.pid);
  let output = '';
  await new Promise<void>((resolve, reject) => {
    const read = (data: Buffer) => {
      output += data;
      if (output.includes(ready)) resolve();
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('error', reject);
    child.on('exit', () => reject(new Error(`${command} ${args.join(' ')} stopped:\n${output}`)));
  });
}

export function stopSites() {
  for (const pid of running.splice(0)) {
    try {
      process.kill(-pid);
    } catch {
      // Already gone
    }
  }
}

/** The version to compare with, checked out beside the project instead of in it. */
function checkOut(ref: string): string {
  const dir = path.join(tmpdir(), 'radiordle-speed-base');
  if (existsSync(dir)) execFileSync('git', ['checkout', '--quiet', '--detach', ref], { cwd: dir });
  else execFileSync('git', ['worktree', 'add', '--quiet', '--detach', dir, ref]);
  execFileSync('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: dir, stdio: 'ignore' });
  return dir;
}

/** Older versions fetch their fonts from Google while building, which fails now and then. */
function build({ name, dir }: Site) {
  for (let triesLeft = 3; ; triesLeft--) {
    console.log(`Building ${name} ...`);
    rmSync(path.join(dir, '.next'), { recursive: true, force: true });
    try {
      execFileSync('pnpm', ['exec', 'next', 'build'], { cwd: dir, env: SITE_ENV, stdio: 'pipe' });
      return;
    } catch (error) {
      if (triesLeft === 1) throw new Error(`${name} doesn't build:\n${String((error as { stderr?: Buffer }).stderr).slice(0, 3000)}`);
    }
  }
}

/** Builds this folder and `baseRef`, and serves both from the same made-up database. */
export async function startSites(baseRef: string): Promise<[base: Site, here: Site]> {
  const base: Site = { name: baseRef, dir: checkOut(baseRef), port: BASE_PORT };
  const here: Site = { name: 'here', dir: process.cwd(), port: HERE_PORT };
  await start(
    process.execPath,
    ['e2e/fixtures/fakeSupabase.mjs'],
    here.dir,
    { ...process.env, FAKE_SUPABASE_PORT: String(DATABASE_PORT), FAKE_LONG_LIST: '1' },
    'Made-up database'
  );
  for (const site of [base, here]) {
    build(site);
    await start('pnpm', ['exec', 'next', 'start', '-p', String(site.port)], site.dir, SITE_ENV, 'Ready in');
  }
  return [base, here];
}

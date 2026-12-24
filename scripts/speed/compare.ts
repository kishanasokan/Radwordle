/**
 * The speed check of the daily game (FEATURED_PLAN.md §11.10, D08): this folder against another version,
 * on the same machine and the same invented puzzle.
 *
 *   pnpm speed                     against origin/main, about ten minutes
 *   pnpm speed --base <ref>        against another branch or commit
 *   pnpm speed --only downloads    one part: downloads (one minute), games or lighthouse
 *
 * Needs port 3000, so stop a dev server first. Set CHROME_PATH to use another Chrome than Playwright's.
 * Ends with an error when a limit is missed.
 */
import { execFile } from 'node:child_process';
import { parseArgs, promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { getDayNumber } from '@/lib/gameLogic';
import { DESKTOP, measureDownloads, measureGame, PHONE, type Download, type Game } from './measure';
import { startSites, stopSites, urlOf, type Site } from './sites';

const LIGHTHOUSE = 'lighthouse@13.9.1';
const LIGHTHOUSE_RUNS = 5;
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'] as const;
const SLOWDOWN = 4;
/** One game can hit a busy moment of the machine, so a guess counts with its median. */
const GAME_RUNS = 9;

const chrome = process.env.CHROME_PATH ?? chromium.executablePath();
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const weigh = (downloads: Download[], isCounted: (d: Download) => boolean = () => true) =>
  sum(downloads.filter(isCounted).map(({ bytes }) => bytes));

type Row = [what: string, base: string, here: string, limit: string, ok?: boolean];
const rows: Row[] = [];

/** A game that is lost and one that is won, with a guess of every kind (fakeSupabase.mjs has the answers). */
function gamesOf(day: number): string[][] {
  const answers = ['Invented diagnosis alpha', 'Invented diagnosis beta', 'Invented diagnosis gamma'];
  const [answer, close] = [answers[day % 3], answers[(day + 1) % 3]];
  return [
    ['Femoral fracture', close, 'Renal tumor', 'Tibial edema', 'Hepatic abscess'],
    ['Femoral fracture', answer],
  ];
}

async function compareDownloads(sites: Site[]) {
  const browser = await chromium.launch({ executablePath: chrome });
  for (const [name, device] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
    const [base, here] = [await measureDownloads(browser, urlOf(sites[0]), device), await measureDownloads(browser, urlOf(sites[1]), device)];
    for (const [i, downloads] of [base, here].entries()) {
      console.log(`\n${sites[i].name}, ${name}:`);
      for (const { path, type, bytes } of downloads.sort((a, b) => b.bytes - a.bytes)) console.log(`  ${kb(bytes).padStart(9)}  ${type.padEnd(10)} ${path}`);
    }
    const saved = weigh(base) - weigh(here);
    rows.push([`First load, ${name}`, kb(weigh(base)), kb(weigh(here)), 'at least 150 KB less', saved >= 150 * 1024]);
    // Real pictures weigh something else than the invented ones, so this is for information
    const isOwn = ({ path }: Download) => !path.startsWith('/placeholder');
    rows.push([`The same without the puzzle's pictures`, kb(weigh(base, isOwn)), kb(weigh(here, isOwn)), '']);
    const isScript = ({ type }: Download) => type === 'Script';
    rows.push([`JavaScript, ${name}`, kb(weigh(base, isScript)), kb(weigh(here, isScript)), 'at most 15 KB more', weigh(here, isScript) - weigh(base, isScript) <= 15 * 1024]);
  }
  await browser.close();
}

async function compareGames(sites: Site[]) {
  const browser = await chromium.launch({ executablePath: chrome });
  for (const [name, device] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
    const played: Game[][][] = [[], []];
    for (let run = 0; run < GAME_RUNS; run++) {
      for (const [i, site] of sites.entries()) {
        const games: Game[] = [];
        for (const guesses of gamesOf(getDayNumber())) games.push(await measureGame(browser, urlOf(site), device, guesses, SLOWDOWN));
        played[i].push(games);
        console.log(`Game ${run + 1}, ${name}, ${site.name}: ${games.map(({ guessMs }) => guessMs.map(Math.round).join(', ')).join(' | ')} ms`);
      }
    }
    const [slowestBase, slowestHere] = played.map((runs) => {
      const times = runs.map((games) => games.flatMap(({ guessMs }) => guessMs));
      return Math.max(...times[0].map((_, guess) => median(times.map((run) => run[guess]))));
    });
    rows.push([`Slowest guess, ${name}, ${SLOWDOWN}× slower processor`, `${Math.round(slowestBase)} ms`, `${Math.round(slowestHere)} ms`, 'at most 100 ms', slowestHere <= 100]);

    const [base, here] = played.map((runs) => runs.flat());
    // Every shift counts, also those right after a tap, which browsers leave out of their own score
    const shift = (games: Game[]) => Math.max(...games.map(({ shifts }) => sum(shifts.map(({ value }) => value))));
    const outside = here.flatMap(({ shifts }) => shifts.flatMap(({ outsideList }) => outsideList));
    if (outside.length > 0) console.log(`\nMoved outside the bubble list, ${name}:\n  ${[...new Set(outside)].join('\n  ')}`);
    rows.push([
      `Layout shift in a game, ${name}`,
      shift(base).toFixed(4),
      shift(here).toFixed(4),
      device === DESKTOP ? 'at most 0.02' : 'only the bubble list moves',
      device === DESKTOP ? shift(here) <= 0.02 : outside.length === 0,
    ]);
  }
  await browser.close();
}

async function compareLighthouse(sites: Site[]) {
  const scores = sites.map(() => CATEGORIES.map((): number[] => []));
  // In turns, so a busy moment of the machine doesn't count against one of them
  for (let run = 1; run <= LIGHTHOUSE_RUNS; run++) {
    for (const [i, site] of sites.entries()) {
      const { stdout } = await promisify(execFile)(
        'pnpm',
        ['dlx', LIGHTHOUSE, urlOf(site), '--quiet', '--output=json', `--only-categories=${CATEGORIES}`, '--chrome-flags=--headless=new --no-sandbox'],
        { env: { ...process.env, CHROME_PATH: chrome }, maxBuffer: 1e9 }
      );
      const { categories, audits } = JSON.parse(stdout);
      CATEGORIES.forEach((category, c) => scores[i][c].push(Math.round(categories[category].score * 100)));
      const timing = ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index'];
      console.log(`Lighthouse ${run}, ${site.name}: ${scores[i].map((s) => s.at(-1)).join(' / ')}. ${timing.map((t) => `${t} ${audits[t].displayValue}`).join(', ')}`);
    }
  }
  CATEGORIES.forEach((category, c) => {
    const [base, here] = [median(scores[0][c]), median(scores[1][c])];
    rows.push([`Lighthouse mobile, ${category}`, String(base), String(here), 'no lower', here >= base]);
  });
}

async function main() {
  const { values } = parseArgs({ options: { base: { type: 'string', default: 'origin/main' }, only: { type: 'string' } } });
  const parts = Object.entries({ downloads: compareDownloads, games: compareGames, lighthouse: compareLighthouse }).filter(([part]) => !values.only || part === values.only);
  if (parts.length === 0) throw new Error('--only takes downloads, games or lighthouse.');
  const sites = await startSites(values.base);
  // Pages are made on the first visit and then kept
  for (const site of sites) for (let i = 0; i < 2; i++) await (await fetch(urlOf(site))).text();
  for (const [, compare] of parts) await compare(sites);

  console.log(`\n| | ${values.base} | here | Limit | |\n|---|---|---|---|---|`);
  for (const [what, base, here, limit, ok] of rows) console.log(`| ${what} | ${base} | ${here} | ${limit} | ${ok === undefined ? '' : ok ? 'met' : 'MISSED'} |`);
  if (rows.some(([, , , , ok]) => ok === false)) process.exitCode = 1;
}

process.on('SIGINT', () => process.exit(1));
process.on('exit', stopSites);
void main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => process.exit());

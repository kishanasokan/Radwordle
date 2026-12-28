/**
 * A stand-in for Supabase, so the site can run without a database or keys.
 *
 * `pnpm dev:fake` runs this and starts the dev server connected to it, whatever .env.local says.
 * `pnpm dev:phone` does the same at this computer's Wi-Fi address, so a phone can open the site.
 * The browser tests use `pnpm dev:fake`. It answers the site's reads with invented puzzles, for
 * the server-rendered pages as well as the browser. Nothing is stored or sent anywhere.
 *
 * - A finished game may be sent to `game_results` or `featured_results`: it is accepted and thrown away.
 * - Sync works: its functions run in a real Postgres inside this process, which is gone when it stops.
 * - "Continue with Google" leads to a page of this server with two invented players (fakeGoogle.mjs). With
 *   `pnpm dev:google` it leads to the real Google instead, with the setup in .env.local.
 * - Every other write is refused.
 * - In the browser tests it is also the browser's proxy, so a request to any address outside this
 *   machine ends here.
 *
 * Refused writes and outside requests are listed at /__violations. globalTeardown.ts fails the
 * run when that list isn't empty.
 */
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import http from 'node:http';
import { networkInterfaces } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createFakeGoogle, GOOGLE_SETUP } from './fakeGoogle.mjs';

/** This computer's address on its Wi-Fi or cable network. Skips VPNs, which a phone can't reach. */
export function findNetworkAddress(interfaces) {
  return Object.entries(interfaces)
    .filter(([name]) => /^(en|eth|wl)/.test(name))
    .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
    .flatMap(([, addresses]) => addresses)
    .find((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))?.address;
}

const PEPPER = 'an invented pepper for made-up data only';

const isMain = import.meta.url === pathToFileURL(process.argv[1] ?? '').href;
const forPhone = isMain && process.argv[2] === '--phone';
const withRealGoogle = isMain && process.argv[2] === '--real-google';
const host = forPhone ? findNetworkAddress(networkInterfaces()) : '127.0.0.1';
if (!host) {
  console.error('This computer has no Wi-Fi address. Connect it to the same Wi-Fi as the phone, then try again.');
  process.exit(1);
}
// Not 3000 for a phone: a plain `pnpm dev`, which may use the live database, answers there on
// Wi-Fi too, so an address or home screen icon saved on the phone could open that one by mistake.
// Not 3100 either: page-speed.spec.ts uses it.
const PHONE_SITE_PORT = 3200;
const SITE_URL = forPhone ? `http://${host}:${PHONE_SITE_PORT}` : 'http://localhost:3000';

const EPOCH = Date.UTC(2025, 11, 29);
const MS_PER_DAY = 24 * 60 * 60 * 1000;
// A few days of margin, so a run across midnight Eastern still finds its puzzle.
const DAYS = Math.floor((Date.now() - EPOCH) / MS_PER_DAY) + 3;

const IMAGES = ['/placeholder-xray.png', '/placeholder-ct.png', '/placeholder-scan.png'];
// The site only accepts a full address here. "?annotated" tells it apart from the first picture.
const ANNOTATED_IMAGE = `${SITE_URL}/placeholder-ct.png?annotated`;
// Stands in for the article behind Learn More, which must not lead outside this machine.
const ARTICLE = `${SITE_URL}/placeholder-ct.png?lang=us&article=`;

// Everyday terms, not the site's own list. The existing tests need matches for every entry in
// SEARCH_TERMS (helpers.ts) and at least 40 names containing "a".
const FINDINGS = ['fracture', 'effusion', 'tumor', 'carcinoma', 'edema', 'stenosis', 'hernia', 'abscess', 'nodule'];
const PLACES = ['Femoral', 'Tibial', 'Pleural', 'Renal', 'Hepatic', 'Cardiac'];
const OTHER_NAMES = ['Pneumonia', 'Pneumothorax', 'Pneumoperitoneum', 'Pneumomediastinum'];

// The trailing space is deliberate: some real names have one.
const ANSWERS = ['Invented diagnosis alpha', 'Invented diagnosis beta ', 'Invented diagnosis gamma'];

// This archive day has hints as long as the longest real ones.
const LONG_HINTS_DAY = 20;
const hint = (day, n) =>
  `Invented hint ${n}` +
  (day === LONG_HINTS_DAY ? ', which goes on for a while so that it takes up several lines'.repeat(3) : '');

// This archive day has nothing but its answer: no citation, no text about it and no Learn More link.
const BARE_DAY = 22;

// As many names as the real list has, for measuring speed (scripts/speed).
const EXTRA_NAMES = process.env.FAKE_LONG_LIST
  ? Array.from({ length: 890 }, (_, i) => `Invented ${FINDINGS[i % FINDINGS.length]} of type ${i + 1}`)
  : [];

const conditions = [
  ...EXTRA_NAMES,
  ...PLACES.flatMap((place) => FINDINGS.map((finding) => `${place} ${finding}`)),
  ...OTHER_NAMES,
  ...ANSWERS,
]
  .sort((a, b) => a.localeCompare(b))
  .map((name, i) => ({ id: `condition-${i}`, name, created_at: '2026-01-01T00:00:00Z' }));

const puzzles = Array.from({ length: DAYS }, (_, day) => ({
  id: `puzzle-${day}`,
  puzzle_number: day + 1,
  image_url: IMAGES[day % IMAGES.length],
  answer: ANSWERS[day % ANSWERS.length],
  difficulty: 'Easy',
  is_active: true,
  status: 'active',
  last_shown_day: day,
  hint_1: hint(day, 1),
  hint_2: hint(day, 2),
  hint_3: hint(day, 3),
  hint_4: hint(day, 4),
  citation: day === BARE_DAY ? null : 'Invented puzzle for browser tests',
  learn_link: day === BARE_DAY ? null : `${ARTICLE}${day + 1}`,
  annotated_image_url: ANNOTATED_IMAGE,
  condition_description:
    day === BARE_DAY ? null : `Invented text about the condition of puzzle ${day + 1}. It is as long as a real one, so it takes up a few lines.`,
  created_at: '2026-01-01T00:00:00Z',
}));

// The dev server shows the invented Featured Cases of __tests__/fixtures/featured/cases.ts instead. This
// one is for the production build (page-speed.spec.ts), which leaves those out.
const easternDate = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const today = (Date.parse(easternDate) - EPOCH) / MS_PER_DAY;
const featuredCase = {
  id: 'case-1',
  case_number: 1,
  release_day: today - ((today + 1) % 7), // this week's Sunday: day 6 was one
  status: 'scheduled',
  answer: ANSWERS[0],
  clue_vignette: 'broad',
  vignette_broad: 'An invented patient has invented symptoms.',
  vignette_narrow: 'An invented patient has invented symptoms and more.',
  radiopaedia_rid: 900001,
  citation: 'Invented case for browser tests',
  series: [{ id: 'picture-1', picture_no: 1, label: 'XR', kind: 'single', stage_order: 0, storage_prefix: 'invented', slice_count: 1, width: 768, height: 768 }],
  hints: [],
  lab_panels: [],
};

// Each day has the next of the ten systems, and every seventh day a second one. Every eleventh has none.
const SYSTEMS = ['Chest', 'Cardiovascular', 'Neuro', 'Head and neck', 'GI', 'GU', 'OB/GYN', 'Breast', 'MSK', 'Endocrine'];
const archiveSystems = puzzles
  .slice(0, today)
  .flatMap(({ puzzle_number }, day) =>
    (day % 11 === 0 ? [] : day % 7 === 0 ? [day, day + 1] : [day]).map((n) => ({ day_number: day, puzzle_number, system: SYSTEMS[n % 10] }))
  );

const guessRows = [20, 30, 15, 7, 3].map((wins, i) => ({ guess_count: i + 1, total_games: wins, wins }));

const TABLES = {
  conditions,
  puzzles,
  // Every day already has its puzzle, so the site never needs to write a schedule entry.
  puzzle_schedule: puzzles.map((p, day) => ({
    id: `schedule-${day}`,
    day_number: day,
    puzzle_id: p.id,
    is_manual: false,
  })),
  game_results: [],
  game_stats_overall: [{ total_games: 100, total_wins: 75, win_rate: 75, avg_guesses: 2.5, unique_players: 50 }],
  game_stats_by_puzzle: puzzles.map((p) => ({
    puzzle_number: p.puzzle_number,
    times_played: 100,
    wins: 75,
    win_rate: 75,
    avg_guesses: 2.5,
  })),
  game_stats_guess_distribution: guessRows,
  game_stats_guess_distribution_by_puzzle: puzzles.flatMap((p) =>
    guessRows.map((row) => ({ puzzle_number: p.puzzle_number, ...row }))
  ),
  featured_cases: [featuredCase],
  featured_stats_by_case: [1, 2, 3].map((n) => ({ case_number: n, times_played: 100, wins: 80, win_rate: 80 })),
  featured_guess_distribution_by_case: [1, 2, 3].flatMap((n) =>
    [5, 15, 25, 20, 10, 5].map((wins, i) => ({ case_number: n, guess_count: i + 1, wins }))
  ),
};

/** A player who has finished the three invented Featured Cases: the oldest lost, and the other two solved in their own week. */
const RETURNING_PLAYER = 'returning-featured-player';
const playerResults = [1, 2, 3].map((n) => ({
  case_number: n,
  release_day: featuredCase.release_day - (3 - n) * 7,
  won: n > 1,
  guess_count: n > 1 ? n : 6,
  played_live: n > 1,
  played_at: '2026-12-22T12:00:00.123456+00:00',
}));

/** Database functions that only read, by what they are asked. */
const FUNCTIONS = {
  archive_systems: () => archiveSystems,
  // Nobody has finished a daily before: tests that need earlier games answer this themselves
  player_results: () => [],
  featured_player_results: (params) => (params.get('p_hash') === RETURNING_PLAYER ? playerResults : []),
};

/** Where the site may add a finished game. */
const RESULTS = ['game_results', 'featured_results'];

const NOT_FILTERS = new Set(['select', 'order', 'limit', 'offset', 'columns', 'p_hash']);

const FILTERS = {
  eq: (value, wanted) => String(value) === wanted,
  lte: (value, highest) => Number(value) <= Number(highest),
  in: (value, list) => list.slice(1, -1).split(',').includes(String(value)),
};

/** The rows a PostgREST-style address asks for. Throws on a filter it doesn't know. */
function selectRows(rows, params) {
  let result = rows;
  for (const [column, condition] of params) {
    // "hints.stage_order" is about the parts of a row, which come as they are
    if (NOT_FILTERS.has(column) || column.includes('.')) continue;
    const [, name, wanted] = condition.match(/^(\w+)\.(.*)$/) ?? [];
    if (!Object.hasOwn(FILTERS, name ?? '')) {
      throw new Error(`fakeSupabase.mjs doesn't know this filter: ${column}=${condition}`);
    }
    result = result.filter((row) => FILTERS[name](row[column], wanted));
  }
  const offset = Number(params.get('offset') ?? 0);
  const limit = params.has('limit') ? Number(params.get('limit')) : result.length;
  return { total: result.length, page: result.slice(offset, offset + limit) };
}

/** Only opened for the first device that connects, because it takes a second or two. */
let syncDatabase;
async function callSync(name, req) {
  syncDatabase ??= import('./syncDatabase.mjs').then(({ openSyncDatabase }) => openSyncDatabase({ withAnatomy: true })).then(async (database) => {
    // Friend matches need the key that the site makes from its pepper (lib/anatomy/server/site.ts)
    const siteKey = createHmac('sha256', PEPPER).update('anatomy site').digest('hex');
    await database.db.query(`insert into anatomy_library (path, site_key_hash) values ('anatomy/library/000000000000.json', sha256(decode($1, 'hex')))`, [siteKey]);
    return database;
  });
  const { rpc, has } = await syncDatabase;
  if (!has(name)) return { data: null, error: { code: 'PGRST202', message: `There is no function ${name}` } };
  const text = await new Response(req).text();
  return rpc(name, JSON.parse(text));
}

export function createFakeSupabase() {
  const violations = [];
  const answerAsGoogle = createFakeGoogle();

  const server = http.createServer((req, res) => {
    const reply = (status, body, headers = {}) => {
      res.writeHead(status, {
        'content-type': 'application/json',
        'access-control-allow-origin': '*',
        'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*',
        'access-control-allow-methods': '*',
        'access-control-expose-headers': 'content-range',
        ...headers,
      });
      res.end(body === undefined || req.method === 'HEAD' ? undefined : JSON.stringify(body));
    };
    const refuse = (what) => {
      violations.push(what);
      reply(403, { code: 'E2E', message: `Refused by the browser tests: ${what}` });
    };

    // A full address means the browser is using this server as its proxy.
    if (/^https?:/.test(req.url)) return refuse(`request to ${req.method} ${req.url}`);

    const url = new URL(req.url, 'http://fake');
    if (url.pathname === '/__violations') return reply(200, violations);
    if (req.method === 'OPTIONS') return reply(204);
    if (url.pathname.startsWith('/google/')) return void answerAsGoogle(req, res);

    // This site has no Anatomy library, so its built version has no such page
    if (url.pathname === '/rest/v1/rpc/anatomy_current') return reply(200, null);

    const table = url.pathname.match(/^\/rest\/v1\/(\w+)$/)?.[1];
    const isRead = req.method === 'GET' || req.method === 'HEAD';
    const syncFunction = url.pathname.match(/^\/rest\/v1\/rpc\/((?:sync|anatomy)_\w+)$/)?.[1];
    if (syncFunction && req.method === 'POST') {
      callSync(syncFunction, req).then(
        ({ data, error }) => (error ? reply(400, error) : reply(200, data)),
        (error) => reply(500, { code: 'E2E', message: String(error) })
      );
      return;
    }
    if (!isRead) {
      if (req.method === 'POST' && RESULTS.includes(table)) return reply(201);
      return refuse(`write: ${req.method} ${url.pathname}`);
    }

    const rows = TABLES[table] ?? FUNCTIONS[url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1]]?.(url.searchParams);
    if (!rows) return reply(404, { code: 'PGRST205', message: `No fake data for ${url.pathname}` });

    let selected;
    try {
      selected = selectRows(rows, url.searchParams);
    } catch (error) {
      return reply(400, { code: 'E2E', message: error.message });
    }
    const { total, page } = selected;
    if (req.headers.accept?.includes('vnd.pgrst.object')) {
      if (page.length !== 1) {
        return reply(406, { code: 'PGRST116', message: `Expected 1 row, found ${page.length}` });
      }
      return reply(200, page[0]);
    }
    return reply(200, page, { 'content-range': `${page.length ? `0-${page.length - 1}` : '*'}/${total}` });
  });

  // How a browser asks a proxy for an https address.
  server.on('connect', (req, socket) => {
    // A browser may hang up first, and that must not stop the site
    socket.on('error', () => {});
    violations.push(`request to https://${req.url}`);
    socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  });

  return server;
}

if (isMain) {
  const port = Number(process.env.FAKE_SUPABASE_PORT ?? 54399);
  createFakeSupabase().listen(port, host, () => {
    console.log(`Made-up database on http://${host}:${port}. No real data is read or written.`);
    const [command, ...args] = forPhone
      ? ['next', 'dev', '-H', host, '-p', String(PHONE_SITE_PORT)]
      : withRealGoogle
        ? ['next', 'dev']
        : process.argv.slice(2);
    if (!command) return;
    if (forPhone) console.log(`\nOn a phone on the same Wi-Fi, open ${SITE_URL}\nPress Control-C here to stop.\n`);
    const site = spawn(command, args, {
      stdio: 'inherit',
      // These win over .env.local.
      env: {
        ...process.env,
        NEXT_PUBLIC_SUPABASE_URL: `http://${host}:${port}`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fake-anon-key',
        // The Featured Case pages show the invented cases (lib/featured.ts).
        FEATURED_FIXTURES: '1',
        NEXT_PUBLIC_SYNC_ENABLED: 'true',
        SYNC_PEPPER: PEPPER,
        ...(!withRealGoogle && { ...GOOGLE_SETUP, FAKE_GOOGLE_URL: `http://${host}:${port}/google` }),
        ...(forPhone && { NEXT_PUBLIC_HIDE_DEV_BADGE: '1' }),
      },
    });
    site.on('exit', (code) => process.exit(code ?? 1));
  });
}

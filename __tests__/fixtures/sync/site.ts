import { vi } from 'vitest'
import { MAX_GUESSES } from '@/lib/gameLogic'
import type { GameState } from '@/lib/localStorage'
import type { FeaturedPlayerResult } from '@/types/featured'
import { FakeGoogle } from '../../../e2e/fixtures/fakeGoogle.mjs'
import { Browser } from './browser'
import type { TestDatabase } from './database'

/**
 * Browsers that run the site's own code for sync (lib/sync/) against the real routes and a real Postgres.
 *
 * A page can be stopped at every step: each value it saves, each request that leaves and each answer that
 * arrives. What a stopped page still does changes nothing, as if it were closed at that moment. The
 * server can stop at the same steps, while the page goes on.
 *
 * The test file mocks `@/lib/supabase` and `@/lib/playerIdentity` with the fakes at the end.
 */

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE
/** Noon in New York. */
export const noon = (day: number) => Date.UTC(2025, 11, 29, 17) + day * DAY

export const INVENTED = 'Invented diagnosis'
/** Puzzles 1 to 5 were shown again from day 300. */
const puzzleOf = (day: number) => (day >= 300 && day < 305 ? day - 299 : day + 1)

interface ResultRow { player_hash: string; puzzle_number: number; won: boolean; guess_count: number; guesses: string[] | null; played_at: string }

export const site = {
  db: null as unknown as TestDatabase,
  /** The server's clock. Each device has its own. */
  now: noon(400),
  /** game_results: what the site has always sent at the end of a game. */
  results: [] as ResultRow[],
  /** The same for Featured Cases. */
  cases: [] as (FeaturedPlayerResult & { player_hash: string })[],
  isDown: false,
  google: new FakeGoogle(),
  page: null as Page | null,
}

export async function setTime(time: number) {
  site.now = time
  await site.db.setNow(time)
  moveClock(site.page)
}
export const wait = (minutes: number) => setTime(site.now + minutes * MINUTE)
const moveClock = (page: Page | null) => vi.setSystemTime(site.now + (page?.device.clockIsAhead ?? 0))

/** What the site sends when a game is over. */
export const addResult = (playerHash: string, day: number, { isWon, guesses }: Pick<GameState, 'isWon' | 'guesses'>, time: number) =>
  site.results.push({ player_hash: playerHash, puzzle_number: puzzleOf(day), won: isWon, guess_count: guesses.length, guesses, played_at: new Date(time).toISOString() })

const never = new Promise<never>(() => {})

/** One browser. It keeps what a browser keeps when a page is closed. */
export class SiteDevice {
  storage = new Map<string, string>()
  /** The player ID in the cookie and IndexedDB. */
  backupHash: string | null
  browser = new Browser()
  clockIsAhead = 0
  /** Keys that don't fit any more. */
  isFull: (key: string, value: string) => boolean = () => false

  constructor(readonly name: string) {
    this.backupHash = name
    this.storage.set('radiordle_player_hash', name)
  }

  /** Loads a page: its code starts from nothing but what the browser kept. */
  async open(options: { stopAt?: number; what?: 'page' | 'server' } = {}): Promise<Page> {
    const page = new Page(this, options.stopAt ?? Infinity, options.what ?? 'page')
    page.use()
    vi.resetModules()
    const [client, connect, manage, display, state, games, storage, featured, log] = await Promise.all([
      import('@/lib/sync/client'),
      import('@/lib/sync/connect'),
      import('@/lib/sync/manage'),
      import('@/lib/sync/display'),
      import('@/lib/sync/state'),
      import('@/lib/sync/deviceGames'),
      import('@/lib/localStorage'),
      import('@/lib/featuredStorage'),
      import('@/lib/sync/playLog'),
    ])
    page.code = { ...client, ...connect, ...manage, ...display, ...state, ...games, ...storage, ...featured, ...log }
    return page
  }

  /** The same browser once more, with what it has now. */
  copy(): SiteDevice {
    const copy = new SiteDevice(this.name)
    copy.storage = new Map(this.storage)
    copy.backupHash = this.backupHash
    copy.browser = this.browser.copy()
    copy.clockIsAhead = this.clockIsAhead
    return copy
  }

  /** The browser's data is cleared. When Safari does it by itself, the cookies stay. */
  clear({ keepsBackup = false, keepsCookies = false } = {}) {
    this.storage = new Map()
    if (!keepsCookies) [this.browser.cookie, this.browser.readableCookie] = [null, '']
    if (!keepsBackup) this.backupHash = null
  }
}

type Code = typeof import('@/lib/sync/client') &
  typeof import('@/lib/sync/connect') &
  typeof import('@/lib/sync/manage') &
  typeof import('@/lib/sync/display') &
  typeof import('@/lib/sync/state') &
  typeof import('@/lib/sync/deviceGames') &
  typeof import('@/lib/localStorage') &
  typeof import('@/lib/featuredStorage') &
  typeof import('@/lib/sync/playLog')

export class Page {
  code!: Code
  steps = 0
  requests: string[] = []
  isClosed = false
  window = Object.assign(new EventTarget(), { location: { assign: (url: string) => this.leave(url) } })
  /** The address of another site that this page went to. */
  whenLeft: Promise<string>
  private leave!: (url: string) => void
  document: EventTarget & { visibilityState: string; readonly cookie: string }
  private isSafe = false
  private whenClosed: Promise<void>
  private close!: () => void

  constructor(readonly device: SiteDevice, readonly stopAt: number, readonly what: 'page' | 'server') {
    this.whenClosed = new Promise((resolve) => (this.close = resolve))
    this.whenLeft = new Promise((resolve) => (this.leave = resolve))
    this.document = Object.defineProperties(new EventTarget(), {
      visibilityState: { value: 'visible' },
      cookie: { get: () => device.browser.readableCookie },
    }) as Page['document']
  }

  /** One step. Returns true when the page is no longer there. */
  private step(): boolean {
    if (this.isSafe || this.isClosed) return this.isClosed
    if (this.steps++ === this.stopAt) {
      if (this.what === 'server') site.isDown = true
      else {
        this.isClosed = true
        this.close()
      }
    }
    return this.isClosed
  }

  /** Makes this page the one whose code runs. */
  use() {
    site.page = this
    moveClock(this)
    const { device } = this
    const methods = {
      getItem: (key: string) => device.storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (this.step()) return
        if (device.isFull(key, value)) throw new DOMException('Full', 'QuotaExceededError')
        device.storage.set(key, String(value))
      },
    }
    vi.stubGlobal('localStorage', new Proxy(methods, {
      ownKeys: () => [...device.storage.keys()],
      getOwnPropertyDescriptor: (_, key) => (device.storage.has(String(key)) ? { enumerable: true, configurable: true, value: '' } : undefined),
    }))
    vi.stubGlobal('window', this.window)
    vi.stubGlobal('document', this.document)
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => this.fetch(url, init))
  }

  /** Runs code of the page to its end, or until the page is closed. */
  async run<T>(action: (code: Code) => T): Promise<Awaited<T> | undefined> {
    this.use()
    return (await Promise.race([action(this.code), this.whenClosed])) as Awaited<T> | undefined
  }

  /** What the player does isn't interrupted: the daily saves a guess in one go. */
  private safely(action: () => void) {
    this.use()
    this.isSafe = true
    try {
      action()
    } finally {
      this.isSafe = false
    }
  }

  private async fetch(url: string, { method = 'GET', body }: RequestInit = {}): Promise<Response> {
    if (url === 'https://oauth2.googleapis.com/token') { // the site's server asks this, not the page
      const answer = site.google.token(String(body))
      return Response.json(answer.body, { status: answer.status })
    }
    const offline = () => new TypeError('Failed to fetch')
    if (this.step()) return never // before it leaves
    if (site.isDown) throw offline()
    this.requests.push(`${method} ${url}`)
    if (url.startsWith('/api/featured-stats?')) return Response.json({ results: site.cases.filter(({ player_hash }) => url.endsWith(`=${player_hash}`)) })
    vi.setSystemTime(site.now)
    const response = await this.device.browser.request(method, url.replace('/api/sync/', ''), body ? JSON.parse(String(body)) : undefined)
    moveClock(this)
    if (this.step()) return never // the server is done, and the answer doesn't arrive
    if (site.isDown) throw offline()
    vi.setSystemTime(site.now)
    this.device.browser.receive(response)
    moveClock(this)
    if (this.step()) return never // the cookie arrived
    const text = site.isDown ? '{"half an ans' : await response.text()
    return new Response(text, { status: response.status, headers: { date: new Date(site.now).toUTCString() } })
  }

  /** A request that the browser sends to the database itself. */
  async readTable(rows: object[]): Promise<{ data: object[] | null; error: object | null }> {
    if (this.step()) return never
    return site.isDown ? { data: null, error: { message: 'TypeError: Failed to fetch' } } : { data: rows, error: null }
  }

  /** "Continue with Google", up to the site's own page again. That is a new one, so open it next. */
  async signIn(email: string) {
    const url = await this.run((code) => Promise.race([this.whenLeft, code.startGoogle()]))
    if (typeof url !== 'string') throw new Error('The page didn’t go to Google')
    // Google and the site's server have the right time, whatever this device thinks
    vi.setSystemTime(site.now)
    const end = await this.device.browser.follow(site.google.signIn(url, email))
    moveClock(this)
    if (end !== '/sync?google=done') throw new Error(`Signing in ended at ${end}`)
  }

  /** The page has loaded. */
  start = () =>
    this.run((code) => {
      code.startSync()
      return code.syncNow()
    })

  /** The player comes back to the tab. */
  sync = () => this.run((code) => code.syncNow())

  /** Guesses until the game is over: a win at `won`, or a loss. Like GameClient, and then useSyncedGame. */
  play(mode: 'daily' | 'archive', day: number, won: number | null) {
    this.use()
    const guesses = won ?? MAX_GUESSES
    const start = this.code.getGameState(day)?.guesses.length ?? 0
    for (let n = start + 1; n <= guesses; n++) this.guess(mode, day, n === won)
  }

  guess(mode: 'daily' | 'archive', day: number, isRight: boolean) {
    const { code, device } = this
    this.safely(() => {
      const before = code.getGameState(day) ?? { dayNumber: day, guesses: [], guessResults: [], revealedHints: 0, isComplete: false, isWon: false, hasPartialMatch: false }
      if (before.isComplete) throw new Error(`Day ${day} is finished on ${device.name}`)
      code.holdGame('day', day)
      const guesses = [...before.guesses, `${INVENTED} ${before.guesses.length + 1}`]
      const isComplete = isRight || guesses.length === MAX_GUESSES
      code.updateGuessTimeStatistics(10)
      if (isComplete && mode === 'daily') code.updateStatistics(isRight, guesses.length, day)
      if (isComplete && mode === 'archive') code.updateArchiveStatistics(isRight, guesses.length)
      const state: GameState = {
        ...before, guesses, guessResults: [...before.guessResults, isRight ? 'correct' : 'incorrect'],
        revealedHints: isComplete ? before.revealedHints : before.revealedHints + 1, isComplete, isWon: isRight,
      }
      code.saveGameState(state)
      if (isComplete && !site.isDown) {
        addResult(device.name, day, state, site.now)
      }
      code.noteDay(state, mode, { hasNewGuess: true, seconds: 30 })
    })
  }

  playCase(caseNumber: number, won: number | null, { releaseDay, startedDay = releaseDay }: { releaseDay: number; startedDay?: number }) {
    const { code, device } = this
    this.safely(() => {
      code.holdGame('featured', caseNumber)
      const count = won ?? 6
      const guesses = Array.from({ length: count }, (_, i) => ({ name: `${INVENTED} ${i + 1}`, result: won && i === count - 1 ? ('correct' as const) : ('incorrect' as const) }))
      const game = { releaseDay, startedDay, startedAt: Date.now() - MINUTE, guesses, finished: true, won: won !== null, slices: {} }
      code.saveFeaturedGame(caseNumber, game)
      if (!site.isDown) {
        site.cases.push({ player_hash: device.name, case_number: caseNumber, release_day: releaseDay, won: won !== null, guess_count: count, played_live: startedDay < releaseDay + 7, played_at: new Date(site.now).toISOString() })
      }
      code.noteCase(caseNumber, game, { hasNewGuess: true })
    })
  }

  get numbers() {
    this.use()
    const { gamesPlayed, gamesWon, currentStreak, maxStreak } = this.code.getDisplayStatistics()
    return { played: gamesPlayed, won: gamesWon, streak: currentStreak, best: maxStreak }
  }
}

// ── For vi.mock ──────────────────────────────────────────────────────────────

const TABLES: Record<string, () => object[]> = {
  puzzle_schedule: () => Array.from({ length: 460 }, (_, day) => ({ day_number: day, puzzle_id: `puzzle-${puzzleOf(day)}` })),
  puzzles: () => Array.from({ length: 460 }, (_, i) => ({ id: `puzzle-${i + 1}`, puzzle_number: i + 1 })),
}

/** `supabase`, for the routes and for the page. */
export const fakeSupabase = {
  rpc: (name: string, args: Record<string, unknown>) =>
    name === 'player_results'
      ? site.page!.readTable(site.results.filter(({ player_hash }) => player_hash === args.p_hash))
      : site.db.rpc(name, args),
  from: (table: string) => {
    let rows = TABLES[table]() as Record<string, unknown>[]
    const query = {
      select: () => query,
      order: () => query,
      eq: (column: string, value: unknown) => ((rows = rows.filter((row) => row[column] === value)), query),
      lte: (column: string, value: number) => ((rows = rows.filter((row) => (row[column] as number) <= value)), query),
      range: (from: number, to: number) => site.page!.readTable(rows.slice(from, to + 1)),
    }
    return query
  },
}

/** What sync uses of `@/lib/playerIdentity`, with the cookie and IndexedDB as one place. */
export const fakePlayerIdentity = {
  checkBackupStorageOnly: async () => ({ backupHash: site.page!.device.backupHash }),
  getOrCreatePlayerHash: async () => {
    const { device } = site.page!
    const known = device.storage.get('radiordle_player_hash') ?? device.backupHash
    if (known) return known // only the daily's recovery puts one back that is missing in localStorage
    const hash = `${device.name} new`
    device.storage.set('radiordle_player_hash', hash)
    device.backupHash = hash
    return hash
  },
}

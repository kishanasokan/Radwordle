/**
 * What the sync tables and functions allow (FEATURED_PLAN.md §9.4, §9.5 and §9.9), on a real Postgres
 * with the real migration. The routes that use them are tested in api/sync.test.ts.
 */
import { createHash } from 'node:crypto'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { getDayNumber } from '@/lib/gameLogic'
import { openDatabase, type TestDatabase } from '../fixtures/sync/database'

const TABLES = ['sync_profiles', 'sync_accounts', 'sync_sources', 'sync_devices', 'sync_plays']
const DAY_MS = 24 * 60 * 60 * 1000
const today = getDayNumber()

let db: TestDatabase
beforeAll(async () => { db = await openDatabase() })
beforeEach(() => db.setNow(null))

/** A key as the website makes it from a Google account or a device token. */
const key = (value: string) => createHash('sha256').update(value).digest('hex')
let made = 0
const unique = (name: string) => `${name}-${++made}`

const start = (hash: string, rest: object = {}) => ({
  player_hash: hash, daily_played: 0, daily_won: 0, daily_wins: [0, 0, 0, 0, 0, 0], daily_streak: 0, daily_best_streak: 0, daily_last_day: null,
  archive_played: 0, archive_won: 0, archive_wins: [0, 0, 0, 0, 0, 0], guess_seconds: 0, guess_count: 0, ...rest,
})
const play = (day: number, rest: object = {}) => ({
  mode: 'daily', day, finished: true, won: true, guess_count: 2, guesses: ['A', 'B'], results: ['incorrect', 'correct'], hints_shown: 1, seconds: 30,
  finished_at: new Date().toISOString(), release_day: null, started_day: null, ...rest,
})
const playing = (day: number, guesses: number) => play(day, { finished: false, won: false, guess_count: guesses, guesses: [], results: [], finished_at: null })

interface State {
  status: string
  rev: number
  more: boolean
  accounts: { id: string; hint: string }[]
  devices: { id: string; name: string; is_this: boolean }[]
  sources: { id: string; player_hash: string; connected_at: string; daily_streak: number }[]
  plays: { player_hash: string; mode: string; day: number; finished: boolean; won: boolean; guess_count: number; finished_at: string; before_start: boolean; rev: number }[]
}
/** Calls a function and expects it to work. */
async function call(name: string, args: Record<string, unknown>): Promise<State> {
  const { data, error } = await db.rpc(`sync_${name}`, args)
  if (error) throw new Error(`${error.code} ${error.message}`)
  return data as State
}

/** One device. Its name is its player hash too. */
class Device {
  readonly token: string
  constructor(readonly name: string) { this.token = key(`token of ${name}`) }
  create = (account: string, { games = [] as object[], hint = 'k•••@gmail.com', begin = {}, startOver = false } = {}) =>
    call('create', { p_token: this.token, p_device: this.name, p_key: key(account), p_hint: hint, p_start: start(this.name, begin), p_games: games, p_start_over: startOver })
  connect = (account: string, { games = [] as object[], begin = {}, restore = false } = {}) =>
    call('connect', { p_token: this.token, p_device: this.name, p_key: key(account), p_start: start(this.name, begin), p_games: games, p_restore: restore })
  fetch = (after = 0) => call('fetch', { p_token: this.token, p_after: after })
  send = (games: object[], seconds = 0, count = 0, after = 0) =>
    call('send', { p_token: this.token, p_games: games, p_guess_seconds: seconds, p_guess_count: count, p_after: after })
  remove = (device?: string) => call('remove_device', { p_token: this.token, p_device: device ?? null })
  delete = () => call('delete', { p_token: this.token })
  addAccount = (account: string, startOver = false) => call('add_account', { p_token: this.token, p_key: key(account), p_hint: 'w•••@work.example', p_start_over: startOver })
  removeAccount = (id: string) => call('remove_account', { p_token: this.token, p_account: id })
  combine = (account: string, revs: [number, number], streaks: object[] = []) =>
    call('combine', { p_token: this.token, p_key: key(account), p_rev: revs[0], p_other_rev: revs[1], p_streaks: streaks })
}
const look = (account: string, after = 0) => call('look', { p_key: key(account), p_after: after })

/** A new profile with one device connected. */
async function makeProfile(options: Parameters<Device['create']>[1] = {}) {
  const account = unique('google account')
  const device = new Device(unique('phone'))
  return { account, device, state: await device.create(account, options) }
}
const days = (state: State) => state.plays.map(({ day }) => day)

describe('access', () => {
  it.each(['anon', 'authenticated', 'service_role'])('%s can’t read or change any table', async (role) => {
    await makeProfile({ games: [play(1)] })
    for (const table of TABLES) {
      for (const sql of [`select * from ${table}`, `insert into ${table} default values`, `update ${table} set profile_id = null`, `delete from ${table}`, `truncate ${table}`]) {
        await expect(db.query(sql.replace('sync_profiles set profile_id', 'sync_profiles set id'), role)).rejects.toThrow('permission denied')
      }
    }
  })

  it('the public key can call the ten functions of the website, and nothing else can call any', async () => {
    const callable = (role: string) =>
      db.query<{ proname: string }>(`select proname from pg_proc where proname like 'sync\\_%' and has_function_privilege('${role}', oid, 'execute') order by 1`)
    expect((await callable('anon')).map(({ proname }) => proname)).toEqual(
      ['add_account', 'combine', 'connect', 'create', 'delete', 'fetch', 'look', 'remove_account', 'remove_device', 'send'].map((name) => `sync_${name}`)
    )
    expect(await callable('authenticated')).toEqual([])
    expect(await callable('service_role')).toEqual([])
  })

  it('row-level security is on, without any policy', async () => {
    const rows = await db.query(`select relname from pg_class where relname like 'sync\\_%' and relkind = 'r' and relrowsecurity`)
    expect(rows).toHaveLength(TABLES.length)
    expect(await db.query('select * from pg_policies')).toEqual([])
  })

  it('no function can be tricked by a changed search path', async () => {
    expect(await db.query(`select proname from pg_proc where proname like 'sync\\_%' and not coalesce(proconfig @> array['search_path=""'], false)`)).toEqual([])
  })

  it('a player hash opens nothing', async () => {
    const { device } = await makeProfile({ games: [play(1)] })
    for (const guess of [device.name, key(device.name), '', '%', key('')]) {
      expect(await call('look', { p_key: guess })).toEqual({ status: 'none' })
      expect(await call('connect', { p_token: key('x'), p_device: 'x', p_key: guess, p_start: start(device.name), p_games: [] })).toEqual({ status: 'none' })
      for (const [name, rest] of Object.entries({ fetch: {}, send: { p_games: [], p_guess_seconds: 0, p_guess_count: 0 }, delete: {}, remove_device: {}, remove_account: { p_account: '00000000-0000-0000-0000-000000000000' } })) {
        expect(await call(name, { p_token: guess, ...rest })).toEqual({ status: 'disconnected' })
      }
    }
  })

  it('a device with the player hash of someone else sees and changes only its own profile', async () => {
    const victim = await makeProfile({ games: [play(1)] })
    const other = new Device(unique('other'))
    await call('create', { p_token: other.token, p_device: 'x', p_key: key(unique('google account')), p_hint: 'x', p_start: start(victim.device.name), p_games: [play(1, { won: false }), play(2)] })
    expect(days(await other.fetch())).toEqual([1, 2])
    expect(await victim.device.fetch()).toMatchObject({ rev: victim.state.rev, plays: victim.state.plays, sources: victim.state.sources })
  })

  it('a device can’t remove one of another profile', async () => {
    const [mine, theirs] = [await makeProfile(), await makeProfile()]
    await mine.device.remove(theirs.state.devices[0].id)
    expect((await theirs.device.fetch()).status).toBe('ok')
  })

  it('a copy of the database holds no token or Google account, nor what the website makes of them', async () => {
    const { account, device } = await makeProfile({ games: [play(1)] })
    await device.addAccount('google account 1234567890')
    const rows = await Promise.all(TABLES.map((table) => db.query(`select t::text as row from ${table} t`)))
    const dump = JSON.stringify(rows)
    expect(dump).toContain(device.name)
    for (const secret of [account, 'google account 1234567890', device.token, key(account), key('google account 1234567890')]) expect(dump).not.toContain(secret)

    // What is in it doesn't connect anything either
    const [{ hash }] = await db.query<{ hash: string }>(`select encode(token_hash, 'hex') as hash from sync_devices where name = '${device.name}'`)
    expect(await call('fetch', { p_token: hash })).toEqual({ status: 'disconnected' })
  })
})

describe('what is saved', () => {
  it('comes back in the answer to connecting, and to a second device', async () => {
    const { account, state } = await makeProfile({ games: [play(1), playing(2, 1)], begin: { daily_played: 9, daily_streak: 4 } })
    expect(state).toMatchObject({ status: 'ok', rev: 3, more: false, accounts: [{ hint: 'k•••@gmail.com' }] })
    expect(state.sources).toMatchObject([{ daily_played: 9, daily_streak: 4 }])
    expect(state.devices).toMatchObject([{ is_this: true }])

    const laptop = await new Device(unique('laptop')).connect(account, { games: [play(3)] })
    expect(days(laptop)).toEqual([1, 2, 3])
    expect(laptop.sources).toHaveLength(2)
    expect(laptop.devices.map(({ is_this }) => is_this).sort()).toEqual([false, true])
  })

  it('has before_start only on games sent while connecting', async () => {
    const { device } = await makeProfile({ games: [play(1)] })
    // Sent by someone who calls the function directly
    const { plays } = await device.send([play(2, { before_start: true, player_hash: 'someone-else', rev: 1 }), play(1)])
    expect(plays.map(({ day, before_start, player_hash, rev }) => [day, before_start, player_hash, rev])).toEqual([[1, true, device.name, 1], [2, false, device.name, 3]])
  })

  it('takes the time of connecting from its own clock, and no finishing time after that', async () => {
    const now = Date.UTC(2026, 11, 24, 12)
    await db.setNow(now)
    const future = { finished_at: '2030-01-01T00:00:00Z' }
    const { device, state } = await makeProfile({ games: [play(1, future), play(2, { finished_at: null })], begin: { connected_at: '2020-01-01T00:00:00Z', id: '00000000-0000-0000-0000-000000000000' } })
    expect(Date.parse(state.sources[0].connected_at)).toBe(now)
    expect(state.plays.map(({ finished_at }) => finished_at && Date.parse(finished_at))).toEqual([now, null])
    await db.setNow(now + 1000)
    const { plays } = await device.send([play(3, future), play(4, { finished_at: null }), play(5, { finished_at: '2026-12-24T11:00:00Z' })], 0, 0, state.rev)
    expect(plays.map(({ finished_at }) => Date.parse(finished_at) - now)).toEqual([1000, 1000, -3_600_000])
  })

  it('doesn’t change when it is sent again', async () => {
    const { device } = await makeProfile({ games: [play(1), playing(2, 2)] })
    const before = await device.fetch()
    const after = await device.send([play(1, { seconds: 999, guesses: ['X', 'Y'], hints_shown: 0 }), playing(2, 2), playing(2, 1), playing(1, 4), play(1)])
    expect([after.rev, after.plays]).toEqual([before.rev, before.plays])
  })

  it('moves an unfinished game forward, and then it is fetched again', async () => {
    const { device, state } = await makeProfile({ games: [playing(1, 1)] })
    const further = await device.send([playing(1, 3)], 0, 0, state.rev)
    expect(further.plays).toMatchObject([{ day: 1, finished: false, guess_count: 3, before_start: false }])
    const finished = await device.send([play(1)], 0, 0, further.rev)
    expect(finished.plays).toMatchObject([{ day: 1, finished: true, won: true, guess_count: 2 }])
    expect((await device.fetch(finished.rev)).plays).toEqual([])
    expect((await device.fetch()).plays).toHaveLength(1)
  })

  it('keeps both results when a cleared browser finishes the same game again', async () => {
    const { device } = await makeProfile()
    await device.send([play(1, { won: false, guess_count: 5, guesses: [], results: [] })])
    const { plays } = await device.send([play(1), playing(1, 1)])
    expect(plays.map(({ won, guess_count }) => [won, guess_count])).toEqual([[false, 5], [true, 2]])
  })

  it('keeps the higher guess time', async () => {
    const { device } = await makeProfile({ begin: { guess_seconds: 100.5, guess_count: 10 } })
    const time = async (...sent: [number, number]) => (await device.send([], ...sent)).sources.map((source) => [Reflect.get(source, 'guess_seconds'), Reflect.get(source, 'guess_count')])[0]
    expect(await time(5, 1)).toEqual([100.5, 10])
    expect(await time(120, 12)).toEqual([120, 12])
    expect(await time(90, 12)).toEqual([120, 12])
    expect(await time(90, 13)).toEqual([90, 13])
  })

  it('is fetched in pages when there is a lot', async () => {
    const games = ['daily', 'archive', 'unknown'].flatMap((mode) => Array.from({ length: 330 }, (_, day) => play(day, { mode })))
    const { account, device, state } = await makeProfile({ games })
    expect([state.plays.length, state.more]).toEqual([990, false])
    for (let i = 0; i < 2; i++) await new Device(unique('tablet')).connect(account, { games })

    const seen: string[] = []
    const sources = new Set<string>()
    let page = await device.fetch()
    for (;;) {
      seen.push(...page.plays.map(({ player_hash, mode, day }) => `${player_hash} ${mode} ${day}`))
      for (const { id } of page.sources) sources.add(id)
      if (!page.more) break
      page = await device.fetch(page.rev)
    }
    expect([seen.length, new Set(seen).size, sources.size]).toEqual([2970, 2970, 3])
    expect((await device.fetch(page.rev)).plays).toEqual([])
  })

  it.each<[string, object]>([
    ['a day still to come', play(today + 2)],
    ['a day before the first', play(-1)],
    ['6 guesses in a daily', play(2, { guess_count: 6, guesses: [], results: [] })],
    ['no guesses', play(2, { guess_count: 0, guesses: [], results: [] })],
    ['a win that isn’t finished', play(2, { finished: false, finished_at: null })],
    ['another mode', play(2, { mode: 'weekly' })],
    ['a list of guesses of another length', play(2, { guesses: ['A'] })],
    ['an empty place in the guesses', play(2, { guesses: ['A', null] })],
    ['a very long guess', play(2, { guesses: ['A', 'B'.repeat(1500)] })],
    ['an unknown result', play(2, { results: ['correct', 'nearly'] })],
    ['a release day in a daily', play(2, { release_day: 6, started_day: 6 })],
    ['a Featured Case without its days', play(2, { mode: 'featured' })],
    ['a Featured Case from a Monday', play(2, { mode: 'featured', release_day: 7, started_day: 7 })],
    ['a Featured Case started before it was out', play(2, { mode: 'featured', release_day: 13, started_day: 12 })],
    ['a Featured Case still to come', play(2, { mode: 'featured', release_day: 6 + 7 * 1000, started_day: 6 + 7 * 1000 })],
  ])('refuses %s, and then saves nothing at all', async (_, wrong) => {
    const { device, state } = await makeProfile()
    await expect(device.send([play(1), wrong])).rejects.toThrow(/^(23514|22023)/)
    expect((await device.fetch()).rev).toBe(state.rev)

    const [account, other] = [unique('google account'), new Device(unique('other'))]
    await expect(other.create(account, { games: [play(1), wrong] })).rejects.toThrow(/^(23514|22023)/)
    expect([(await look(account)).status, (await other.fetch()).status]).toEqual(['none', 'disconnected'])
  })

  it('takes a Featured Case with 6 guesses', async () => {
    const { state } = await makeProfile({ games: [play(1, { mode: 'featured', won: false, guess_count: 6, guesses: [], results: [], release_day: 349, started_day: 350 })] })
    expect(state.plays).toMatchObject([{ mode: 'featured', day: 1, release_day: 349, started_day: 350 }])
  })
})

describe('what is saved stays, whoever tries', () => {
  // As the owner of the tables, who may do anything that the tables themselves don't refuse
  it.each([
    ['change a finished game', 'update sync_plays set won = false where finished'],
    ['change when a game was finished', 'update sync_plays set finished_at = now() where finished'],
    ['take an unfinished game back', 'update sync_plays set guess_count = 1 where not finished'],
    ['move a game to another day', 'update sync_plays set day = 9, guess_count = 4 where not finished'],
    ['remove a game', 'delete from sync_plays'],
    ['change a starting point', 'update sync_sources set daily_played = daily_played + 1'],
    ['lower the guess time', 'update sync_sources set guess_count = guess_count - 1'],
    ['remove a starting point', 'delete from sync_sources'],
    ['remove a profile', 'delete from sync_profiles'],
    ['empty the games', 'truncate sync_plays'],
    ['empty the starting points', 'truncate sync_sources cascade'],
    ['empty everything', 'truncate sync_profiles cascade'],
  ])('refuses to %s', async (_, sql) => {
    const { device } = await makeProfile({ games: [play(1), playing(2, 3)], begin: { guess_count: 5 } })
    const before = await device.fetch()
    await expect(db.query(sql)).rejects.toThrow('can’t be changed or removed')
    expect(await device.fetch()).toMatchObject({ rev: before.rev, plays: before.plays, sources: before.sources })
  })
})

describe('devices', () => {
  it('can be removed, by another one or by themselves, and what they saved stays', async () => {
    const { account, device } = await makeProfile({ games: [play(1)] })
    const laptop = new Device(unique('laptop'))
    const { devices } = await laptop.connect(account, { games: [play(2)] })
    await device.remove(devices.find(({ is_this }) => is_this)!.id)
    expect((await laptop.fetch()).status).toBe('disconnected')
    expect(await laptop.send([play(3)])).toEqual({ status: 'disconnected' })

    await device.remove()
    expect((await device.fetch()).status).toBe('disconnected')
    expect(await look(account)).toMatchObject({ status: 'ok', devices: [], plays: [{ day: 1 }, { day: 2 }] })
  })

  it('are at most 20, and the one not seen for the longest makes room', async () => {
    const now = Date.UTC(2026, 11, 1)
    await db.setNow(now)
    const { account, device } = await makeProfile({ games: [play(1)] })
    const others = Array.from({ length: 20 }, () => new Device(unique('tablet')))
    for (const [i, other] of others.entries()) {
      await db.setNow(now + (i + 1) * 1000)
      if (i === 10) await device.fetch()
      const { devices } = await other.connect(account)
      expect(devices).toHaveLength(Math.min(i + 2, 20))
    }
    expect((await others[0].fetch()).status).toBe('disconnected')
    expect((await others[1].fetch()).status).toBe('ok')
    expect(await device.fetch()).toMatchObject({ status: 'ok', plays: [{ day: 1 }] })
    expect((await device.fetch()).sources).toHaveLength(21)
  })
})

describe('a Google account', () => {
  it('can’t start a second profile', async () => {
    const { account } = await makeProfile({ games: [play(1)] })
    const other = new Device(unique('other'))
    for (const startOver of [false, true]) expect(await other.create(account, { startOver })).toEqual({ status: 'taken' })
    expect((await other.fetch()).status).toBe('disconnected')
    expect(await look(account)).toMatchObject({ status: 'ok', plays: [{ day: 1 }], devices: { length: 1 } })
  })

  it('has a hint of 1 to 60 characters', async () => {
    for (const hint of ['', 'k'.repeat(61)]) await expect(new Device(unique('phone')).create(unique('google account'), { hint })).rejects.toThrow('23514')
  })

  it('opens the profile beside the first one, and each works without the other', async () => {
    const second = unique('google account')
    const { account, device } = await makeProfile({ games: [play(1)] })
    // The answer to the first try can get lost
    for (let i = 0; i < 2; i++) expect(await device.addAccount(second)).toEqual({ status: 'ok' })
    const accounts = [{ hint: 'k•••@gmail.com' }, { hint: 'w•••@work.example' }]
    for (const each of [account, second]) expect(await look(each)).toMatchObject({ status: 'ok', accounts, plays: [{ day: 1 }] })
    expect(await device.fetch()).toMatchObject({ accounts })
    expect(days(await new Device(unique('laptop')).connect(second, { games: [play(2)] }))).toEqual([1, 2])
  })

  it('can be taken off again, but never the last one, or one of another profile', async () => {
    const second = unique('google account')
    const { account, device, state } = await makeProfile({ games: [play(1)] })
    const stranger = await makeProfile()
    expect(await device.removeAccount(state.accounts[0].id)).toEqual({ status: 'last' })
    await device.addAccount(second)
    expect(await device.removeAccount(stranger.state.accounts[0].id)).toEqual({ status: 'ok' })
    expect((await look(stranger.account)).status).toBe('ok')

    // The answer to the first try can get lost
    for (let i = 0; i < 2; i++) expect(await device.removeAccount(state.accounts[0].id)).toEqual({ status: 'ok' })
    expect(await look(account)).toEqual({ status: 'none' })
    expect(await look(second)).toMatchObject({ status: 'ok', accounts: { length: 1 }, plays: [{ day: 1 }] })
    expect(await device.removeAccount((await device.fetch()).accounts[0].id)).toEqual({ status: 'last' })
    expect((await look(second)).status).toBe('ok')
    // It can start a profile of its own then
    expect((await new Device(unique('phone')).create(account)).status).toBe('ok')
  })

  it('isn’t taken from another profile', async () => {
    const [theirs, mine] = [await makeProfile(), await makeProfile()]
    for (const startOver of [false, true]) expect(await mine.device.addAccount(theirs.account, startOver)).toEqual({ status: 'taken' })
    expect(await look(theirs.account)).toMatchObject({ status: 'ok', devices: [{ name: theirs.device.name }] })
  })

  it('of a deleted profile can start a new one, when the player says so', async () => {
    const old = await makeProfile({ games: [play(1)] })
    await old.device.delete()
    const device = new Device(unique('phone'))
    expect(await device.create(old.account)).toEqual({ status: 'deleted' })
    expect(await device.create(old.account, { startOver: true })).toMatchObject({ status: 'ok', plays: [] })

    const [mine, other] = [await makeProfile(), await makeProfile()]
    await other.device.delete()
    expect(await mine.device.addAccount(other.account)).toEqual({ status: 'deleted' })
    expect(await mine.device.addAccount(other.account, true)).toEqual({ status: 'ok' })
  })
})

describe('deleting', () => {
  const now = Date.UTC(2026, 11, 1)
  const count = async (hash: string) => {
    const [{ n }] = await db.query<{ n: number }>(`select count(*)::int as n from sync_plays where player_hash = '${hash}'`)
    return n
  }

  it('hides everything at once, and the account brings it back for 30 days', async () => {
    await db.setNow(now)
    const { account, device } = await makeProfile({ games: [play(1)], begin: { daily_streak: 7 } })
    const laptop = new Device(unique('laptop'))
    await laptop.connect(account)
    expect(await device.delete()).toEqual({ status: 'ok' })
    expect([(await device.fetch()).status, (await laptop.fetch()).status]).toEqual(['disconnected', 'disconnected'])

    await db.setNow(now + 30 * DAY_MS - 1)
    expect(await look(account)).toMatchObject({ status: 'deleted', plays: [{ day: 1 }], devices: [] })
    expect(await laptop.connect(account)).toMatchObject({ status: 'deleted' })
    expect((await laptop.fetch()).status).toBe('disconnected')
    const restored = await laptop.connect(account, { restore: true, games: [play(2)] })
    expect(restored).toMatchObject({ status: 'ok', plays: [{ day: 1 }, { day: 2 }] })
    expect(restored.sources).toHaveLength(3)

    // It is no longer deleted, so nothing erases it
    await db.setNow(now + 400 * DAY_MS)
    await makeProfile()
    expect(await laptop.fetch()).toMatchObject({ status: 'ok', plays: [{ day: 1 }, { day: 2 }] })
  })

  it('erases it after 30 days, the next time anyone connects', async () => {
    await db.setNow(now)
    const { account, device } = await makeProfile({ games: [play(1)] })
    await device.delete()
    await db.setNow(now + 30 * DAY_MS)
    expect(await look(account)).toEqual({ status: 'none' })
    expect(await device.connect(account, { restore: true })).toEqual({ status: 'none' })
    expect(await count(device.name)).toBe(1)
    await makeProfile()
    expect(await count(device.name)).toBe(0)
  })

  it('never erases a profile that isn’t deleted, however old', async () => {
    await db.setNow(now)
    const { account } = await makeProfile({ games: [play(1)] })
    await db.setNow(now + 5000 * DAY_MS)
    const other = await makeProfile()
    await other.device.delete()
    expect(await look(account)).toMatchObject({ status: 'ok', plays: [{ day: 1 }] })
  })
})

describe('combining two profiles', () => {
  async function makeTwo() {
    const mine = await makeProfile({ games: [play(1), playing(2, 1), play(3)] })
    const theirs = await makeProfile({ hint: 't•••@gmail.com', games: [play(3), play(4)], begin: { daily_played: 50 } })
    // This device goes from one profile to the other
    await mine.device.remove()
    await mine.device.connect(theirs.account, { games: [playing(1, 2), playing(2, 3), play(3, { won: false })] })
    const again = new Device(unique('mine'))
    await again.connect(mine.account)
    return { mine, theirs, device: again, revs: [(await look(mine.account)).rev, (await look(theirs.account)).rev] as [number, number] }
  }
  const streaks = [{ streak: 40, best: 50, last_day: 350 }, { streak: 3, best: 90, last_day: null }]
  const summary = (state: State, hash: string) => state.plays.filter(({ player_hash }) => player_hash === hash).map(({ day, finished, won, guess_count }) => [day, finished, won, guess_count]).sort()

  it('brings every game and starting point of both together', async () => {
    const { mine, theirs, device, revs } = await makeTwo()
    const before = [await look(mine.account), await look(theirs.account)]
    expect(await device.combine(theirs.account, revs, streaks)).toEqual({ status: 'ok' })

    const state = await device.fetch()
    expect(summary(state, mine.device.name)).toEqual([[1, true, true, 2], [2, false, false, 3], [3, true, false, 2], [3, true, true, 2]])
    expect(summary(state, theirs.device.name)).toEqual([[3, true, true, 2], [4, true, true, 2]])
    const own = (source: object) => ({ ...source, id: null, rev: null })
    expect(state.sources.slice(0, -2).map(own)).toEqual(before.flatMap(({ sources }) => sources).map(own))
    expect(state.sources.slice(-2)).toMatchObject([
      { player_hash: 'combined', daily_played: 0, daily_streak: 40, daily_best_streak: 50, daily_last_day: 350 },
      { player_hash: 'combined', daily_played: 0, daily_streak: 3, daily_best_streak: 90, daily_last_day: null },
    ])
    const revsNow = [...state.plays, ...state.sources].map((row) => Reflect.get(row, 'rev'))
    expect(new Set(revsNow).size).toBe(revsNow.length)
    expect(Math.max(...revsNow)).toBe(state.rev)
  })

  it('leaves both accounts working, and every device connected', async () => {
    const { mine, theirs, device, revs } = await makeTwo()
    await device.combine(theirs.account, revs, streaks)
    const all = await device.fetch()
    for (const account of [mine.account, theirs.account]) expect(await look(account)).toMatchObject({ status: 'ok', rev: all.rev, accounts: [{ hint: 'k•••@gmail.com' }, { hint: 't•••@gmail.com' }] })
    expect((await theirs.device.fetch()).rev).toBe(all.rev)
    const { plays } = await theirs.device.send([play(9)], 77, 5, all.rev)
    expect(plays).toMatchObject([{ day: 9, player_hash: theirs.device.name, before_start: false }])
    expect((await device.fetch(all.rev)).sources).toMatchObject([{ player_hash: theirs.device.name, guess_seconds: 77 }])

    // Combining again does nothing
    expect(await device.combine(theirs.account, [0, 0], streaks)).toEqual({ status: 'ok' })
  })

  it('keeps the other profile for 30 days, and then erases it without touching what was combined', async () => {
    const now = Date.UTC(2026, 11, 1)
    await db.setNow(now)
    const { theirs, device, revs } = await makeTwo()
    const [{ id }] = await db.query<{ id: string }>(`select profile_id as id from sync_devices where name = '${theirs.device.name}'`)
    await device.combine(theirs.account, revs, streaks)
    const before = await device.fetch()
    const kept = () => db.query(`select 1 from sync_plays where profile_id = '${id}'`)
    expect(await kept()).toHaveLength(5)
    await expect(db.query(`delete from sync_profiles where id = '${id}'`)).rejects.toThrow('can’t be changed or removed')

    await db.setNow(now + 30 * DAY_MS)
    await makeProfile()
    expect(await kept()).toHaveLength(0)
    expect(await device.fetch()).toMatchObject({ rev: before.rev, plays: before.plays, sources: before.sources })
  })

  it('brings back a profile that was deleted', async () => {
    const { theirs, device, revs } = await makeTwo()
    await theirs.device.delete()
    expect(await device.combine(theirs.account, revs, streaks)).toEqual({ status: 'ok' })
    expect((await device.fetch()).plays.filter(({ player_hash }) => player_hash === theirs.device.name)).toHaveLength(2)
  })

  it('does nothing when one has changed since the website read it, or the account opens nothing', async () => {
    const { mine, theirs, device, revs } = await makeTwo()
    const before = [await look(mine.account), await look(theirs.account)]
    expect(await device.combine(theirs.account, [revs[0] - 1, revs[1]], streaks)).toEqual({ status: 'changed' })
    expect(await device.combine(theirs.account, [revs[0], revs[1] + 1], streaks)).toEqual({ status: 'changed' })
    expect(await device.combine('nothing', revs, streaks)).toEqual({ status: 'none' })
    expect([await look(mine.account), await look(theirs.account)]).toEqual(before)
  })

  // A failure while writing the nth row of each table, which ends the transaction as a crash does
  it.each([['sync_plays', 1], ['sync_plays', 3], ['sync_sources', 1], ['sync_sources', 4], ['sync_accounts', 1], ['sync_devices', 1], ['sync_profiles', 1], ['sync_profiles', 2]])(
    'changes nothing when it fails at %s, row %i', async (table, row) => {
      const { mine, theirs, device, revs } = await makeTwo()
      const before = [await look(mine.account), await look(theirs.account)]
      await db.query(`create sequence fail_at`)
      await db.query(`create function fail() returns trigger language plpgsql as $$ begin if nextval('public.fail_at') = ${row} then raise exception 'crash'; end if; return new; end $$`)
      await db.query(`create trigger zz_fail before insert or update on ${table} for each row execute function fail()`)
      try {
        await expect(device.combine(theirs.account, revs, streaks)).rejects.toThrow(/crash/)
      } finally {
        await db.query(`drop trigger zz_fail on ${table}`)
        await db.query('drop function fail')
        await db.query('drop sequence fail_at')
      }
      expect([await look(mine.account), await look(theirs.account)]).toEqual(before)
      expect((await theirs.device.fetch()).status).toBe('ok')
      expect(await device.combine(theirs.account, revs, streaks)).toEqual({ status: 'ok' })
    }
  )
})

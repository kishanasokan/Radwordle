/**
 * What the Anatomy tables and functions allow (ANATOMY_PLAN.md §7), on a real Postgres with the real
 * migrations. Each test plays a player, the site's server, or someone with the public key who tampers.
 */
import { createHash } from 'node:crypto'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { openAnatomyDatabase } from '../fixtures/anatomy/database'

const TABLES = ['anatomy_library', 'anatomy_progress', 'anatomy_mark_totals', 'anatomy_reports', 'anatomy_matches']
const DAY_MS = 24 * 60 * 60 * 1000
const LIBRARY = '0123456789ab'
const key = (value: string) => createHash('sha256').update(value).digest('hex')
const SITE = key('site')

let db: Awaited<ReturnType<typeof openAnatomyDatabase>>
beforeAll(async () => { db = await openAnatomyDatabase() })
beforeEach(async () => {
  await db.setNow(null)
  await db.query('delete from anatomy_library')
  await db.query('delete from anatomy_reports')
  await db.query('delete from anatomy_mark_totals')
  await db.query(`insert into anatomy_library (path, site_key_hash) values ('anatomy/library/${LIBRARY}.json', sha256(decode('${SITE}', 'hex')))`)
})

interface Answer { status: string; devices: { is_this: boolean; counts: Record<string, number[]>; bests: Record<string, number> }[] }
let made = 0
const start = (hash: string) => ({
  player_hash: hash, daily_played: 0, daily_won: 0, daily_wins: [0, 0, 0, 0, 0, 0], daily_streak: 0, daily_best_streak: 0, daily_last_day: null,
  archive_played: 0, archive_won: 0, archive_wins: [0, 0, 0, 0, 0, 0], guess_seconds: 0, guess_count: 0,
})
/** Connects a device to a Google account, as Save progress does. */
async function connect(account: string, hash = `player-${++made}`, isNew = true) {
  const token = key(`token ${++made}`)
  const args = { p_token: token, p_device: 'Phone', p_key: key(account), p_start: start(hash), p_games: [] }
  const { data, error } = await db.syncRpc(isNew ? 'sync_create' : 'sync_connect', isNew ? { ...args, p_hint: 'k' } : args)
  expect(error).toBeNull()
  expect(data).toMatchObject({ status: 'ok' })
  return {
    token,
    hash,
    save: (counts: object, bests: object = {}) => db.call<Answer>('save_progress', token, counts, bests),
    fetch: () => db.call<Answer>('fetch_progress', token),
  }
}
const newAccount = () => `account ${++made}`
const report = (device: string, mark: string, reason = 'highlight', site = SITE) => db.call('report', site, key(device), mark, reason, LIBRARY, null)
const takenOut = async () => (await db.call<{ taken_out: string[] }>('current')).taken_out

describe('access', () => {
  it('changes nothing that was there before', () => {
    expect(db.others.before.length).toBeGreaterThan(20)
    expect(db.others.now).toEqual(db.others.before)
  })

  it.each(['anon', 'authenticated', 'service_role'])('%s can’t read or change any table', async (role) => {
    for (const table of TABLES) {
      for (const sql of [`select * from ${table}`, `insert into ${table} default values`, `delete from ${table}`, `truncate ${table}`]) {
        await expect(db.query(sql, role)).rejects.toThrow('permission denied')
      }
    }
  })

  it('the public key can call the eight functions of the website, and nothing else can call any', async () => {
    const callable = async (role: string) =>
      (await db.query<{ name: string }>(`select proname as name from pg_proc where proname like 'anatomy\\_%' and has_function_privilege('${role}', oid, 'execute') order by 1`)).map(({ name }) => name)
    expect(await callable('anon')).toEqual(['add_totals', 'current', 'fetch_progress', 'match_create', 'match_join', 'match_turn', 'report', 'save_progress'].map((name) => `anatomy_${name}`))
    expect(await callable('authenticated')).toEqual([])
    expect(await callable('service_role')).toEqual([])
  })

  it('has row-level security without policies, and no function that a changed search path can trick', async () => {
    expect(await db.query(`select relname from pg_class where relname like 'anatomy\\_%' and relkind = 'r' and relrowsecurity`)).toHaveLength(TABLES.length)
    expect(await db.query('select * from pg_policies')).toEqual([])
    expect(await db.query(`select proname from pg_proc where proname like 'anatomy\\_%' and not coalesce(proconfig @> array['search_path=""'], false)`)).toEqual([])
  })

  it('reports and totals need the key of the site', async () => {
    for (const wrong of [null, '', 'x', key('other'), key(SITE)]) {
      await expect(report('a', 'mark', 'highlight', wrong as string)).rejects.toThrow('Only the site')
      await expect(db.call('add_totals', wrong, { mark: [1, 0] })).rejects.toThrow('Only the site')
    }
    await db.query('delete from anatomy_library')
    await expect(report('a', 'mark')).rejects.toThrow('Only the site')
  })
})

describe('library', () => {
  it('is null until there is one, and there is never a second', async () => {
    expect(await db.call('current')).toEqual({ friends_on: true, path: `anatomy/library/${LIBRARY}.json`, taken_out: [] })
    await expect(db.query(`insert into anatomy_library (only_row, path, site_key_hash) select false, path, site_key_hash from anatomy_library`)).rejects.toThrow('check')
    await db.query('delete from anatomy_library')
    expect(await db.call('current')).toBeNull()
  })

  it('doesn’t give the key of the site away', async () => {
    expect(JSON.stringify(await db.call('current'))).not.toContain('key')
  })
})

describe('reports', () => {
  it('take a mark out at the fifth device, until it is settled', async () => {
    for (const device of ['a', 'b', 'c', 'd', 'd', 'd']) await report(device, 'bad')
    expect(await takenOut()).toEqual([])
    await report('e', 'bad', 'name')
    expect(await takenOut()).toEqual(['bad'])
    await db.query(`update anatomy_library set taken_out = '{by-hand}'`)
    expect(await takenOut()).toEqual(['by-hand', 'bad'])
    await db.query(`update anatomy_reports set settled_at = now()`)
    expect(await takenOut()).toEqual(['by-hand'])
  })

  it('about a typed answer never take a mark out', async () => {
    for (const device of 'abcdefgh') await report(device, 'good', device < 'e' ? 'answer' : 'other')
    expect(await takenOut()).toEqual([])
  })

  it('take out at most 20 marks', async () => {
    for (let mark = 0; mark < 23; mark++) for (const device of 'abcde') await report(`${device}${mark % 2}${mark}`, `mark-${mark}`)
    expect(await takenOut()).toHaveLength(20)
  })

  it('stop at 20 a day for one device', async () => {
    for (let i = 0; i < 20; i++) expect(await report('eager', `mark-${i}`)).toEqual({ status: 'ok' })
    expect(await report('eager', 'one-more')).toEqual({ status: 'full' })
    expect(await report('other', 'one-more')).toEqual({ status: 'ok' })
    await db.setNow(Date.now() + 2 * DAY_MS)
    expect(await report('eager', 'one-more')).toEqual({ status: 'ok' })
  })

  it('refuse anything that isn’t a report', async () => {
    await expect(report('a', 'mark', 'nonsense')).rejects.toThrow('check')
    await expect(report('a', '<script>')).rejects.toThrow('check')
    await expect(db.call('report', SITE, 'not a hash', 'mark', 'name', LIBRARY, null)).rejects.toThrow('check')
    await expect(db.call('report', SITE, key('a'), 'mark', 'answer', LIBRARY, 'x'.repeat(81))).rejects.toThrow('check')
  })
})

describe('totals', () => {
  it('add up', async () => {
    await db.call('add_totals', SITE, { a: [3, 1], b: [0, 2] })
    await db.call('add_totals', SITE, { a: [1, 0] })
    expect(await db.query('select mark, answered_right::int as r, answered_wrong::int as w from anatomy_mark_totals order by 1')).toEqual([{ mark: 'a', r: 4, w: 1 }, { mark: 'b', r: 0, w: 2 }])
  })

  it.each([[{ a: [100, 0] }], [{ a: [-1, 0] }], [{ a: [1] }], [{ a: 'x' }], [{ 'a b': [1, 1] }], [[1]], [null]])('refuse %j', async (totals) => {
    await expect(db.call('add_totals', SITE, totals)).rejects.toThrow()
    expect(await db.query('select * from anatomy_mark_totals')).toEqual([])
  })
})

describe('progress', () => {
  it('comes back for each device of the profile, and for no other', async () => {
    const account = newAccount()
    const phone = await connect(account)
    const laptop = await connect(account, undefined, false)
    const stranger = await connect(newAccount())
    await phone.save({ liver: [3, 2] }, { 'streak.all.any.1': 4 })
    const { devices } = await laptop.save({ liver: [1, 1], spleen: [2, 0] })
    expect(devices.find(({ is_this }) => is_this)).toEqual({ is_this: true, counts: { liver: [1, 1], spleen: [2, 0] }, bests: {} })
    expect(devices.find(({ is_this }) => !is_this)).toEqual({ is_this: false, counts: { liver: [3, 2] }, bests: { 'streak.all.any.1': 4 } })
    expect((await stranger.fetch()).devices).toEqual([])
  })

  it('never goes down: sent twice, sent late, or from a cleared browser', async () => {
    const phone = await connect(newAccount())
    await phone.save({ liver: [5, 3], heart: [1, 1] }, { 'blitz.all.any.1': 9 })
    for (const [counts, bests] of [[{ liver: [5, 3] }, {}], [{ liver: [2, 2] }, { 'blitz.all.any.1': 3 }], [{}, {}]]) {
      const { devices } = await phone.save(counts, bests)
      expect(devices).toEqual([{ is_this: true, counts: { liver: [5, 3], heart: [1, 1] }, bests: { 'blitz.all.any.1': 9 } }])
    }
  })

  it('is only written when something is new', async () => {
    const laptop = await connect(newAccount())
    const version = async () => (await db.query<{ ctid: string }>(`select ctid::text from anatomy_progress where player_hash = '${laptop.hash}'`))[0].ctid
    await laptop.save({ liver: [4, 3] }, { 'streak.all.any.1': 7 })
    const before = await version()
    const same = await laptop.save({ liver: [4, 3] }, { 'streak.all.any.1': 7 })
    expect(same.devices).toMatchObject([{ counts: { liver: [4, 3] }, bests: { 'streak.all.any.1': 7 } }])
    expect(await version()).toBe(before)
    await laptop.save({ liver: [5, 3] }, { 'streak.all.any.1': 7 })
    expect(await version()).not.toBe(before)
  })

  it('isn’t counted twice when the same device connects again', async () => {
    const account = newAccount()
    const phone = await connect(account)
    await phone.save({ liver: [5, 3] })
    await db.syncRpc('sync_remove_device', { p_token: phone.token, p_device: null })
    expect(await phone.save({ liver: [9, 9] })).toEqual({ status: 'disconnected' })
    const again = await connect(account, phone.hash, false)
    expect((await again.save({ liver: [6, 4] })).devices).toEqual([{ is_this: true, counts: { liver: [6, 4] }, bests: {} }])
  })

  it('moves along when two profiles are combined, also for a device in both', async () => {
    const [mine, theirs] = [newAccount(), newAccount()]
    const [phone, laptop] = [await connect(mine), await connect(theirs)]
    const phoneToo = await connect(theirs, phone.hash, false)
    await phone.save({ liver: [2, 2] })
    await phoneToo.save({ liver: [3, 1] })
    await laptop.save({ liver: [4, 4] })
    const look = async (account: string) => ((await db.syncRpc('sync_look', { p_key: key(account) })).data as { rev: number }).rev
    const { data } = await db.syncRpc('sync_combine', { p_token: phone.token, p_key: key(theirs), p_rev: await look(mine), p_other_rev: await look(theirs), p_streaks: [] })
    expect(data).toEqual({ status: 'ok' })
    const { devices } = await phone.fetch()
    expect(devices.map(({ is_this, counts }) => [is_this, counts.liver]).sort()).toEqual([[false, [4, 4]], [true, [3, 2]]])
    expect((await laptop.fetch()).devices).toHaveLength(2)
  })

  it('is erased with the profile, at the next save of anyone', async () => {
    const [phone, other] = [await connect(newAccount()), await connect(newAccount())]
    await phone.save({ liver: [2, 2] })
    await db.syncRpc('sync_delete', { p_token: phone.token })
    const isKept = async () => (await db.query(`select 1 from anatomy_progress where player_hash = '${phone.hash}'`)).length === 1
    await other.save({})
    expect(await isKept()).toBe(true)
    await db.setNow(Date.now() + 31 * DAY_MS)
    await connect(newAccount()) // erases profiles deleted 30 days ago
    await other.save({})
    expect(await isKept()).toBe(false)
  })

  it.each([
    [{ liver: [1, 2] }, {}], [{ liver: [1] }, {}], [{ liver: [1.5, 1] }, {}], [{ liver: [-1, -1] }, {}], [{ liver: ['1', '1'] }, {}], [{ 'a b': [1, 1] }, {}],
    [[], {}], [null, {}], ['x', {}], [{}, { best: -1 }], [{}, { best: 'x' }], [{}, null], [{}, { best: 1e9 }],
    [Object.fromEntries(Array.from({ length: 12000 }, (_, i) => [`structure-${i}`, [1, 1]])), {}],
  ])('refuses anything else (%#)', async (counts, bests) => {
    const phone = await connect(newAccount())
    await phone.save({ liver: [2, 1] })
    await expect(phone.save(counts as object, bests as object)).rejects.toThrow()
    expect((await phone.fetch()).devices).toMatchObject([{ counts: { liver: [2, 1] } }])
  })

  it('stays within a limit when many different names are sent', async () => {
    const phone = await connect(newAccount())
    const many = (from: number) => Object.fromEntries(Array.from({ length: 6000 }, (_, i) => [`structure-${from + i}`, [1, 1]]))
    await phone.save(many(0))
    await expect(phone.save(many(6000))).rejects.toThrow('Too many')
  })
})

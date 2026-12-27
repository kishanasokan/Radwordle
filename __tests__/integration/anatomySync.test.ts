/**
 * Learn Anatomy in Save progress (ANATOMY_PLAN.md §7): the page's own code, the real route and a real
 * Postgres. The combined numbers are never lower than those of any device.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { countAnswer, getBest, getCounts, getOwn, saveBest } from '@/lib/anatomy/storage'
import { START_FILTERS } from '@/lib/anatomy/systems'
import { forgetConnection, saveConnection } from '@/lib/sync/state'
import type { SentAnswer } from '@/lib/sync/saved'
import { Browser, makeStart } from '../fixtures/sync/browser'
import { openDatabase, type TestDatabase } from '../fixtures/sync/database'
import { turnSyncOn } from '../fixtures/sync/google'

const { database } = vi.hoisted(() => ({ database: { rpc: null as null | ((name: string, args: Record<string, unknown>) => unknown) } }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (name: string, args: Record<string, unknown>) => database.rpc!(name, args) } }))

let db: TestDatabase
let google: ReturnType<typeof turnSyncOn>['google']
let requests: string[]
let isOffline: boolean
beforeAll(async () => { db = await openDatabase({ withAnatomy: true }) })
beforeEach(() => {
  database.rpc = db.rpc
  ;({ google } = turnSyncOn())
  vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'true')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  ;[requests, isOffline] = [[], false]
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

let made = 0
/** One device of a player: its storage, its cookies and a page that was just opened. */
class Device {
  browser = new Browser()
  storage: Record<string, string> = {}
  constructor(readonly hash = `device-${++made}`) {}

  async connect(account: string, isNew = false) {
    await this.browser.signIn(google, account)
    const body = { clock: Date.now(), start: makeStart(this.hash), games: [] }
    const answer = await this.browser.call<SentAnswer>('POST', isNew ? 'profile' : 'connection', body)
    expect(answer.status).toBeLessThan(300)
    await this.use(() => {
      saveConnection({ connected: true, id: `connection ${++made}`, playerHash: this.hash, guessTimeLeftOut: { seconds: 0, guesses: 0 }, settled: [], syncedAt: Date.now(), saved: answer.body })
    })
    return this
  }
  /** Does something on this device's page. */
  async use<T>(action: () => T | Promise<T>): Promise<T> {
    const { storage } = this
    // Not jsdom: its URL can't open the database's files
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage[key] ?? null,
      setItem: (key: string, value: string) => { storage[key] = value },
    })
    const askGoogle = globalThis.fetch
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      if (isOffline) throw new TypeError('offline')
      const name = path.replace('/api/sync/', '')
      requests.push(name)
      return this.browser.receive(await this.browser.request(init.method!, name, init.body ? JSON.parse(String(init.body)) : undefined))
    })
    try {
      return await action()
    } finally {
      vi.stubGlobal('fetch', askGoogle)
    }
  }
  /** Syncs on a new page, which knows nothing of the last request. */
  sync() {
    return this.use(async () => {
      vi.resetModules()
      const { syncAnatomy } = await import('@/lib/anatomy/sync')
      await syncAnatomy()
      return getCounts()
    })
  }
  answer = (structure: string, isRight = true) => this.use(() => countAnswer(structure, isRight))
}
const newAccount = () => `anatomy-${++made}@example.com`

async function twoDevices() {
  const account = newAccount()
  return { account, phone: await new Device().connect(account, true), laptop: await new Device().connect(account) }
}

describe('Learn Anatomy in Save progress', () => {
  it('sends nothing without a connection', async () => {
    const phone = new Device()
    await phone.answer('liver')
    expect(await phone.sync()).toEqual({ liver: [1, 1] })
    expect(requests).toEqual([])
    expect(Object.keys(phone.storage)).toEqual(['radiordle_anatomy_counts'])
  })

  it('shows the sum of all devices, and sends only what is this device’s own', async () => {
    const { phone, laptop } = await twoDevices()
    await phone.answer('liver')
    await phone.answer('spleen', false)
    await laptop.answer('liver')
    await phone.sync()
    expect(await laptop.sync()).toEqual({ liver: [2, 2], spleen: [1, 0] })
    // Again and again, on both: nothing is counted twice
    for (let i = 0; i < 3; i++) {
      expect(await phone.sync()).toEqual({ liver: [2, 2], spleen: [1, 0] })
      expect(await laptop.sync()).toEqual({ liver: [2, 2], spleen: [1, 0] })
    }
    expect(await laptop.use(() => getOwn().counts)).toEqual({ liver: [1, 1] })
    expect(await laptop.answer('liver', false)).toMatchObject({ liver: [3, 2] })
  })

  it('has the highest best of all devices', async () => {
    const { phone, laptop } = await twoDevices()
    await phone.use(() => saveBest('streak', START_FILTERS, 12))
    await laptop.use(() => saveBest('streak', START_FILTERS, 5))
    await phone.sync()
    await laptop.sync()
    expect(await laptop.use(() => getBest('streak', START_FILTERS))).toBe(12)
    expect(await laptop.use(() => saveBest('streak', START_FILTERS, 8))).toBe(12)
  })

  it('goes on from what was here when a request fails, and sends it later', async () => {
    const { phone, laptop } = await twoDevices()
    await phone.answer('liver')
    isOffline = true
    expect(await phone.sync()).toEqual({ liver: [1, 1] })
    isOffline = false
    await phone.answer('liver')
    await phone.sync()
    expect(await laptop.sync()).toEqual({ liver: [2, 2] })
  })

  it('works on this device while the tables aren’t there', async () => {
    const { phone } = await twoDevices()
    database.rpc = async () => ({ data: null, error: { code: 'PGRST202', message: 'no such function' } })
    await phone.answer('liver')
    expect(await phone.sync()).toEqual({ liver: [1, 1] })
  })

  it('comes back in a browser that was cleared', async () => {
    const { phone } = await twoDevices()
    for (let i = 0; i < 3; i++) await phone.answer('liver')
    await phone.sync()
    delete phone.storage.radiordle_anatomy_counts
    delete phone.storage.radiordle_anatomy_synced
    expect(await phone.sync()).toEqual({ liver: [3, 3] })
  })

  it('shows only this device’s own numbers after it stops syncing, or with another account', async () => {
    const { phone, laptop } = await twoDevices()
    await phone.answer('liver')
    await phone.sync()
    await laptop.answer('spleen')
    expect(await laptop.sync()).toEqual({ liver: [1, 1], spleen: [1, 1] })
    await laptop.use(() => forgetConnection({ isNews: false }))
    expect(await laptop.use(getCounts)).toEqual({ spleen: [1, 1] })
    await laptop.connect(newAccount(), true)
    expect(await laptop.sync()).toEqual({ spleen: [1, 1] })
  })

  it('keeps an answer given while a request is on its way', async () => {
    const { phone } = await twoDevices()
    await phone.answer('liver')
    await phone.use(async () => {
      vi.resetModules()
      const { syncAnatomy } = await import('@/lib/anatomy/sync')
      const syncing = syncAnatomy()
      countAnswer('liver', true)
      await syncing
      expect(getCounts()).toEqual({ liver: [2, 2] })
    })
  })

  it('moves along when two profiles are combined, and is in the download', async () => {
    const { phone, laptop } = await twoDevices()
    const otherAccount = newAccount()
    const tablet = await new Device().connect(otherAccount, true)
    for (const device of [phone, laptop, tablet]) {
      await device.answer('liver')
      await device.sync()
    }
    await phone.browser.signIn(google, otherAccount)
    expect((await phone.browser.call('POST', 'google/combine', {})).status).toBe(200)
    expect(await db.query('select count(distinct profile_id)::int as n from anatomy_progress where player_hash in (' + [phone, laptop, tablet].map(({ hash }) => `'${hash}'`) + ')')).toEqual([{ n: 1 }])
    expect(await phone.sync()).toEqual({ liver: [3, 3] })
    const file = await (await phone.browser.request('GET', 'download')).json()
    expect(file.anatomy).toHaveLength(3)
    expect(JSON.stringify(file.anatomy)).not.toContain('device-')
  })

  it('never connects a device again with an answer that comes late', async () => {
    const { phone } = await twoDevices()
    for (const [method, body] of [['GET', undefined], ['POST', { counts: {}, bests: {} }]] as const) {
      expect((await phone.browser.request(method, 'anatomy', body)).headers.getSetCookie()).toEqual([])
    }
    const late = phone.browser.copy()
    await phone.browser.call('DELETE', 'connection', {})
    const answer = await late.request('POST', 'anatomy', { counts: {}, bests: {} })
    expect([answer.status, answer.headers.getSetCookie()]).toEqual([401, []])
  })

  it('refuses another site, and anything that isn’t counts', async () => {
    const { phone } = await twoDevices()
    expect((await phone.browser.request('POST', 'anatomy', { counts: {}, bests: {} }, { origin: 'https://evil.example' })).status).toBe(403)
    for (const body of [{}, { counts: [], bests: {} }, { counts: { liver: [1, 5] }, bests: {} }, { counts: {}, bests: { x: 'y' } }]) {
      expect((await phone.browser.call('POST', 'anatomy', body)).status).toBe(400)
    }
    expect((await new Browser().call('POST', 'anatomy', { counts: {}, bests: {} })).status).toBe(401)
  })
})

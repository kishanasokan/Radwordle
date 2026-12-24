/**
 * Sync on the device, with the site's own code, the real routes and a real Postgres (FEATURED_PLAN.md
 * §9.6 and the proofs of §9.9). Pages and the server stop at every step, storage is full or broken, two
 * tabs are open, clocks are wrong and browsers are cleared. No game may be lost, and nothing that a device
 * has saved may change except as §9.2 allows.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { combineProfiles } from '@/lib/sync/server/combineProfiles'
import { hashKey, readCode } from '@/lib/sync/server/keys'
import { GOOGLE_SETUP } from '../../e2e/fixtures/fakeGoogle.mjs'
import { openDatabase } from '../fixtures/sync/database'
import { fakePlayerIdentity, fakeSupabase, noon, setTime, site, SiteDevice, wait, type Page } from '../fixtures/sync/site'

// site.ts loads the routes, which load these, so it can't be imported here
const mocks = vi.hoisted(() => ({}) as { supabase: object; checkBackupStorageOnly: object; getOrCreatePlayerHash: object })
vi.mock('@/lib/supabase', () => ({ get supabase() { return mocks.supabase } }))
vi.mock('@/lib/playerIdentity', () => ({
  get checkBackupStorageOnly() { return mocks.checkBackupStorageOnly },
  get getOrCreatePlayerHash() { return mocks.getOrCreatePlayerHash },
}))
Object.assign(mocks, { supabase: fakeSupabase, ...fakePlayerIdentity })

const TODAY = 400
const DAY_KEY = 'radiordle_game_day_'
const STATS = ['radiordle_statistics', 'radiordle_archive_statistics']

/** A phone and a laptop from before sync, as their browsers kept them. Both won day 385. */
let phoneBefore: SiteDevice
let laptopBefore: SiteDevice
const PHONE = { played: 10, won: 9, streak: 5, best: 5 }
const LAPTOP = { played: 5, won: 5, streak: 5, best: 5 }
const BOTH = { played: 14, won: 13, streak: 5, best: 5 }

beforeAll(async () => {
  vi.stubEnv('SYNC_PEPPER', 'an invented pepper for the tests only')
  vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'true')
  for (const [name, value] of Object.entries(GOOGLE_SETUP)) vi.stubEnv(name, value)
  site.db = await openDatabase()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.spyOn(console, 'error').mockImplementation(() => {})

  phoneBefore = new SiteDevice('phone')
  await playAll(phoneBefore, [380, 381, 382, 383, 384, 385, 386, 387, 388, 389], (day) => (day === 384 ? null : 3))
  laptopBefore = new SiteDevice('laptop')
  await playAll(laptopBefore, [385, 395, 396, 397, 398], () => 2)
  // The site has kept a play log only since sync came out
  for (const { storage } of [phoneBefore, laptopBefore]) {
    const log = JSON.parse(storage.get('radiordle_play_log')!)
    storage.set('radiordle_play_log', JSON.stringify(log.slice(-2)))
  }
})
afterAll(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
beforeEach(async () => {
  vi.clearAllTimers() // of the pages of the test before
  site.isDown = false
  site.cases = []
  site.results = site.results.filter(({ played_at }) => Date.parse(played_at) < noon(TODAY))
  await setTime(noon(TODAY))
})

async function playAll(device: SiteDevice, days: number[], result: (day: number) => number | null) {
  const page = await device.open()
  for (const day of days) {
    await setTime(noon(day))
    page.play('daily', day, result(day))
  }
}

/** The same browser once more, so that every test can start from the same one. */
function copy(device: SiteDevice): SiteDevice {
  const next = new SiteDevice(device.name)
  next.storage = new Map(device.storage)
  next.browser.cookie = device.browser.cookie
  next.browser.readableCookie = device.browser.readableCookie
  next.clockIsAhead = device.clockIsAhead
  return next
}

/** A phone and a laptop that are connected and up to date. */
async function connectBoth() {
  const phone = copy(phoneBefore)
  const laptop = copy(laptopBefore)
  const phonePage = await phone.open()
  const created = await phonePage.run((site) => site.createCode('test'))
  if (!created?.ok) throw new Error(`Connecting the phone: ${created?.reason}`)
  const laptopPage = await laptop.open()
  expect(await laptopPage.run((site) => site.connectWithCode(created.code, { onlySaved: false }))).toEqual({ ok: true })
  await wait(2)
  expect(await phonePage.sync()).toBe(true)
  await wait(1)
  return { phone, laptop, phonePage, laptopPage, code: created.code }
}

/** Everything that was on the device is still there, as far as §9.2 doesn't allow more. */
function expectKept(device: SiteDevice, before: Map<string, string>, { played = [] as number[] } = {}) {
  for (const [key, value] of before) {
    if (/^radiordle_(sync_state|play_log)$/.test(key)) continue
    if (played.length > 0 && STATS.includes(key)) continue
    const now = device.storage.get(key)
    if (now === value) continue
    const [then, after] = [JSON.parse(value), JSON.parse(now ?? 'null')]
    if (!key.startsWith(DAY_KEY) || then.isComplete || !after || after.guesses.length < then.guesses.length) {
      throw new Error(`${key} on the ${device.name} was ${value} and is now ${now}`)
    }
  }
  const logOf = (storage: Map<string, string>) => JSON.parse(storage.get('radiordle_play_log') ?? '[]') as unknown[]
  expect(logOf(device.storage).slice(0, logOf(before).length)).toEqual(logOf(before))
}

/** Lets the page's own timers run. */
async function pass(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await setTime(site.now + ms)
}

/** Runs something once to count its steps, and then stops at each of them. */
async function stopAtEveryStep(count: () => Promise<number>, attempt: (options: { stopAt: number; what: 'page' | 'server' }, name: string) => Promise<void>) {
  const steps = await count()
  expect(steps).toBeGreaterThan(2)
  for (const what of ['page', 'server'] as const) {
    for (let stopAt = 0; stopAt <= steps; stopAt++) {
      const name = `the ${what} stopped at step ${stopAt} of ${steps}`
      site.isDown = false
      await setTime(noon(TODAY))
      try {
        await attempt({ stopAt, what }, name)
      } catch (error) {
        throw new Error(`${name}: ${error instanceof Error ? error.message : error}`, { cause: error })
      }
    }
  }
}
const finishedDays = ({ storage }: SiteDevice) =>
  [...storage].filter(([key, value]) => key.startsWith(DAY_KEY) && JSON.parse(value).isComplete).map(([key]) => Number(key.slice(DAY_KEY.length))).sort((a, b) => a - b)
const ALL_DAYS = [380, 381, 382, 383, 384, 385, 386, 387, 388, 389, 395, 396, 397, 398]

describe('without a connection', () => {
  it('shows this device’s own numbers and sends nothing', async () => {
    const phone = copy(phoneBefore)
    const page = await phone.open()
    await page.start()
    page.play('daily', TODAY, 2)
    await vi.advanceTimersByTimeAsync(5000)
    expect(page.requests).toEqual([])
    expect(page.numbers).toEqual({ played: 11, won: 10, streak: 6, best: 6 })
    expect(page.code.getDisplayStatistics()).toEqual(page.code.getStatistics())
    expectKept(phone, phoneBefore.storage, { played: [TODAY] })
  })

  it('keeps a log of every finished game, and nothing of an opened result', async () => {
    const phone = copy(phoneBefore)
    const page = await phone.open()
    page.play('daily', TODAY, 2)
    page.play('archive', 100, null)
    page.playCase(1, 4, { releaseDay: 398 })
    page.use()
    page.code.noteDay(page.code.getGameState(TODAY)!, 'archive', { hasNewGuess: false, seconds: null })
    expect(page.code.getPlayLog().slice(2)).toEqual([
      { mode: 'daily', day: TODAY, won: true, guessCount: 2, finishedAt: noon(TODAY), seconds: 30 },
      { mode: 'archive', day: 100, won: false, guessCount: 5, finishedAt: noon(TODAY), seconds: 30 },
      { mode: 'featured', day: 1, won: true, guessCount: 4, finishedAt: noon(TODAY), seconds: 60 },
    ])
  })
})

describe('connecting', () => {
  it('combines two devices, and neither changes what it had', async () => {
    expect((await copy(phoneBefore).open()).numbers).toEqual(PHONE)
    expect((await copy(laptopBefore).open()).numbers).toEqual(LAPTOP)
    const { phone, laptop, phonePage, laptopPage } = await connectBoth()
    for (const page of [phonePage, laptopPage]) expect(page.numbers).toEqual(BOTH)
    for (const device of [phone, laptop]) expect(finishedDays(device)).toEqual(ALL_DAYS)
    expectKept(phone, phoneBefore.storage)
    expectKept(laptop, laptopBefore.storage)
    // The day that both have stays as each played it
    expect(JSON.parse(phone.storage.get(`${DAY_KEY}385`)!).guesses).toHaveLength(3)
    expect(JSON.parse(laptop.storage.get(`${DAY_KEY}385`)!).guesses).toHaveLength(2)
  })

  it('makes a copy of everything first', async () => {
    const { phone } = await connectBoth()
    const { values } = JSON.parse(phone.storage.get('radiordle_sync_backup')!)
    expect(new Map(Object.entries(values))).toEqual(phoneBefore.storage)
  })

  it('keeps no code on a device', async () => {
    const { phone, phonePage, laptop, code } = await connectBoth()
    const made = await phonePage.run((site) => site.replaceCode())
    if (!made?.ok) throw new Error(`No new code: ${made?.reason}`)
    for (const { storage } of [phone, laptop]) {
      const everything = JSON.stringify([...storage])
      expect(everything).toContain('TEST')
      for (const secret of [code, made.code]) expect(everything).not.toContain(secret.slice(-14))
    }
  })

  it('with “Use only my saved progress” brings nothing, and the device keeps it', async () => {
    const page = await copy(phoneBefore).open()
    const created = await page.run((site) => site.createCode('test'))
    if (!created?.ok) throw new Error('not created')
    const laptop = copy(laptopBefore)
    const laptopPage = await laptop.open()
    await laptopPage.run((site) => site.connectWithCode(created.code, { onlySaved: true }))
    expect(laptopPage.numbers).toEqual(PHONE)
    expectKept(laptop, laptopBefore.storage)
    // What it plays from now on does count
    await wait(1)
    laptopPage.play('daily', TODAY, 1)
    expect(laptopPage.numbers).toEqual({ played: 11, won: 10, streak: 6, best: 6 })
    await laptopPage.sync()
    expect(laptopPage.numbers).toEqual({ played: 11, won: 10, streak: 6, best: 6 })

    // Later it brings the rest after all
    expect(await laptopPage.run((site) => site.disconnect())).toEqual({ ok: true })
    expect(laptopPage.numbers).toEqual({ played: 6, won: 6, streak: 6, best: 6 })
    expect(await laptopPage.run((site) => site.connectWithCode(created.code, { onlySaved: false }))).toEqual({ ok: true })
    expect(laptopPage.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
  })

  it('says why it can’t', async () => {
    const phone = copy(phoneBefore)
    phone.browser.address = 'the address of someone who guesses codes'
    const page = await phone.open()
    expect(await page.run((site) => site.createCode('no'))).toEqual({ ok: false, reason: 'wrong-name' })
    const wrong = { ok: false, reason: 'wrong-code' }
    expect(await page.run((site) => site.connectWithCode('nothing-like-a-code', { onlySaved: false }))).toEqual(wrong)
    for (let i = 0; i < 9; i++) await page.run((site) => site.lookUpCode(`wrong-${i}`))
    expect(await page.run((site) => site.lookUpCode('another'))).toEqual({ ok: false, reason: 'too-many-tries' })
    site.isDown = true
    expect(await page.run((site) => site.createCode('test'))).toEqual({ ok: false, reason: 'unreachable' })
    expect(page.numbers).toEqual(PHONE)
  })

  it('waits while the daily’s own recovery hasn’t brought the stats back yet', async () => {
    const phone = copy(phoneBefore)
    phone.clear({ keepsBackup: true })
    const page = await phone.open()
    expect(await page.run((site) => site.createCode('test'))).toEqual({ ok: false, reason: 'unreachable' })
    expect(phone.storage.size).toBe(0)
  })
})

describe('the page or the server stops at every step', () => {
  it('of connecting with a new code', async () => {
    const connect = async (options?: Parameters<SiteDevice['open']>[0]) => {
      const phone = copy(phoneBefore)
      const page = await phone.open(options)
      return { phone, page, result: await page.run((site) => site.createCode('test')) }
    }
    await stopAtEveryStep(async () => (await connect()).page.steps, async (options) => {
      const { phone, page, result } = await connect(options)
      expectKept(phone, phoneBefore.storage)
      if (options.what === 'server') expect(page.numbers).toEqual(PHONE)

      site.isDown = false
      const again = await phone.open()
      await again.start()
      await again.sync()
      expect(again.numbers).toEqual(PHONE)
      // Without the code on the screen, the player starts over
      if (!result?.ok) {
        await again.run((site) => site.disconnect())
        expect(await again.run((site) => site.createCode('test'))).toMatchObject({ ok: true })
      }
      expect(again.numbers).toEqual(PHONE)
      expectKept(phone, phoneBefore.storage)
    })
  })

  it('of combining a device with saved progress', async () => {
    const connect = async (options?: Parameters<SiteDevice['open']>[0]) => {
      const created = await (await copy(phoneBefore).open()).run((site) => site.createCode('test'))
      if (!created?.ok) throw new Error('not created')
      const laptop = copy(laptopBefore)
      const page = await laptop.open(options)
      await page.run((site) => site.connectWithCode(created.code, { onlySaved: false }))
      return { laptop, page, code: created.code }
    }
    await stopAtEveryStep(async () => (await connect()).page.steps, async (options) => {
      const { laptop, code } = await connect(options)
      expectKept(laptop, laptopBefore.storage)

      site.isDown = false
      const again = await laptop.open()
      await again.start()
      await again.sync()
      if (!again.code.getConnection()) expect(await again.run((site) => site.connectWithCode(code, { onlySaved: false }))).toEqual({ ok: true })
      expect(again.numbers).toEqual(BOTH)
      expect(finishedDays(laptop)).toEqual(ALL_DAYS)
      expectKept(laptop, laptopBefore.storage)
    })
  })

  it('of sending a finished game, and of another device receiving it', async () => {
    const after = { played: 15, won: 14, streak: 6, best: 6 }
    const send = async (options?: Parameters<SiteDevice['open']>[0]) => {
      const both = await connectBoth()
      await wait(2)
      const page = await both.phone.open(options)
      page.play('daily', TODAY, 4)
      const shown = page.numbers
      await page.sync()
      return { ...both, page, shown }
    }
    await stopAtEveryStep(async () => (await send()).page.steps, async (options) => {
      const { phone, laptop, laptopPage, shown } = await send(options)
      expect(shown).toEqual(after)
      site.isDown = false
      await wait(2)
      const again = await phone.open()
      expect(again.numbers).toEqual(after)
      expect(await again.sync()).toBe(true)
      expect(again.numbers).toEqual(after)
      await laptopPage.sync()
      expect(laptopPage.numbers).toEqual(after)
      expect(finishedDays(laptop)).toEqual([...ALL_DAYS, TODAY])
      expectKept(phone, phoneBefore.storage, { played: [TODAY] })
      expectKept(laptop, laptopBefore.storage)
    })

    const receive = async (options?: Parameters<SiteDevice['open']>[0]) => {
      const both = await connectBoth()
      await wait(2)
      both.phonePage.play('daily', TODAY, 4)
      await both.phonePage.sync()
      const page = await both.laptop.open(options)
      await page.start()
      await page.sync()
      return { ...both, page }
    }
    await stopAtEveryStep(async () => (await receive()).page.steps, async (options) => {
      const { laptop } = await receive(options)
      expectKept(laptop, laptopBefore.storage)
      site.isDown = false
      await wait(2)
      const again = await laptop.open()
      await again.start()
      await again.sync()
      expect(again.numbers).toEqual(after)
      expect(finishedDays(laptop)).toEqual([...ALL_DAYS, TODAY])
      expectKept(laptop, laptopBefore.storage)
    })
  }, 60_000)

  it('of disconnecting, with a game that wasn’t sent yet', async () => {
    const own = { played: 6, won: 6, streak: 6, best: 6 }
    const leave = async (options?: Parameters<SiteDevice['open']>[0]) => {
      const both = await connectBoth()
      await wait(2)
      const page = await both.laptop.open(options)
      page.play('daily', TODAY, 4)
      const result = await page.run((site) => site.disconnect())
      return { ...both, page, result }
    }
    await stopAtEveryStep(async () => (await leave()).page.steps, async (options) => {
      const { laptop, phonePage } = await leave(options)
      site.isDown = false
      await wait(2)
      const again = await laptop.open()
      await again.sync()
      if (again.code.getConnection()) expect(await again.run((site) => site.disconnect())).toEqual({ ok: true })
      expect(again.numbers).toEqual(own)
      expect(again.code.getDisplayStatistics()).toEqual(again.code.getStatistics())
      expect(finishedDays(laptop)).toEqual([...ALL_DAYS, TODAY])
      expectKept(laptop, laptopBefore.storage, { played: [TODAY] })
      await phonePage.sync()
      expect(phonePage.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
    })
  })
})

describe('the page or the server stops at every step', () => {
  // The same connected pair each time, with a game on the laptop that wasn't sent yet
  const WITH_TODAY = { played: 15, won: 14, streak: 6, best: 6 }
  const LAPTOP_WITH_TODAY = { played: 6, won: 6, streak: 6, best: 6 }
  async function openLaptop(options?: Parameters<SiteDevice['open']>[0]) {
    const both = await connectBoth()
    await wait(2)
    const page = await both.laptop.open(options)
    page.play('daily', TODAY, 4)
    return { ...both, page }
  }
  async function startAgain(device: SiteDevice) {
    site.isDown = false
    await wait(2)
    const page = await device.open()
    await page.start()
    return page
  }

  it('of deleting the saved progress, which the code can bring back whole', async () => {
    const remove = async (options?: Parameters<SiteDevice['open']>[0]) => {
      const laptop = await openLaptop(options)
      return { ...laptop, result: await laptop.page.run((site) => site.deleteProgress()) }
    }
    await stopAtEveryStep(async () => (await remove()).page.steps, async (options) => {
      const { laptop, phone, code } = await remove(options)
      const again = await startAgain(laptop)
      if (again.code.getConnection()) expect(await again.run((site) => site.deleteProgress())).toEqual({ ok: true })
      expect(again.numbers).toEqual(LAPTOP_WITH_TODAY)
      expectKept(laptop, laptopBefore.storage, { played: [TODAY] })

      const phonePage = await startAgain(phone)
      expect(phonePage.code.getConnection()).toBeNull()
      expect(phonePage.code.hasDisconnectNews()).toBe(true)
      expect(phonePage.numbers).toEqual(PHONE)
      expectKept(phone, phoneBefore.storage)

      expect(await phonePage.run((site) => site.connectWithCode(code, { onlySaved: false }))).toEqual({ ok: false, reason: 'deleted' })
      expect(await phonePage.run((site) => site.connectWithCode(code, { onlySaved: false, restore: true }))).toEqual({ ok: true })
      expect(phonePage.numbers).toEqual(WITH_TODAY)
      expect(await again.run((site) => site.connectWithCode(code, { onlySaved: false }))).toEqual({ ok: true })
      expect(again.numbers).toEqual(WITH_TODAY)
    })
  }, 60_000)

  it('of making a new code', async () => {
    const replace = async (options?: Parameters<SiteDevice['open']>[0]) => {
      const laptop = await openLaptop(options)
      return { ...laptop, result: await laptop.page.run((site) => site.replaceCode()) }
    }
    await stopAtEveryStep(async () => (await replace()).page.steps, async (options) => {
      const { laptop, phone, code } = await replace(options)
      // Whatever became of the first try, a connected device can always make another one
      const again = await startAgain(laptop)
      expect(again.numbers).toEqual(WITH_TODAY)
      const made = await again.run((site) => site.replaceCode())
      if (!made?.ok) throw new Error(`No new code: ${made?.reason}`)
      expect((await startAgain(phone)).numbers).toEqual(WITH_TODAY)

      const tablet = await new SiteDevice('tablet').open()
      expect(await tablet.run((site) => site.lookUpCode(code))).toEqual({ ok: false, reason: 'wrong-code' })
      expect(await tablet.run((site) => site.connectWithCode(made.code, { onlySaved: false }))).toEqual({ ok: true })
      expect(tablet.numbers).toEqual(WITH_TODAY)
    })
  }, 60_000)

  it('of removing the other device, which keeps its own games and can come back', async () => {
    const remove = async (options?: Parameters<SiteDevice['open']>[0]) => {
      const laptop = await openLaptop(options)
      const phone = laptop.page.code.getConnection()!.saved.devices.find((device) => !device.isThis)!
      return { ...laptop, id: phone.id, result: await laptop.page.run((site) => site.removeDevice(phone.id)) }
    }
    await stopAtEveryStep(async () => (await remove()).page.steps, async (options) => {
      const { laptop, phone, code, id } = await remove(options)
      const again = await startAgain(laptop)
      expect(await again.run((site) => site.removeDevice(id))).toEqual({ ok: true })
      expect(again.code.getConnection()!.saved.devices.map((device) => device.isThis)).toEqual([true])
      expect(again.numbers).toEqual(WITH_TODAY)

      // The phone finds out when it sends its next game, which it keeps
      const phonePage = await phone.open()
      phonePage.play('daily', TODAY, 2)
      await phonePage.start()
      expect(phonePage.code.getConnection()).toBeNull()
      expect(phonePage.numbers).toEqual({ played: 11, won: 10, streak: 6, best: 6 })
      expectKept(phone, phoneBefore.storage, { played: [TODAY] })
      expect(await phonePage.run((site) => site.connectWithCode(code, { onlySaved: false }))).toEqual({ ok: true })
      expect(phonePage.numbers).toEqual(WITH_TODAY)
    })
  }, 60_000)

  it('of changing the first part of the code, and the whole code keeps working', async () => {
    const rename = async (options?: Parameters<SiteDevice['open']>[0]) => {
      const laptop = await openLaptop(options)
      return { ...laptop, result: await laptop.page.run((site) => site.renameCode('new-name')) }
    }
    await stopAtEveryStep(async () => (await rename()).page.steps, async (options) => {
      const { laptop, code } = await rename(options)
      const again = await startAgain(laptop)
      expect(await again.run((site) => site.renameCode('new-name'))).toEqual({ ok: true })
      expect(again.code.getConnection()!.saved.codeName).toBe('NEW-NAME')
      expect(again.numbers).toEqual(WITH_TODAY)
      expect(await again.run((site) => site.lookUpCode(code))).toMatchObject({ ok: true, saved: { codeName: 'NEW-NAME' } })
    })
  }, 60_000)
})

describe('with Google, the page or the server stops at every step', () => {
  type Stop = Parameters<SiteDevice['open']>[0]
  let accounts = 0
  let account = ''
  /** Every try has a Google account of its own. */
  const takeNewAccount = () => { account = `player-${++accounts}@example.com` }

  /** Signs in, which leaves the page. The next one can stop. */
  async function openAfterGoogle(device: SiteDevice, options?: Stop) {
    await (await device.open()).signIn(account)
    return device.open(options)
  }
  /** The phone's progress, saved with the account. */
  async function savePhone() {
    const phone = copy(phoneBefore)
    const page = await openAfterGoogle(phone)
    expect(await page.run((site) => site.createWithGoogle())).toEqual({ ok: true })
    return { phone, page }
  }
  /** What the account opens on a device that has nothing. */
  async function openTablet() {
    const tablet = await openAfterGoogle(new SiteDevice('tablet'))
    expect(await tablet.run((site) => site.connectWithGoogle({ onlySaved: false }))).toEqual({ ok: true })
    return tablet
  }
  /** What the player does after a failure: opens the page again, and signs in again if that is needed. */
  async function comeBack(device: SiteDevice) {
    site.isDown = false
    await wait(2)
    const page = await device.open()
    await page.start()
    await page.sync()
    return page
  }

  it('of saving the progress', async () => {
    const save = async (options?: Stop) => {
      takeNewAccount()
      const phone = copy(phoneBefore)
      const page = await openAfterGoogle(phone, options)
      return { phone, page, result: await page.run((site) => site.createWithGoogle()) }
    }
    await stopAtEveryStep(async () => (await save()).page.steps, async (options) => {
      const { phone, page } = await save(options)
      expectKept(phone, phoneBefore.storage)
      if (options.what === 'server') expect(page.numbers).toEqual(PHONE)

      let again = await comeBack(phone)
      expect(again.numbers).toEqual(PHONE)
      if (!again.code.getConnection()) {
        again = await openAfterGoogle(phone)
        const found = await again.run((site) => site.lookUpGoogle())
        if (!found?.ok) throw new Error(`Looking it up: ${found?.reason}`)
        // Without the answer the page can't know that it is saved already
        const result = await again.run((site) => (found.saved ? site.connectWithGoogle({ onlySaved: false }) : site.createWithGoogle()))
        expect(result).toEqual({ ok: true })
      }
      expect(again.numbers).toEqual(PHONE)
      expectKept(phone, phoneBefore.storage)
      expect((await openTablet()).numbers).toEqual(PHONE)
    })
  }, 60_000)

  it('of combining a device with the saved progress', async () => {
    const connect = async (options?: Stop) => {
      takeNewAccount()
      const { phone } = await savePhone()
      const laptop = copy(laptopBefore)
      const page = await openAfterGoogle(laptop, options)
      await page.run((site) => site.connectWithGoogle({ onlySaved: false }))
      return { phone, laptop, page }
    }
    await stopAtEveryStep(async () => (await connect()).page.steps, async (options) => {
      const { phone, laptop } = await connect(options)
      expectKept(laptop, laptopBefore.storage)

      let again = await comeBack(laptop)
      if (!again.code.getConnection()) {
        again = await openAfterGoogle(laptop)
        expect(await again.run((site) => site.connectWithGoogle({ onlySaved: false }))).toEqual({ ok: true })
      }
      expect(again.numbers).toEqual(BOTH)
      expect(finishedDays(laptop)).toEqual(ALL_DAYS)
      expectKept(laptop, laptopBefore.storage)
      expect((await comeBack(phone)).numbers).toEqual(BOTH)
      expectKept(phone, phoneBefore.storage)
    })
  }, 60_000)

  it('of adding Google to a code', async () => {
    const add = async (options?: Stop) => {
      takeNewAccount()
      const both = await connectBoth()
      const page = await openAfterGoogle(both.laptop, options)
      await page.run((site) => site.addGoogle())
      return { ...both, page }
    }
    await stopAtEveryStep(async () => (await add()).page.steps, async (options) => {
      const { laptop, phone, code } = await add(options)
      let again = await comeBack(laptop)
      expect(again.numbers).toEqual(BOTH)
      if (!again.code.getConnection()!.saved.googleHint) {
        again = await openAfterGoogle(laptop)
        expect(await again.run((site) => site.addGoogle())).toEqual({ ok: true })
      }
      expect(again.code.getConnection()!.saved).toMatchObject({ googleHint: 'p•••@example.com', codeName: 'TEST' })
      expect(again.numbers).toEqual(BOTH)
      expect((await comeBack(phone)).numbers).toEqual(BOTH)

      // The account and the code open the same progress
      const tablet = await openTablet()
      expect(tablet.numbers).toEqual(BOTH)
      expect(await tablet.run((site) => site.lookUpCode(code))).toMatchObject({ ok: true, saved: { createdAt: tablet.code.getConnection()!.saved.createdAt } })
    })
  }, 60_000)

  it('of combining two saved progresses, with a game that wasn’t sent yet', async () => {
    const combined = { played: 15, won: 14, streak: 6, best: 6 }
    const combine = async (options?: Stop) => {
      takeNewAccount()
      const { phone } = await savePhone()
      await wait(1) // the time a profile was made is what tells two apart
      const laptop = copy(laptopBefore)
      const created = await (await laptop.open()).run((site) => site.createCode('test'))
      if (!created?.ok) throw new Error('not created')
      const page = await openAfterGoogle(laptop, options)
      page.play('daily', TODAY, 4)
      const result = await page.run((site) => site.combineWithGoogle())
      return { phone, laptop, page, result, code: created.code }
    }
    let halfway = 0
    await stopAtEveryStep(async () => (await combine()).page.steps, async (options) => {
      const { phone, laptop, code } = await combine(options)
      expectKept(laptop, laptopBefore.storage, { played: [TODAY] })

      let again = await comeBack(laptop)
      const isCombined = again.numbers.played === combined.played
      // Either both are still whole, or they are one
      if (!isCombined) {
        halfway++
        expect(again.numbers).toEqual({ played: 6, won: 6, streak: 6, best: 6 })
        expect((await comeBack(phone)).numbers).toEqual(PHONE)
        again = await openAfterGoogle(laptop)
        expect(await again.run((site) => site.combineWithGoogle())).toEqual({ ok: true })
      }
      expect(again.numbers).toEqual(combined)
      expect(again.code.getConnection()!.saved.googleHint).toBe('p•••@example.com')
      expect(finishedDays(laptop)).toEqual([...ALL_DAYS, TODAY])
      expectKept(laptop, laptopBefore.storage, { played: [TODAY] })

      // The other one's device follows by itself, and both keys open everything
      const phonePage = await comeBack(phone)
      expect(phonePage.numbers).toEqual(combined)
      expectKept(phone, phoneBefore.storage)
      const tablet = await openTablet()
      expect(tablet.numbers).toEqual(combined)
      expect(await tablet.run((site) => site.lookUpCode(code))).toMatchObject({ ok: true, saved: { createdAt: tablet.code.getConnection()!.saved.createdAt } })
    })
    expect(halfway).toBeGreaterThan(2)
  }, 60_000)

  it('of going to Google, and nothing on the device changes', async () => {
    takeNewAccount()
    const phone = copy(phoneBefore)
    for (const what of ['page', 'server'] as const) {
      for (let stopAt = 0; stopAt < 3; stopAt++) {
        site.isDown = false
        const page = await phone.open({ stopAt, what })
        await expect(page.signIn(account)).rejects.toThrow('The page didn’t go to Google')
        expect(phone.storage).toEqual(phoneBefore.storage)
      }
    }
  })
})

describe('while connected', () => {
  /** Several minutes later, everyone has looked at their device again. */
  async function meet(...pages: Page[]) {
    for (let i = 0; i < 2; i++) {
      await wait(2)
      for (const page of pages) expect(await page.sync()).toBe(true)
    }
  }

  it('asks at most once a minute when there is nothing to send', async () => {
    const { phonePage: page } = await connectBoth()
    await wait(2)
    page.requests = []
    for (let i = 0; i < 5; i++) await page.sync()
    expect(page.requests).toHaveLength(1)
    await wait(2)
    await page.sync()
    expect(page.requests).toHaveLength(2)
  })

  it('sends a guess after a second, and the last one at once', async () => {
    const { phonePage: page } = await connectBoth()
    page.requests = []
    page.guess('daily', TODAY, false)
    page.guess('daily', TODAY, false)
    await pass(900)
    expect(page.requests).toEqual([])
    await pass(200)
    await page.sync()
    expect(page.requests).toEqual(['POST /api/sync/progress'])
    page.guess('daily', TODAY, true)
    await pass(0)
    await page.sync()
    expect(page.requests).toHaveLength(2)
  })

  it('starts on one device and finishes on the other', async () => {
    const { phone, laptop, phonePage, laptopPage } = await connectBoth()
    phonePage.guess('daily', TODAY, false)
    phonePage.guess('daily', TODAY, false)
    await meet(phonePage, laptopPage)
    expect(JSON.parse(laptop.storage.get(DAY_KEY + TODAY)!)).toMatchObject({ guesses: ['Invented diagnosis 1', 'Invented diagnosis 2'], guessResults: ['incorrect', 'incorrect'], revealedHints: 2, isComplete: false })
    // The next visit
    const later = await laptop.open()
    later.guess('daily', TODAY, true)
    const phoneLater = await phone.open()
    await meet(later, phoneLater)
    for (const page of [later, phoneLater]) expect(page.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
    expect(JSON.parse(phone.storage.get(DAY_KEY + TODAY)!)).toMatchObject({ isComplete: true, isWon: true, fromOtherDevice: true })
    // The laptop finished it, so only its own stats have it
    phoneLater.use()
    expect(phoneLater.code.getStatistics().gamesPlayed).toBe(PHONE.played)
  })

  it('leaves a game alone that the player is in the middle of', async () => {
    const { phone, phonePage, laptopPage } = await connectBoth()
    laptopPage.play('daily', TODAY, 2)
    await laptopPage.sync()
    phonePage.guess('daily', TODAY, false)
    await meet(phonePage)
    expect(JSON.parse(phone.storage.get(DAY_KEY + TODAY)!).guesses).toHaveLength(1)
    // Lost here, won there: one game, a win in 2
    phonePage.play('daily', TODAY, null)
    await meet(phonePage, laptopPage)
    for (const page of [phonePage, laptopPage]) expect(page.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
    expect(JSON.parse(phone.storage.get(DAY_KEY + TODAY)!)).toMatchObject({ isComplete: true, isWon: false })
  })

  it('counts a day once that both finished offline', async () => {
    const { phonePage, laptopPage } = await connectBoth()
    site.isDown = true
    phonePage.play('daily', TODAY, null)
    laptopPage.play('daily', TODAY, 3)
    await phonePage.sync()
    await laptopPage.sync()
    expect(phonePage.numbers).toEqual({ played: 15, won: 13, streak: 0, best: 5 })
    site.isDown = false
    await meet(phonePage, laptopPage)
    for (const page of [phonePage, laptopPage]) {
      expect(page.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
      expect(page.code.getDisplayStatistics().guessDistribution).toMatchObject({ 3: 9 })
    }
  })

  it('counts a game that the server refused, and tries it again on the next visit', async () => {
    const { phone, phonePage } = await connectBoth()
    const played = { played: 15, won: 14, streak: 6, best: 6 }
    phonePage.play('daily', TODAY + 1, 2) // the server says it is still today
    phonePage.requests = []
    for (let i = 0; i < 3; i++) expect(await phonePage.sync()).toBe(true)
    expect(phonePage.requests).toHaveLength(1)
    expect(phonePage.numbers).toEqual(played)
    await setTime(noon(TODAY + 1))
    const page = await phone.open()
    await page.start()
    expect(page.numbers).toEqual(played)
    page.use()
    expect(page.code.getConnection()!.saved.games).toContainEqual(expect.objectContaining({ mode: 'daily', day: TODAY + 1, won: true, beforeStart: false }))
  })

  it('brings a Featured Case to the other device, where only the combined stats have it', async () => {
    const { phonePage, laptop, laptopPage } = await connectBoth()
    phonePage.playCase(1, 4, { releaseDay: 398 })
    await meet(phonePage, laptopPage)
    for (const page of [phonePage, laptopPage]) {
      page.use()
      expect(page.code.getDisplayFeaturedStatistics()).toMatchObject({ played: 1, won: 1, weeklyStreak: 1, distribution: [0, 0, 0, 1, 0, 0] })
    }
    expect(JSON.parse(laptop.storage.get('radiordle_featured_case_1')!)).toMatchObject({ finished: true, won: true, fromOtherDevice: true })
    await laptopPage.run((site) => site.disconnect())
    expect(laptopPage.code.getDisplayFeaturedStatistics().played).toBe(0)
  })

  it('shows its own numbers again once the server says it isn’t connected', async () => {
    const { phone, phonePage, laptopPage, code } = await connectBoth()
    const { body } = await laptopPage.device.browser.call<{ devices: { id: string; isThis: boolean }[] }>('GET', 'progress?after=0')
    await laptopPage.device.browser.call('DELETE', `devices/${body.devices.find(({ isThis }) => !isThis)!.id}`, {})
    phonePage.play('daily', TODAY, 1)
    await phonePage.sync()
    expect(phonePage.numbers).toEqual({ played: 11, won: 10, streak: 6, best: 6 })
    expect(phonePage.code.hasDisconnectNews()).toBe(true)
    phonePage.code.markDisconnectNewsSeen()
    expect(phonePage.code.hasDisconnectNews()).toBe(false)
    expectKept(phone, phoneBefore.storage, { played: [TODAY] })
    // The game it couldn't send comes along when it connects again
    await phonePage.run((site) => site.connectWithCode(code, { onlySaved: false }))
    expect(phonePage.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
  })

  it('brings back each device’s own numbers exactly when sync is turned off for the site', async () => {
    const { phone, phonePage, laptopPage } = await connectBoth()
    laptopPage.play('daily', TODAY, 2)
    await meet(laptopPage, phonePage)
    vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'false')
    try {
      const page = await phone.open()
      await page.start()
      page.requests = []
      await page.sync()
      expect(page.requests).toEqual([])
      expect(page.numbers).toEqual(PHONE)
      expect(page.code.getDisplayStatistics()).toEqual(page.code.getStatistics())
      page.play('daily', TODAY + 1, 2)
      expectKept(phone, phoneBefore.storage, { played: [TODAY + 1] })
    } finally {
      vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'true')
    }
    // And when it is back on, what was played in between counts
    await setTime(noon(TODAY + 1))
    const page = await phone.open()
    expect(await page.sync()).toBe(true)
    expect(page.numbers).toEqual({ played: 16, won: 15, streak: 7, best: 7 })
  })

  it('fetches everything again when the profile became part of another one', async () => {
    const { laptopPage, phonePage, phone, code } = await connectBoth()
    const other = new SiteDevice('tablet')
    await setTime(noon(TODAY))
    const page = await other.open()
    page.play('daily', 200, 1)
    await wait(2)
    expect(await page.run((site) => site.createCode('other'))).toMatchObject({ ok: true })
    expect(await combineProfiles(hashKey('device', other.browser.cookie!), readCode(code)!)).toBe(true)
    await meet(phonePage, laptopPage)
    for (const page of [phonePage, laptopPage]) expect(page.numbers).toEqual({ ...BOTH, played: 15, won: 14 })
    expect(finishedDays(phone)).toEqual([200, ...ALL_DAYS])
  })
})

describe('the saved progress', () => {
  it('can be downloaded, without the player IDs that open other stats', async () => {
    const { laptop } = await connectBoth()
    const page = await laptop.open()
    page.play('daily', TODAY, 4)
    const copy = await page.run((site) => site.getCopy())
    if (!copy?.ok) throw new Error(copy?.reason)
    expect(copy.text).not.toMatch(/playerHash|"(phone|laptop)"/)
    expect(JSON.parse(copy.text)).toMatchObject({ codeName: 'TEST', stats: { daily: { gamesPlayed: 15, gamesWon: 14, currentStreak: 6 } } })
  })

  it('can’t be changed by a device that was disconnected, which is told so', async () => {
    for (const action of ['replaceCode', 'getCopy', 'deleteProgress'] as const) {
      const { laptop, phonePage } = await connectBoth()
      const page = await laptop.open()
      const connection = await phonePage.run((site) => site.getConnection())
      const { id } = connection!.saved.devices.find((device) => !device.isThis)!
      expect(await phonePage.run((site) => site.removeDevice(id))).toEqual({ ok: true })
      expect(await page.run((site) => site[action]())).toEqual({ ok: false, reason: 'disconnected' })
      expect(page.code.getConnection()).toBeNull()
      expect(page.code.hasDisconnectNews()).toBe(false)
      expect(page.numbers).toEqual(LAPTOP)
      expect(await phonePage.run((site) => site.renameCode('still-there'))).toEqual({ ok: true })
    }
  })

  it('refuses a name for the code that the server wouldn’t take', async () => {
    const { laptopPage } = await connectBoth()
    expect(await laptopPage.run((site) => site.renameCode('-no-'))).toEqual({ ok: false, reason: 'wrong-name' })
    expect(laptopPage.code.getConnection()!.saved.codeName).toBe('TEST')
  })
})

describe('when the server can’t be reached', () => {
  it('says so until a try works, and “Try again” asks at once', async () => {
    const { laptop } = await connectBoth()
    const page = await laptop.open()
    await wait(2)
    site.isDown = true
    expect(await page.sync()).toBe(false)
    expect(page.code.hasSyncFailed()).toBe(true)
    expect(await page.run((site) => site.deleteProgress())).toEqual({ ok: false, reason: 'unreachable' })

    site.isDown = false
    const before = page.requests.length
    await page.sync() // the last try was a moment ago
    expect(page.requests).toHaveLength(before)
    expect(page.code.hasSyncFailed()).toBe(true)
    expect(await page.run((site) => site.syncAgain())).toBe(true)
    expect(page.requests).toHaveLength(before + 1)
    expect(page.code.hasSyncFailed()).toBe(false)
    expect(page.numbers).toEqual(BOTH)
  })
})

describe('trouble on the device', () => {
  it('doesn’t connect when the copy doesn’t fit, and changes nothing', async () => {
    for (const key of ['radiordle_sync_backup', 'radiordle_sync_state']) {
      const phone = copy(phoneBefore)
      phone.isFull = (name) => name === key
      const page = await phone.open()
      expect(await page.run((site) => site.createCode('test'))).toEqual({ ok: false, reason: 'storage' })
      expect(page.numbers).toEqual(PHONE)
      expect(phone.browser.cookie).toBeNull()
      expectKept(phone, phoneBefore.storage)
    }
  })

  it('still sends a game that no longer fits in the storage', async () => {
    const { phone, phonePage, laptop, laptopPage } = await connectBoth()
    phone.isFull = () => true
    phonePage.play('daily', TODAY, 2)
    expect(phonePage.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
    await phonePage.sync()
    await wait(2)
    await laptopPage.sync()
    expect(laptopPage.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
    expect(finishedDays(laptop)).toContain(TODAY)
  })

  it('counts games of other devices that don’t fit, and saves them later', async () => {
    const { phone, phonePage, laptopPage } = await connectBoth()
    laptopPage.play('daily', TODAY, 2)
    await laptopPage.sync()
    phone.isFull = (key) => key.startsWith(DAY_KEY)
    await wait(2)
    await phonePage.sync()
    expect(phonePage.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
    expect(finishedDays(phone)).toEqual(ALL_DAYS)
    phone.isFull = () => false
    const page = await phone.open()
    await page.start()
    expect(finishedDays(phone)).toEqual([...ALL_DAYS, TODAY])
  })

  it('leaves a day it can’t read exactly as it is, and shows nothing wrong', async () => {
    const { phone, phonePage, laptopPage } = await connectBoth()
    const broken = [['{"dayNumber":400,"guesses":["a"'], ['null'], ['{"dayNumber":400,"guesses":"a","isComplete":false,"isWon":false}']]
    laptopPage.play('daily', TODAY, 2)
    await laptopPage.sync()
    for (const [value] of broken) {
      phone.storage.set(DAY_KEY + TODAY, value)
      const page = await phone.open()
      await wait(2)
      await page.sync()
      await page.start()
      expect(phone.storage.get(DAY_KEY + TODAY)).toBe(value)
      expect(page.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
    }
    expect(phonePage).toBeDefined()
  })

  it('goes on when its own keys are broken', async () => {
    const { phone, code } = await connectBoth()
    phone.storage.set('radiordle_sync_state', '{"connected":true,"playerHash":"phone"')
    phone.storage.set('radiordle_play_log', '{"not":"a list"}')
    const page = await phone.open()
    await page.start()
    expect(page.numbers).toEqual(PHONE)
    page.play('daily', TODAY, 2)
    await page.run((site) => site.connectWithCode(code, { onlySaved: false }))
    expect(page.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
    expectKept(phone, new Map([...phoneBefore.storage].filter(([key]) => key !== 'radiordle_play_log')), { played: [TODAY] })
  })

  it('ignores an answer that makes no sense', async () => {
    const { phone, phonePage } = await connectBoth()
    await wait(2)
    const before = new Map(phone.storage)
    const odd = [new Response('<html>Hospital Wi-Fi</html>'), new Response('{}'), new Response('{"rev":9999,"games":"all"}'), new Response('null'), new Response('', { status: 500 })]
    for (const response of odd) {
      await wait(2)
      phonePage.use()
      vi.stubGlobal('fetch', async () => response)
      expect(await phonePage.code.syncNow()).toBe(false)
      expect(phone.storage).toEqual(before)
    }
    expect(await phonePage.run((site) => site.disconnect())).toEqual({ ok: true })
  })

  it('works with two tabs of the same browser', async () => {
    const { phone, laptopPage } = await connectBoth()
    await wait(2)
    const [first, second] = [await phone.open(), await phone.open()]
    first.play('daily', TODAY, 2)
    second.play('archive', 100, 4)
    // Both ask at the same time, and the answers arrive in any order
    await Promise.all([first.sync(), second.sync()])
    await meet(first, second, laptopPage)
    for (const page of [first, second, laptopPage]) expect(page.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
    expect(finishedDays(laptopPage.device)).toEqual([100, ...ALL_DAYS, TODAY])
    // One tab disconnects, and the other notices
    await second.run((site) => site.disconnect())
    await meet(first)
    expect(first.numbers).toEqual({ played: 11, won: 10, streak: 6, best: 6 })
  })

  it('counts every game when the device’s clock is wrong', async () => {
    for (const days of [-3, 3, -800]) {
      const { phone, phonePage, laptopPage } = await connectBoth()
      phone.clockIsAhead = days * 24 * 60 * 60 * 1000
      phonePage.play('daily', TODAY, 2)
      expect(phonePage.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
      await meet(phonePage, laptopPage)
      for (const page of [phonePage, laptopPage]) expect(page.numbers).toEqual({ played: 15, won: 14, streak: 6, best: 6 })
    }
  })

  it('loses nothing when the browser is cleared and connects again', async () => {
    const { phone, code } = await connectBoth()
    for (const wasDisconnected of [false, true]) {
      const again = copy(phone)
      const page = await again.open()
      const played = { played: 15, won: 14, streak: 6, best: 6 }
      if (wasDisconnected) await page.run((site) => site.disconnect())
      if (!page.code.getGameState(TODAY)) page.play('daily', TODAY, 2)
      again.clear({ keepsBackup: true })

      // The daily's recovery brings back the ID and the stats, and not the game days
      again.storage.set('radiordle_player_hash', 'phone')
      again.storage.set('radiordle_statistics', JSON.stringify({ gamesPlayed: 11, gamesWon: 10, currentStreak: 6, maxStreak: 6, guessDistribution: { 2: 1, 3: 9 }, lastPlayedDay: TODAY }))
      const recovered = await again.open()
      expect(await recovered.run((site) => site.connectWithCode(code, { onlySaved: false }))).toEqual({ ok: true })
      expect(recovered.numbers).toEqual(played)
      expect(finishedDays(again)).toEqual([...ALL_DAYS, TODAY])
      await wait(5)
    }
  })

  async function meet(...pages: Page[]) {
    for (let i = 0; i < 2; i++) {
      await wait(2)
      for (const page of pages) await page.sync()
    }
  }
})

describe('a browser that Safari cleared, except its cookies', () => {
  const PLAYED = { played: 15, won: 14, streak: 6, best: 6 }
  /** The phone of a connected pair, as the player finds it a week later. */
  async function clearPhone(playBefore: (page: Page) => void = () => {}) {
    const both = await connectBoth()
    playBefore(both.phonePage)
    const phone = copy(both.phone)
    phone.clear({ keepsBackup: true, keepsCookies: true })
    await wait(5)
    return { ...both, phone }
  }
  const seeOn = async (page: Page) => {
    await wait(2)
    await page.sync()
    return page.numbers
  }

  it('is connected again by itself, with every game, and connects nothing new', async () => {
    const { phone, laptopPage } = await clearPhone()
    const page = await phone.open()
    await page.start()
    expect(page.numbers).toEqual(BOTH)
    expect(page.requests.filter((request) => request.includes('/api/sync/'))).toEqual(['GET /api/sync/progress?after=0'])
    expect(finishedDays(phone)).toEqual(ALL_DAYS)
    // Its own games are its own again
    expect(JSON.parse(phone.storage.get(DAY_KEY + 384)!)).not.toHaveProperty('fromOtherDevice')
    expect(JSON.parse(phone.storage.get(DAY_KEY + 398)!)).toMatchObject({ fromOtherDevice: true })
    // The daily's recovery does the stats and the player ID
    for (const key of [...STATS, 'radiordle_player_hash']) expect(phone.storage.has(key), key).toBe(false)

    page.play('daily', TODAY, 2)
    expect(await seeOn(page)).toEqual(PLAYED)
    expect(await seeOn(laptopPage)).toEqual(PLAYED)
    expect(page.code.getConnection()!.saved.devices).toHaveLength(2)
    // The next visit is like any other
    const later = await phone.open()
    await wait(2)
    await later.start()
    expect(later.requests).toEqual([expect.stringMatching(/^GET \/api\/sync\/progress\?after=[1-9]/)])
    expect(later.numbers).toEqual(PLAYED)
  })

  it('counts what was played before the server could be reached, also with a new player ID', async () => {
    for (const keepsBackup of [true, false]) {
      const { phone, laptopPage } = await clearPhone()
      if (!keepsBackup) phone.backupHash = null
      site.isDown = true
      const page = await phone.open()
      await page.start()
      expect(page.code.getConnection()).toBeNull()
      await page.run(() => fakePlayerIdentity.getOrCreatePlayerHash())
      page.play('daily', TODAY, 2)
      expect(page.numbers).toEqual({ played: 1, won: 1, streak: 1, best: 1 })
      const own = STATS.map((key) => phone.storage.get(key))

      site.isDown = false
      page.window.dispatchEvent(new Event('online'))
      await page.sync()
      expect(page.numbers).toEqual(PLAYED)
      expect(await seeOn(laptopPage)).toEqual(PLAYED)
      expect(STATS.map((key) => phone.storage.get(key))).toEqual(own)

      // Connecting again later doesn't count anything twice either
      await page.run((site) => site.disconnect())
      expect(page.numbers).toEqual({ played: 1, won: 1, streak: 1, best: 1 })
      await setTime(noon(TODAY))
    }
  })

  it('gets back games that it lost before sync had them', async () => {
    const { phone, laptopPage } = await clearPhone((page) => {
      // The result reached the site, and the page closed before sync
      page.play('daily', TODAY, 2)
      page.play('archive', 350, 4)
      page.playCase(1, 3, { releaseDay: 398, startedDay: TODAY })
    })
    const page = await phone.open()
    await page.start()
    expect(page.numbers).toEqual(PLAYED)
    expect(page.code.getDisplayFeaturedStatistics()).toMatchObject({ played: 1, won: 1 })
    expect(await seeOn(laptopPage)).toEqual(PLAYED)
    expect(laptopPage.code.getDisplayFeaturedStatistics()).toMatchObject({ played: 1, won: 1 })
    for (const device of [phone, laptopPage.device]) expect(finishedDays(device)).toEqual([350, ...ALL_DAYS, TODAY])
    expect(JSON.parse(phone.storage.get(DAY_KEY + TODAY)!).guesses).toEqual(['Invented diagnosis 1', 'Invented diagnosis 2'])
  })

  it('leaves out what “Use only my saved progress” left out', async () => {
    const created = await (await copy(phoneBefore).open()).run((site) => site.createCode('test'))
    if (!created?.ok) throw new Error('not created')
    const laptop = copy(laptopBefore)
    expect(await (await laptop.open()).run((site) => site.connectWithCode(created.code, { onlySaved: true }))).toEqual({ ok: true })
    laptop.clear({ keepsBackup: true, keepsCookies: true })
    await wait(5)
    const page = await laptop.open()
    await page.start()
    expect(page.code.getConnection()).not.toBeNull()
    expect(page.numbers).toEqual(PHONE)
  })

  it('goes on counting the guess time where it was', async () => {
    const { phone, phonePage } = await clearPhone((page) => page.play('daily', TODAY, 2))
    phonePage.use()
    const before = phonePage.code.getDisplayStatistics()
    await phonePage.sync()
    const page = await phone.open()
    await page.start()
    await setTime(noon(TODAY + 1))
    page.play('daily', TODAY + 1, 3)
    const after = page.code.getDisplayStatistics()
    expect([after.totalGuessCount, after.totalGuessTime]).toEqual([before.totalGuessCount! + 3, before.totalGuessTime! + 30])
  })

  it('loses nothing when the page or the server stops at every step', async () => {
    const reconnect = async (options?: Parameters<SiteDevice['open']>[0]) => {
      const cleared = await clearPhone((page) => page.play('archive', 350, 4)) // lost before sync had it
      const page = await cleared.phone.open(options)
      page.play('daily', TODAY, 2)
      await page.start()
      return { ...cleared, page }
    }
    await stopAtEveryStep(async () => (await reconnect()).page.steps, async (options) => {
      const { phone, laptopPage } = await reconnect(options)
      site.isDown = false
      await wait(2)
      const again = await phone.open()
      await again.start()
      await again.sync()
      expect(again.numbers).toEqual(PLAYED)
      expect(again.code.getConnection()!.saved.devices).toHaveLength(2)
      expect(finishedDays(phone)).toEqual([350, ...ALL_DAYS, TODAY])
      expect(await seeOn(laptopPage)).toEqual(PLAYED)
      expect(finishedDays(laptopPage.device)).toEqual([350, ...ALL_DAYS, TODAY])
    })
  }, 60_000)

  it('is told once when it was removed in the meantime, and doesn’t ask again', async () => {
    const { phone, laptopPage } = await clearPhone()
    laptopPage.use()
    const other = laptopPage.code.getConnection()!.saved.devices.find(({ isThis }) => !isThis)!
    expect(await laptopPage.run((site) => site.removeDevice(other.id))).toEqual({ ok: true })
    const page = await phone.open()
    await page.start()
    expect([page.code.getConnection(), page.code.hasDisconnectNews()]).toEqual([null, true])
    expect(phone.browser.readableCookie).toBe('')
    page.code.markDisconnectNewsSeen()
    const later = await phone.open()
    await later.start()
    expect([later.requests, later.code.hasDisconnectNews()]).toEqual([[], false])
  })

  it('isn’t what a browser is that was never connected, was disconnected, or keeps no cookies', async () => {
    const { phonePage, phone } = await connectBoth()
    await phonePage.run((site) => site.disconnect())
    const never = new SiteDevice('never')
    const gone = copy((await connectBoth()).phone)
    gone.clear({ keepsBackup: true })
    for (const device of [phone, never, gone]) {
      device.storage.delete('radiordle_sync_state')
      const page = await device.open()
      await page.start()
      expect(page.requests).toEqual([])
      expect(page.code.getConnection()).toBeNull()
    }
  })

  it('isn’t connected twice when the player types the code meanwhile', async () => {
    const { phone, code } = await clearPhone()
    phone.storage.set('radiordle_player_hash', 'phone')
    const page = await phone.open()
    const [, result] = await Promise.all([page.start(), page.run((site) => site.connectWithCode(code, { onlySaved: false }))])
    expect(result).toEqual({ ok: false, reason: 'already-connected' })
    expect(page.numbers).toEqual(BOTH)
    expect(page.code.getConnection()!.saved.devices).toHaveLength(2)
  })

  it('stays as it is while sync is turned off for the site', async () => {
    const { phone } = await clearPhone()
    vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'false')
    try {
      const page = await phone.open()
      await page.start()
      expect([page.requests, phone.storage.size]).toEqual([[], 0])
    } finally {
      vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'true')
    }
    const page = await phone.open()
    await page.start()
    expect(page.numbers).toEqual(BOTH)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDayNumber } from '@/lib/gameLogic'
import { getDeviceName } from '@/lib/sync/server/deviceName'
import { hashKey, makeToken } from '@/lib/sync/server/keys'
import { BadRequest, readGames, readStart } from '@/lib/sync/server/read'
import { makeGame, makeStart } from '../fixtures/sync/browser'

const PEPPER = 'an invented pepper for the tests only'
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.stubEnv('SYNC_PEPPER', PEPPER)
beforeEach(() => vi.stubEnv('SYNC_PEPPER', PEPPER))
afterEach(() => vi.useRealTimers())

describe('keys', () => {
  it('depend on the pepper and on what they are for', () => {
    const key = hashKey('google', 'ABC')
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(hashKey('google', 'ABC')).toBe(key)
    expect(hashKey('device', 'ABC')).not.toBe(key)
    vi.stubEnv('SYNC_PEPPER', 'another invented pepper for the tests')
    expect(hashKey('google', 'ABC')).not.toBe(key)
  })

  it.each(['', 'short'])('are never made with the pepper %j', (pepper) => {
    vi.stubEnv('SYNC_PEPPER', pepper)
    expect(() => hashKey('google', 'ABC')).toThrow('SYNC_PEPPER')
  })

  it('has tokens of 256 bits', () => {
    expect(Buffer.from(makeToken(), 'base64url')).toHaveLength(32)
    expect(makeToken()).not.toBe(makeToken())
  })
})

describe('reading what a device sends', () => {
  const today = getDayNumber()
  const read = (game: object, clock = Date.now()) => readGames({ clock, games: [game] })
  const aCase = { mode: 'featured', caseNumber: 2, day: undefined, releaseDay: 349, startedDay: 351, guessCount: 6 } as const

  it('corrects a wrong clock, and never gives a time that is still to come', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 12) })
    const HOUR = 3_600_000
    const finishedAt = (time: number, clock: number) => read(makeGame(5, true, { finishedAt: time }), clock).rows[0].finished_at
    const now = Date.now()
    expect(finishedAt(now - HOUR, now)).toBe('2026-12-24T11:00:00.000Z')
    // The device's clock is a day ahead, or years behind
    expect(finishedAt(now + 23 * HOUR, now + 24 * HOUR)).toBe('2026-12-24T11:00:00.000Z')
    expect(finishedAt(0, HOUR)).toBe('2026-12-24T11:00:00.000Z')
    // It was set back after the game
    expect(finishedAt(now + HOUR, now)).toBe('2026-12-24T12:00:00.000Z')
    expect(finishedAt(-1e300, now)).toBe('1970-01-01T00:00:00.000Z')
  })

  it('reads a Featured Case, with the day it was started made possible', () => {
    const startedDay = (day: number) => read(makeGame(0, false, { ...aCase, startedDay: day })).rows[0]?.started_day
    expect(read(makeGame(0, false, aCase)).rows[0]).toMatchObject({ mode: 'featured', day: 2, release_day: 349, started_day: 351 })
    expect([startedDay(-5000), startedDay(9999)]).toEqual([349, today])
  })

  it.each<[string, object]>([
    ['a day still to come', makeGame(today + 1)],
    ['a day before the first', makeGame(-1)],
    ['no day', { ...makeGame(5), day: undefined }],
    ['half a day', makeGame(5.5)],
    ['another mode', { ...makeGame(5), mode: 'weekly' }],
    ['6 guesses in a daily', makeGame(5, true, { guessCount: 6 })],
    ['7 guesses in a Featured Case', makeGame(0, false, { ...aCase, guessCount: 7 } as never)],
    ['no guesses', makeGame(5, true, { guessCount: 0 })],
    ['a win that isn’t finished', makeGame(5, true, { finished: false })],
    ['fewer guesses than it says', { ...makeGame(5), guesses: ['A'] }],
    ['a guess that isn’t text', { ...makeGame(5), guesses: ['A', 'B', 3] }],
    ['a guess of a page long', { ...makeGame(5), guesses: ['A', 'B', 'C'.repeat(1400)] }],
    ['a guess that Postgres can’t store', { ...makeGame(5), guesses: ['A', 'B', 'C\0'] }],
    ['half an emoji', { ...makeGame(5), guesses: ['A', 'B', '\ud83d'] }],
    ['another result', { ...makeGame(5), results: ['correct', 'correct', 'nearly'] }],
    ['a case from a Monday', makeGame(0, false, { ...aCase, releaseDay: 350 } as never)],
    ['a case without its day', makeGame(0, false, { ...aCase, releaseDay: undefined } as never)],
    ['nothing', {}],
  ])('leaves out a game with %s, and says so', (_, game) => {
    const { rows, refused } = readGames({ clock: Date.now(), games: [makeGame(1), game, null, makeGame(2)] })
    expect([rows.map(({ day }) => day), refused]).toEqual([[1, 2], [1, 2]])
  })

  it('takes a game of which only the number of guesses is known', () => {
    expect(read({ ...makeGame(5), guesses: [], results: [], seconds: null, finishedAt: null }).rows[0]).toMatchObject({ guess_count: 3, guesses: [], seconds: null, finished_at: null })
  })

  it('reads a starting point as the site keeps it', () => {
    const start = makeStart('phone', { played: 20, won: 15, streak: 3, best: 9 })
    expect(readStart(start)).toEqual({
      player_hash: 'phone', daily_played: 20, daily_won: 15, daily_wins: [0, 0, 15, 0, 0, 0], daily_streak: 3, daily_best_streak: 9, daily_last_day: null,
      archive_played: 0, archive_won: 0, archive_wins: [0, 0, 0, 0, 0, 0], guess_seconds: 0, guess_count: 0,
    })
  })

  it.each([
    [undefined],
    [{ ...makeStart('phone'), playerHash: "x'; drop" }],
    [{ ...makeStart('phone'), daily: null }],
    [makeStart('phone', { played: -1 })],
    [makeStart('phone', { streak: 1.5 })],
    [makeStart('phone', { played: 1e9 })],
    [{ ...makeStart('phone'), guessTime: { seconds: Infinity, guesses: 1 } }],
  ])('refuses a starting point that can’t be right', (start) => {
    expect(() => readStart(start)).toThrow(BadRequest)
  })
})

describe('device names', () => {
  it.each([
    ['iPhone, Safari', 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'],
    ['iPhone, Chrome', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1'],
    ['Android, Chrome', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'],
    ['Android, Samsung Internet', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36'],
    ['Windows, Edge', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0'],
    ['Mac, Firefox', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0'],
    ['Unknown device', null],
    ['Unknown device', 'curl/8'],
  ])('%s', (name, userAgent) => expect(getDeviceName(userAgent)).toBe(name))
})

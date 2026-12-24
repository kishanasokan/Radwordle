import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const load = async (isOn: boolean) => {
  vi.resetModules()
  vi.stubEnv('NEXT_PUBLIC_REHEARSAL', isOn ? '1' : '')
  return { ...(await import('@/lib/gameLogic')), ...(await import('@/lib/rehearsal')), ...(await import('@/proxy')) }
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T18:00:00Z') })
  vi.stubEnv('REHEARSAL_PASSWORD', 'open sesame')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('the rehearsal’s days', () => {
  it('starts on the launch Sunday', async () => {
    const { getDayNumber, easternDay, msUntilNextSundayEastern, weekStart } = await load(true)
    expect([getDayNumber(), easternDay(Date.now()), weekStart(370)]).toEqual([370, 370, 370])
    // 1 PM on a Sunday
    expect(msUntilNextSundayEastern(new Date())).toBe((6 * 24 + 11) * 3_600_000)
  })

  it('changes nothing when it is off', async () => {
    const { getDayNumber, lastOpenDay } = await load(false)
    expect([getDayNumber(), lastOpenDay(360)]).toEqual([360, 360])
  })
})

describe('the rehearsal’s password', () => {
  const ask = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) => new NextRequest(`https://test.example${path}`, init)
  const enter = (password: string, path = '/archive?a=1') =>
    ask(path, { method: 'POST', body: new URLSearchParams({ password }).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } })

  it('shows no page and answers no request without it', async () => {
    const { proxy } = await load(true)
    const page = await proxy(ask('/featured/2'))
    expect(page.status).toBe(401)
    expect(await page.text()).toContain('type="password"')
    expect((await proxy(ask('/api/sync/profile'))).status).toBe(401)
    expect((await proxy(ask('/', { headers: { cookie: 'radiordle_rehearsal=1' } }))).status).toBe(401)
  })

  it('opens with the right one only, and stays open', async () => {
    const { proxy } = await load(true)
    expect((await proxy(enter('wrong'))).status).toBe(401)
    const opened = await proxy(enter('open sesame'))
    expect([opened.status, opened.headers.get('location')]).toEqual([303, 'https://test.example/archive?a=1'])
    const cookie = opened.headers.get('set-cookie')!
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/Secure/i)
    expect((await proxy(ask('/', { headers: { cookie: cookie.split(';')[0] } }))).status).toBe(200)
  })

  it('makes a device new again, only after the button', async () => {
    const { proxy } = await load(true)
    const cookie = (await proxy(enter('open sesame'))).headers.get('set-cookie')!.split(';')[0]
    const asked = await proxy(ask('/start-over', { headers: { cookie } }))
    expect(asked.headers.get('set-cookie')).toBeNull()
    expect(await asked.text()).not.toContain('localStorage')
    const done = await proxy(ask('/start-over', { method: 'POST', headers: { cookie } }))
    expect(await done.text()).toContain('localStorage.clear()')
    expect(done.headers.getSetCookie().map((line) => line.split('=')[0])).toEqual(['radiordle_pid', 'radiordle_connected', 'radiordle_sync', 'radiordle_google'])
    expect((await proxy(ask('/start-over', { method: 'POST' }))).status).toBe(401)
  })

  it('opens nothing when no password is set', async () => {
    vi.stubEnv('REHEARSAL_PASSWORD', '')
    const { proxy } = await load(true)
    expect((await proxy(ask('/'))).status).toBe(503)
  })
})

import { NextRequest, type NextResponse } from 'next/server'
import type { SavedProgress, SentGame, SentStart } from '@/lib/sync/saved'
import * as account from '@/app/api/sync/accounts/[id]/route'
import * as anatomy from '@/app/api/sync/anatomy/route'
import * as connection from '@/app/api/sync/connection/route'
import * as device from '@/app/api/sync/devices/[id]/route'
import * as download from '@/app/api/sync/download/route'
import * as google from '@/app/api/sync/google/route'
import * as googleAdd from '@/app/api/sync/google/add/route'
import * as googleCallback from '@/app/api/sync/google/callback/route'
import * as googleCheck from '@/app/api/sync/google/check/route'
import * as googleCombine from '@/app/api/sync/google/combine/route'
import * as profile from '@/app/api/sync/profile/route'
import * as progress from '@/app/api/sync/progress/route'

import type { FakeGoogle } from '../../../e2e/fixtures/fakeGoogle.mjs'

type Route = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<NextResponse>
const ROUTES: Record<string, Partial<Record<string, Route>>> = {
  anatomy, connection, download, profile, progress,
  google, 'google/add': googleAdd, 'google/callback': googleCallback, 'google/check': googleCheck, 'google/combine': googleCombine,
}

export const SITE = 'https://radiordle.org'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'

/** A browser that uses the sync routes and keeps their cookies, for as long as the site asks. */
export class Browser {
  cookie: string | null = null
  /** When each cookie ends. */
  private ends: Record<string, number> = {}
  /** The one that pages can read, as document.cookie gives it. */
  readableCookie = ''
  /** The one for signing in with Google. */
  googleCookie: string | null = null
  userAgent = IPHONE

  copy(): Browser {
    return Object.assign(new Browser(), this, { ends: { ...this.ends } })
  }

  async request(method: string, name: string, body?: object, headers: Record<string, string | undefined> = {}): Promise<Response> {
    const url = new URL(`/api/sync/${name}`, SITE)
    if (Date.now() >= this.ends.radiordle_sync) [this.cookie, this.readableCookie] = [null, '']
    if (Date.now() >= this.ends.radiordle_google) this.googleCookie = null
    const cookies = [this.cookie && `radiordle_sync=${this.cookie}`, this.googleCookie && `radiordle_google=${this.googleCookie}`].filter(Boolean)
    const sent = {
      host: 'radiordle.org',
      'user-agent': this.userAgent,
      ...(cookies.length > 0 && { cookie: cookies.join('; ') }),
      ...(method !== 'GET' && { origin: SITE, 'content-type': 'application/json' }),
      ...headers,
    }
    const request = new NextRequest(url, {
      method,
      headers: Object.entries(sent).filter((header): header is [string, string] => header[1] !== undefined),
      body: body && JSON.stringify(body),
    })
    const [, list, id] = url.pathname.match(/(accounts|devices)\/(.+)$/) ?? []
    const route = id ? { accounts: account, devices: device }[list]!.DELETE : ROUTES[url.pathname.replace('/api/sync/', '')][method]
    return route!(request, { params: Promise.resolve<Record<string, string>>(id ? { id } : {}) })
  }

  /** The answer has arrived. When it gets lost on the way, call only request(). */
  receive(response: Response) {
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = cookie.match(/^(\w+)=([^;]*)/)!
      this.ends[name] = Date.now() + Number(cookie.match(/Max-Age=(\d+)/)![1]) * 1000
      if (name === 'radiordle_sync') this.cookie = value || null
      if (name === 'radiordle_connected') this.readableCookie = value && `${name}=${value}`
      if (name === 'radiordle_google') this.googleCookie = value || null
    }
    return response
  }

  /** Google sends the browser back to the site. Gives the page it ends on. */
  async follow(url: string): Promise<string | null> {
    return this.receive(await this.request('GET', url.replace(`${SITE}/api/sync/`, ''))).headers.get('location')
  }

  /** "Continue with Google", up to the site's own page. Null cancels at Google. */
  async signIn(google: FakeGoogle, email: string | null): Promise<string | null> {
    const { body } = await this.call<{ url: string }>('POST', 'google', {})
    return this.follow(google.signIn(body.url, email))
  }

  async call<T = Record<string, unknown>>(method: string, name: string, body?: object): Promise<{ status: number; body: T }> {
    const response = this.receive(await this.request(method, name, body))
    return { status: response.status, body: await response.json() }
  }

  /** Everything that is saved, fetched from the start. */
  async fetchAll(): Promise<SavedProgress> {
    const { status, body } = await this.call<SavedProgress>('GET', 'progress?after=0')
    if (status !== 200) throw new Error(`Fetching gave ${status}`)
    return body
  }
}

interface StartOptions {
  played?: number
  won?: number
  streak?: number
  best?: number
  lastPlayedDay?: number
}
export const makeStart = (playerHash: string, { played = 0, won = played, streak = 0, best = streak, lastPlayedDay }: StartOptions = {}): SentStart => ({
  playerHash,
  daily: { gamesPlayed: played, gamesWon: won, currentStreak: streak, maxStreak: best, guessDistribution: won ? { 3: won } : {}, ...(lastPlayedDay !== undefined && { lastPlayedDay }) },
  archive: { gamesPlayed: 0, gamesWon: 0, guessDistribution: {} },
  guessTime: { seconds: 0, guesses: 0 },
})

/** A finished daily: a win in 3, or a loss. */
export const makeGame = (day: number, won = true, rest: Partial<SentGame> = {}): SentGame => {
  const guessCount = rest.guessCount ?? (won ? 3 : 5)
  return {
    mode: 'daily', day, finished: true, won, guessCount, hintsShown: Math.min(guessCount - 1, 4), seconds: 60, finishedAt: Date.now(),
    guesses: Array.from({ length: guessCount }, (_, i) => `Invented diagnosis ${i + 1}`),
    results: Array.from({ length: guessCount }, (_, i) => (won && i === guessCount - 1 ? 'correct' : 'incorrect')),
    ...rest,
  } as SentGame
}

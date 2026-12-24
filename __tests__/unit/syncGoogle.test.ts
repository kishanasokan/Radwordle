/** Signing in with Google: what the site asks for, and what it refuses (FEATURED_PLAN.md §9.5). The routes are in api/syncGoogle.test.ts. */
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isGoogleOn, readIdToken, shortenAddress, startSignIn } from '@/lib/sync/server/google'
import { hashKey, seal, unseal } from '@/lib/sync/server/keys'

const CLIENT = 'client.example'
beforeEach(() => {
  vi.stubEnv('SYNC_PEPPER', 'an invented pepper for the tests only')
  vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'true')
  vi.stubEnv('GOOGLE_CLIENT_ID', CLIENT)
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'an invented secret')
  vi.stubEnv('FAKE_GOOGLE_URL', undefined)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('Google is on', () => {
  it.each(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'NEXT_PUBLIC_SYNC_ENABLED'])('only with %s', (name) => {
    expect(isGoogleOn()).toBe(true)
    vi.stubEnv(name, '')
    expect(isGoogleOn()).toBe(false)
  })
})

describe('starting', () => {
  it('asks Google for the account and nothing more', () => {
    const { url, started } = startSignIn('https://www.radiordle.org')
    const { origin, pathname, searchParams } = new URL(url)
    expect(origin + pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(searchParams)).toEqual({
      client_id: CLIENT, redirect_uri: 'https://www.radiordle.org/api/sync/google/callback', response_type: 'code', scope: 'openid email',
      state: started.state, nonce: started.nonce, code_challenge_method: 'S256', prompt: 'select_account',
      code_challenge: createHash('sha256').update(started.verifier).digest('base64url'),
    })
    expect(url).not.toContain(started.verifier)
    expect(url).not.toContain('secret')
  })

  it('makes new secrets of 256 bits each time', () => {
    const made = Array.from({ length: 50 }, () => startSignIn('https://radiordle.org').started).flatMap(({ state, nonce, verifier }) => [state, nonce, verifier])
    expect(new Set(made).size).toBe(150)
    for (const secret of made) expect(secret).toMatch(/^[\w-]{43}$/)
  })

  it('goes to a stand-in only in development', () => {
    vi.stubEnv('FAKE_GOOGLE_URL', 'http://127.0.0.1:1/google')
    expect(startSignIn('http://localhost:3000').url).toMatch(/^http:\/\/127\.0\.0\.1:1\/google\/auth\?/)
    vi.stubEnv('NODE_ENV', 'production')
    expect(startSignIn('http://localhost:3000').url).toMatch(/^https:\/\/accounts\.google\.com\//)
  })
})

describe('the ID token', () => {
  const seconds = () => Math.floor(Date.now() / 1000)
  const claims = () => ({ iss: 'https://accounts.google.com', aud: CLIENT, sub: '1234567890', email: 'kishan@gmail.com', nonce: 'nonce', exp: seconds() + 3600 })
  const encode = (value: unknown) => `header.${Buffer.from(JSON.stringify(value)).toString('base64url')}.signature`
  const read = (changes: object) => readIdToken(encode({ ...claims(), ...changes }), 'nonce')

  it('gives the account, without its ID or address', () => {
    for (const iss of ['https://accounts.google.com', 'accounts.google.com']) {
      const account = read({ iss })
      expect(account).toEqual({ key: hashKey('google', '1234567890'), hint: 'k•••@gmail.com' })
      expect(JSON.stringify(account)).not.toMatch(/1234567890|kishan/)
    }
  })

  it.each([
    ['another issuer', { iss: 'https://accounts.google.com.evil.example' }, 'isn’t from Google'],
    ['no issuer', { iss: undefined }, 'isn’t from Google'],
    ['another audience', { aud: 'other.example' }, 'is for another site'],
    ['several audiences', { aud: [CLIENT, 'other.example'] }, 'is for another site'],
    ['a time that is over', { exp: seconds() - 1 }, 'has expired'],
    ['no time', { exp: undefined }, 'has expired'],
    ['another nonce', { nonce: 'other' }, 'belongs to another sign-in'],
    ['no nonce', { nonce: undefined }, 'belongs to another sign-in'],
    ['no account', { sub: undefined }, 'names no account'],
    ['an empty account', { sub: '' }, 'names no account'],
  ])('is refused with %s', (_, changes, problem) => {
    expect(() => read(changes)).toThrow(problem)
  })

  it.each([undefined, null, '', 'a.b', 'a..c', 'nonsense', encode(null), {}])('is refused when it is %s', (token) => {
    expect(() => readIdToken(token, 'nonce')).toThrow()
  })
})

describe('the address', () => {
  it.each([
    ['kishan@gmail.com', 'k•••@gmail.com'],
    ['a@b.c', 'a•••@b.c'],
    ['Émile@example.com', 'É•••@example.com'],
    ['"a@b"@example.com', '"•••@example.com'],
    [undefined, 'Google account'],
    ['nonsense', 'Google account'],
    ['@example.com', 'Google account'],
  ])('%s is kept as %s', (email, hint) => expect(shortenAddress(email)).toBe(hint))

  it('is never too long for the database', () => {
    const hint = shortenAddress(`k@${'long.'.repeat(40)}example`)
    expect(hint).toHaveLength(60)
    expect(hint).toMatch(/^k•••@long\..*…$/)
  })
})

describe('what is sealed', () => {
  it('can’t be read, and comes back whole', () => {
    const value = { key: 'the key of an account', hint: 'k•••@gmail.com' }
    const sealed = seal(value, 1000)
    expect(Buffer.from(sealed, 'base64url').toString('latin1')).not.toMatch(/account|gmail/)
    expect(seal(value, 1000)).not.toBe(sealed)
    expect(unseal(sealed)).toEqual(value)
  })

  it('is nothing once it was changed anywhere, or its time is over', () => {
    const sealed = seal({ a: 1 }, 1000)
    const bytes = Buffer.from(sealed, 'base64url')
    for (let i = 0; i < bytes.length; i++) {
      const changed = Buffer.from(bytes)
      changed[i] ^= 1
      expect(unseal(changed.toString('base64url'))).toBeNull()
      expect(unseal(bytes.subarray(0, i).toString('base64url'))).toBeNull()
    }
    vi.useFakeTimers({ now: Date.now() + 1001 })
    expect(unseal(sealed)).toBeNull()
  })

  it('belongs to this server', () => {
    const sealed = seal({ a: 1 }, 1000)
    vi.stubEnv('SYNC_PEPPER', 'another invented pepper for the tests')
    expect(unseal(sealed)).toBeNull()
  })
})

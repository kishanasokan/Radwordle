import { vi } from 'vitest'
import { FakeGoogle, GOOGLE_SETUP } from '../../../e2e/fixtures/fakeGoogle.mjs'

export const PEPPER = 'an invented pepper for the tests only'

/** Turns sync on, with the settings it needs and a stand-in for Google that the site's server asks. */
export function turnSyncOn() {
  for (const [name, value] of Object.entries({ ...GOOGLE_SETUP, SYNC_PEPPER: PEPPER, NEXT_PUBLIC_SYNC_ENABLED: 'true' })) vi.stubEnv(name, value)
  const google = new FakeGoogle()
  /** What the site's server sends to Google. */
  const askGoogle = vi.fn(async (url: string, init: RequestInit) => {
    if (url !== 'https://oauth2.googleapis.com/token' || init.method !== 'POST' || init.cache !== 'no-store') throw new Error(`Not a request for a token: ${url}`)
    const { status, body } = google.token(String(init.body))
    return Response.json(body, { status })
  })
  vi.stubGlobal('fetch', askGoogle)
  return { google, askGoogle }
}

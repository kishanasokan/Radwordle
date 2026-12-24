// @vitest-environment jsdom
/** The Save progress page and the ways to reach it. e2e/tests/save-progress.spec.ts goes through it with a real server. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SyncPage, { metadata } from '@/app/sync/page'
import sitemap from '@/app/sitemap'
import StatsModal from '@/components/StatsModal'
import TopBar from '@/components/TopBar'
import { describeKeys, describeStats, timeAgo } from '@/components/sync/words'
import { getStatistics, saveArchiveStatistics, saveStatistics } from '@/lib/localStorage'
import type { SavedProgress } from '@/lib/sync/saved'
import { forgetConnection, getConnection, saveConnection } from '@/lib/sync/state'

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
})
const { sync } = vi.hoisted(() => ({
  sync: {
    lookUpCode: vi.fn(), createCode: vi.fn(), connectWithCode: vi.fn(), disconnect: vi.fn(),
    startGoogle: vi.fn(), lookUpGoogle: vi.fn(), createWithGoogle: vi.fn(), connectWithGoogle: vi.fn(),
    renameCode: vi.fn(), replaceCode: vi.fn(), addGoogle: vi.fn(), combineWithGoogle: vi.fn(),
    removeDevice: vi.fn(), getCopy: vi.fn(), deleteProgress: vi.fn(),
    syncNow: vi.fn(), syncAgain: vi.fn(), hasSyncFailed: vi.fn(),
  },
}))
vi.mock('@/lib/sync/connect', () => sync)
vi.mock('@/lib/sync/manage', () => sync)
vi.mock('@/lib/sync/client', () => sync)
vi.mock('@/lib/supabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase')>()),
  getGlobalStats: async () => null,
}))
const { notFound } = vi.hoisted(() => ({ notFound: vi.fn(() => { throw new Error('Not found') }) }))
vi.mock('next/navigation', () => ({ notFound }))

const NOW = Date.now()
const MINUTE = 60_000
const SAVED: SavedProgress = {
  rev: 3, more: false, createdAt: NOW - 100 * MINUTE, deletedAt: null, codeName: 'KISHAN', googleHint: null,
  devices: [
    { id: 'laptop', name: 'Mac, Chrome', createdAt: NOW, lastSeenAt: NOW, isThis: true },
    { id: 'phone', name: 'iPhone, Safari', createdAt: NOW, lastSeenAt: NOW - 3 * 60 * MINUTE, isThis: false },
  ],
  startingPoints: [{
    id: 'start', playerHash: 'phone', connectedAt: NOW - 99 * MINUTE,
    daily: { gamesPlayed: 340, gamesWon: 300, currentStreak: 41, maxStreak: 60, guessDistribution: { 3: 300 } },
    archive: { gamesPlayed: 1, gamesWon: 1, guessDistribution: { 1: 1 } },
    guessTime: { seconds: 0, guesses: 0 },
  }],
  games: [],
}
const connectDevice = (saved: Partial<SavedProgress> = {}) =>
  saveConnection({
    connected: true, id: 'one', playerHash: 'laptop', guessTimeLeftOut: { seconds: 0, guesses: 0 }, settled: [],
    syncedAt: Date.now() - 2 * MINUTE - 1000, saved: { ...SAVED, ...saved },
  })

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const click = (name: string | RegExp) => userEvent.click(button(name))
const title = (name: string) => screen.getByRole('heading', { level: 1, name })
const numbers = (heading: string) =>
  within(screen.getByRole('heading', { name: heading }).parentElement!).getAllByText(/^\d+$/).map((number) => number.textContent)

beforeEach(() => {
  localStorage.clear()
  vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'true')
  vi.stubGlobal('scrollTo', vi.fn())
  forgetConnection({ isNews: false })
  saveStatistics({ gamesPlayed: 12, gamesWon: 9, currentStreak: 3, maxStreak: 5, guessDistribution: { 2: 9 } })
  sync.syncNow.mockResolvedValue(true)
  sync.hasSyncFailed.mockReturnValue(false)
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  notFound.mockImplementation(() => { throw new Error('Not found') })
})

describe('the page', () => {
  it('isn’t there while sync is off, and is never for search engines', () => {
    expect(metadata.robots).toEqual({ index: false })
    expect(sitemap().filter(({ url }) => url.includes('sync'))).toEqual([])
    vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', '')
    expect(() => render(<SyncPage />)).toThrow('Not found')
  })

  it('shows this device’s numbers before it is connected, and takes no focus by itself', () => {
    render(<SyncPage />)
    expect(title('Save your progress')).not.toHaveFocus()
    expect(numbers('This device')).toEqual(['12', '75', '3'])
    expect(sync.syncNow).not.toHaveBeenCalled()
  })
})

describe('creating a code', () => {
  it('shows the code as it will look, and then the code itself until the player is done', async () => {
    sync.createCode.mockImplementation(async () => {
      connectDevice() // the device is connected before the code is on the screen
      return { ok: true, code: 'DR-SMITH-7KQ4-M2XW-9TRP' }
    })
    render(<SyncPage />)
    await click('Create a code')
    expect(title('Create a code')).toHaveFocus()
    expect(screen.getByText(/^NAME/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('First part of your code'), 'dr smith')
    expect(screen.getByText(/^DR-SMITH/)).toBeInTheDocument()
    await click('Create my code')

    expect(sync.createCode).toHaveBeenCalledWith('DR-SMITH')
    expect(title('Your sync code')).toHaveFocus()
    expect(screen.getByTestId('sync-code')).toHaveTextContent('DR-SMITH-7KQ4-M2XW-9TRP')
    expect(screen.getByText(/we can’t show it again/)).toBeInTheDocument()
    act(() => forgetConnection({ isNews: true })) // not even that takes the code away
    act(() => void connectDevice())
    await click('I’ve saved my code')
    expect(title('Your progress is saved')).toHaveFocus()
    expect(title('Your progress is saved')).toHaveAccessibleDescription('This device is connected.')
    expect(screen.queryByText(/7KQ4/)).toBeNull()
  })

  it('copies the code, and says so when it can’t', async () => {
    sync.createCode.mockResolvedValue({ ok: true, code: 'ABC-7KQ4-M2XW-9TRP' })
    const user = userEvent.setup() // it brings a clipboard
    render(<SyncPage />)
    await user.click(button('Create a code'))
    await user.type(screen.getByLabelText('First part of your code'), 'abc{Enter}')
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    await user.click(button('Copy'))
    expect(writeText).toHaveBeenCalledWith('ABC-7KQ4-M2XW-9TRP')
    expect(screen.getByRole('status')).toHaveTextContent('Copied')
    writeText.mockRejectedValue(new Error('blocked'))
    document.execCommand = () => false
    await user.click(button('Copy'))
    expect(screen.getByRole('status')).toHaveTextContent('This browser can’t copy it')
  })

  it.each(['', 'ab', '-abc', 'a_b_c', 'Søren'])('asks for another name than “%s” without asking the server', async (typed) => {
    render(<SyncPage />)
    await click('Create a code')
    const field = screen.getByLabelText('First part of your code')
    if (typed) await userEvent.type(field, typed)
    await click('Create my code')
    expect(sync.createCode).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Use 3 to 20 letters, numbers or hyphens')
    expect(field).toBeInvalid()
  })

  it.each([
    ['unreachable', /Can’t reach the server. Your games are safe/],
    ['storage', /out of space or doesn’t let sites save anything/],
  ])('stays there and says why it didn’t work: %s', async (reason, text) => {
    sync.createCode.mockResolvedValue({ ok: false, reason })
    render(<SyncPage />)
    await click('Create a code')
    await userEvent.type(screen.getByLabelText('First part of your code'), 'abc')
    await click('Create my code')
    expect(title('Create a code')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(text)
    await click('Back')
    expect(screen.queryByText(text)).toBeNull()
  })
})

describe('connecting with a code', () => {
  const enterCode = async (saved: Partial<SavedProgress> = {}) => {
    sync.lookUpCode.mockResolvedValue({ ok: true, saved: { ...SAVED, ...saved }, clockIsAhead: 0 })
    render(<SyncPage />)
    await userEvent.type(screen.getByLabelText('I have a code'), 'kishan 7kq4 m2xw 9trp')
    await click('Connect')
  }

  it('shows both sides, and connects nothing before the player chooses', async () => {
    saveArchiveStatistics({ gamesPlayed: 50, gamesWon: 40, guessDistribution: { 1: 40 } })
    await enterCode()
    expect(sync.lookUpCode).toHaveBeenCalledWith('kishan 7kq4 m2xw 9trp')
    expect(title('Combine your progress?')).toHaveFocus()
    expect(numbers('This device')).toEqual(['12', '3'])
    expect(numbers('Your saved progress')).toEqual(['340', '41'])
    expect(screen.getByText('Also 50 archive games')).toBeInTheDocument()
    expect(screen.getByText('Also 1 archive game')).toBeInTheDocument()
    expect(sync.connectWithCode).not.toHaveBeenCalled()
    await click('Back')
    expect(sync.connectWithCode).not.toHaveBeenCalled()
  })

  it.each([
    ['Combine them', false],
    ['Use only my saved progress', true],
  ])('%s', async (choice, onlySaved) => {
    sync.connectWithCode.mockImplementation(async () => {
      connectDevice()
      return { ok: true }
    })
    await enterCode()
    await click(choice)
    expect(sync.connectWithCode).toHaveBeenCalledExactlyOnceWith('kishan 7kq4 m2xw 9trp', { onlySaved, restore: false })
    expect(title('Your progress is saved')).toHaveFocus()
  })

  it('says that deleted progress comes back before it brings it back', async () => {
    sync.connectWithCode.mockResolvedValue({ ok: false, reason: 'unreachable' })
    await enterCode({ deletedAt: new Date(2026, 11, 20, 12).getTime() })
    expect(title('Bring your progress back?')).toHaveFocus()
    expect(screen.getByText('You deleted this progress on December 20. Connecting brings it back.')).toBeInTheDocument()
    await click('Combine them')
    expect(sync.connectWithCode).toHaveBeenCalledWith(expect.any(String), { onlySaved: false, restore: true })
    expect(screen.getByRole('status')).toHaveTextContent('Can’t reach the server')
  })

  it.each([
    ['wrong-code', 'That code didn’t work. Check it and try again.'],
    ['too-many-tries', 'That was too many tries. Wait 15 minutes, then try again.'],
  ])('says it when it doesn’t work, and keeps what was typed: %s', async (reason, text) => {
    sync.lookUpCode.mockResolvedValue({ ok: false, reason })
    render(<SyncPage />)
    await userEvent.type(screen.getByLabelText('I have a code'), 'nonsense{Enter}')
    expect(screen.getByRole('status')).toHaveTextContent(text)
    expect(screen.getByLabelText('I have a code')).toHaveValue('nonsense')
  })

  it('sends one request, however often the button is used', async () => {
    let answer: (result: object) => void = () => {}
    sync.lookUpCode.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    render(<SyncPage />)
    const field = screen.getByLabelText('I have a code')
    await userEvent.type(field, 'code{Enter}{Enter}')
    await userEvent.type(field, '{Enter}')
    expect(button('Checking…')).toHaveAttribute('aria-disabled', 'true')
    expect(sync.lookUpCode).toHaveBeenCalledOnce()
    await act(async () => answer({ ok: false, reason: 'wrong-code' }))
    expect(button('Connect')).toHaveAttribute('aria-disabled', 'false')
  })
})

describe('on a connected device', () => {
  const openPage = (saved?: Partial<SavedProgress>) => {
    connectDevice(saved)
    render(<SyncPage />)
  }

  it('shows the combined numbers, the devices and never the code', () => {
    openPage()
    expect(screen.getByText('Synced 2 minutes ago')).toBeInTheDocument()
    expect(numbers('All your devices together')).toEqual(['340', '88', '41', '60'])
    expect(screen.getByText(/^KISHAN/)).toHaveTextContent('and 12 hidden characters')
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Mac, ChromeThis device', 'iPhone, SafariLast seen 3 hours agoRemove'])
    expect(button('Remove iPhone, Safari')).toBeInTheDocument()
    expect(sync.syncNow).toHaveBeenCalled()
  })

  it('says when the server can’t be reached, and tries again', async () => {
    sync.hasSyncFailed.mockReturnValue(true)
    openPage()
    expect(screen.getByText('Can’t reach the server. Your games are safe on this device and will sync later.')).toBeInTheDocument()
    sync.syncAgain.mockImplementation(async () => {
      sync.hasSyncFailed.mockReturnValue(false)
      connectDevice()
      return true
    })
    await click('Try again')
    expect(await screen.findByText('Synced 2 minutes ago')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Try/ })).toBeNull()
  })

  it('changes the first part of the code', async () => {
    sync.renameCode.mockResolvedValue({ ok: true })
    openPage()
    await click('Change')
    const field = screen.getByLabelText('First part of your code')
    expect(field).toHaveValue('KISHAN')
    await userEvent.clear(field)
    await userEvent.type(field, 'night shift')
    await click('Save')
    expect(sync.renameCode).toHaveBeenCalledWith('NIGHT-SHIFT')
    expect(title('Your progress is saved')).toHaveAccessibleDescription('Your code now starts with NIGHT-SHIFT.')
  })

  it('makes a new code only after saying that the old one ends', async () => {
    sync.replaceCode.mockResolvedValueOnce({ ok: false, reason: 'unreachable' }).mockResolvedValueOnce({ ok: true, code: 'KISHAN-AAAA-BBBB-CCCC' })
    openPage()
    await click('Make a new code')
    expect(screen.getByText('Your old code stops working right away.')).toBeInTheDocument()
    expect(sync.replaceCode).not.toHaveBeenCalled()
    await click('Make a new code')
    // The answer can be lost after the server has done it
    expect(screen.getByRole('status')).toHaveTextContent('Your old code may not work any more')
    await click('Make a new code')
    expect(title('Your new sync code')).toHaveFocus()
    expect(screen.getByTestId('sync-code')).toHaveTextContent('KISHAN-AAAA-BBBB-CCCC')
  })

  it('removes another device', async () => {
    sync.removeDevice.mockResolvedValue({ ok: true })
    openPage()
    await click('Remove iPhone, Safari')
    expect(title('Remove iPhone, Safari?')).toHaveFocus()
    await click('Remove')
    expect(sync.removeDevice).toHaveBeenCalledWith('phone')
    expect(title('Your progress is saved')).toHaveAccessibleDescription('iPhone, Safari was removed.')
  })

  it('disconnects, after saying which numbers this device goes back to', async () => {
    sync.disconnect.mockImplementation(async () => {
      forgetConnection({ isNews: false })
      return { ok: true }
    })
    openPage()
    await click('Disconnect this device')
    expect(screen.getByText('This device goes back to its own stats: 12 played, streak 3. Your saved progress stays.')).toBeInTheDocument()
    expect(screen.queryByText('This is your only connected device.')).toBeNull()
    await click('Cancel')
    expect(sync.disconnect).not.toHaveBeenCalled()
    await click('Disconnect this device')
    await click('Disconnect')
    expect(title('Save your progress')).toHaveFocus()
    expect(numbers('This device')).toEqual(['12', '75', '3'])
  })

  it('warns before the last device is disconnected', async () => {
    openPage({ devices: SAVED.devices.slice(0, 1) })
    await click('Disconnect this device')
    expect(screen.getByText('This is your only connected device.')).toBeInTheDocument()
  })

  it('deletes only after a second button, and offers a copy first', async () => {
    const files: string[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:copy', revokeObjectURL: () => {} }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { files.push(this.download) })
    sync.getCopy.mockResolvedValue({ ok: true, text: '{}' })
    sync.deleteProgress.mockImplementation(async () => {
      forgetConnection({ isNews: false })
      return { ok: true }
    })
    openPage()
    await click('Delete saved progress')
    expect(screen.getByText(/combined numbers are lost. This device: 12 played, streak 3/)).toBeInTheDocument()
    expect(screen.getByText(/For 30 days, you can bring everything back here with your code/)).toBeInTheDocument()
    await click('Download a copy')
    expect(files).toEqual(['radiordle-progress.json'])
    expect(button('Copy downloaded')).toHaveFocus()
    expect(sync.deleteProgress).not.toHaveBeenCalled()
    await click('Delete saved progress')
    expect(title('Save your progress')).toHaveAccessibleDescription(/^Your saved progress is deleted. Until \w+ \d+, your code can bring it back.$/)
  })

  it('goes back to the start when the server says this device isn’t connected', async () => {
    sync.removeDevice.mockImplementation(async () => {
      forgetConnection({ isNews: false })
      return { ok: false, reason: 'disconnected' }
    })
    openPage()
    await click('Remove iPhone, Safari')
    await click('Remove')
    expect(title('Save your progress')).toHaveAccessibleDescription(/isn’t connected any more/)
  })

  it('leaves a step when another tab disconnects this device', async () => {
    openPage()
    await click('Change')
    act(() => forgetConnection({ isNews: false }))
    expect(title('Save your progress')).toBeInTheDocument()
    expect(getConnection()).toBeNull()
  })
})

describe('with Google', () => {
  const HINT = 'k•••@gmail.com'
  const DELETED = new Date(2026, 11, 20, 12).getTime()
  const google = () => screen.queryByRole('button', { name: 'Continue with Google' })
  /** The page as Google's sign-in leaves it. */
  const comeBack = (result: string) => {
    window.history.replaceState(null, '', `/sync?google=${result}`)
    render(<SyncPage />)
  }
  /** Signed in, with this saved for the account. */
  const signIn = async (saved: Partial<SavedProgress> | null) => {
    sync.lookUpGoogle.mockResolvedValue({ ok: true, hint: HINT, saved: saved && { ...SAVED, ...saved }, clockIsAhead: 0 })
    comeBack('done')
    const asked = await screen.findByRole('heading', { level: 1, name: /\?|^Your progress is saved$/ })
    await waitFor(() => expect(asked).toHaveFocus())
  }
  const connecting = (saved?: Partial<SavedProgress>) => async () => {
    connectDevice(saved)
    return { ok: true }
  }

  beforeEach(() => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'an invented client')
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'an invented secret')
  })
  afterEach(() => window.history.replaceState(null, '', '/'))

  it.each([['GOOGLE_CLIENT_ID'], ['GOOGLE_CLIENT_SECRET']])('has no word about Google without %s, whatever the address says', (name) => {
    vi.stubEnv(name, '')
    comeBack('done')
    expect(title('Save your progress')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/Google/)
    act(() => void connectDevice())
    expect(document.body).not.toHaveTextContent(/Google/)
    expect(sync.lookUpGoogle).not.toHaveBeenCalled()
  })

  it('goes to Google, and says under its button when that fails', async () => {
    sync.startGoogle.mockResolvedValue({ ok: false, reason: 'unreachable' })
    render(<SyncPage />)
    await userEvent.click(google()!)
    expect(sync.startGoogle).toHaveBeenCalledOnce()
    expect(google()!.parentElement).toHaveTextContent(/Can’t reach the server/)
    expect(screen.getByLabelText('I have a code').closest('form')).not.toHaveTextContent(/Can’t reach the server/)
    expect(button('Create a code')).toBeInTheDocument()
  })

  it.each([
    ['cancelled', 'You didn’t sign in with Google. Nothing has changed.'],
    ['failed', 'Signing in with Google didn’t work. Nothing has changed. Try again.'],
  ])('says it when the player comes back without an account: %s', (result, text) => {
    comeBack(result)
    expect(title('Save your progress')).toHaveAccessibleDescription(text)
    expect(title('Save your progress')).toHaveFocus()
    expect(window.location.href).toMatch(/\/sync$/)
    expect(sync.lookUpGoogle).not.toHaveBeenCalled()
  })

  it('ignores anything else in the address', () => {
    comeBack('constructor')
    expect(title('Save your progress')).not.toHaveAccessibleDescription()
  })

  it('asks before it saves this device’s progress with an account that has none', async () => {
    sync.createWithGoogle.mockImplementation(connecting({ codeName: null, googleHint: HINT }))
    await signIn(null)
    expect(window.location.href).toMatch(/\/sync$/)
    expect(title('Save your progress with Google?')).toHaveFocus()
    expect(screen.getByText(`You’re signed in as ${HINT}. Nothing is saved with this account yet.`)).toBeInTheDocument()
    expect(numbers('This device')).toEqual(['12', '3'])
    expect(sync.createWithGoogle).not.toHaveBeenCalled()
    await click('Save this progress')
    expect(sync.createWithGoogle).toHaveBeenCalledExactlyOnceWith()
    expect(title('Your progress is saved')).toHaveAccessibleDescription('This device is connected.')
    expect(screen.getByText(HINT)).toBeInTheDocument()
    expect(google()).toBeNull()
  })

  it.each([
    ['Combine them', false],
    ['Use only my saved progress', true],
  ])('connects a device like a code does: %s', async (choice, onlySaved) => {
    sync.connectWithGoogle.mockImplementation(connecting({ codeName: null, googleHint: HINT }))
    await signIn({ codeName: null, googleHint: HINT })
    expect(title('Combine your progress?')).toHaveFocus()
    expect(screen.getByText(`You’re signed in as ${HINT}.`)).toBeInTheDocument()
    expect([numbers('This device'), numbers('Your saved progress')]).toEqual([['12', '3'], ['340', '41']])
    await click(choice)
    expect(sync.connectWithGoogle).toHaveBeenCalledExactlyOnceWith({ onlySaved, restore: false })
    expect(sync.connectWithCode).not.toHaveBeenCalled()
    expect(title('Your progress is saved')).toHaveFocus()
  })

  it('brings deleted progress back, or leaves it behind', async () => {
    sync.connectWithGoogle.mockResolvedValue({ ok: false, reason: 'unreachable' })
    sync.createWithGoogle.mockResolvedValue({ ok: true })
    await signIn({ codeName: null, googleHint: HINT, deletedAt: DELETED })
    expect(title('Bring your progress back?')).toHaveFocus()
    await click('Combine them')
    expect(sync.connectWithGoogle).toHaveBeenCalledWith({ onlySaved: false, restore: true })
    await click('Leave it deleted and start new')
    expect(sync.createWithGoogle).toHaveBeenCalledWith({ startOver: true })
  })

  it('adds the account to a device that is connected already', async () => {
    connectDevice()
    sync.addGoogle.mockImplementation(connecting({ googleHint: HINT }))
    await signIn(null)
    expect(await screen.findByText(`${HINT} can open your progress now.`)).toBeInTheDocument()
    expect(sync.addGoogle).toHaveBeenCalledOnce()
    expect(google()).toBeNull()
  })

  it('has its button on a connected device only while no account can open the progress', () => {
    connectDevice()
    render(<SyncPage />)
    expect(google()).toHaveAccessibleDescription(/if you lose your code. We keep only a shortened address/)
    act(() => void connectDevice({ googleHint: HINT }))
    expect(google()).toBeNull()
  })

  it('shows both progresses before it combines two, and “Keep them apart” does nothing', async () => {
    connectDevice()
    sync.combineWithGoogle.mockImplementation(connecting({ googleHint: HINT }))
    const other: Partial<SavedProgress> = {
      createdAt: NOW - 500 * MINUTE, codeName: null, googleHint: HINT,
      startingPoints: [{ ...SAVED.startingPoints[0], daily: { gamesPlayed: 7, gamesWon: 7, currentStreak: 6, maxStreak: 6, guessDistribution: { 2: 7 } } }],
    }
    await signIn(other)
    expect(title('Combine both?')).toHaveFocus()
    expect([numbers('Your progress here'), numbers('Saved with Google')]).toEqual([['340', '41'], ['7', '6']])
    expect(button('Combine them')).toHaveAccessibleDescription(/you keep the better streak.*can’t be undone/)
    await click('Keep them apart')
    expect(title('Your progress is saved')).toBeInTheDocument()
    expect([sync.addGoogle, sync.combineWithGoogle].map((asked) => asked.mock.calls)).toEqual([[], []])

    cleanup()
    await signIn(other)
    await click('Combine them')
    expect(title('Your progress is saved')).toHaveAccessibleDescription('Everything is combined now.')
  })

  it('can leave the account’s deleted progress behind when it is added', async () => {
    connectDevice()
    sync.addGoogle.mockImplementation(connecting({ googleHint: HINT }))
    await signIn({ createdAt: NOW - 500 * MINUTE, codeName: null, googleHint: HINT, deletedAt: DELETED })
    expect(title('Bring this progress back?')).toHaveFocus()
    expect(screen.getByText(`You deleted what was saved with ${HINT} on December 20.`)).toBeInTheDocument()
    expect(button('Bring it back and combine')).toBeInTheDocument()
    await click('Leave it deleted and add Google')
    expect(sync.addGoogle).toHaveBeenCalledExactlyOnceWith({ startOver: true })
    expect(title('Your progress is saved')).toHaveAccessibleDescription(`${HINT} can open your progress now.`)
  })

  it('tries again when the server can’t be reached', async () => {
    sync.lookUpGoogle.mockResolvedValueOnce({ ok: false, reason: 'unreachable' })
    comeBack('done')
    expect(await screen.findByText(/Can’t reach the server/)).toBeInTheDocument()
    sync.lookUpGoogle.mockResolvedValue({ ok: true, hint: HINT, saved: null, clockIsAhead: 0 })
    await click('Try again')
    expect(title('Save your progress with Google?')).toBeInTheDocument()
  })

  it('starts over when the sign-in has run out', async () => {
    sync.createWithGoogle.mockResolvedValue({ ok: false, reason: 'sign-in-again' })
    await signIn(null)
    await click('Save this progress')
    expect(title('Save your progress')).toHaveAccessibleDescription('That sign-in has run out. Continue with Google again.')
    expect(google()).toBeInTheDocument()
  })

  it('looks again when the account has something else than the page showed', async () => {
    // Saving worked the first time, and its answer got lost
    sync.createWithGoogle.mockResolvedValue({ ok: false, reason: 'changed' })
    await signIn(null)
    sync.lookUpGoogle.mockResolvedValue({ ok: true, hint: HINT, saved: { ...SAVED, codeName: null, googleHint: HINT }, clockIsAhead: 0 })
    await click('Save this progress')
    expect(await screen.findByRole('heading', { level: 1, name: 'Combine your progress?' })).toHaveFocus()
    expect(sync.lookUpGoogle).toHaveBeenCalledTimes(2)
  })

  it('doesn’t go round in circles when that keeps happening', async () => {
    connectDevice()
    sync.addGoogle.mockResolvedValue({ ok: false, reason: 'changed' })
    sync.lookUpGoogle.mockResolvedValue({ ok: true, hint: HINT, saved: null, clockIsAhead: 0 })
    comeBack('done')
    expect(await screen.findByText('Your saved progress has changed in the meantime. Try again.')).toBeInTheDocument()
    expect(sync.lookUpGoogle).toHaveBeenCalledOnce()
    await click('Back')
    expect(title('Your progress is saved')).toBeInTheDocument()
  })

  it('makes a code for progress that only an account opens', async () => {
    connectDevice({ codeName: null, googleHint: HINT })
    sync.replaceCode.mockResolvedValue({ ok: true, code: 'ABC-7KQ4-M2XW-9TRP' })
    render(<SyncPage />)
    expect(screen.queryByText(/hidden characters/)).toBeNull()
    await click('Create a code')
    await userEvent.type(screen.getByLabelText('First part of your code'), 'abc')
    await click('Create my code')
    expect(sync.replaceCode).toHaveBeenCalledWith('ABC')
    expect(screen.getByTestId('sync-code')).toHaveTextContent('ABC-7KQ4-M2XW-9TRP')
    await click('I’ve saved my code')
    expect(title('Your progress is saved')).toHaveAccessibleDescription('Your code can open your progress now.')
  })

  it('names what opens the progress again', async () => {
    connectDevice({ googleHint: HINT, devices: SAVED.devices.slice(0, 1) })
    render(<SyncPage />)
    expect(document.body).not.toHaveTextContent(/nobody can open/)
    await click('Disconnect this device')
    expect(screen.getByText(/To connect again, you need your code or Google account\./)).toBeInTheDocument()
    expect(screen.queryByText('This is your only connected device.')).toBeNull()
    await click('Cancel')
    act(() => void connectDevice({ codeName: null, googleHint: HINT }))
    await click('Remove iPhone, Safari')
    expect(screen.getByText('You can connect it again with your Google account.')).toBeInTheDocument()
    expect(describeKeys({ codeName: 'ABC', googleHint: null })).toBe('your code')
  })
})

describe('the ways to the page', () => {
  const topBar = () => render(<TopBar onStats={vi.fn()} onFeedback={vi.fn()} />)

  it('the top bar and the menu say “Synced” once connected', async () => {
    topBar()
    await click('Menu')
    const links = screen.getAllByRole('link', { name: 'Save progress' })
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/sync', '/sync'])
    act(() => void connectDevice())
    expect(screen.getAllByRole('link', { name: 'Synced' })).toHaveLength(2)
    expect(screen.queryByRole('link', { name: 'Save progress' })).toBeNull()
  })

  it('has a line in the stats popup from 5 games on, while not connected', async () => {
    const popup = (played: number) => <StatsModal isOpen onClose={vi.fn()} stats={{ ...getStatistics(), gamesPlayed: played }} />
    const { rerender } = render(popup(4))
    expect(screen.queryByText(/Playing on another device/)).toBeNull()
    rerender(popup(5))
    expect(screen.getByRole('link', { name: 'Save your progress' })).toHaveAttribute('href', '/sync')
    act(() => void connectDevice())
    expect(screen.queryByText(/Playing on another device/)).toBeNull()
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
  })

  it('has none of it while sync is off', async () => {
    vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', '')
    topBar()
    await click('Menu')
    render(<StatsModal isOpen onClose={vi.fn()} stats={{ ...getStatistics(), gamesPlayed: 40 }} />)
    expect(document.querySelectorAll('a[href="/sync"]')).toHaveLength(0)
  })
})

describe('words', () => {
  it('says how long ago something was', () => {
    const ago = (minutes: number) => timeAgo(NOW - minutes * MINUTE, NOW)
    expect([-5, 0, 0.9, 1, 59, 60, 119, 24 * 60, 50 * 24 * 60].map(ago)).toEqual([
      'just now', 'just now', 'just now', '1 minute ago', '59 minutes ago', '1 hour ago', '1 hour ago', '1 day ago', '50 days ago',
    ])
    expect(describeStats({ gamesPlayed: 100, currentStreak: 40 })).toBe('100 played, streak 40')
  })
})

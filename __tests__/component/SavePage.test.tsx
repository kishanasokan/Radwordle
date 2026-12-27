// @vitest-environment jsdom
/** The Save progress page and the ways to reach it. e2e/tests/save-progress.spec.ts goes through it with a real server. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SyncPage, { metadata } from '@/app/sync/page'
import sitemap from '@/app/sitemap'
import StatsModal from '@/components/StatsModal'
import TopBar from '@/components/TopBar'
import { describeStats, timeAgo } from '@/components/sync/words'
import { getStatistics, saveArchiveStatistics, saveGameState, saveStatistics } from '@/lib/localStorage'
import type { SavedProgress } from '@/lib/sync/saved'
import { forgetConnection, getConnection, saveConnection } from '@/lib/sync/state'

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
})
const { sync } = vi.hoisted(() => ({
  sync: {
    disconnect: vi.fn(), startGoogle: vi.fn(), lookUpGoogle: vi.fn(), createWithGoogle: vi.fn(), connectWithGoogle: vi.fn(),
    addGoogle: vi.fn(), combineWithGoogle: vi.fn(), removeAccount: vi.fn(), removeDevice: vi.fn(), getCopy: vi.fn(), deleteProgress: vi.fn(),
    syncNow: vi.fn(), syncAgain: vi.fn(), hasSyncFailed: vi.fn(),
  },
}))
vi.mock('@/lib/sync/connect', () => sync)
vi.mock('@/lib/sync/manage', () => sync)
vi.mock('@/lib/sync/client', () => sync)
vi.mock('@/lib/anatomy/sync', () => ({ syncAnatomy: vi.fn() }))
vi.mock('@/lib/supabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase')>()),
  getGlobalStats: async () => null,
}))
const { notFound } = vi.hoisted(() => ({ notFound: vi.fn(() => { throw new Error('Not found') }) }))
vi.mock('next/navigation', () => ({ notFound }))

const NOW = Date.now()
const MINUTE = 60_000
const HINT = 'k•••@gmail.com'
const ACCOUNT = { id: 'account', hint: HINT }
const SAVED: SavedProgress = {
  rev: 3, more: false, createdAt: NOW - 100 * MINUTE, deletedAt: null, accounts: [ACCOUNT],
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
/** The daily's numbers in this box. */
const numbers = (heading: string) =>
  within(screen.getByRole('heading', { name: heading }).nextElementSibling as HTMLElement).getAllByText(/^\d+$/).map((number) => number.textContent)
/** Everything under them. */
const others = (heading: string) => screen.getByRole('heading', { name: heading }).nextElementSibling!.nextElementSibling?.textContent ?? ''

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

  it('shows this device’s archive games and Featured Cases too, when there are any', () => {
    render(<SyncPage />)
    expect(others('This device')).not.toMatch(/Archive|Featured/)
    cleanup()
    saveArchiveStatistics({ gamesPlayed: 3, gamesWon: 2, guessDistribution: { 1: 2 } })
    localStorage.setItem('radiordle_featured_statistics', JSON.stringify({ played: 5, won: 4, distribution: [4, 0, 0, 0, 0, 0], weeklyStreak: 0, bestWeeklyStreak: 1, lastLiveSolvedRelease: null }))
    render(<SyncPage />)
    expect(numbers('This device')).toEqual(['12', '75', '3'])
    expect(others('This device')).toBe('3Archive games5Featured Cases')
  })
})

describe('on a connected device', () => {
  const openPage = (saved?: Partial<SavedProgress>) => {
    connectDevice(saved)
    render(<SyncPage />)
  }

  it('shows the combined numbers, the account and the devices', () => {
    openPage()
    expect(screen.getByText('Synced 2 minutes ago')).toBeInTheDocument()
    expect(numbers('All your devices together')).toEqual(['340', '88', '41', '60'])
    expect(others('All your devices together')).toBe('1Archive game')
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([HINT, 'Mac, ChromeThis device', 'iPhone, SafariLast seen 3 hours agoRemove'])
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

  it('removes another device', async () => {
    sync.removeDevice.mockResolvedValue({ ok: true })
    openPage()
    await click('Remove iPhone, Safari')
    expect(title('Remove iPhone, Safari?')).toHaveFocus()
    expect(screen.getByText('You can sync it again with your Google account.')).toBeInTheDocument()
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
    await click('Stop syncing this device')
    expect(screen.getByText('This device goes back to its own stats: 12 played, streak 3. Your saved progress stays.')).toBeInTheDocument()
    expect(screen.getByText(/To sync again, continue with your Google account\.$/)).toBeInTheDocument()
    await click('Cancel')
    expect(sync.disconnect).not.toHaveBeenCalled()
    await click('Stop syncing this device')
    await click('Stop syncing')
    expect(title('Save your progress')).toHaveFocus()
    expect(numbers('This device')).toEqual(['12', '75', '3'])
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
    expect(screen.getByText(/For 30 days, you can bring everything back here with your Google account/)).toBeInTheDocument()
    await click('Download a copy')
    expect(files).toEqual(['radiordle-progress.json'])
    expect(button('Copy downloaded')).toHaveFocus()
    expect(sync.deleteProgress).not.toHaveBeenCalled()
    await click('Delete saved progress')
    expect(title('Save your progress')).toHaveAccessibleDescription(/^Your saved progress is deleted. Until \w+ \d+, your Google account can bring it back.$/)
  })

  it('goes back to the start when the server says this device isn’t connected', async () => {
    sync.removeDevice.mockImplementation(async () => {
      forgetConnection({ isNews: false })
      return { ok: false, reason: 'disconnected' }
    })
    openPage()
    await click('Remove iPhone, Safari')
    await click('Remove')
    expect(title('Save your progress')).toHaveAccessibleDescription(/isn’t synced any more/)
  })

  it('leaves a step when another tab disconnects this device', async () => {
    openPage()
    await click('Use another account too')
    act(() => forgetConnection({ isNews: false }))
    expect(title('Save your progress')).toBeInTheDocument()
    expect(getConnection()).toBeNull()
  })
})

describe('continuing with Google', () => {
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

  afterEach(() => window.history.replaceState(null, '', '/'))

  it('says before it starts that nothing here is lost, and what is kept of the account', () => {
    render(<SyncPage />)
    expect(google()).toHaveAccessibleDescription(/^Everything you’ve played on this device comes along\. Nothing here is lost\..*only a shortened address, such as k•••@gmail\.com\.$/)
  })

  it('starts once, however often the button is used', async () => {
    let answer: (result: object) => void = () => {}
    sync.startGoogle.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    render(<SyncPage />)
    for (let i = 0; i < 3; i++) await userEvent.click(google()!)
    expect(google()).toHaveAttribute('aria-disabled', 'true')
    expect(sync.startGoogle).toHaveBeenCalledOnce()
    await act(async () => answer({ ok: true }))
    expect(google()).toHaveAttribute('aria-disabled', 'false')
  })

  it('goes to Google, and says under its button when that fails', async () => {
    sync.startGoogle.mockResolvedValue({ ok: false, reason: 'unreachable' })
    render(<SyncPage />)
    await userEvent.click(google()!)
    expect(sync.startGoogle).toHaveBeenCalledOnce()
    expect(google()!.parentElement).toHaveTextContent(/Can’t reach the server/)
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

  it('asks before it saves with an account that has nothing yet', async () => {
    sync.createWithGoogle.mockImplementation(connecting())
    await signIn(null)
    expect(window.location.href).toMatch(/\/sync$/)
    expect(title('Save your progress with Google?')).toHaveFocus()
    expect(screen.getByText(`You’re signed in as ${HINT}. Nothing is saved with this account yet.`)).toBeInTheDocument()
    expect(numbers('This device')).toEqual(['12', '3'])
    expect(sync.createWithGoogle).not.toHaveBeenCalled()
    await click('Save this progress')
    expect(sync.createWithGoogle).toHaveBeenCalledExactlyOnceWith()
    expect(title('Your progress is saved')).toHaveAccessibleDescription(`This device is synced with ${HINT}.`)
    expect(screen.getByText(HINT)).toBeInTheDocument()
    expect(google()).toBeNull()
  })

  it('lets a player who picked the wrong account go back or pick another, also on a device without games', async () => {
    localStorage.removeItem('radiordle_statistics')
    sync.startGoogle.mockResolvedValue({ ok: true })
    await signIn(null)
    await click('Use another Google account')
    expect(sync.startGoogle).toHaveBeenCalledOnce()
    await click('Back')
    expect(title('Save your progress')).toHaveFocus()
    expect(sync.createWithGoogle).not.toHaveBeenCalled()
  })

  it('asks nothing when only the account has games', async () => {
    localStorage.removeItem('radiordle_statistics')
    sync.connectWithGoogle.mockImplementation(connecting())
    await signIn({})
    expect(sync.connectWithGoogle).toHaveBeenCalledExactlyOnceWith({ onlySaved: false })
    expect(title('Your progress is saved')).toHaveAccessibleDescription(`This device is synced with ${HINT}.`)
  })

  it.each<[string, () => void]>([
    ['one unfinished daily', () => saveGameState({ dayNumber: 3, guesses: ['Gout'], guessResults: ['incorrect'], revealedHints: 1, isComplete: false, isWon: false, hasPartialMatch: false })],
    ['only archive games', () => saveArchiveStatistics({ gamesPlayed: 1, gamesWon: 0, guessDistribution: {} })],
    ['only a Featured Case', () => localStorage.setItem('radiordle_play_log', JSON.stringify([{ mode: 'featured', day: 1, won: true, guessCount: 2, finishedAt: NOW, seconds: 50 }]))],
  ])('asks when both have games, also with %s', async (_, play) => {
    localStorage.removeItem('radiordle_statistics')
    play()
    await signIn({})
    expect(title('Combine your progress?')).toHaveFocus()
    expect(sync.connectWithGoogle).not.toHaveBeenCalled()
    await click('Back')
    expect(sync.connectWithGoogle).not.toHaveBeenCalled()
  })

  it.each([
    ['Combine them', false],
    ['Use only my saved progress', true],
  ])('shows both sides before the player chooses: %s', async (choice, onlySaved) => {
    saveArchiveStatistics({ gamesPlayed: 50, gamesWon: 40, guessDistribution: { 1: 40 } })
    sync.connectWithGoogle.mockImplementation(connecting())
    await signIn({})
    expect(screen.getByText(`You’re signed in as ${HINT}.`)).toBeInTheDocument()
    expect([numbers('This device'), numbers('Your saved progress')]).toEqual([['12', '3'], ['340', '41']])
    expect([others('This device'), others('Your saved progress')]).toEqual(['50Archive games', '1Archive game'])
    expect(sync.connectWithGoogle).not.toHaveBeenCalled()
    await click(choice)
    expect(sync.connectWithGoogle).toHaveBeenCalledExactlyOnceWith({ onlySaved, restore: false })
    expect(title('Your progress is saved')).toHaveFocus()
  })

  it('brings deleted progress back, or leaves it behind', async () => {
    sync.connectWithGoogle.mockResolvedValue({ ok: false, reason: 'unreachable' })
    sync.createWithGoogle.mockResolvedValue({ ok: true })
    await signIn({ deletedAt: DELETED })
    expect(title('Bring your progress back?')).toHaveFocus()
    expect(screen.getByText('You deleted this progress on December 20. Syncing brings it back.')).toBeInTheDocument()
    await click('Combine them')
    expect(sync.connectWithGoogle).toHaveBeenCalledWith({ onlySaved: false, restore: true })
    expect(screen.getByRole('status')).toHaveTextContent('Can’t reach the server')
    await click('Leave it deleted and start new')
    expect(sync.createWithGoogle).toHaveBeenCalledWith({ startOver: true })
  })

  it('adds a second account, after saying why', async () => {
    connectDevice()
    render(<SyncPage />)
    expect(google()).toBeNull()
    await click('Use another account too')
    expect(title('Use another account too')).toHaveFocus()
    expect(screen.getByText(/That helps if you ever lose one, such as a school or work account/)).toBeInTheDocument()
    sync.startGoogle.mockResolvedValue({ ok: false, reason: 'unreachable' })
    await userEvent.click(google()!)
    expect(screen.getByRole('status')).toHaveTextContent('Can’t reach the server')
    cleanup()

    sync.addGoogle.mockImplementation(connecting({ accounts: [{ id: 'school', hint: 's•••@school.example' }, ACCOUNT] }))
    await signIn(null)
    expect(await screen.findByText(`${HINT} can open your progress now.`)).toBeInTheDocument()
    expect(sync.addGoogle).toHaveBeenCalledExactlyOnceWith()
    expect(screen.getAllByRole('listitem').slice(0, 2).map((item) => item.textContent)).toEqual(['s•••@school.exampleRemove', `${HINT}Remove`])
    await click('Stop syncing this device')
    expect(screen.getByText(/To sync again, continue with one of your Google accounts\.$/)).toBeInTheDocument()
  })

  it('takes an account off again, but never the only one', async () => {
    connectDevice()
    render(<SyncPage />)
    expect(screen.queryByRole('button', { name: `Remove ${HINT}` })).toBeNull()
    act(() => void connectDevice({ accounts: [{ id: 'school', hint: 's•••@school.example' }, ACCOUNT] }))
    await click('Remove s•••@school.example')
    expect(title('Remove s•••@school.example?')).toHaveFocus()
    // Another device can have removed the other one in the meantime
    sync.removeAccount.mockResolvedValueOnce({ ok: false, reason: 'changed' }).mockResolvedValueOnce({ ok: true })
    await click('Remove')
    expect(screen.getByRole('status')).toHaveTextContent('Your saved progress has changed in the meantime')
    await click('Remove')
    expect(sync.removeAccount).toHaveBeenCalledWith('school')
    expect(title('Your progress is saved')).toHaveAccessibleDescription('s•••@school.example was removed.')
  })

  it('changes nothing when the player picks the account this device is synced with', async () => {
    connectDevice()
    sync.addGoogle.mockResolvedValue({ ok: true })
    await signIn({})
    expect(title('Your progress is saved')).toBeInTheDocument()
    expect(sync.combineWithGoogle).not.toHaveBeenCalled()
  })

  it('shows both progresses before it combines two, and “Keep them apart” does nothing', async () => {
    connectDevice()
    sync.combineWithGoogle.mockImplementation(connecting({ accounts: [{ id: 'school', hint: 's•••@school.example' }, ACCOUNT] }))
    const other: Partial<SavedProgress> = {
      createdAt: NOW - 500 * MINUTE,
      startingPoints: [{ ...SAVED.startingPoints[0], daily: { gamesPlayed: 7, gamesWon: 7, currentStreak: 6, maxStreak: 6, guessDistribution: { 2: 7 } } }],
    }
    await signIn(other)
    expect(title('Combine both?')).toHaveFocus()
    expect([numbers('Saved here now'), numbers('With the other account')]).toEqual([['340', '41'], ['7', '6']])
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
    sync.addGoogle.mockImplementation(connecting({ accounts: [{ id: 'school', hint: 's•••@school.example' }, ACCOUNT] }))
    await signIn({ createdAt: NOW - 500 * MINUTE, deletedAt: DELETED })
    expect(title('Bring this progress back?')).toHaveFocus()
    expect(screen.getByText(`You deleted what was saved with ${HINT} on December 20.`)).toBeInTheDocument()
    expect(button('Bring it back and combine')).toBeInTheDocument()
    await click('Leave it deleted and add the account')
    expect(sync.addGoogle).toHaveBeenCalledExactlyOnceWith({ startOver: true })
    expect(title('Your progress is saved')).toHaveAccessibleDescription(`${HINT} can open your progress now.`)
  })

  it('tries again when the server can’t be reached', async () => {
    sync.lookUpGoogle.mockResolvedValueOnce({ ok: false, reason: 'unreachable' })
    sync.createWithGoogle.mockImplementation(connecting())
    comeBack('done')
    expect(await screen.findByText(/Can’t reach the server/)).toBeInTheDocument()
    sync.lookUpGoogle.mockResolvedValue({ ok: true, hint: HINT, saved: null, clockIsAhead: 0 })
    await click('Try again')
    await click('Save this progress')
    expect(title('Your progress is saved')).toHaveFocus()
  })

  it('starts over when the sign-in has run out', async () => {
    sync.createWithGoogle.mockResolvedValue({ ok: false, reason: 'sign-in-again' })
    await signIn(null)
    await click('Save this progress')
    expect(title('Save your progress')).toHaveAccessibleDescription('That sign-in has run out. Continue with Google again.')
    expect(google()).toBeInTheDocument()
  })

  it('says it when this browser can’t save anything', async () => {
    sync.createWithGoogle.mockResolvedValue({ ok: false, reason: 'storage' })
    await signIn(null)
    await click('Save this progress')
    expect(screen.getByText(/doesn’t let sites save anything, so it can’t sync. Nothing has changed/)).toBeInTheDocument()
  })

  it.each(['unreachable', 'changed'])('finishes when saving worked, its answer got lost, and the player tries again: %s', async (reason) => {
    sync.createWithGoogle.mockResolvedValue({ ok: false, reason })
    sync.connectWithGoogle.mockImplementation(connecting())
    await signIn(null)
    // What the account has now is this device's own progress, so there is nothing to ask
    sync.lookUpGoogle.mockResolvedValue({ ok: true, hint: HINT, saved: SAVED, clockIsAhead: 0 })
    await click('Save this progress')
    if (reason === 'unreachable') {
      expect(screen.getByRole('status')).toHaveTextContent('Can’t reach the server')
      // Now the server says that something is saved with the account
      sync.createWithGoogle.mockResolvedValue({ ok: false, reason: 'changed' })
      await click('Save this progress')
    }
    await waitFor(() => expect(title('Your progress is saved')).toHaveFocus())
    expect(sync.connectWithGoogle).toHaveBeenCalledExactlyOnceWith({ onlySaved: false })
    expect(title('Your progress is saved')).toHaveFocus()
  })

  it('is done when this device was synced after all', async () => {
    sync.createWithGoogle.mockImplementation(async () => {
      connectDevice()
      return { ok: false, reason: 'already-connected' }
    })
    await signIn(null)
    await click('Save this progress')
    expect(title('Your progress is saved')).toHaveAccessibleDescription('This device is already synced.')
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

})

describe('the ways to the page', () => {
  const topBar = () => render(<TopBar onStats={vi.fn()} onFeedback={vi.fn()} />)

  it('the top bar and the menu have Save progress until this device is synced, and then Sync status', async () => {
    topBar()
    await click('Menu')
    const links = screen.getAllByRole('link', { name: 'Save progress' })
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/sync', '/sync'])
    // Gold in the desktop's bar and in the phone's menu, like Archive
    expect(links.filter((link) => link.className.includes('text-amber'))).toHaveLength(2)
    act(() => void connectDevice())
    expect(screen.queryByRole('link', { name: 'Save progress' })).toBeNull()
    const small = screen.getAllByRole('link', { name: 'Sync status' })
    expect(small.map((link) => link.getAttribute('href'))).toEqual(['/sync', '/sync'])
    expect(small.filter((link) => link.className.includes('text-amber'))).toHaveLength(0)
    // Words in the phone's menu, only the icon in the desktop's bar
    expect(small.map((link) => link.textContent)).toEqual(['Sync status', ''])
    act(() => forgetConnection({ isNews: false }))
    expect(screen.getAllByRole('link', { name: 'Save progress' })).toHaveLength(2)
    expect(screen.queryByRole('link', { name: 'Sync status' })).toBeNull()
  })

  it('has a line in the stats popup: from 5 games on, and always once this device is synced', () => {
    const popup = (played: number) => <StatsModal isOpen onClose={vi.fn()} stats={{ ...getStatistics(), gamesPlayed: played }} />
    const { rerender } = render(popup(4))
    expect(screen.queryByText(/Playing on another device/)).toBeNull()
    rerender(popup(5))
    expect(screen.getByRole('link', { name: 'Save your progress' })).toHaveAttribute('href', '/sync')
    act(() => void connectDevice())
    expect(screen.queryByText(/Playing on another device/)).toBeNull()
    rerender(popup(0))
    expect(screen.getByRole('link', { name: 'Manage sync' })).toHaveAttribute('href', '/sync')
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

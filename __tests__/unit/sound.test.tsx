// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server'

/** Records what is played. Starts suspended and, like a browser, runs only once resumed. */
class FakeAudioContext {
  static made: FakeAudioContext[] = []
  static blocked = false
  state = 'suspended'
  currentTime = 0
  destination = {}
  played: number[] = []
  gains: { gain: { value: number } }[] = []
  constructor() {
    FakeAudioContext.made.push(this)
  }
  resume = vi.fn(async () => {
    if (FakeAudioContext.blocked) throw new DOMException('blocked', 'NotAllowedError')
    this.state = 'running'
  })
  suspend = vi.fn(async () => {
    this.state = 'suspended'
  })
  createGain() {
    const node = {
      gain: { value: 1, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn((next) => next),
    }
    this.gains.push(node)
    return node
  }
  createOscillator() {
    const { played } = this
    return {
      type: '',
      frequency: { setValueAtTime: (hz: number) => played.push(hz), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn((next) => next),
      start: vi.fn(),
      stop: vi.fn(),
    }
  }
}

type Sound = typeof import('@/lib/sound')
let sound: Sound
let SoundButton: typeof import('@/components/ui/SoundButton').default

/** Opens the page again: the code starts fresh, and only what was saved is still there. */
async function openPage() {
  cleanup()
  vi.resetModules()
  FakeAudioContext.made = []
  sound = await import('@/lib/sound')
  SoundButton = (await import('@/components/ui/SoundButton')).default
  render(<SoundButton />)
}

const button = () => screen.getByRole('button')
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve)) })
const playedNotes = () => FakeAudioContext.made.flatMap((context) => context.played)

async function play(name: Parameters<Sound['playSound']>[0]) {
  const before = playedNotes().length
  sound.playSound(name)
  await settle()
  return playedNotes().slice(before)
}

beforeEach(async () => {
  localStorage.clear()
  FakeAudioContext.blocked = false
  vi.stubGlobal('AudioContext', FakeAudioContext)
  await openPage()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('before the first tap', () => {
  it('stays silent and does not touch the audio', async () => {
    expect(await play('correct')).toEqual([])
    expect(FakeAudioContext.made).toHaveLength(0)
  })

  it('does not play later what was asked for too early', async () => {
    sound.playSound('correct')
    await userEvent.click(document.body)
    await settle()
    expect(playedNotes()).toEqual([])
  })

  it.each([
    ['tap', () => userEvent.click(document.body)],
    ['key press', () => userEvent.keyboard('a')],
  ])('plays after a %s', async (_, touch) => {
    await touch()
    expect(await play('correct')).toEqual([523, 659, 784, 1047])
  })

  it('can play in the first tap itself', async () => {
    render(<button onClick={() => sound.playSound('tap')}>Submit</button>)
    await userEvent.click(screen.getByText('Submit'))
    await settle()
    expect(playedNotes()).toEqual([620])
  })
})

describe('the setting', () => {
  it('is on by default, and nothing is saved until the player chooses', async () => {
    expect(button()).toHaveAccessibleName('Turn sound off')
    await userEvent.click(document.body)
    await play('tap')
    expect(localStorage).toHaveLength(0)
  })

  it('mutes with one tap, at once, and is remembered', async () => {
    await userEvent.click(document.body)
    await userEvent.click(button())
    expect(button()).toHaveAccessibleName('Turn sound on')
    expect(FakeAudioContext.made[0].gains[0].gain.value).toBe(0) // cuts off what is playing
    expect(await play('correct')).toEqual([])
    expect({ ...localStorage }).toEqual({ radiordle_sound: 'off' })

    await openPage()
    expect(button()).toHaveAccessibleName('Turn sound on')
    await userEvent.click(document.body)
    expect(await play('correct')).toEqual([])
    expect(FakeAudioContext.made).toHaveLength(0)
  })

  it('turns back on with a sound, and is remembered', async () => {
    localStorage.setItem('radiordle_sound', 'off')
    await openPage()
    await userEvent.click(button())
    await settle()
    expect(playedNotes()).toEqual([620])
    expect(FakeAudioContext.made[0].gains[0].gain.value).toBe(0.5)
    expect(localStorage.getItem('radiordle_sound')).toBe('on')
  })

  it('still mutes when the browser will not save it', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    await openPage()
    await userEvent.click(button())
    expect(button()).toHaveAccessibleName('Turn sound on')
    expect(await play('correct')).toEqual([])
  })

  it('follows a choice made in another tab', async () => {
    await userEvent.click(document.body)
    localStorage.setItem('radiordle_sound', 'off')
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'radiordle_sound' })) })
    expect(button()).toHaveAccessibleName('Turn sound on')
    expect(await play('correct')).toEqual([])
  })

  it('renders on the server, where the choice is unknown, as on', () => {
    localStorage.setItem('radiordle_sound', 'off')
    expect(renderToString(<SoundButton />)).toContain('Turn sound off')
  })
})

describe('when audio does not work', () => {
  it('is silent if the browser has none', async () => {
    vi.stubGlobal('AudioContext', undefined)
    await userEvent.click(document.body)
    expect(await play('correct')).toEqual([])
    await userEvent.click(button())
    expect(button()).toHaveAccessibleName('Turn sound on')
  })

  it('is silent while blocked, then plays only new sounds', async () => {
    FakeAudioContext.blocked = true
    await userEvent.click(document.body)
    expect(await play('correct')).toEqual([])
    FakeAudioContext.blocked = false
    await userEvent.click(document.body)
    expect(await play('hint')).toEqual([480])
  })

  it('drops a sound that the browser held back too long', async () => {
    await userEvent.click(document.body)
    const [context] = FakeAudioContext.made
    context.state = 'interrupted' // an iPhone, after the player left the page
    let resume = () => {}
    context.resume.mockReturnValueOnce(new Promise<void>((resolve) => { resume = resolve }))
    let now = performance.now()
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    sound.playSound('correct')
    now += 1000
    resume()
    await settle()
    expect(playedNotes()).toEqual([])
  })
})

it('releases the audio when idle, and wakes it at the next tap', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  fireEvent.click(document.body)
  await vi.advanceTimersByTimeAsync(0)
  const [context] = FakeAudioContext.made
  await vi.advanceTimersByTimeAsync(9_000)
  expect(context.state).toBe('running')
  fireEvent.click(document.body)
  await vi.advanceTimersByTimeAsync(0)
  await vi.advanceTimersByTimeAsync(9_000)
  expect(context.state).toBe('running')
  await vi.advanceTimersByTimeAsync(2_000)
  expect(context.state).toBe('suspended')
  fireEvent.click(document.body)
  await vi.advanceTimersByTimeAsync(0)
  expect(context.state).toBe('running')
  expect(FakeAudioContext.made).toHaveLength(1)
})

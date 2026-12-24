// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import FeaturedPopup from '@/components/featured/FeaturedPopup'
import type { CaseIntro } from '@/types/featured'

vi.mock('next/link', () => ({
  default: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a>,
}))

const intro: CaseIntro = {
  case_number: 12,
  release_day: 356,
  strip: { url: 'https://example.com/preview-v1.webp', label: 'CT Axial', sliceCount: 120 },
}

function open(props: Partial<ComponentProps<typeof FeaturedPopup>> = {}) {
  const calls = { onClose: vi.fn(), onToggleReminders: vi.fn() }
  render(<FeaturedPopup variant="reminder" intro={intro} link={{ href: '/featured' }} weeklyStreak={0} remindersOff={false} {...calls} {...props} />)
  return { ...calls, text: () => screen.getByRole('dialog').textContent }
}

/** The strip's file arrives with this many square frames. */
function load(frames: number) {
  const strip = screen.getByTestId('preview-strip')
  const image = strip.querySelector('img')!
  Object.defineProperties(image, { naturalWidth: { value: frames * 240 }, naturalHeight: { value: 240 } })
  fireEvent.load(image)
  return { image, numbers: [...strip.querySelectorAll('.animate-strip-count > span')].map((line) => line.textContent) }
}

afterEach(cleanup)

describe('FeaturedPopup', () => {
  it('introduces the Featured Case in the words of the plan', () => {
    const { text } = open({ variant: 'feature' })
    expect(screen.getByRole('dialog', { name: 'Radiopaedia Featured Case' })).toBeInTheDocument()
    expect(text()).toBe(
      'CT AxialNew on RadiordleRadiopaedia Featured Case' +
        'Each week we feature a full, challenging, real-world case from Radiopaedia. Scroll through the imaging, read the clinical clues, and make your diagnosis in six guesses.' +
        'It runs alongside the daily puzzle with its own stats, so your daily streak isn’t affected.' +
        'Play Featured Case #12Not now'
    )
    expect(screen.getByRole('link', { name: 'Play Featured Case #12' })).toHaveAttribute('href', '/featured')
  })

  it('reminds of a new case, and mentions the streak only when there is one', () => {
    const words = 'CT AxialThis week’s Featured Case is hereCase #12 is a new, challenging case from Radiopaedia, with scrollable imaging and clinical clues.'
    const buttons = 'Play Case #12Not nowTurn off weekly reminders'
    expect(open().text()).toBe(words + buttons)
    cleanup()
    expect(open({ weeklyStreak: 1 }).text()).toBe(`${words} You’re on a 1-week streak.${buttons}`)
    cleanup()
    expect(open({ weeklyStreak: 3 }).text()).toBe(`${words} You’re on a 3-week streak.${buttons}`)
  })

  it('turns the reminders off and back on', () => {
    const { onToggleReminders, onClose } = open()
    fireEvent.click(screen.getByRole('button', { name: 'Turn off weekly reminders' }))
    expect(onToggleReminders).toHaveBeenCalledOnce()
    cleanup()
    open({ remindersOff: true, onToggleReminders })
    fireEvent.click(screen.getByRole('button', { name: 'Weekly reminders off · Undo' }))
    expect(onToggleReminders).toHaveBeenCalledTimes(2)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('takes the focus, and closes with Not now, Escape or a tap beside it', () => {
    const { onClose } = open()
    expect(screen.getByRole('heading')).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByRole('dialog').parentElement!)
    expect(onClose).toHaveBeenCalledTimes(3)
    fireEvent.click(screen.getByRole('heading'))
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('plays the strip with the number of each image, once it knows how many there are', () => {
    open()
    const strip = screen.getByTestId('preview-strip')
    expect(strip.querySelector('.animate-strip')).toBeNull()
    const { image, numbers } = load(16)
    expect(image).toHaveClass('animate-strip')
    expect(strip.style.getPropertyValue('--frames')).toBe('16')
    expect(numbers).toHaveLength(16)
    expect([numbers[0], numbers[1], numbers[15]]).toEqual(['Im 1/120', 'Im 9/120', 'Im 120/120'])
  })

  it('shows a single picture without moving it or numbering it', () => {
    open({ intro: { ...intro, strip: { ...intro.strip!, label: 'X-ray Frontal', sliceCount: 1 } } })
    const { image, numbers } = load(1)
    expect(image).not.toHaveClass('animate-strip')
    expect(numbers).toEqual([])
  })

  it('does without the strip when there is none or it doesn’t load', () => {
    open({ intro: { ...intro, strip: null } })
    expect(screen.queryByTestId('preview-strip')).toBeNull()
    cleanup()
    open()
    fireEvent.error(screen.getByTestId('preview-strip').querySelector('img')!)
    expect(screen.queryByTestId('preview-strip')).toBeNull()
    expect(screen.getByRole('link', { name: 'Play Case #12' })).toBeInTheDocument()
  })
})

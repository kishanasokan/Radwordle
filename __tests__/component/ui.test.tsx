// @vitest-environment jsdom
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Bubble, { type BubbleState } from '@/components/ui/Bubble'
import Button from '@/components/ui/Button'
import IconButton from '@/components/ui/IconButton'
import ModalShell from '@/components/ui/ModalShell'

describe('Button', () => {
  it('is a plain button that never submits a form by accident', async () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Share</Button>)
    const button = screen.getByRole('button', { name: 'Share' })
    expect(button).toHaveAttribute('type', 'button')
    await userEvent.click(button)
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('is a link when it has an address', () => {
    render(<Button href="/archive">Archives</Button>)
    expect(screen.getByRole('link', { name: 'Archives' })).toHaveAttribute('href', '/archive')
  })

  it('does nothing while disabled', async () => {
    const onClick = vi.fn()
    render(<Button disabled onClick={onClick}>Submit</Button>)
    await userEvent.click(screen.getByRole('button'), { pointerEventsCheck: 0 })
    expect(onClick).not.toHaveBeenCalled()
  })
})

describe('IconButton', () => {
  it('has a name, as a button and as a link', () => {
    render(
      <>
        <IconButton label="Feedback">icon</IconButton>
        <IconButton label="About" href="/about">icon</IconButton>
      </>
    )
    expect(screen.getByRole('button', { name: 'Feedback' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about')
  })
})

describe('Bubble', () => {
  const show = (state: BubbleState, animate = false) => {
    render(
      <ol>
        <Bubble state={state} marker={2} label="Hint 2" guess="Renal abscess" animate={animate}>
          Fever for four days
        </Bubble>
      </ol>
    )
    return screen.getByRole('listitem')
  }

  it('keeps the hint and the guess out of the page until it is reached', () => {
    const bubble = show('empty')
    expect(bubble).toHaveTextContent('Hint 2, not reached yet')
    expect(bubble).not.toHaveTextContent('Fever')
    expect(bubble).not.toHaveTextContent('Renal abscess')
  })

  it.each(['open', 'current'] as const)('shows only the hint while %s', (state) => {
    const bubble = show(state)
    expect(bubble).toHaveTextContent('Fever for four days')
    expect(bubble).not.toHaveTextContent('You guessed')
  })

  it.each([
    ['correct', 'Correct', 'animate-pop'],
    ['partial', 'Close', 'animate-nudge'],
    ['incorrect', 'Incorrect', 'animate-nudge'],
  ] as const)('says a %s result in words and an icon, not only in colour', (state, text, animation) => {
    const bubble = show(state, true)
    expect(bubble).toHaveTextContent('You guessed Renal abscess')
    expect(bubble).toHaveTextContent(new RegExp(`${text}$`))
    expect(bubble.querySelector('svg')).toBeInTheDocument()
    expect(bubble).toHaveClass(animation)
  })

  it('does not move unless asked to, so a restored game stays still', () => {
    expect(show('incorrect').className).not.toContain('animate-')
  })
})

describe('ModalShell', () => {
  it('closes from the button and the backdrop, but not from inside', async () => {
    const onClose = vi.fn()
    render(<ModalShell showClose testId="backdrop" ariaLabel="Results" onClose={onClose}>text</ModalShell>)
    await userEvent.click(screen.getByText('text'))
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByTestId('backdrop'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

it('uses no backdrop-filter blur anywhere, because it slows scrolling', () => {
  const files = ['app', 'components'].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(tsx?|css)$/.test(file))
      .map((file) => `${dir}/${file}`)
  )
  expect(files.length).toBeGreaterThan(20)
  expect(files.filter((file) => /backdrop-?(filter|blur)/i.test(readFileSync(file, 'utf8')))).toEqual([])
})

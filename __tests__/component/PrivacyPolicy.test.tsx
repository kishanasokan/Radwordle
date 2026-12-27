// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PrivacyPage, { metadata } from '@/app/privacy/page'
import sitemap from '@/app/sitemap'
import LegalModals from '@/components/LegalModals'

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}))

afterEach(cleanup)

/** The policy's own text, from its date line to the end. */
const policyText = () => screen.getByText(/^Last updated:/).parentElement!.textContent

describe('Privacy policy', () => {
  it('reads the same on /privacy and in the popup', async () => {
    render(<PrivacyPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeInTheDocument()
    const onPage = policyText()
    cleanup()

    render(<LegalModals />)
    await userEvent.click(screen.getByRole('button', { name: /Privacy Policy/ }))
    expect(policyText()).toBe(onPage)
  })

  it('says that finished games are sent with a player ID', () => {
    render(<PrivacyPage />)
    expect(screen.getByText(/When you finish a game, the result is sent to our database with a random player ID/)).toBeInTheDocument()
    expect(screen.getByText(/When you finish a daily, archive or Featured Case game/)).toBeInTheDocument()
    expect(screen.queryByText(/never leaves your device/)).not.toBeInTheDocument()
  })

  it('mentions the list of finished games, which every browser keeps', () => {
    render(<PrivacyPage />)
    expect(screen.getByText(/This list stays in your browser/)).toBeInTheDocument()
  })

  it('says what is kept of a Google account', () => {
    render(<PrivacyPage />)
    expect(screen.getByText(/We don’t keep the email address of your Google account, only a shortened form of it/)).toBeInTheDocument()
    expect(screen.getByText(/for each Google account you use, a scrambled version of its ID/)).toBeInTheDocument()
    expect(screen.getByText(/another cookie remembers that sign-in for up to 15 minutes/)).toBeInTheDocument()
  })

  it('says what Learn Anatomy saves and sends', () => {
    render(<PrivacyPage />)
    expect(screen.getByText(/how often each highlighted structure was answered right and wrong/)).toBeInTheDocument()
    expect(screen.getByText(/a scrambled form of the random code in your browser/)).toBeInTheDocument()
    expect(screen.getByText(/for Learn Anatomy, how often you were asked each structure/)).toBeInTheDocument()
  })

  it('opens the feedback form for contact', async () => {
    render(<PrivacyPage />)
    await userEvent.click(screen.getByRole('button', { name: 'Send Feedback' }))
    const dialog = screen.getByRole('dialog', { name: 'Send feedback' })
    expect(within(dialog).getByPlaceholderText('Describe your feedback...')).toBeInTheDocument()
  })

  it('has its own address for search engines', () => {
    expect(metadata.alternates?.canonical).toBe('/privacy')
    expect(sitemap().map((page) => page.url)).toContain('https://radiordle.org/privacy')
  })
})

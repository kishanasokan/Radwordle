// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { SAMPLE_CARDS } from '@/app/dev/labs/sampleCards'
import LabPanel from '@/components/featured/LabPanel'

/** The row of a test, by its name. */
const row = (test: string) => screen.getByText(test).closest('li')!

describe('LabPanel', () => {
  it('shows the prototype card: a heading per panel, and normal, low, high and "< 5" results', () => {
    render(<LabPanel panels={SAMPLE_CARDS[0].panels} />)
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'Complete blood count', 'Inflammatory markers and chemistry', 'Microbiology',
    ])
    expect(row('White cells')).toHaveTextContent('9.6×10⁹/LNormalNormal range 4–11')
    expect(row('Hemoglobin')).toHaveTextContent('11.2g/dL↓LowNormal range 13.5–17.5')
    expect(row('Platelets')).toHaveTextContent('412×10⁹/L↑HighNormal range 150–400')
    expect(row('CRP')).toHaveTextContent('64mg/L↑HighNormal range < 5')
  })

  it('shows a result in words as a plain row, with what is normal when the case says so', () => {
    render(<LabPanel panels={[...SAMPLE_CARDS[0].panels, ...SAMPLE_CARDS[2].panels]} />)
    expect(row('Sputum culture').textContent).toBe('Sputum culturePending')
    expect(row('Blood culture').textContent).toBe('Blood cultureKlebsiella pneumoniaeRef: No growth')
    expect(within(row('Blood culture')).queryByTestId('lab-track')).toBeNull()
    expect(within(row('Hormone')).getByTestId('lab-track')).toBeInTheDocument()
  })
})

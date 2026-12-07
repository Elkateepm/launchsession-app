import { LS, formatGrantAmount } from './fundraisingShared'

function luminance(hex) {
  const channels = [0, 2, 4].map(i => parseInt(hex.slice(1 + i, 3 + i), 16) / 255)
  const linear = channels.map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('primary action tokens', () => {
  test('LS.primary is defined so primary buttons render with a fill', () => {
    expect(LS.primary).toMatch(/^#[0-9A-Fa-f]{6}$/)
  })

  test('white text on LS.primary meets WCAG AA contrast (4.5:1)', () => {
    expect(contrastRatio(LS.primary, LS.onPrimary)).toBeGreaterThanOrEqual(4.5)
  })

  test('every stop of LS.gradient meets WCAG AA contrast with white text', () => {
    const stops = LS.gradient.match(/#[0-9A-Fa-f]{6}/g)
    expect(stops.length).toBeGreaterThan(0)
    stops.forEach(stop => expect(contrastRatio(stop, '#FFFFFF')).toBeGreaterThanOrEqual(4.5))
  })
})

describe('formatGrantAmount', () => {
  test('shows a single amount when min equals max', () => {
    expect(formatGrantAmount(1000, 1000)).toBe('£1,000')
  })

  test('shows a range when min and max differ', () => {
    expect(formatGrantAmount(500, 20000)).toBe('£500 – £20,000')
  })

  test('shows "Up to" when only max is set', () => {
    expect(formatGrantAmount(null, 5000)).toBe('Up to £5,000')
  })

  test('shows "From" when only min is set', () => {
    expect(formatGrantAmount(300, null)).toBe('From £300')
  })

  test('falls back to "Amount varies" when both are null', () => {
    expect(formatGrantAmount(null, null)).toBe('Amount varies')
  })

  test('treats numeric strings from the database as numbers', () => {
    expect(formatGrantAmount('1000', '1000')).toBe('£1,000')
    expect(formatGrantAmount('250', '1500')).toBe('£250 – £1,500')
  })
})

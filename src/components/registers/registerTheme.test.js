import { registerTheme, registerIsBranded } from './registerTheme'
import { contrastRatio } from '../../lib/brandColors'

const firstHex = s => s.match(/#[0-9a-f]{6}/i)[0]

test('branding follows org.branding_enabled, as the rest of the app does', () => {
  expect(registerIsBranded({ branding_enabled: true })).toBe(true)
  expect(registerIsBranded({ branding_enabled: false })).toBe(false)
  expect(registerIsBranded({})).toBe(false)
  expect(registerIsBranded(null)).toBe(false)
})

test.each(['#FFD400', '#A7F3D0', '#F9A8D4', '#ffffff', '#1B9AAA', '#7C3AED'])(
  'a branded register keeps white text readable on %s', primary => {
    const { vars, solid, branded } = registerTheme({ branding_enabled: true, primary_color: primary })
    expect(branded).toBe(true)
    // The lightest point of the panel is where its gradient starts.
    const top = firstHex(vars['--rg-bg'])
    expect(contrastRatio(top, '#ffffff')).toBeGreaterThanOrEqual(7)
    expect(contrastRatio(solid, '#ffffff')).toBeGreaterThanOrEqual(7)
    expect(contrastRatio(vars['--rg-menu'], '#ffffff')).toBeGreaterThanOrEqual(7)
    // Status colours on the panel: large bold numbers and chips.
    for (const tone of ['--rg-ok', '--rg-info', '--rg-violet', '--rg-danger', '--rg-warn', '--rg-orange']) {
      expect(contrastRatio(vars[tone], top)).toBeGreaterThanOrEqual(3)
    }
    // The main button is white with brand-ink text on it.
    expect(vars['--rg-cta-bg']).toBe('#fff')
    expect(contrastRatio(vars['--rg-cta-text'], '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })

test('a branded register is built from the org colour, not the old navy', () => {
  const { vars } = registerTheme({ branding_enabled: true, primary_color: '#7C3AED' })
  expect(vars['--rg-bg']).not.toMatch(/0B1023/i)
  expect(firstHex(vars['--rg-bg']).toLowerCase()).not.toBe('#0b1023')
})

test('an unbranded register uses only the app tokens, so it follows dark mode', () => {
  for (const dark of [false, true]) {
    const { vars, solid, branded } = registerTheme({ branding_enabled: false, primary_color: '#7C3AED' }, { dark })
    expect(branded).toBe(false)
    expect(solid).toBe('var(--surface)')
    expect(vars['--rg-bg']).toBe('var(--surface)')
    expect(vars['--rg-text']).toBe('var(--text)')
    expect(JSON.stringify(vars).toLowerCase()).not.toContain('7c3aed')
  }
  // The one colour without a token flips with the theme.
  expect(registerTheme({}, { dark: false }).vars['--rg-orange']).toBe('#C2410C')
  expect(registerTheme({}, { dark: true }).vars['--rg-orange']).toBe('#FDBA74')
})

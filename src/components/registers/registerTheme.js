import { darken } from '../../lib/brandColors'
import { orgBrand } from '../shared/OrgPageHero'
import { withAlpha } from '../../lib/withAlpha'

// The live register's colours, as CSS custom properties (--rg-*) set on the
// register's outermost element and read by everything inside it.
//
// With the branding package (org.branding_enabled, which follows the plan) the
// register is the organisation's colour, built like the OrgPageHero banners:
// from orgBrand().base, which is deepened until white text has 7:1 on it, so a
// pale yellow or mint brand still reads. Without it the register is a plain
// white panel on the app's own tokens, and those tokens follow dark mode.
//
// Variables rather than a prop on every child: the register is a dozen
// components deep, and each var() in them carries its old dark value as the
// fallback, so a component used outside the register looks as it always did.
export function registerIsBranded(org) {
  return org?.branding_enabled === true
}

export function registerTheme(org, { dark = false } = {}) {
  if (registerIsBranded(org)) {
    const brand = orgBrand(org)
    const base = brand.base
    const deep = darken(base, 0.5)
    return {
      branded: true,
      solid: deep,
      vars: {
        '--rg-solid': deep,
        '--rg-bg': `linear-gradient(160deg, ${base} 0%, ${darken(base, 0.25)} 55%, ${darken(base, 0.42)} 100%)`,
        '--rg-glow-a': withAlpha(brand.secondary, '26'),
        '--rg-glow-b': withAlpha(brand.accent, '1f'),
        '--rg-shadow': '0 1px 0 rgba(255,255,255,0.06) inset, 0 24px 60px -20px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.07)',
        '--rg-text': '#fff',
        '--rg-text2': 'rgba(255,255,255,0.78)',
        '--rg-text3': 'rgba(255,255,255,0.66)',
        '--rg-text4': 'rgba(255,255,255,0.5)',
        '--rg-fill': 'rgba(255,255,255,0.06)',
        '--rg-fill2': 'rgba(255,255,255,0.12)',
        '--rg-fill-on': 'rgba(255,255,255,0.16)',
        '--rg-line': 'rgba(255,255,255,0.1)',
        '--rg-line2': 'rgba(255,255,255,0.22)',
        '--rg-menu': darken(base, 0.35),
        '--rg-menu-on': 'rgba(255,255,255,0.14)',
        // The main action is white with brand-ink text, as on the banners: a
        // brand-coloured button would vanish into a brand-coloured panel.
        '--rg-cta-bg': '#fff',
        '--rg-cta-text': brand.ink,
        // Sign in / Sign out buttons: solid, with white text at 4.5:1 or more.
        '--rg-in-bg': '#15803D', '--rg-out-bg': '#4F46E5',
        // Light tints, as dark mode uses, because the panel is always dark.
        '--rg-ok': '#86EFAC', '--rg-ok-bg': 'rgba(74,222,128,0.16)', '--rg-ok-line': 'rgba(74,222,128,0.4)',
        '--rg-info': '#93C5FD', '--rg-info-bg': 'rgba(96,165,250,0.16)',
        '--rg-violet': '#D8B4FE', '--rg-danger': '#FCA5A5', '--rg-danger-bg': 'rgba(248,113,113,0.18)',
        '--rg-warn': '#FCD34D', '--rg-warn-bg': 'rgba(251,191,36,0.14)', '--rg-warn-line': 'rgba(251,191,36,0.34)',
        '--rg-orange': '#FDBA74', '--rg-orange-bg': 'rgba(249,115,22,0.16)', '--rg-orange-line': 'rgba(249,115,22,0.4)',
        '--rg-muted-bg': 'rgba(148,163,184,0.18)', '--rg-muted-line': 'rgba(148,163,184,0.38)',
      },
    }
  }
  return {
    branded: false,
    solid: 'var(--surface)',
    vars: {
      '--rg-solid': 'var(--surface)',
      '--rg-bg': 'var(--surface)',
      '--rg-glow-a': 'transparent',
      '--rg-glow-b': 'transparent',
      '--rg-shadow': '0 0 0 1px var(--border), 0 24px 60px -24px rgba(15,23,42,0.28)',
      '--rg-text': 'var(--text)',
      '--rg-text2': 'var(--text2)',
      '--rg-text3': 'var(--text3)',
      '--rg-text4': 'var(--text-faint)',
      '--rg-fill': 'var(--surface2)',
      '--rg-fill2': 'var(--surface3)',
      '--rg-fill-on': 'var(--surface)',
      '--rg-line': 'var(--border)',
      '--rg-line2': 'var(--border2, var(--border))',
      '--rg-menu': 'var(--surface)',
      '--rg-menu-on': 'var(--surface-hover)',
      '--rg-cta-bg': 'var(--org-solid, #2563EB)',
      '--rg-cta-text': 'var(--org-on-solid, #fff)',
      // The status tokens already switch between dark-on-pale and
      // light-on-dark with the theme.
      '--rg-in-bg': '#15803D', '--rg-out-bg': '#4F46E5',
      '--rg-ok': 'var(--ok-text)', '--rg-ok-bg': 'var(--ok-bg)', '--rg-ok-line': 'var(--ok-border)',
      '--rg-info': 'var(--info-text)', '--rg-info-bg': 'var(--info-bg)',
      '--rg-violet': 'var(--violet-text)', '--rg-danger': 'var(--danger-text)', '--rg-danger-bg': 'var(--danger-bg)',
      '--rg-warn': 'var(--warn-text)', '--rg-warn-bg': 'var(--warn-bg)', '--rg-warn-line': 'var(--warn-border)',
      // There is no orange token: "Ending" needs its own light and dark ink.
      '--rg-orange': dark ? '#FDBA74' : '#C2410C',
      '--rg-orange-bg': dark ? 'rgba(249,115,22,0.16)' : '#FFF7ED',
      '--rg-orange-line': dark ? 'rgba(249,115,22,0.4)' : '#FDBA74',
      '--rg-muted-bg': 'var(--surface3)', '--rg-muted-line': 'var(--border)',
    },
  }
}

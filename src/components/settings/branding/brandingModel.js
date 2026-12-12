import { fontByKey } from '../../../lib/brandTheme'
import { hexToRgb, contrastRatio, brandPalette } from '../../../lib/brandColors'

export const DEFAULTS = {
  name: '', slogan: '', primary_color: '#1B9AAA', secondary_color: '#0EA5E9', accent_color: '#F59E0B',
  brand_font: 'default', ui_density: 'rounded', login_background_style: 'cover',
  welcome_message: '', email_footer_text: '', email_sender_name: '',
  logo_url: '', icon_url: '', login_background_url: '', email_logo_url: '', logo_padding: 6,
}
export const ASSETS = [
  { key: 'logo_url', label: 'Primary logo', note: 'Your workspace, sign-in screen and public forms.', suffix: 'logo', options: { trim: true, maxDim: 1024 } },
  { key: 'icon_url', label: 'App icon', note: 'Browser tabs and the saved home-screen shortcut. Falls back to your logo.', suffix: 'icon', options: { trim: true, maxDim: 512 } },
  { key: 'login_background_url', label: 'Sign-in photograph', note: 'A landscape image works best. A dark overlay keeps sign-in text readable.', suffix: 'login-bg', options: { maxDim: 2400, photo: true } },
  { key: 'email_logo_url', label: 'Email logo', note: 'A version that reads well on white. Falls back to your primary logo.', suffix: 'email-logo', options: { trim: true, maxDim: 600 } },
]
export const PRESETS = [
  { name: 'Coastal', note: 'Clear. Open. Welcoming.', colors: ['#176B75', '#73C6C5', '#EBB269'], font: 'plus-jakarta' },
  { name: 'Botanical', note: 'Grounded and reassuring.', colors: ['#315B46', '#A4B896', '#D6AD73'], font: 'lora' },
  { name: 'Studio', note: 'Bold with a softer side.', colors: ['#5947A8', '#B8A7D9', '#E3B091'], font: 'inter' },
  { name: 'Momentum', note: 'Bright and full of energy.', colors: ['#B9442E', '#ED9677', '#E3BB59'], font: 'poppins' },
]
export function draftFromOrg(org) {
  return Object.fromEntries(Object.entries(DEFAULTS).map(([key, fallback]) => [key, org?.[key] ?? fallback]))
}
export function validateBrand(draft) {
  if (!draft.name.trim()) return 'Add your organisation name before publishing.'
  for (const key of ['primary_color', 'secondary_color', 'accent_color']) {
    if (!/^#[\da-f]{6}$/i.test(draft[key])) return 'Use a six-digit hex colour, for example #176B75.'
  }
  return ''
}
export function readableInk(color) {
  return contrastRatio(color, '#FFFFFF') >= contrastRatio(color, '#10131A') ? '#FFFFFF' : '#10131A'
}
export function brandText(draft) {
  const font = fontByKey(draft.brand_font)
  return [draft.name, draft.slogan, '', ...['primary_color', 'secondary_color', 'accent_color'].map(key => {
    const rgb = hexToRgb(draft[key])
    return `${key.replace('_color', '')}: ${draft[key]}${rgb ? ` · RGB ${rgb.r}, ${rgb.g}, ${rgb.b}` : ''}`
  }), '', `Typeface: ${font.label}`, `Body: ${font.body}`, `Headings: ${font.display}`, '',
  ...ASSETS.filter(a => /^https?:\/\//.test(draft[a.key])).map(a => `${a.label}: ${draft[a.key]}`)].join('\n')
}
const escape = value => String(value || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
export function brandGuide(draft) {
  const font = fontByKey(draft.brand_font)
  const image = /^https?:\/\//.test(draft.logo_url) ? `<img alt="Organisation logo" src="${escape(draft.logo_url)}">` : ''
  const swatches = ['primary_color', 'secondary_color', 'accent_color'].map(key => {
    const color = hexToRgb(draft[key]) ? draft[key] : '#000000'
    const rgb = hexToRgb(color)
    return `<article><div class="swatch" style="background:${escape(color)}"></div><h3>${key.replace('_color', '')}</h3><p>${escape(color.toUpperCase())}<br>RGB ${rgb.r}, ${rgb.g}, ${rgb.b}</p></article>`
  }).join('')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(draft.name)} — Brand guide</title><style>body{margin:0;background:#f6f5f1;color:#18231f;font:16px/1.6 system-ui,sans-serif}main{max-width:850px;margin:auto;padding:64px 28px}header{border-bottom:1px solid #d5d8d1;padding-bottom:38px}header img{width:110px;height:90px;object-fit:contain;background:white;padding:16px;border-radius:18px}h1{font-size:48px;line-height:1.1;letter-spacing:-2px;margin:24px 0 12px}h2{margin-top:42px}h3{text-transform:capitalize}small{letter-spacing:2px;text-transform:uppercase}section{display:flex;gap:18px;flex-wrap:wrap}article{flex:1;min-width:150px;background:white;border:1px solid #d5d8d1;border-radius:12px;overflow:hidden}article h3,article p{margin:14px 20px}.swatch{height:125px}a{color:#315B46;overflow-wrap:anywhere}pre{white-space:pre-wrap;font:inherit}footer{margin-top:48px;border-top:1px solid #d5d8d1;padding-top:20px;color:#58635b}@media print{body{background:white}main{padding:15px}.swatch{print-color-adjust:exact;-webkit-print-color-adjust:exact}article{break-inside:avoid}}@media(max-width:500px){h1{font-size:34px}main{padding:32px 20px}}</style><main><header>${image}<p><small>Brand guidelines · LaunchSession</small></p><h1>${escape(draft.name)}</h1><p>${escape(draft.slogan)}</p></header><h2>01 / Colour palette</h2><section>${swatches}</section><h2>02 / Typography</h2><h3>${escape(font.label)}</h3><p>Headings: ${escape(font.display)}<br>Body: ${escape(font.body)}</p><h2>03 / Brand assets</h2>${ASSETS.filter(a => /^https?:\/\//.test(draft[a.key])).map(a => `<p><a href="${escape(draft[a.key])}">${a.label}</a></p>`).join('') || '<p>No custom assets uploaded.</p>'}<h2>04 / Consistency</h2><p>Keep clear space around your logo. Use your primary colour for key actions, your secondary colour for supporting areas, and your accent sparingly. Check the logo on both light and dark backgrounds before use.</p><footer>Published brand guide. Asset links need an internet connection. Open this file in a browser to print or save as PDF.</footer></main></html>`
}
export function downloadGuide(draft) {
  const url = URL.createObjectURL(new Blob([brandGuide(draft)], { type: 'text/html;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = `${draft.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'organisation'}-brand-guide.html`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// --- Draft vs published, made provable -------------------------------------
// The centre's promise is that an admin can always answer "what is live,
// and what have I changed?" These helpers are that answer, computed from
// the two snapshots rather than narrated, so the banner, the changes list
// and the publish summary can never disagree with each other.

export const FIELD_LABELS = {
  name: 'Organisation name', slogan: 'Strapline',
  primary_color: 'Main colour', secondary_color: 'Secondary colour', accent_color: 'Accent colour',
  brand_font: 'Typeface', ui_density: 'Shape & spacing', login_background_style: 'Sign-in background style',
  welcome_message: 'Workspace welcome', email_sender_name: 'Email sender name', email_footer_text: 'Email footer',
  logo_url: 'Primary logo', icon_url: 'App icon', login_background_url: 'Sign-in photograph',
  email_logo_url: 'Email logo', logo_padding: 'Logo safe space',
}
const COLOUR_FIELDS = ['primary_color', 'secondary_color', 'accent_color']
const IMAGE_FIELDS = ['logo_url', 'icon_url', 'login_background_url', 'email_logo_url']

function displayValue(key, value) {
  if (value === '' || value === null || value === undefined) return '(empty)'
  if (IMAGE_FIELDS.includes(key)) return 'Image'
  if (key === 'logo_padding') return `${value}%`
  if (key === 'brand_font') return fontByKey(value).label
  return String(value)
}

/** Every field where draft differs from published, old -> new. */
export function brandChanges(published, draft) {
  return Object.keys(DEFAULTS)
    .filter(key => String(published?.[key] ?? '') !== String(draft?.[key] ?? ''))
    .map(key => ({
      key,
      label: FIELD_LABELS[key] || key,
      from: displayValue(key, published?.[key]),
      to: displayValue(key, draft?.[key]),
      colour: COLOUR_FIELDS.includes(key),
      fromColour: COLOUR_FIELDS.includes(key) ? published?.[key] : null,
      toColour: COLOUR_FIELDS.includes(key) ? draft?.[key] : null,
    }))
}

/**
 * The saved draft as it may be stored: pending uploads exist only as
 * blob: URLs in this browser, so an image field pointing at one falls
 * back to the published image rather than persisting a dead link that
 * would greet the next admin as a broken logo.
 */
export function draftForStorage(draft, published) {
  const stored = {}
  for (const key of Object.keys(DEFAULTS)) {
    const value = draft?.[key]
    stored[key] = IMAGE_FIELDS.includes(key) && typeof value === 'string' && value.startsWith('blob:')
      ? (published?.[key] || '')
      : value
  }
  return stored
}

/** A stored draft, merged over published so missing/new fields stay sane. */
export function sanitiseDraft(saved, published) {
  if (!saved || typeof saved !== 'object') return null
  const draft = { ...published }
  for (const key of Object.keys(DEFAULTS)) {
    if (saved[key] !== undefined && saved[key] !== null) draft[key] = saved[key]
  }
  if (!/^#[\da-f]{6}$/i.test(draft.primary_color)) draft.primary_color = published.primary_color
  draft.logo_padding = Math.min(40, Math.max(0, Number(draft.logo_padding) || 0))
  return draft
}

/**
 * Contrast guardrail for the main colour. Headers and buttons carry
 * white text, so a pale brand colour is deepened for those surfaces by
 * the same brandPalette logic the shipped app already uses -- this just
 * says so out loud, with both colours and both ratios, instead of
 * quietly substituting a colour the organisation did not pick.
 */
export function contrastGuardrail(primary) {
  const palette = brandPalette(primary, false)
  const exactRatio = contrastRatio(palette.primary, '#FFFFFF')
  const deepenedRatio = contrastRatio(palette.solid, '#FFFFFF')
  return {
    exact: palette.primary,
    deepened: palette.solid,
    exactRatio,
    deepenedRatio,
    deepenedNeeded: palette.solid.toLowerCase() !== palette.primary.toLowerCase(),
    passes: exactRatio >= 4.5,
  }
}

/** Honest setup checklist, computed from the draft's real fields. */
export function brandChecklist(draft) {
  return [
    { key: 'logo', title: 'Logo uploaded', done: !!draft.logo_url, target: 'identity',
      why: 'Your logo sits in the Launch button, on sign-in and on posters. Without one, your initials stand in.' },
    // "Chosen" means moved off the LaunchSession default teal. An org
    // whose brand really is that teal can ignore this one line; claiming
    // to know better would be inventing completeness.
    { key: 'colours', title: 'Colours chosen', done: String(draft.primary_color).toLowerCase() !== DEFAULTS.primary_color.toLowerCase(), target: 'colours',
      why: 'Headers, buttons and icon tiles carry your main colour. The guardrail below keeps white text readable on it.' },
    { key: 'tagline', title: 'Strapline written', done: !!String(draft.slogan || '').trim(), target: 'identity',
      why: 'It appears under your name on Home, sign-in and the sign-up poster.' },
    { key: 'welcome', title: 'Welcome message written', done: !!String(draft.welcome_message || '').trim(), target: 'touchpoints',
      why: 'Shown on Home beneath the daily summary, in your words.' },
    { key: 'email', title: 'Email identity set', done: !!(draft.email_logo_url || draft.email_sender_name || draft.email_footer_text), target: 'touchpoints',
      why: 'Sender name, logo and footer on invitations, forms and broadcasts.' },
  ]
}

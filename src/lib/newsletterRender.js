// Newsletter blocks -> email HTML.
//
// One renderer for both ends. The send route (api/send-volunteer-broadcast.js)
// imports this file to build what actually goes out, and Newsletter Studio
// renders its preview from the same function inside an iframe. There used to
// be two renderers, one in React for the preview and one in the API, and they
// drifted: the preview showed things the email did not. Keep this file plain
// JS with no imports so Node on Vercel can load it as it is.
//
// Email HTML rules apply throughout: tables and inline styles, solid colours
// behind every gradient (Outlook draws the background colour and ignores the
// gradient), and no 8-digit hex (several clients drop the whole declaration).

export const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

// Only http(s) in a link or image, so a stored javascript: or data: URL cannot
// become live in somebody's inbox.
export const safeUrl = (v) => (/^https?:\/\//i.test(String(v || '').trim()) ? esc(String(v).trim()) : '')

const HEX = /^#?[0-9a-f]{6}$/i
export const normHex = (v, fallback = '#3B82F6') => {
  const s = String(v || '').trim()
  if (!HEX.test(s)) return fallback
  return (s.startsWith('#') ? s : `#${s}`).toUpperCase()
}

const rgb = (hex) => {
  const h = normHex(hex).slice(1)
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
}
const toHex = (parts) => `#${parts.map(n => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0')).join('')}`.toUpperCase()

// Blend a colour toward white (amount 0..1). Used for tinted panels: a solid
// pale colour rather than rgba, which older Outlook ignores.
export const tint = (hex, amount = 0.88) => {
  const [r, g, b] = rgb(hex)
  return toHex([r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount])
}
export const shade = (hex, amount = 0.25) => toHex(rgb(hex).map(n => n * (1 - amount)))

export const isLight = (hex) => {
  const [r, g, b] = rgb(hex)
  return (r * 299 + g * 587 + b * 114) / 1000 > 170
}
export const readableOn = (hex) => (isLight(hex) ? '#0F172A' : '#FFFFFF')

// Ink for text in the accent colour on a white page: a pale brand colour (a
// yellow, say) is unreadable as text, so it is darkened until it is not.
export const inkOf = (hex) => {
  let c = normHex(hex)
  for (let i = 0; i < 4 && isLight(c); i++) c = shade(c, 0.3)
  return c
}

// Fixed colours on top of the organisation's own two. They exist so a
// newsletter can be colourful without anyone picking hex codes; the brand
// colours stay the default.
export const FIXED_COLOURS = {
  sun: { label: 'Sunshine', hex: '#F59E0B' },
  coral: { label: 'Coral', hex: '#F43F5E' },
  grass: { label: 'Grass', hex: '#16A34A' },
  sky: { label: 'Sky', hex: '#0EA5E9' },
  grape: { label: 'Grape', hex: '#8B5CF6' },
}

// A theme is a pair: main (headers, buttons) and second (gradients, tiles).
export const THEMES = {
  brand: { label: 'Our colours', pair: ['primary', 'secondary'] },
  sunny: { label: 'Sunny', pair: ['#F59E0B', '#F43F5E'] },
  ocean: { label: 'Ocean', pair: ['#0EA5E9', '#14B8A6'] },
  berry: { label: 'Berry', pair: ['#8B5CF6', '#EC4899'] },
  forest: { label: 'Forest', pair: ['#16A34A', '#84CC16'] },
}

export function paletteFor(theme = {}) {
  const t = typeof theme === 'string' ? { primary: theme } : (theme || {})
  const primary = normHex(t.primary, '#3B82F6')
  const secondary = normHex(t.secondary, '') || ''
  const chosen = THEMES[t.design?.theme] || THEMES.brand
  const pick = (v) => (v === 'primary' ? primary : v === 'secondary' ? (secondary || tint(primary, 0.35)) : v)
  const main = normHex(pick(chosen.pair[0]), primary)
  let second = normHex(pick(chosen.pair[1]), tint(primary, 0.35))
  // A secondary identical to the primary gives a flat "gradient"; lift it.
  if (second === main) second = tint(main, 0.35)
  return { primary, secondary: secondary || second, main, second }
}

export function accentHex(key, pal) {
  if (!key || key === 'main') return pal.main
  if (key === 'second') return pal.second
  if (FIXED_COLOURS[key]) return FIXED_COLOURS[key].hex
  return pal.main
}

// Light formatting people can type: **bold** and bare https:// links. Done
// after escaping, so nothing typed can inject markup.
export function inline(text, linkColour = '#0F172A') {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (m, pre, url) => `${pre}<a href="${url}" style="color:${linkColour};text-decoration:underline;">${url}</a>`)
}

const paragraphs = (text, style, linkColour) => String(text || '').split(/\n{2,}/)
  .filter(t => t.trim())
  .map(t => `<p style="${style}">${inline(t, linkColour).replace(/\n/g, '<br />')}</p>`).join('')

export const IMAGE_SIZES = [
  { key: 'small', label: 'Small', px: 240 },
  { key: 'medium', label: 'Medium', px: 360 },
  { key: 'full', label: 'Full', px: 496 },
]
export const imageWidth = (size) => (IMAGE_SIZES.find(s => s.key === size) || IMAGE_SIZES[2]).px

const FONT = 'Arial,Helvetica,sans-serif'

// "2026-12-10" -> "Thu 10 Dec". Built from the parts rather than new Date(),
// which reads a bare date as UTC midnight and can show the day before.
export function formatEventDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return ''
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12))
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d)
}
const dayNum = (iso) => { const m = /^\d{4}-\d{2}-(\d{2})/.exec(String(iso || '')); return m ? String(+m[1]) : '' }
const monthShort = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return ''
  return new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(+m[1], +m[2] - 1, 1, 12))).toUpperCase()
}
export const shortTime = (t) => (t ? String(t).slice(0, 5) : '')

function renderBlock(b, pal) {
  const accent = accentHex(b.accent, pal)
  const ink = inkOf(accent)

  if (b.type === 'hero' && (b.title || b.subtitle || safeUrl(b.url))) {
    const fg = readableOn(accent)
    const img = safeUrl(b.url)
      ? `<img src="${safeUrl(b.url)}" alt="${esc(b.alt || '')}" width="496" style="width:100%;max-width:496px;height:auto;display:block;border-radius:12px;margin:0 0 18px;" />`
      : ''
    const kicker = b.kicker ? `<div style="font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:${fg};opacity:0.85;margin:0 0 8px;">${esc(b.kicker)}</div>` : ''
    const title = b.title ? `<div style="font-size:28px;line-height:1.2;font-weight:900;color:${fg};margin:0 0 8px;">${esc(b.title)}</div>` : ''
    const sub = b.subtitle ? `<div style="font-size:16px;line-height:1.55;color:${fg};opacity:0.92;">${inline(b.subtitle, fg)}</div>` : ''
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;"><tr><td bgcolor="${accent}" style="background:${accent};background-image:linear-gradient(135deg,${accent} 0%,${pal.second === accent ? tint(accent, 0.3) : pal.second} 100%);border-radius:16px;padding:26px 24px;text-align:left;font-family:${FONT};">${img}${kicker}${title}${sub}</td></tr></table>`
  }
  if (b.type === 'heading' && b.text) {
    return `<h2 style="margin:6px 0 12px;font-size:21px;line-height:1.3;font-weight:800;color:#0F172A;font-family:${FONT};"><span style="display:inline-block;width:28px;height:5px;border-radius:3px;background:${accent};vertical-align:middle;margin-right:10px;"></span>${esc(b.text)}</h2>`
  }
  if (b.type === 'text' && b.text) {
    return paragraphs(b.text, `margin:0 0 14px;font-size:15px;line-height:1.7;color:#334155;font-family:${FONT};`, ink)
  }
  if (b.type === 'image' && safeUrl(b.url)) {
    const px = imageWidth(b.size)
    const cap = b.caption ? `<div style="font-size:12px;color:#64748B;margin-top:6px;font-family:${FONT};">${esc(b.caption)}</div>` : ''
    // width attribute as well as the style: Outlook ignores CSS width on
    // images often enough that leaving it off means a full-bleed original.
    const img = `<img src="${safeUrl(b.url)}" alt="${esc(b.alt || b.caption || '')}" width="${px}" style="width:${px}px;max-width:100%;height:auto;border-radius:10px;display:inline-block;" />`
    const linked = safeUrl(b.link) ? `<a href="${safeUrl(b.link)}">${img}</a>` : img
    return `<div style="margin:0 0 18px;text-align:center;">${linked}${cap}</div>`
  }
  if (b.type === 'callout' && (b.title || b.text)) {
    const emoji = b.emoji ? `<span style="font-size:18px;margin-right:6px;">${esc(b.emoji)}</span>` : ''
    const t = b.title ? `<div style="font-size:15px;font-weight:800;color:#0F172A;margin-bottom:4px;">${emoji}${esc(b.title)}</div>` : ''
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr><td bgcolor="${tint(accent)}" style="background:${tint(accent)};border-left:5px solid ${accent};border-radius:10px;padding:15px 17px;font-family:${FONT};">${t}<div style="font-size:14.5px;color:#334155;line-height:1.6;">${inline(b.text || '', ink).replace(/\n/g, '<br />')}</div></td></tr></table>`
  }
  if (b.type === 'button' && b.label && safeUrl(b.url)) {
    const fg = readableOn(accent)
    const align = b.align === 'left' ? 'left' : 'center'
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;"><tr><td align="${align}"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${accent}" style="background:${accent};border-radius:99px;"><a href="${safeUrl(b.url)}" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:800;color:${fg};text-decoration:none;font-family:${FONT};">${esc(b.label)}</a></td></tr></table></td></tr></table>`
  }
  if (b.type === 'stats') {
    const items = (b.items || []).filter(i => String(i.value || '').trim() || String(i.label || '').trim()).slice(0, 3)
    if (!items.length) return ''
    const colours = [accent, pal.second, accentHex(b.accent === 'second' ? 'main' : 'sun', pal)]
    const w = Math.floor(100 / items.length)
    const cells = items.map((it, i) => {
      const c = colours[i % colours.length]
      return `<td width="${w}%" valign="top" style="padding:0 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${tint(c)}" style="background:${tint(c)};border-radius:14px;padding:16px 8px;text-align:center;font-family:${FONT};"><div style="font-size:28px;font-weight:900;color:${inkOf(c)};line-height:1.1;">${esc(it.value)}</div><div style="font-size:12.5px;font-weight:700;color:#334155;margin-top:5px;line-height:1.35;">${esc(it.label)}</div></td></tr></table></td>`
    }).join('')
    const title = b.title ? `<div style="font-size:13px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:${ink};margin:0 0 10px;font-family:${FONT};">${esc(b.title)}</div>` : ''
    return `<div style="margin:0 0 22px;">${title}<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cells}</tr></table></div>`
  }
  if (b.type === 'events') {
    const items = (b.items || []).filter(i => i && (i.title || i.date))
    if (!items.length) return ''
    const rows = items.map(it => {
      const when = [formatEventDate(it.date), [shortTime(it.start), shortTime(it.end)].filter(Boolean).join('–')].filter(Boolean).join(' · ')
      const where = it.location ? `<div style="font-size:12.5px;color:#64748B;margin-top:2px;">${esc(it.location)}</div>` : ''
      return `<tr><td width="58" valign="top" style="padding:0 0 10px;"><table role="presentation" width="52" cellpadding="0" cellspacing="0"><tr><td bgcolor="${accent}" style="background:${accent};border-radius:12px;text-align:center;padding:7px 0;font-family:${FONT};"><div style="font-size:10px;font-weight:800;letter-spacing:1px;color:${readableOn(accent)};">${esc(monthShort(it.date))}</div><div style="font-size:20px;font-weight:900;color:${readableOn(accent)};line-height:1.1;">${esc(dayNum(it.date))}</div></td></tr></table></td><td valign="top" style="padding:2px 0 10px 8px;font-family:${FONT};"><div style="font-size:15px;font-weight:800;color:#0F172A;">${esc(it.title || '')}</div><div style="font-size:12.5px;font-weight:700;color:${ink};margin-top:2px;">${esc(when)}</div>${where}</td></tr>`
    }).join('')
    const title = b.title ? `<div style="font-size:17px;font-weight:900;color:#0F172A;margin:0 0 12px;">${esc(b.title)}</div>` : ''
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr><td bgcolor="${tint(accent, 0.93)}" style="background:${tint(accent, 0.93)};border-radius:16px;padding:18px 18px 8px;font-family:${FONT};">${title}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr></table>`
  }
  if (b.type === 'quote' && b.text) {
    const who = b.who ? `<div style="font-size:13px;font-weight:800;color:${ink};margin-top:8px;">— ${esc(b.who)}</div>` : ''
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr><td style="padding:6px 8px 6px 18px;border-left:4px solid ${accent};font-family:${FONT};"><div style="font-size:40px;line-height:0.6;color:${accent};font-family:Georgia,serif;">&ldquo;</div><div style="font-size:17px;line-height:1.55;font-style:italic;color:#0F172A;">${inline(b.text, ink).replace(/\n/g, '<br />')}</div>${who}</td></tr></table>`
  }
  if (b.type === 'divider') {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px;"><tr><td align="center"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="8" height="8" bgcolor="${pal.main}" style="background:${pal.main};border-radius:4px;font-size:0;line-height:0;">&nbsp;</td><td width="10"></td><td width="8" height="8" bgcolor="${pal.second}" style="background:${pal.second};border-radius:4px;font-size:0;line-height:0;">&nbsp;</td><td width="10"></td><td width="8" height="8" bgcolor="${pal.main}" style="background:${pal.main};border-radius:4px;font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr></table>`
  }
  return ''
}

// theme: { primary, secondary, design } -- or, for older callers, just the
// primary colour as a string.
export function renderBlocks(blocks, theme) {
  const pal = paletteFor(theme)
  return (Array.isArray(blocks) ? blocks : []).map(b => (b && typeof b === 'object' ? renderBlock(b, pal) : '')).join('')
}

// The whole email as the edge function (send-volunteer-broadcast) wraps it,
// for the preview only. The edge function owns the real shell; this mirrors
// it closely enough that what you see is what lands. If the edge function's
// header or footer changes, change this too.
export function renderEmailPreview({ subject, preheader, blocks, org, design, firstName = 'Sam', unsubscribe = true, baseUrl = '' }) {
  const branded = org?.branding_enabled === true
  const pal = paletteFor({ primary: org?.primary_color, secondary: org?.secondary_color, design })
  const primary = pal.primary
  const orgName = org?.name || 'Your organisation'
  const headerBg = branded ? primary : '#0F172A'
  const headerText = branded ? readableOn(primary) : '#FFFFFF'
  // A srcdoc frame has no address of its own, so a site-relative logo path
  // would not load in the preview.
  const rawLogo = org?.email_logo_url || org?.logo_url
  const logo = rawLogo && rawLogo.startsWith('/') && !rawLogo.startsWith('//') ? `${baseUrl}${rawLogo}` : rawLogo
  const logoBlock = logo && branded
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr><td style="background:#ffffff;border-radius:14px;padding:10px 16px;box-shadow:0 6px 18px rgba(0,0,0,0.18);"><img src="${esc(logo)}" alt="${esc(orgName)}" style="display:block;max-height:44px;max-width:180px;object-fit:contain;" /></td></tr></table>`
    : logo
      ? `<img src="${esc(logo)}" alt="${esc(orgName)}" style="max-height:48px;max-width:160px;object-fit:contain;margin-bottom:8px;" />`
      : `<div style="font-size:22px;font-weight:900;color:${headerText};letter-spacing:-0.5px;">${esc(orgName)}</div>`
  const poweredBy = branded ? '' : '<div style="font-size:11px;color:rgba(255,255,255,0.4);margin-top:6px;letter-spacing:1px;text-transform:uppercase;">Powered by LaunchSession</div>'
  const footer = branded
    ? `<p style="margin:0;font-size:13px;font-weight:700;color:#0F172A;line-height:1.6;">${esc(org?.email_footer_text || orgName)}</p>`
    : `${org?.email_footer_text ? `<p style="margin:0 0 10px;font-size:12px;font-weight:700;color:#475569;">${esc(org.email_footer_text)}</p>` : ''}<p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#0F172A;">Launch<span style="color:${primary};">Session</span></p><p style="margin:0;font-size:12px;color:#94A3B8;line-height:1.6;">Organisation OS for charities &amp; youth organisations</p>`
  const unsub = unsubscribe ? '<p style="margin:8px 0 0;font-size:11px;color:#94A3B8;">Don\'t want these? <a href="#" style="color:#94A3B8;text-decoration:underline;">Unsubscribe</a>.</p>' : ''
  const body = renderBlocks(blocks, { primary: org?.primary_color, secondary: org?.secondary_color, design })
    .replaceAll('{{first_name}}', esc(firstName)).replaceAll('{{FirstName}}', esc(firstName))
  const empty = body ? '' : '<div style="color:#94A3B8;font-size:14px;text-align:center;padding:40px 10px;line-height:1.6;">Your newsletter will appear here as you build it.</div>'
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${esc(subject || '')}</title><style>body{margin:0}a{pointer-events:none}</style></head>
<body style="margin:0;padding:0;background:#f4f6f9;font-family:${FONT};">
<div style="display:none;">${esc(preheader || '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:24px 0;"><tr><td align="center" style="padding:0 10px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
<tr><td style="background:${headerBg};padding:28px 32px;text-align:center;border-top:4px solid ${primary};">${logoBlock}${poweredBy}</td></tr>
<tr><td style="height:4px;background:linear-gradient(90deg,${primary},${tint(primary, 0.45)});"></td></tr>
<tr><td class="body" style="padding:32px 28px;"><div style="font-size:15px;color:#334155;line-height:1.7;">${body}${empty}</div></td></tr>
<tr><td style="padding:0 32px;"><div style="border-top:1px solid #E2E8F0;"></div></td></tr>
<tr><td style="padding:20px 32px 32px;text-align:center;">${footer}${unsub}</td></tr>
</table></td></tr></table></body></html>`
}

export const BLOCK_LABELS = {
  hero: 'Banner', heading: 'Heading', text: 'Text', image: 'Image', callout: 'Highlight',
  button: 'Button', stats: 'Numbers', events: 'Dates', quote: 'Quote', divider: 'Divider',
}

export function blockHasContent(b) {
  if (!b) return false
  switch (b.type) {
    case 'hero': return !!(String(b.title || '').trim() || String(b.subtitle || '').trim() || b.url)
    case 'heading': case 'text': return !!String(b.text || '').trim()
    case 'quote': return !!String(b.text || '').trim()
    case 'image': return !!safeUrl(b.url)
    case 'callout': return !!(String(b.title || '').trim() || String(b.text || '').trim())
    case 'button': return !!(String(b.label || '').trim() && safeUrl(b.url))
    case 'stats': return (b.items || []).some(i => String(i.value || '').trim())
    case 'events': return (b.items || []).length > 0
    case 'divider': return true
    default: return false
  }
}

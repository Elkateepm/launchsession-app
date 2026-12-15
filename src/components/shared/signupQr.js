// Sign-up QR audiences, copy and the printable poster.
//
// The three audiences carry fixed colours — sky blue for registering a young
// person, violet for an adult participant registering themselves, amber for
// volunteering — the same in every organisation. The colour
// is a safety signal, not decoration: a worker holding a phone up in a hall
// (or a parent looking at a poster on the wall) can tell which code is
// showing from across the room, and a printed poster still says who it is
// for. Organisation branding (logo, name, brand colours, slogan) frames the
// sheet and poster around that signal.

import { contrastRatio, darken, hexToRgb, lighten } from '../../lib/brandColors'

export const AUDIENCE_COLORS = { child: '#2b7bbb', adult: '#6d4fc2', volunteer: '#dd7a0e' }

// Sheet order: the two participant audiences together, volunteering last.
export const AUDIENCES = ['child', 'adult', 'volunteer']

export const signupUrls = (origin, slug) => ({
  child: `${origin}/register-child/${slug}`,
  // The adult participant is the same public form in its 18-and-over
  // self-registration version (?self=1) — the version a register's Invite
  // already sends. The backend insists on one person aged 18 or over when
  // that flag rides on the submission, so no separate route is needed.
  adult: `${origin}/register-child/${slug}?self=1`,
  volunteer: `${origin}/register-volunteer/${slug}`,
})

export const posterFilename = (slug, which) => `${slug || 'organisation'}-${which}-sign-up-poster.png`

const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

// All the words for one audience, in one place so the sheet, the poster and
// the share text can never drift apart. The banner speaks to staff ("Child
// sign-up"); the headline speaks to the person scanning ("Register your
// child"). `terms` is useTerms() output — a football academy registers
// players, not children.
export function audienceCopy(which, orgName, terms) {
  const org = orgName || 'this organisation'
  const person = terms?.person || 'young person'
  const Person = terms?.Person || cap(person)
  // An adult is never an "adult child" or an "adult young person": orgs that
  // call their people children or young people get "participant" for the
  // grown-up audience, while a sports club still gets "adult player".
  const adultNoun = ['child', 'young person'].includes(person) ? 'participant' : person
  if (which === 'adult') {
    return {
      key: 'adult',
      cardTitle: `An adult ${adultNoun}`,
      cardSub: 'They register themselves (18+)',
      banner: `Adult ${adultNoun} sign-up`,
      headline: `Register as a ${adultNoun}`,
      subcopy: `Scan to register yourself as a ${adultNoun} with ${org} — for people 18 or over.`,
      posterSubcopy: `Scan with your phone camera to register yourself as a ${adultNoun} with ${org}. You must be 18 or over.`,
      confirm: `This code opens the adult ${adultNoun} registration form (18+).`,
      confirmNot: `It is not the ${person} registration form or the volunteer form.`,
      copyLabel: `Copy adult ${adultNoun} link`,
      copiedToast: `Adult ${adultNoun} registration link copied`,
      shareTitle: `Register as a ${adultNoun} — ${org}`,
      qrAlt: `QR code to register as an adult ${adultNoun} with ${org}`,
    }
  }
  if (which === 'volunteer') {
    return {
      key: 'volunteer',
      cardTitle: 'A volunteer',
      cardSub: 'They apply to help out',
      banner: 'Volunteer sign-up',
      headline: 'Volunteer with us',
      subcopy: `Scan to apply to volunteer with ${org} — coaching, helping out, making sessions happen.`,
      posterSubcopy: `Scan with your phone camera to apply to volunteer with ${org}.`,
      confirm: 'This code opens the volunteer application form.',
      confirmNot: `It is not the ${person} registration form or the adult ${adultNoun} form.`,
      copyLabel: 'Copy volunteer link',
      copiedToast: 'Volunteer application link copied',
      shareTitle: `Volunteer with ${org}`,
      qrAlt: `QR code to apply to volunteer with ${org}`,
    }
  }
  return {
    key: 'child',
    cardTitle: `A ${person}`,
    cardSub: 'A parent or carer registers them',
    banner: `${Person} sign-up`,
    headline: `Register your ${person}`,
    subcopy: `Scan to register a ${person} for ${org} sessions.`,
    posterSubcopy: `Scan with your phone camera to register a ${person} for ${org} sessions.`,
    confirm: `This code opens the ${person} registration form.`,
    confirmNot: `It is not the adult ${adultNoun} form or the volunteer form.`,
    copyLabel: `Copy ${person} link`,
    copiedToast: `${Person} registration link copied`,
    shareTitle: `Register your ${person} — ${org}`,
    qrAlt: `QR code to register a ${person} with ${org}`,
  }
}

// Colours derived from the audience colour: a soft tint for strips and
// footers, a darkened ink that stays readable on that tint, and the text
// colour for sitting on the solid colour.
export function audiencePalette(which) {
  const base = AUDIENCE_COLORS[which] || AUDIENCE_COLORS.child
  const soft = lighten(base, 0.88)
  let ink = base
  let guard = 0
  while (contrastRatio(ink, soft) < 4.5 && guard < 20) { ink = darken(ink, 0.1); guard++ }
  return {
    base,
    dark: darken(base, 0.16),
    soft,
    ink,
    onBase: contrastRatio(base, '#ffffff') >= 3 ? '#ffffff' : '#201304',
  }
}

// Organisation branding for the sheet/poster frame. Mirrors the defaults the
// public registration pages already use, so an organisation with no logo or
// colours saved still gets a clean, neutral frame — never an invented brand.
export function orgBrand(org) {
  const primary = hexToRgb(org?.primary_color) ? org.primary_color : '#1B9AAA'
  const secondary = hexToRgb(org?.secondary_color) ? org.secondary_color : '#123B30'
  return {
    name: org?.name || 'Your organisation',
    slug: org?.slug || '',
    logo: org?.logo_url || null,
    slogan: org?.slogan || '',
    primary,
    secondary,
    initial: (org?.name || '?').trim().charAt(0).toUpperCase() || '?',
  }
}

export function wrapText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word } else line = next
  }
  if (line) lines.push(line)
  return lines
}

const FONT = '"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif'

// Largest size at or below `base` whose measured width fits maxWidth.
// Preview/deployment URLs are far longer than the production address, and a
// centred line that overflows clips at both edges — shrink, never clip.
export function fitFontSize(ctx, text, maxWidth, { weight = 700, base = 38, min = 16 } = {}) {
  let size = base
  ctx.font = `${weight} ${size}px ${FONT}`
  while (size > min && ctx.measureText(text).width > maxWidth) {
    size -= 2
    ctx.font = `${weight} ${size}px ${FONT}`
  }
  return size
}

// Draws the A4-ready poster (1240×1754) onto a canvas. Everything that says
// whose code this is and who it is for — org name, audience banner, headline,
// web address — is drawn inside the poster, so a printout or a cropped
// screenshot still explains itself. `qrCanvas` is a canvas holding the QR
// code; `logoImage` may be null (missing or failed to load).
export function drawSignupPoster(canvas, { brand, copy, palette, url, qrCanvas, logoImage }) {
  const W = 1240
  const H = 1754
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)

  // Header — organisation gradient with logo and name.
  const grad = ctx.createLinearGradient(0, 0, W, 300)
  grad.addColorStop(0, brand.primary)
  grad.addColorStop(1, brand.secondary)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, 300)
  if (logoImage) {
    ctx.fillStyle = '#ffffff'
    roundRect(ctx, 70, 60, 180, 180, 32)
    ctx.fill()
    drawContained(ctx, logoImage, 86, 76, 148, 148)
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    roundRect(ctx, 70, 60, 180, 180, 32)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = `900 96px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(brand.initial, 160, 156)
  }
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `800 34px ${FONT}`
  ctx.globalAlpha = 0.85
  ctx.fillText(brand.name.toUpperCase(), 290, 128)
  ctx.globalAlpha = 1
  ctx.font = `900 62px ${FONT}`
  wrapText(ctx, 'Sign up here', 860).forEach((line, i) => ctx.fillText(line, 290, 200 + i * 70))

  // Audience banner.
  ctx.fillStyle = palette.base
  ctx.fillRect(0, 300, W, 150)
  ctx.fillStyle = palette.onBase
  ctx.textAlign = 'center'
  // "ADULT PARTICIPANT SIGN-UP" is longer than the other banners: shrink to
  // fit inside the poster rather than clipping at both edges.
  fitFontSize(ctx, copy.banner.toUpperCase(), W - 120, { weight: 900, base: 72, min: 40 })
  ctx.fillText(copy.banner.toUpperCase(), W / 2, 402, W - 120)

  // Headline + scanner instructions. The headline shrinks to one line
  // ("Register as a participant" at full size would wrap into the
  // instructions below); wrapText stays as the fallback for anything longer.
  ctx.fillStyle = '#0f172a'
  fitFontSize(ctx, copy.headline, W - 180, { weight: 900, base: 84, min: 48 })
  wrapText(ctx, copy.headline, W - 180).forEach((line, i) => ctx.fillText(line, W / 2, 560 + i * 96))
  ctx.fillStyle = '#475569'
  ctx.font = `500 40px ${FONT}`
  wrapText(ctx, copy.posterSubcopy, W - 220).forEach((line, i) => ctx.fillText(line, W / 2, 660 + i * 54))

  // QR in an audience-coloured frame.
  const qrSize = 700
  const qrX = (W - qrSize) / 2
  const qrY = 820
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = palette.base
  ctx.lineWidth = 10
  roundRect(ctx, qrX - 36, qrY - 36, qrSize + 72, qrSize + 72, 36)
  ctx.fill()
  ctx.stroke()
  if (qrCanvas) {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize)
    ctx.imageSmoothingEnabled = true
  }

  // Footer — web address, slogan, powered-by.
  ctx.fillStyle = palette.soft
  ctx.fillRect(0, H - 190, W, 190)
  ctx.fillStyle = palette.ink
  const address = url.replace(/^https?:\/\//, '')
  fitFontSize(ctx, address, W - 120, { weight: 700, base: 38 })
  // maxWidth as a final guarantee: even an absurdly long address condenses
  // inside the poster instead of clipping at the edges.
  ctx.fillText(address, W / 2, H - 118, W - 120)
  ctx.fillStyle = '#475569'
  if (brand.slogan) {
    fitFontSize(ctx, brand.slogan, W - 120, { weight: 600, base: 32 })
    ctx.fillText(brand.slogan, W / 2, H - 66, W - 120)
  }
  ctx.font = `500 24px ${FONT}`
  ctx.globalAlpha = 0.75
  ctx.fillText('Powered by LaunchSession', W / 2, H - 28)
  ctx.globalAlpha = 1
  return canvas
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawContained(ctx, img, x, y, w, h) {
  const scale = Math.min(w / img.width, h / img.height)
  const dw = img.width * scale
  const dh = img.height * scale
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
}

// Loads the org logo for the poster. Resolves null on any failure — a poster
// without a logo is fine, a poster that never downloads is not. crossOrigin
// keeps the canvas exportable when the storage host allows it; if it does
// not, the load fails and we fall back to the initial chip.
export function loadLogoImage(src) {
  if (!src) return Promise.resolve(null)
  return new Promise((resolve) => {
    const img = new Image()
    const timer = setTimeout(() => resolve(null), 4000)
    img.onload = () => { clearTimeout(timer); resolve(img) }
    img.onerror = () => { clearTimeout(timer); resolve(null) }
    img.crossOrigin = 'anonymous'
    img.src = src
  })
}

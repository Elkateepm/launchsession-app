import {
  AUDIENCE_COLORS, audienceCopy, audiencePalette, drawSignupPoster, fitFontSize, orgBrand, posterFilename, signupUrls, wrapText,
} from './signupQr'
import { contrastRatio } from '../../lib/brandColors'
import { getTerms } from '../../lib/terminology'

test('sign-up URLs point at the right public forms', () => {
  expect(signupUrls('https://app.launchsession.co.uk', 'solidarity-sports')).toEqual({
    child: 'https://app.launchsession.co.uk/register-child/solidarity-sports',
    adult: 'https://app.launchsession.co.uk/register-child/solidarity-sports?self=1',
    volunteer: 'https://app.launchsession.co.uk/register-volunteer/solidarity-sports',
  })
})

test('poster filenames name the org and the audience', () => {
  expect(posterFilename('solidarity-sports', 'child')).toBe('solidarity-sports-child-sign-up-poster.png')
  expect(posterFilename('solidarity-sports', 'volunteer')).toBe('solidarity-sports-volunteer-sign-up-poster.png')
  expect(posterFilename('solidarity-sports', 'adult')).toBe('solidarity-sports-adult-sign-up-poster.png')
})

test('child copy speaks to the parent scanning, and confirms what the code is not', () => {
  const copy = audienceCopy('child', 'Solidarity Sports', getTerms(null))
  expect(copy.banner).toBe('Young Person sign-up')
  expect(copy.headline).toBe('Register your young person')
  expect(copy.subcopy).toContain('Solidarity Sports')
  expect(copy.confirm).toContain('registration form')
  expect(copy.confirmNot).toContain('not the adult participant form or the volunteer form')
  expect(copy.copyLabel).toBe('Copy young person link')
})

test('volunteer copy is the mirror image', () => {
  const copy = audienceCopy('volunteer', 'Solidarity Sports', getTerms(null))
  expect(copy.banner).toBe('Volunteer sign-up')
  expect(copy.headline).toBe('Volunteer with us')
  expect(copy.confirm).toContain('volunteer application form')
  expect(copy.confirmNot).toContain('not the young person registration form or the adult participant form')
  expect(copy.copyLabel).toBe('Copy volunteer link')
  expect(copy.shareTitle).toBe('Volunteer with Solidarity Sports')
})

test('adult participant copy says they register themselves, 18 or over', () => {
  const copy = audienceCopy('adult', 'Solidarity Sports', getTerms(null))
  expect(copy.cardTitle).toBe('An adult participant')
  expect(copy.cardSub).toBe('They register themselves (18+)')
  expect(copy.banner).toBe('Adult participant sign-up')
  expect(copy.headline).toBe('Register as a participant')
  expect(copy.subcopy).toContain('18 or over')
  expect(copy.confirm).toContain('adult participant registration form (18+)')
  expect(copy.confirmNot).toContain('not the young person registration form or the volunteer form')
  expect(copy.copyLabel).toBe('Copy adult participant link')
  expect(copy.shareTitle).toBe('Register as a participant — Solidarity Sports')
})

test('audience copy carries no emoji or icon', () => {
  for (const which of ['child', 'adult', 'volunteer']) {
    const copy = audienceCopy(which, 'Solidarity Sports', getTerms(null))
    expect(copy.icon).toBeUndefined()
    expect(Object.values(copy).join(' ')).not.toMatch(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u)
  }
})

test('copy follows the organisation terminology', () => {
  const copy = audienceCopy('child', 'Riverside FC', getTerms('sports_club'))
  expect(copy.banner).toBe('Player sign-up')
  expect(copy.headline).toBe('Register your player')
  expect(copy.cardTitle).toBe('A player')

  const adult = audienceCopy('adult', 'Riverside FC', getTerms('sports_club'))
  expect(adult.cardTitle).toBe('An adult player')
  expect(adult.banner).toBe('Adult player sign-up')
  expect(adult.headline).toBe('Register as a player')

  // Never an "adult child": child/young-person orgs get "participant".
  expect(audienceCopy('adult', 'Riverside', getTerms('after_school')).cardTitle).toBe('An adult participant')
})

test('audience palettes keep text readable', () => {
  for (const which of ['child', 'adult', 'volunteer']) {
    const p = audiencePalette(which)
    expect(p.base).toBe(AUDIENCE_COLORS[which])
    expect(contrastRatio(p.ink, p.soft)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(p.onBase, p.base)).toBeGreaterThanOrEqual(3)
  }
  const bases = ['child', 'adult', 'volunteer'].map(w => audiencePalette(w).base)
  expect(new Set(bases).size).toBe(3)
  // Text on the adult colour clears 4.5:1, not just large-text 3:1.
  const adult = audiencePalette('adult')
  expect(contrastRatio(adult.onBase, adult.base)).toBeGreaterThanOrEqual(4.5)
})

test('org branding falls back gracefully when nothing is saved', () => {
  const bare = orgBrand({ name: 'Riverside Youth Club', slug: 'riverside' })
  expect(bare.logo).toBeNull()
  expect(bare.slogan).toBe('')
  expect(bare.primary).toBe('#1B9AAA')
  expect(bare.initial).toBe('R')

  const branded = orgBrand({
    name: 'Solidarity Sports', slug: 'solidarity-sports', logo_url: '/logo.png',
    primary_color: '#123456', secondary_color: '#abcdef', slogan: 'Every child deserves happiness',
  })
  expect(branded.logo).toBe('/logo.png')
  expect(branded.primary).toBe('#123456')
  expect(branded.secondary).toBe('#abcdef')
  expect(branded.slogan).toBe('Every child deserves happiness')

  // A junk colour value must never reach a style or the poster canvas.
  expect(orgBrand({ primary_color: 'red; background:url(bad)' }).primary).toBe('#1B9AAA')
})

test('wrapText breaks long lines to fit', () => {
  const ctx = { measureText: t => ({ width: t.length * 10 }) }
  expect(wrapText(ctx, 'one two three four', 90)).toEqual(['one two', 'three', 'four'])
  expect(wrapText(ctx, '', 90)).toEqual([])
})

function fakeCtx() {
  const texts = []
  const calls = []
  return {
    texts,
    calls,
    fillStyle: '', strokeStyle: '', lineWidth: 0, font: '', textAlign: '', textBaseline: '', globalAlpha: 1, imageSmoothingEnabled: true,
    measureText: function (t) { const size = Number(/([0-9.]+)px/.exec(this.font)?.[1] || 20); return { width: String(t).length * size * 0.55 } },
    fillRect: jest.fn(), fill: jest.fn(), stroke: jest.fn(), beginPath: jest.fn(), moveTo: jest.fn(), arcTo: jest.fn(), closePath: jest.fn(),
    createLinearGradient: () => ({ addColorStop: jest.fn() }),
    drawImage: jest.fn(),
    fillText: function (t, x, y, maxWidth) { texts.push(String(t)); calls.push({ text: String(t), font: this.font, maxWidth }) },
  }
}

test('poster carries org, audience, address and powered-by inside the image', () => {
  const ctx = fakeCtx()
  const canvas = { width: 0, height: 0, getContext: () => ctx }
  const brand = orgBrand({ name: 'Solidarity Sports', slug: 'solidarity-sports', slogan: 'Every child deserves happiness' })
  const copy = audienceCopy('volunteer', brand.name, getTerms(null))
  drawSignupPoster(canvas, {
    brand, copy, palette: audiencePalette('volunteer'),
    url: 'https://app.launchsession.co.uk/register-volunteer/solidarity-sports',
    qrCanvas: { width: 700, height: 700 }, logoImage: null,
  })
  expect(canvas.width).toBe(1240)
  expect(canvas.height).toBe(1754)
  expect(ctx.texts).toContain('SOLIDARITY SPORTS')
  expect(ctx.texts).toContain('VOLUNTEER SIGN-UP')
  expect(ctx.texts).toContain('Volunteer with us')
  expect(ctx.texts).toContain('app.launchsession.co.uk/register-volunteer/solidarity-sports')
  expect(ctx.texts).toContain('Every child deserves happiness')
  expect(ctx.texts).toContain('Powered by LaunchSession')
  expect(ctx.drawImage).toHaveBeenCalled()
})

test('poster without a slogan simply leaves the line out', () => {
  const ctx = fakeCtx()
  const canvas = { width: 0, height: 0, getContext: () => ctx }
  const brand = orgBrand({ name: 'Riverside Youth Club', slug: 'riverside' })
  const copy = audienceCopy('child', brand.name, getTerms(null))
  drawSignupPoster(canvas, {
    brand, copy, palette: audiencePalette('child'),
    url: 'https://app.launchsession.co.uk/register-child/riverside',
    qrCanvas: null, logoImage: null,
  })
  expect(ctx.texts).toContain('YOUNG PERSON SIGN-UP')
  expect(ctx.texts).not.toContain('Every child deserves happiness')
  expect(ctx.texts).toContain('Powered by LaunchSession')
})

test('poster address shrinks to fit at production and preview URL lengths', () => {
  const brand = orgBrand({ name: 'Solidarity Sports', slug: 'solidarity-sports' })
  const copy = audienceCopy('volunteer', brand.name, getTerms(null))
  for (const url of [
    'https://app.launchsession.co.uk/register-volunteer/solidarity-sports',
    'https://launchsession-app-git-feat-signup-qr-redesign-moe-elkateep-s-projects.vercel.app/register-volunteer/solidarity-sports',
  ]) {
    const ctx = fakeCtx()
    const canvas = { width: 0, height: 0, getContext: () => ctx }
    drawSignupPoster(canvas, { brand, copy, palette: audiencePalette('volunteer'), url, qrCanvas: null, logoImage: null })
    const address = url.replace(/^https?:\/\//, '')
    const call = ctx.calls.find(c => c.text === address)
    expect(call).toBeTruthy()
    // Drawn with a maxWidth inside the poster, at a font size whose
    // measured width fits that bound — it cannot clip at either edge.
    expect(call.maxWidth).toBe(1240 - 120)
    const size = Number(/([0-9.]+)px/.exec(call.font)[1])
    expect(address.length * size * 0.55).toBeLessThanOrEqual(call.maxWidth)
    if (address.length > 80) expect(size).toBeLessThan(38)
  }
  // fitFontSize itself: short text keeps the base size, long text shrinks.
  const ctx = fakeCtx()
  expect(fitFontSize(ctx, 'short.example', 1120, { base: 38 })).toBe(38)
  expect(fitFontSize(ctx, 'x'.repeat(120), 1120, { base: 38 })).toBeLessThan(38)
})

test('adult poster banner fits inside the poster', () => {
  const ctx = fakeCtx()
  const canvas = { width: 0, height: 0, getContext: () => ctx }
  const brand = orgBrand({ name: 'Solidarity Sports', slug: 'solidarity-sports' })
  const copy = audienceCopy('adult', brand.name, getTerms(null))
  drawSignupPoster(canvas, {
    brand, copy, palette: audiencePalette('adult'),
    url: 'https://app.launchsession.co.uk/register-child/solidarity-sports?self=1',
    qrCanvas: { width: 700, height: 700 }, logoImage: null,
  })
  expect(ctx.texts).toContain('ADULT PARTICIPANT SIGN-UP')
  expect(ctx.texts).toContain('Register as a participant')
  expect(ctx.texts).toContain('app.launchsession.co.uk/register-child/solidarity-sports?self=1')
  const banner = ctx.calls.find(c => c.text === 'ADULT PARTICIPANT SIGN-UP')
  expect(banner.maxWidth).toBe(1240 - 120)
  const size = Number(/([0-9.]+)px/.exec(banner.font)[1])
  expect(banner.text.length * size * 0.55).toBeLessThanOrEqual(banner.maxWidth)
})

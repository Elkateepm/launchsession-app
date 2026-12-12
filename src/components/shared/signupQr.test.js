import {
  AUDIENCE_COLORS, audienceCopy, audiencePalette, drawSignupPoster, orgBrand, posterFilename, signupUrls, wrapText,
} from './signupQr'
import { contrastRatio } from '../../lib/brandColors'
import { getTerms } from '../../lib/terminology'

test('sign-up URLs point at the right public forms', () => {
  expect(signupUrls('https://app.launchsession.co.uk', 'solidarity-sports')).toEqual({
    child: 'https://app.launchsession.co.uk/register-child/solidarity-sports',
    volunteer: 'https://app.launchsession.co.uk/register-volunteer/solidarity-sports',
  })
})

test('poster filenames name the org and the audience', () => {
  expect(posterFilename('solidarity-sports', 'child')).toBe('solidarity-sports-child-sign-up-poster.png')
  expect(posterFilename('solidarity-sports', 'volunteer')).toBe('solidarity-sports-volunteer-sign-up-poster.png')
})

test('child copy speaks to the parent scanning, and confirms what the code is not', () => {
  const copy = audienceCopy('child', 'Solidarity Sports', getTerms(null))
  expect(copy.banner).toBe('Young Person sign-up')
  expect(copy.headline).toBe('Register your young person')
  expect(copy.subcopy).toContain('Solidarity Sports')
  expect(copy.confirm).toContain('registration form')
  expect(copy.confirmNot).toContain('not the volunteer form')
  expect(copy.copyLabel).toBe('Copy young person link')
})

test('volunteer copy is the mirror image', () => {
  const copy = audienceCopy('volunteer', 'Solidarity Sports', getTerms(null))
  expect(copy.banner).toBe('Volunteer sign-up')
  expect(copy.headline).toBe('Volunteer with us')
  expect(copy.confirm).toContain('volunteer application form')
  expect(copy.confirmNot).toContain('not the young person registration form')
  expect(copy.copyLabel).toBe('Copy volunteer link')
  expect(copy.shareTitle).toBe('Volunteer with Solidarity Sports')
})

test('copy follows the organisation terminology', () => {
  const copy = audienceCopy('child', 'Riverside FC', getTerms('sports_club'))
  expect(copy.banner).toBe('Player sign-up')
  expect(copy.headline).toBe('Register your player')
  expect(copy.cardTitle).toBe('A player')
})

test('audience palettes keep text readable', () => {
  for (const which of ['child', 'volunteer']) {
    const p = audiencePalette(which)
    expect(p.base).toBe(AUDIENCE_COLORS[which])
    expect(contrastRatio(p.ink, p.soft)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(p.onBase, p.base)).toBeGreaterThanOrEqual(3)
  }
  expect(audiencePalette('child').base).not.toBe(audiencePalette('volunteer').base)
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
  return {
    texts,
    fillStyle: '', strokeStyle: '', lineWidth: 0, font: '', textAlign: '', textBaseline: '', globalAlpha: 1, imageSmoothingEnabled: true,
    measureText: t => ({ width: String(t).length * 20 }),
    fillRect: jest.fn(), fill: jest.fn(), stroke: jest.fn(), beginPath: jest.fn(), moveTo: jest.fn(), arcTo: jest.fn(), closePath: jest.fn(),
    createLinearGradient: () => ({ addColorStop: jest.fn() }),
    drawImage: jest.fn(),
    fillText: (t) => texts.push(String(t)),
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

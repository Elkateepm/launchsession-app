import { twoStepGate, groupKey, cleanCode, codeError, qrSrc, requiredFromLabel } from './twoStep'
jest.mock('./supabase', () => ({ supabase: {} }))

const base = { currentLevel: 'aal1', nextLevel: 'aal1', required: false, enforced: false, hasFactor: false, requiredFrom: '2026-12-07T00:00:00+00:00' }

test('nobody is stopped when nothing is known', () => {
  expect(twoStepGate(null)).toBe(null)
})

test('staff, volunteers and parents without it go straight in', () => {
  expect(twoStepGate(base)).toBe(null)
  expect(twoStepGate({ ...base, enforced: true })).toBe(null)
})

test('turned on: the code comes first, whoever you are', () => {
  expect(twoStepGate({ ...base, nextLevel: 'aal2', hasFactor: true })).toBe('code')
  expect(twoStepGate({ ...base, nextLevel: 'aal2', hasFactor: true, required: true, enforced: true })).toBe('code')
})

test('turned on and the code entered: in', () => {
  expect(twoStepGate({ ...base, currentLevel: 'aal2', nextLevel: 'aal2', hasFactor: true, required: true, enforced: true })).toBe(null)
})

test('owners and admins without it are asked, with Not now until the date', () => {
  const admin = { ...base, required: true }
  expect(twoStepGate(admin)).toBe('setup-optional')
  expect(twoStepGate(admin, { later: true })).toBe(null)
  expect(twoStepGate({ ...admin, enforced: true })).toBe('setup')
  expect(twoStepGate({ ...admin, enforced: true }, { later: true })).toBe('setup')
})

test('an admin whose phone was reset is asked to set it up again', () => {
  expect(twoStepGate({ ...base, currentLevel: 'aal2', nextLevel: 'aal1', required: true, enforced: true, hasFactor: false })).toBe('setup')
})

test('setup key in fours, codes as six digits', () => {
  expect(groupKey('JBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP')
  expect(groupKey(' JBSW Y3DP ')).toBe('JBSW Y3DP')
  expect(cleanCode('12 34-56 7')).toBe('123456')
  expect(cleanCode('abc')).toBe('')
})

test('errors in words', () => {
  expect(codeError({ code: 'mfa_verification_failed', message: 'Invalid TOTP code entered' })).toMatch(/didn't work/)
  expect(codeError({ status: 429, message: 'Too many requests' })).toMatch(/Too many tries/)
  expect(codeError({ name: 'AuthRetryableFetchError' })).toMatch(/signal/)
  expect(codeError(null)).toBe('')
})

test('QR code as an image source', () => {
  expect(qrSrc('data:image/svg+xml;utf-8,<svg/>')).toBe('data:image/svg+xml;utf-8,<svg/>')
  expect(qrSrc('<svg></svg>')).toBe('data:image/svg+xml;utf8,%3Csvg%3E%3C%2Fsvg%3E')
})

test('the date it is needed from, London time', () => {
  expect(requiredFromLabel('2026-12-07T00:00:00+00:00')).toBe('Monday 7 December')
  expect(requiredFromLabel(null)).toBe('')
})

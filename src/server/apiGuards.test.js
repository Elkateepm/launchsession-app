import { secretEquals, isActiveProfile, canSeePersonalDetails, allowedReturnUrl, safeError } from './apiGuards.js'

test('secretEquals: exact match only, never throws on odd input', () => {
  expect(secretEquals('abc123', 'abc123')).toBe(true)
  expect(secretEquals('abc123', 'abc124')).toBe(false)
  expect(secretEquals('abc', 'abc123')).toBe(false)
  expect(secretEquals('', '')).toBe(true)
  expect(secretEquals(undefined, 'x')).toBe(false)
  expect(secretEquals('x', undefined)).toBe(false)
  expect(secretEquals(null, null)).toBe(false)
})

test('isActiveProfile: only status active may act', () => {
  expect(isActiveProfile({ status: 'active' })).toBe(true)
  expect(isActiveProfile({ status: 'pending_invite' })).toBe(false)
  expect(isActiveProfile({ status: 'suspended' })).toBe(false)
  expect(isActiveProfile({})).toBe(false)
  expect(isActiveProfile(null)).toBe(false)
})

test('canSeePersonalDetails mirrors the sensitiveFields rule', () => {
  expect(canSeePersonalDetails({ role: 'owner' }, {})).toBe(true)
  expect(canSeePersonalDetails({ role: 'admin' }, { personal_details: 'none' })).toBe(true)
  expect(canSeePersonalDetails({ role: 'staff' }, { personal_details: 'view' })).toBe(true)
  expect(canSeePersonalDetails({ role: 'staff' }, { personal_details: 'none' })).toBe(false)
  expect(canSeePersonalDetails({ role: 'staff' }, {})).toBe(false)
  expect(canSeePersonalDetails({ role: 'manager' }, {})).toBe(true)
  expect(canSeePersonalDetails({ role: 'volunteer' }, { personal_details: 'none' })).toBe(false)
  expect(canSeePersonalDetails(null, {})).toBe(false)
})

test('allowedReturnUrl: our hosts and the request origin pass, everything else falls back', () => {
  const fb = 'https://app.launchsession.co.uk/?tab=settings'
  expect(allowedReturnUrl('https://app.launchsession.co.uk/?ok=1', fb)).toBe('https://app.launchsession.co.uk/?ok=1')
  expect(allowedReturnUrl('https://www.launchsession.co.uk/x', fb)).toBe('https://www.launchsession.co.uk/x')
  expect(allowedReturnUrl('https://evil.example/phish', fb)).toBe(fb)
  expect(allowedReturnUrl('http://app.launchsession.co.uk/x', fb)).toBe(fb)
  expect(allowedReturnUrl('javascript:alert(1)', fb)).toBe(fb)
  expect(allowedReturnUrl('//evil.example/x', fb)).toBe(fb)
  expect(allowedReturnUrl('', fb)).toBe(fb)
  expect(allowedReturnUrl(undefined, fb)).toBe(fb)
  expect(allowedReturnUrl('https://preview-abc.vercel.app/?ok=1', fb, 'https://preview-abc.vercel.app')).toBe('https://preview-abc.vercel.app/?ok=1')
  expect(allowedReturnUrl('https://other.vercel.app/?ok=1', fb, 'https://preview-abc.vercel.app')).toBe(fb)
})

test('safeError: client gets the public message, never the internal detail', () => {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() }
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
  safeError(res, 500, 'Something went wrong', new Error('relation "children" does not exist'), 'test-route')
  expect(res.status).toHaveBeenCalledWith(500)
  expect(res.json).toHaveBeenCalledWith({ error: 'Something went wrong' })
  expect(spy).toHaveBeenCalled()
  spy.mockRestore()
})

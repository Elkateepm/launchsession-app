import { privacyUrl, LAUNCHSESSION_PRIVACY_URL } from './privacyLink'

test('the organisation privacy page wins when set', () => {
  expect(privacyUrl({ privacy_url: 'https://example.org/privacy' })).toBe('https://example.org/privacy')
})

test('falls back to the LaunchSession privacy page', () => {
  expect(privacyUrl(null)).toBe(LAUNCHSESSION_PRIVACY_URL)
  expect(privacyUrl({})).toBe(LAUNCHSESSION_PRIVACY_URL)
  expect(privacyUrl({ privacy_url: '  ' })).toBe(LAUNCHSESSION_PRIVACY_URL)
})

test('only https links are trusted', () => {
  expect(privacyUrl({ privacy_url: 'http://example.org/privacy' })).toBe(LAUNCHSESSION_PRIVACY_URL)
  expect(privacyUrl({ privacy_url: 'javascript:alert(1)' })).toBe(LAUNCHSESSION_PRIVACY_URL)
})

// Where "How we use your information" points on the public sign-up forms.
// An organisation's own privacy page wins; otherwise the published
// LaunchSession privacy page. Only https links an admin typed are trusted --
// anything else falls back rather than sending a parent somewhere odd.
export const LAUNCHSESSION_PRIVACY_URL = 'https://www.launchsession.co.uk/privacy.html'

export function privacyUrl(org) {
  const own = (org?.privacy_url || '').trim()
  return /^https:\/\/[^\s]+$/i.test(own) ? own : LAUNCHSESSION_PRIVACY_URL
}

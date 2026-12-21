import { redactUrl, beforeSend, shouldLoadAnalytics, initWebAnalytics } from './webAnalytics'

describe('redactUrl', () => {
  test.each([
    ['https://app.launchsession.co.uk/fees/9f8a7b6c5d4e3f2a1b0c', 'https://app.launchsession.co.uk/fees/:id'],
    ['https://app.launchsession.co.uk/update-details/abc?x=1#y', 'https://app.launchsession.co.uk/update-details/:id'],
    ['https://app.launchsession.co.uk/forms/livity-youth-edinburgh/3461d27f-aaaa-bbbb', 'https://app.launchsession.co.uk/forms/:id/:id'],
    ['https://app.launchsession.co.uk/register-child/riverside', 'https://app.launchsession.co.uk/register-child/:id'],
    ['https://app.launchsession.co.uk/volunteer/accept-invite?token=secret', 'https://app.launchsession.co.uk/volunteer/accept-invite'],
    ['https://app.launchsession.co.uk/dashboard?tab=people', 'https://app.launchsession.co.uk/dashboard'],
    ['https://www.launchsession.co.uk/', 'https://www.launchsession.co.uk/'],
    ['https://www.launchsession.co.uk/packages.html#plans', 'https://www.launchsession.co.uk/packages.html'],
    ['https://app.launchsession.co.uk/3461d27f-1234-5678-9abc-def012345678', 'https://app.launchsession.co.uk/:id'],
  ])('%s → %s', (input, out) => {
    expect(redactUrl(input)).toBe(out)
  })

  test('nothing is sent for an address that cannot be read', () => {
    expect(redactUrl('not a url')).toBeNull()
    expect(beforeSend({ type: 'pageview', url: 'nope' })).toBeNull()
  })

  test('beforeSend keeps the event and swaps the address', () => {
    expect(beforeSend({ type: 'pageview', url: 'https://app.launchsession.co.uk/unsubscribe/tok' }))
      .toEqual({ type: 'pageview', url: 'https://app.launchsession.co.uk/unsubscribe/:id' })
  })
})

describe('where analytics loads', () => {
  const fakeWindow = (hostname, extra = {}) => ({ location: { hostname }, document, ...extra })

  test('only on LaunchSession hosts, never in the installed app', () => {
    expect(shouldLoadAnalytics(fakeWindow('app.launchsession.co.uk'))).toBe(true)
    expect(shouldLoadAnalytics(fakeWindow('www.launchsession.co.uk'))).toBe(true)
    expect(shouldLoadAnalytics(fakeWindow('localhost'))).toBe(false)
    expect(shouldLoadAnalytics(fakeWindow('launchsession-abc.vercel.app'))).toBe(false)
    expect(shouldLoadAnalytics(fakeWindow('app.launchsession.co.uk', { Capacitor: { isNativePlatform: () => true } }))).toBe(false)
  })

  test('queues beforeSend before adding the script, once', () => {
    const win = fakeWindow('app.launchsession.co.uk')
    expect(initWebAnalytics(win)).toBe(true)
    expect(initWebAnalytics(win)).toBe(true)
    expect(document.querySelectorAll('script[data-ls-analytics]')).toHaveLength(1)
    expect(document.querySelector('script[data-ls-analytics]').getAttribute('src')).toBe('/_vercel/insights/script.js')
    expect(win.vaq[0][0]).toBe('beforeSend')
    expect(win.vaq[0][1]).toBe(beforeSend)
  })
})

import fs from 'fs'
import path from 'path'

// The script an organisation pastes into its own website. It is plain
// JavaScript with no build step, so it is loaded here the way a browser
// would load it: currentScript pointing at LaunchSession, fetch answering
// the config and the join.

const SOURCE = fs.readFileSync(path.join(__dirname, '../../public/embed/mailing-list.js'), 'utf8')
const CONFIG = {
  enabled: true, slug: 'riverside', org_name: 'Riverside Youth',
  primary_color: '#EC5428', secondary_color: '#16110E', logo_url: null,
  privacy_url: 'https://www.launchsession.co.uk/privacy.html',
  delay_seconds: 12, scroll_percent: 50, quiet_days: 30,
}

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve() }
const advance = async (ms) => { jest.advanceTimersByTime(ms); await flush() }

async function load({ config = CONFIG, joinOk = true } = {}) {
  jest.useFakeTimers()
  document.body.innerHTML = ''
  delete window.__launchSessionMailingPopup
  const script = document.createElement('script')
  script.src = 'https://app.launchsession.co.uk/embed/mailing-list.js'
  script.setAttribute('data-org', 'riverside')
  Object.defineProperty(document, 'currentScript', { value: script, configurable: true })
  global.fetch = jest.fn((url) => Promise.resolve({
    ok: url.includes('mailing_list_popup_config') ? true : joinOk,
    json: () => Promise.resolve(url.includes('mailing_list_popup_config') ? config : (joinOk ? { success: true } : { error: 'Nope.' })),
  }))
  // eslint-disable-next-line no-eval
  eval(SOURCE)
  await advance(0) // let the config fetch land
  return { script }
}

const host = () => document.querySelector('[data-launchsession-mailing-popup]')
const shadow = () => host()?.shadowRoot

beforeEach(() => { window.localStorage.clear() })
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks() })

test('appears after the delay with the same unticked consent tick as the sign-up page', async () => {
  await load()
  expect(host()).toBeNull()
  await advance(12000)
  expect(host()).not.toBeNull()
  const consent = shadow().querySelector('#ls-ml-consent')
  expect(consent.checked).toBe(false)
  expect(shadow().textContent).toContain(
    'Yes, I would like news and updates from Riverside Youth by email. I can unsubscribe at any time.')
  expect(shadow().querySelector('a').href).toBe('https://www.launchsession.co.uk/privacy.html')
})

test('closing quiets it for the quiet period, and it stays quiet on the next visit', async () => {
  await load()
  await advance(12000)
  shadow().querySelector('.close').click()
  expect(host()).toBeNull()
  const memory = JSON.parse(window.localStorage.getItem('launchsession-mailing-popup:riverside'))
  expect(memory.state).toBe('dismissed')
  expect(memory.until).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60 * 1000)

  await load()
  await advance(60000)
  expect(host()).toBeNull()
})

test('"Don\'t show this again" is permanent', async () => {
  await load()
  await advance(12000)
  shadow().querySelector('.never').click()
  expect(JSON.parse(window.localStorage.getItem('launchsession-mailing-popup:riverside')).state).toBe('never')
  await load()
  await advance(60000)
  expect(host()).toBeNull()
})

test('joining posts email and consent only, says check your inbox, and never asks again', async () => {
  await load()
  await advance(12000)
  shadow().querySelector('#ls-ml-email').value = 'sam@example.org'
  // Without the tick, nothing is sent.
  shadow().querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true }))
  expect(global.fetch).toHaveBeenCalledTimes(1) // config only
  expect(shadow().querySelector('.error').textContent).toMatch(/tick the box/)

  shadow().querySelector('#ls-ml-consent').checked = true
  shadow().querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true }))
  await advance(0)
  const [, init] = global.fetch.mock.calls[1]
  expect(JSON.parse(init.body)).toEqual({
    type: 'mailing_list_popup_join', slug: 'riverside', email: 'sam@example.org', consent: true, website: '',
  })
  expect(shadow().textContent).toContain('Check your inbox')
  expect(JSON.parse(window.localStorage.getItem('launchsession-mailing-popup:riverside')).state).toBe('joined')
})

test('a pop-up switched off in LaunchSession never appears', async () => {
  await load({ config: { enabled: false } })
  await advance(60000)
  expect(host()).toBeNull()
})

test('the consent sentence in the script matches the one the database stores', () => {
  const sql = fs.readFileSync(
    path.join(__dirname, '../../supabase/migrations/20261217170000_mailing_list_popup.sql'), 'utf8')
  expect(sql).toContain("format('Yes, I would like news and updates from %s by email. I can unsubscribe at any time.', v_org.name)")
  expect(SOURCE).toContain("'Yes, I would like news and updates from ' + orgName + ' by email. I can unsubscribe at any time.'")
})

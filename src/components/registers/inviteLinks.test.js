import { signupInviteUrl, inviteSessionId, inviteIsSelf, sessionWhen, inviteMessage, smsLink, parseEmails } from './inviteLinks'

const SID = '5a3b1e27-27a0-41d7-8652-3a57374f8259'
const session = { id: SID, title: 'Christmas meeting', session_date: '2026-12-10', start_time: '12:00:00', end_time: '14:00:00', location: 'Fulham Hub' }

test('the invite link names the organisation and the session id, nothing else', () => {
  expect(signupInviteUrl('https://app.launchsession.co.uk/', 'solidarity-sports', SID))
    .toBe(`https://app.launchsession.co.uk/register-child/solidarity-sports?s=${SID}`)
  // Not a session id: the plain sign-up form.
  expect(signupInviteUrl('https://x.test', 'club', 'not-an-id')).toBe('https://x.test/register-child/club')
})

test('the public form reads only a real session id from the link', () => {
  expect(inviteSessionId(`?s=${SID.toUpperCase()}`)).toBe(SID)
  expect(inviteSessionId('?s=1;drop')).toBeNull()
  expect(inviteSessionId('')).toBeNull()
})

test('the message says what, when and where, with the link', () => {
  expect(sessionWhen(session)).toBe('Thu 10 Dec · 12:00–14:00 · Fulham Hub')
  const text = inviteMessage({ orgName: 'Solidarity Sports', session, url: 'https://x.test/a' })
  expect(text).toBe('Hello from Solidarity Sports! Please sign your young person up for Christmas meeting (Thu 10 Dec · 12:00–14:00 · Fulham Hub) here: https://x.test/a')
})

test('a text message link needs a number and carries the message', () => {
  expect(smsLink('', 'hi')).toBeNull()
  expect(smsLink('0770', 'hi')).toBeNull()
  expect(smsLink('07700 900123', 'hi there')).toBe('sms:07700900123?&body=hi%20there')
  expect(smsLink('+44 7700 900123', 'x')).toBe('sms:+447700900123?&body=x')
})

test('email addresses can be typed with commas, spaces or new lines', () => {
  expect(parseEmails('A@x.com, b@y.org\nnope  a@x.com')).toEqual({ valid: ['a@x.com', 'b@y.org'], invalid: ['nope'] })
})

test('the 18-and-over link adds self=1, and the form reads it', () => {
  const url = signupInviteUrl('https://x.test', 'club', SID, { self: true })
  expect(url).toBe(`https://x.test/register-child/club?s=${SID}&self=1`)
  expect(inviteIsSelf(new URL(url).search)).toBe(true)
  expect(inviteIsSelf(`?s=${SID}`)).toBe(false)
  expect(signupInviteUrl('https://x.test', 'club', null, { self: true })).toBe('https://x.test/register-child/club?self=1')
  expect(inviteMessage({ orgName: 'Club', session, url: 'u', self: true })).toMatch(/^Hello from Club! Please sign yourself up for Christmas meeting/)
})

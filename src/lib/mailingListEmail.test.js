import fs from 'fs'
import path from 'path'
import { mailingListEmail, LINK_DAYS } from './mailingListEmail'

const URL = 'https://app.launchsession.co.uk/subscribe/riverside/confirm/3f2b6c1e-8a4d-4f5e-9b7a-1c2d3e4f5a6b'

test('the confirmation email carries the link, escapes what people typed, and greets them', () => {
  const m = mailingListEmail({ kind: 'confirm', orgName: 'Tom & Jerry <Club>', firstName: '<b>Sam</b> Lee', primaryColor: '#1E3A8A', confirmUrl: URL })
  expect(m.subject).toBe("Confirm you'd like news from Tom & Jerry <Club>")
  expect(m.html).toContain('Tom &amp; Jerry &lt;Club&gt;')
  expect(m.html).not.toContain('<Club>')
  expect(m.html).toContain('Hi &lt;b&gt;Sam&lt;/b&gt;,')
  expect(m.html.split(`href="${URL}"`).length - 1).toBe(2)
  expect(m.html).toContain('Yes, add me to the list')
  expect(m.html).toContain(`works for ${LINK_DAYS} days`)
  expect(m.html).not.toMatch(/unsubscribe/i)
})

test('the button text stays readable on a pale brand colour', () => {
  const pale = mailingListEmail({ kind: 'confirm', orgName: 'Sunny', primaryColor: '#FDE047', confirmUrl: URL })
  expect(pale.html).toMatch(/background:#FDE047;border-radius:99px;"><a [^>]*color:#0F172A/)
  const dark = mailingListEmail({ kind: 'confirm', orgName: 'Navy', primaryColor: '#1E3A8A', confirmUrl: URL })
  expect(dark.html).toMatch(/background:#1E3A8A;border-radius:99px;"><a [^>]*color:#FFFFFF/)
})

test('a confirmation email will not go out without a safe link', () => {
  expect(() => mailingListEmail({ kind: 'confirm', orgName: 'X', confirmUrl: '' })).toThrow()
  expect(() => mailingListEmail({ kind: 'confirm', orgName: 'X', confirmUrl: 'javascript:alert(1)' })).toThrow()
})

test('someone already on the list gets a note with nothing to click', () => {
  const m = mailingListEmail({ kind: 'already', orgName: 'Riverside Youth', firstName: '' })
  expect(m.subject).toBe("You're already on Riverside Youth's mailing list")
  expect(m.html).toContain('Hello,')
  expect(m.html).not.toContain('href=')
})

test('the email and the database agree on how long the link works', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261217120000_mailing_list_signup.sql'), 'utf8')
  expect(sql).toContain(`token_expires_at = case when v_kind = 'confirm' then now() + interval '${LINK_DAYS} days'`)
})

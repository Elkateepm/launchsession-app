import { MESSAGE_MAX, cleanSupportMessage, supportEmail } from './supportMessage'

const sender = { name: 'Sam Taylor', email: 'sam@example.org', orgName: 'Riverside', role: 'staff' }

test('needs a kind we know and something written', () => {
  expect(cleanSupportMessage({ kind: 'question', message: '  ' }).error).toBeTruthy()
  expect(cleanSupportMessage({ kind: 'constructor', message: 'Hello there' }).error).toBeTruthy()
  expect(cleanSupportMessage().error).toBeTruthy()
  expect(cleanSupportMessage({ kind: 'idea', message: ' Dark mode \u0000' })).toMatchObject({ kind: 'idea', message: 'Dark mode' })
})
test('caps long messages', () => {
  expect(cleanSupportMessage({ kind: 'idea', message: 'x'.repeat(9000) }).message).toHaveLength(MESSAGE_MAX)
})
test('the email says who sent it and cannot carry markup or extra header lines', () => {
  const asked = cleanSupportMessage({ kind: 'problem', message: '<img src=x>\nBcc: me@example.org', page: 'Registers' })
  const { subject, html } = supportEmail(asked, sender)
  expect(subject).toBe('Problem from Riverside: <img src=x> Bcc: me@example.org')
  expect(html).not.toContain('<img')
  expect(html).toContain('Sam Taylor, sam@example.org')
  expect(html).toContain('Registers')
})

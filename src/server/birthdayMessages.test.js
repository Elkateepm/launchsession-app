import { birthdayAlreadyError, claimBirthdayChannel } from './birthdayMessages'

const birthday = { year: 2026, date: '2026-12-12' }

class FakeBirthdayQuery {
  constructor(client) {
    this.client = client
    this.filters = {}
    this.pendingInsert = null
  }

  insert(row) {
    this.pendingInsert = row
    return this
  }

  select() {
    return this
  }

  eq(field, value) {
    this.filters[field] = value
    return this
  }

  async single() {
    const row = this.pendingInsert
    const duplicate = this.client.rows.some(r => (
      r.child_id === row.child_id
      && r.birthday_year === row.birthday_year
      && r.channel === row.channel
    ))
    if (duplicate) return { data: null, error: { code: '23505', message: 'duplicate key' } }
    const stored = { id: `row-${this.client.rows.length + 1}`, ...row }
    this.client.rows.push(stored)
    return { data: { id: stored.id }, error: null }
  }

  async maybeSingle() {
    const row = this.client.rows.find(r => Object.entries(this.filters).every(([field, value]) => r[field] === value))
    return { data: row || null, error: null }
  }
}

class FakeBirthdayClient {
  constructor() {
    this.rows = []
  }

  from(table) {
    expect(table).toBe('birthday_emails')
    return new FakeBirthdayQuery(this)
  }
}

const claim = (client, channel, sentByName) => claimBirthdayChannel(client, {
  orgId: 'org-1',
  childId: 'child-1',
  birthday,
  channel,
  status: channel === 'email' ? 'sending' : 'shared',
  sentAt: channel === 'whatsapp' ? '2026-12-10T22:00:00.000Z' : null,
  sentBy: 'user-1',
  sentByName,
})

test('email then WhatsApp are both recorded for the same birthday', async () => {
  const client = new FakeBirthdayClient()

  await expect(claim(client, 'email', 'Email Sender')).resolves.toMatchObject({ claim: { id: 'row-1' } })
  await expect(claim(client, 'whatsapp', 'WhatsApp Sender')).resolves.toMatchObject({ claim: { id: 'row-2' } })

  expect(client.rows.map(r => r.channel)).toEqual(['email', 'whatsapp'])
})

test('WhatsApp then email are both recorded for the same birthday', async () => {
  const client = new FakeBirthdayClient()

  await expect(claim(client, 'whatsapp', 'WhatsApp Sender')).resolves.toMatchObject({ claim: { id: 'row-1' } })
  await expect(claim(client, 'email', 'Email Sender')).resolves.toMatchObject({ claim: { id: 'row-2' } })

  expect(client.rows.map(r => r.channel)).toEqual(['whatsapp', 'email'])
})

test('a second email claim is refused with the prior email row', async () => {
  const client = new FakeBirthdayClient()
  await claim(client, 'email', 'First Sender')
  await claim(client, 'whatsapp', 'WhatsApp Sender')

  const result = await claim(client, 'email', 'Second Sender')

  expect(result).toMatchObject({
    already: true,
    prior: { channel: 'email', sent_by_name: 'First Sender' },
  })
  expect(client.rows.filter(r => r.channel === 'email')).toHaveLength(1)
  expect(birthdayAlreadyError('email')).toBe('A birthday email has already gone to this family.')
})

test('a second WhatsApp claim is refused with the prior WhatsApp row', async () => {
  const client = new FakeBirthdayClient()
  await claim(client, 'whatsapp', 'First Sender')
  await claim(client, 'email', 'Email Sender')

  const result = await claim(client, 'whatsapp', 'Second Sender')

  expect(result).toMatchObject({
    already: true,
    prior: { channel: 'whatsapp', sent_by_name: 'First Sender' },
  })
  expect(client.rows.filter(r => r.channel === 'whatsapp')).toHaveLength(1)
  expect(birthdayAlreadyError('whatsapp')).toBe('A birthday WhatsApp has already been opened for this family.')
})

import { birthdayAlreadyError, birthdayClaimRow, claimBirthdayChannel, parseBirthdayRecipient, resolveBirthdayRecipient } from './birthdayMessages'

const turning13 = {
  id: 'c9', first_name: 'Emmanuel', date_of_birth: '2013-12-12',
  parent_email: 'grace@example.org', parent_phone: '07700 900123',
  young_person_email: 'emmanuel@example.org', young_person_phone: '07700 900456',
}
const turning12 = { ...turning13, date_of_birth: '2014-12-12' }
const today = '2026-12-10'

describe('parseBirthdayRecipient', () => {
  test('defaults to parent, accepts the two kinds, refuses anything else', () => {
    expect(parseBirthdayRecipient(undefined)).toBe('parent')
    expect(parseBirthdayRecipient('')).toBe('parent')
    expect(parseBirthdayRecipient('parent')).toBe('parent')
    expect(parseBirthdayRecipient('young_person')).toBe('young_person')
    expect(parseBirthdayRecipient('child')).toBeNull()
    expect(parseBirthdayRecipient(42)).toBeNull()
  })
})

describe('resolveBirthdayRecipient', () => {
  test('parent email and WhatsApp resolve from the parent contacts', () => {
    expect(resolveBirthdayRecipient(turning13, { recipient: 'parent', channel: 'email', today }))
      .toMatchObject({ ok: true, recipient: 'parent', contacts: { emailAddress: 'grace@example.org' } })
    expect(resolveBirthdayRecipient(turning13, { recipient: 'parent', channel: 'whatsapp', today }))
      .toMatchObject({ ok: true, contacts: { phone: '07700 900123' } })
  })

  test('direct wishes resolve from the young person’s own contacts at 13+', () => {
    expect(resolveBirthdayRecipient(turning13, { recipient: 'young_person', channel: 'email', today }))
      .toMatchObject({ ok: true, recipient: 'young_person', contacts: { emailAddress: 'emmanuel@example.org' }, birthday: { age: 13 } })
    expect(resolveBirthdayRecipient(turning13, { recipient: 'young_person', channel: 'whatsapp', today }))
      .toMatchObject({ ok: true, contacts: { phone: '07700 900456' } })
  })

  test('the server refuses a direct wish below 13, whatever contacts exist', () => {
    expect(resolveBirthdayRecipient(turning12, { recipient: 'young_person', channel: 'whatsapp', today }))
      .toEqual({ ok: false, status: 400, error: 'Direct birthday messages are for young people turning 13 or older.' })
    expect(resolveBirthdayRecipient(turning12, { recipient: 'young_person', channel: 'email', today }).ok).toBe(false)
    // The parent route stays open at 12.
    expect(resolveBirthdayRecipient(turning12, { recipient: 'parent', channel: 'email', today }).ok).toBe(true)
  })

  test('missing contacts and out-of-window birthdays refuse plainly', () => {
    expect(resolveBirthdayRecipient({ ...turning13, young_person_email: '' }, { recipient: 'young_person', channel: 'email', today }).error)
      .toBe('There is no email address on file for this young person.')
    expect(resolveBirthdayRecipient({ ...turning13, young_person_phone: '020 7946 0958' }, { recipient: 'young_person', channel: 'whatsapp', today }).error)
      .toBe('There is no mobile on file for this young person for WhatsApp.')
    expect(resolveBirthdayRecipient(turning13, { recipient: 'parent', channel: 'email', today: '2026-11-01' }).error)
      .toBe('Birthday emails can be sent in the week of the birthday.')
    expect(resolveBirthdayRecipient(turning13, { recipient: 'cousin', channel: 'email', today }).ok).toBe(false)
  })
})

// A birthday_emails table with the real unique key: one row per
// (child, year, channel, recipient). The fake enforces it the way
// Postgres does, with a 23505 on a repeat claim.
function fakeBirthdayTable() {
  const rows = []
  const keyOf = r => `${r.child_id}:${r.birthday_year}:${r.channel}:${r.recipient}`
  return {
    rows,
    from() {
      return {
        insert(row) {
          return {
            select() {
              return {
                single: async () => {
                  if (rows.some(r => keyOf(r) === keyOf(row))) {
                    return { data: null, error: { code: '23505', message: 'duplicate key' } }
                  }
                  const stored = { id: `row-${rows.length + 1}`, ...row }
                  rows.push(stored)
                  return { data: stored, error: null }
                },
              }
            },
          }
        },
        select() {
          const filters = {}
          const chain = {
            eq(col, val) { filters[col] = val; return chain },
            maybeSingle: async () => ({
              data: rows.find(r => Object.entries(filters).every(([k, v]) => r[k] === v)) || null,
            }),
          }
          return chain
        },
      }
    },
  }
}

const claim = (over = {}) => ({
  orgId: 'o1', childId: 'c9', birthday: { year: 2026, date: '2026-12-12' },
  channel: 'email', recipient: 'parent', status: 'sending', sentBy: 'u1', sentByName: 'Sam Lee', ...over,
})

describe('claimBirthdayChannel', () => {
  test('parent email and direct WhatsApp both land; repeats of either are refused', async () => {
    const db = fakeBirthdayTable()
    expect((await claimBirthdayChannel(db, claim())).claim).toBeTruthy()
    expect((await claimBirthdayChannel(db, claim({ channel: 'whatsapp', recipient: 'young_person', status: 'shared' }))).claim).toBeTruthy()
    expect((await claimBirthdayChannel(db, claim({ channel: 'whatsapp', recipient: 'parent', status: 'shared' }))).claim).toBeTruthy()
    expect((await claimBirthdayChannel(db, claim({ recipient: 'young_person' }))).claim).toBeTruthy()

    const again = await claimBirthdayChannel(db, claim({ channel: 'whatsapp', recipient: 'young_person', status: 'shared' }))
    expect(again.already).toBe(true)
    expect(again.prior).toMatchObject({ channel: 'whatsapp', recipient: 'young_person' })
    expect(db.rows).toHaveLength(4)
  })

  test('claim rows carry the recipient and channel', () => {
    expect(birthdayClaimRow(claim({ channel: 'whatsapp', recipient: 'young_person', status: 'shared', sentAt: '2026-12-10T10:00:00Z' })))
      .toMatchObject({ org_id: 'o1', child_id: 'c9', birthday_year: 2026, channel: 'whatsapp', recipient: 'young_person', status: 'shared' })
  })

  test('already-sent errors name the channel and recipient', () => {
    expect(birthdayAlreadyError('email', 'parent')).toMatch(/gone to this family/)
    expect(birthdayAlreadyError('email', 'young_person')).toMatch(/directly to this young person/)
    expect(birthdayAlreadyError('whatsapp', 'young_person')).toMatch(/opened for this young person/)
  })
})

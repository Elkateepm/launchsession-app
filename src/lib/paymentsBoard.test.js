import {
  addDays, bankReference, cardReady, cleanBank, dueWords, groupByItem, hasBank, heroLine, matches, money,
  needsYou, openForChild, payLink, refundable, status, summary,
} from './paymentsBoard'

const TODAY = '2026-11-30'
const charge = (id, extra = {}) => ({
  id, child_id: 'kid1', title: 'Trip', charge_type: 'trip', amount: 20, paid_amount: 0, remaining: 20, due_date: null,
  status: 'unpaid', computed_status: 'unpaid', created_at: '2026-11-01T10:00:00Z', ...extra,
})
const tx = (id, extra = {}) => ({ id, amount: 10, payment_method: 'cash', transaction_type: 'payment', payment_date: TODAY, reconciled: false, ...extra })

describe('status', () => {
  test('by the London day, not the view', () => {
    // The view said unpaid (it compared with a UTC date); yesterday is overdue.
    expect(status(charge('a', { due_date: addDays(TODAY, -1) }), TODAY)).toBe('overdue')
    expect(status(charge('a', { due_date: TODAY }), TODAY)).toBe('unpaid')
  })
  test('part paid, paid, waived', () => {
    expect(status(charge('a', { paid_amount: 5, remaining: 15 }), TODAY)).toBe('part_paid')
    expect(status(charge('a', { paid_amount: 20, remaining: 0 }), TODAY)).toBe('paid')
    expect(status(charge('a', { status: 'waived' }), TODAY)).toBe('waived')
    expect(status(charge('a', { computed_status: 'waived', status: 'unpaid' }), TODAY)).toBe('waived')
  })
  test('part paid and late is overdue', () => {
    expect(status(charge('a', { paid_amount: 5, remaining: 15, due_date: '2026-11-01' }), TODAY)).toBe('overdue')
  })
  test('a free charge is paid', () => {
    expect(status(charge('a', { amount: 0, remaining: 0 }), TODAY)).toBe('paid')
  })
})

describe('dueWords', () => {
  test('near days in words', () => {
    expect(dueWords(null, TODAY)).toBe('No due date')
    expect(dueWords(TODAY, TODAY)).toBe('Due today')
    expect(dueWords('2026-12-01', TODAY)).toBe('Due tomorrow')
    expect(dueWords('2026-12-03', TODAY)).toBe('Due in 3 days')
    expect(dueWords('2026-11-29', TODAY)).toBe('1 day overdue')
    expect(dueWords('2026-11-20', TODAY)).toBe('10 days overdue')
    expect(dueWords('2026-12-25', TODAY)).toBe('Due 25 Dec')
  })
})

describe('summary', () => {
  const charges = [
    charge('a', { remaining: 20 }),
    charge('b', { child_id: 'kid2', due_date: '2026-11-01', paid_amount: 5, remaining: 15 }),
    charge('c', { child_id: 'kid3', status: 'waived', remaining: 20 }),
    charge('d', { child_id: 'kid4', paid_amount: 20, remaining: 0 }),
  ]
  const txs = [
    tx('t1', { amount: 20 }),
    tx('t2', { amount: 5, reconciled: true }),
    tx('t3', { amount: 3, transaction_type: 'refund' }),
    tx('t4', { amount: 7, payment_date: '2026-10-31', payment_method: 'card' }),
  ]
  const s = summary(charges, txs, TODAY)
  test('waived counts for nothing', () => {
    expect(s.outstanding).toBe(35)
    expect(s.owingCount).toBe(2)
  })
  test('overdue by London day', () => {
    expect(s.overdue).toBe(15)
    expect(s.lateCount).toBe(1)
  })
  test('this month nets refunds; last month left out', () => {
    expect(s.thisMonth).toBe(22)
  })
  test('cash still to bank', () => {
    expect(s.cashToBank).toBe(20)
    expect(s.cashCount).toBe(1)
  })
  test('hero line', () => {
    expect(heroLine(s)).toBe('£35.00 from 2 people')
    expect(heroLine(summary([], [], TODAY))).toBe('All paid up')
    expect(heroLine({ owingCount: 1, outstanding: 5 })).toBe('£5.00 from 1 person')
  })
})

describe('needsYou', () => {
  test('most urgent first, each charge once', () => {
    const items = needsYou({
      today: TODAY,
      charges: [
        charge('soon', { due_date: '2026-12-02' }),
        charge('late', { due_date: '2026-11-10' }),
        charge('later', { due_date: '2027-01-10' }),
        charge('over', { paid_amount: 30, remaining: 0 }),
        charge('waived-late', { due_date: '2026-11-10', status: 'waived' }),
      ],
      transactions: [tx('c1'), tx('c2', { amount: 5 })],
    })
    expect(items.map(i => i.kind)).toEqual(['overdue', 'overpaid', 'due_soon', 'cash'])
    expect(items[1].amount).toBe(10)
    expect(items[3]).toMatchObject({ count: 2, amount: 15 })
  })
  test('oldest overdue first', () => {
    const items = needsYou({ today: TODAY, charges: [charge('b', { due_date: '2026-11-20' }), charge('a', { due_date: '2026-11-02' })] })
    expect(items.map(i => i.charge.id)).toEqual(['a', 'b'])
  })
  test('part paid and due soon is not chased yet', () => {
    expect(needsYou({ today: TODAY, charges: [charge('a', { due_date: '2026-12-02', paid_amount: 5, remaining: 15 })] })).toEqual([])
  })
  test('set-up nudge only when money is owed and there is no way to pay', () => {
    const open = [charge('a')]
    expect(needsYou({ today: TODAY, charges: open, setup: { bank: false, cards: false } }).map(i => i.kind)).toEqual(['setup'])
    expect(needsYou({ today: TODAY, charges: open, setup: { bank: true, cards: false } })).toEqual([])
    expect(needsYou({ today: TODAY, charges: [], setup: { bank: false, cards: false } })).toEqual([])
  })
})

describe('groupByItem', () => {
  const charges = [
    charge('1', { child_id: 'k1', title: 'Thorpe Park', paid_amount: 20, remaining: 0 }),
    charge('2', { child_id: 'k2', title: 'Thorpe Park ', paid_amount: 5, remaining: 15 }),
    charge('3', { child_id: 'k3', title: 'thorpe park', status: 'waived' }),
    charge('4', { child_id: 'k1', title: 'Kit', charge_type: 'uniform', amount: 10, paid_amount: 10, remaining: 0 }),
    charge('5', { child_id: 'k4', title: 'Thorpe Park', paid_amount: 25, remaining: 0 }),
  ]
  const groups = groupByItem(charges, TODAY)
  test('same title, type and due date is one item', () => {
    expect(groups).toHaveLength(2)
    const trip = groups.find(g => g.title === 'Thorpe Park')
    expect(trip).toMatchObject({ count: 4, counted: 3, paid: 2, waived: 1, expected: 60, collected: 45, outstanding: 15, done: false })
    expect(trip.progress).toBeCloseTo(0.75)
  })
  test('unfinished items come before finished ones', () => {
    expect(groups.map(g => g.title)).toEqual(['Thorpe Park', 'Kit'])
    expect(groups[1].done).toBe(true)
  })
})

describe('refundable', () => {
  test('never more than the payment or what is still paid on the charge', () => {
    expect(refundable(tx('t', { amount: 20 }), charge('c', { paid_amount: 20 }))).toBe(20)
    expect(refundable(tx('t', { amount: 20 }), charge('c', { paid_amount: 8 }))).toBe(8)
    expect(refundable(tx('t', { amount: 20 }), charge('c', { paid_amount: 0 }))).toBe(0)
    expect(refundable(tx('t', { transaction_type: 'refund' }), charge('c', { paid_amount: 20 }))).toBe(0)
  })
})

describe('card and links', () => {
  const on = { configured: true, chargesEnabled: true }
  test('cards only when connected, open and at least £1', () => {
    expect(cardReady(on, charge('a'), TODAY)).toBe(true)
    expect(cardReady({ configured: true, chargesEnabled: false }, charge('a'), TODAY)).toBe(false)
    expect(cardReady({ configured: false, chargesEnabled: true }, charge('a'), TODAY)).toBe(false)
    expect(cardReady(on, charge('a', { remaining: 0.5 }), TODAY)).toBe(false)
    expect(cardReady(on, charge('a', { status: 'waived' }), TODAY)).toBe(false)
  })
  test('pay link', () => {
    expect(payLink('https://app.launchsession.co.uk/', 'abc')).toBe('https://app.launchsession.co.uk/fees/abc')
  })
})

describe('bank details', () => {
  test('tidies sort code and account number', () => {
    expect(cleanBank({ name: ' Riverside YC ', sortCode: '12 34 56', accountNumber: '1234 5678' }).value)
      .toEqual({ bank_account_name: 'Riverside YC', bank_sort_code: '12-34-56', bank_account_number: '12345678', bank_reference_hint: null })
  })
  test('says what is wrong', () => {
    expect(cleanBank({ name: 'X', sortCode: '1234', accountNumber: '12345678' }).error).toMatch(/6 numbers/)
    expect(cleanBank({ name: 'X', sortCode: '123456', accountNumber: '1234' }).error).toMatch(/8 numbers/)
    expect(cleanBank({ sortCode: '123456', accountNumber: '12345678' }).error).toMatch(/name on the account/)
    expect(cleanBank({ name: 'X', sortCode: '123456' }).error).toMatch(/both/)
  })
  test('empty is allowed (clears them)', () => {
    expect(cleanBank({}).value.bank_sort_code).toBeNull()
    expect(hasBank({ bank_sort_code: '12-34-56', bank_account_number: '12345678' })).toBe(true)
    expect(hasBank({ bank_sort_code: '12-34-56' })).toBe(false)
  })
  test('reference fits the 18 characters banks allow', () => {
    expect(bankReference({ title: 'Thorpe Park trip!' }, { first_name: 'Amara', last_name: 'Okafor' })).toBe('AMARA O THORPE PAR')
    expect(bankReference({ title: 'Kit' }, null)).toBe('KIT')
  })
})

test('openForChild: oldest due first, no due date last', () => {
  const list = openForChild([
    charge('x', { due_date: null }), charge('y', { due_date: '2026-12-10' }), charge('z', { due_date: '2026-12-01' }),
    charge('paid', { paid_amount: 20, remaining: 0 }), charge('other', { child_id: 'kid9' }),
  ], 'kid1', TODAY)
  expect(list.map(c => c.id)).toEqual(['z', 'y', 'x'])
})

test('money', () => {
  expect(money(1234.5)).toBe('£1,234.50')
  expect(money(null)).toBe('£0.00')
  expect(matches({ title: 'Kit' }, { first_name: 'Amara', last_name: 'Okafor' }, 'oka')).toBe(true)
  expect(matches({ title: 'Kit' }, null, 'trip')).toBe(false)
})

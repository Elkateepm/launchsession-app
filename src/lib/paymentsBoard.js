// The rules behind Office -> Payments, kept apart from the screens so they can
// be tested. Rows are payment_charge_balances (a charge with paid_amount,
// remaining and computed_status) and payment_transactions.
//
// Dates are YYYY-MM-DD London days (src/lib/today.js). The view works out
// "overdue" in the database; status() works it out again here from the same
// facts so a charge due yesterday reads as overdue even on a database that
// still compares with UTC.

const num = v => Number(v) || 0
const round2 = v => Math.round(v * 100) / 100

export const MIN_CARD_AMOUNT = 1 // pounds; Stripe's floor is 30p, £1 stops a typo going out

export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function daysBetween(from, to) {
  return Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000)
}

/** unpaid | part_paid | paid | overdue | waived | refunded, by the London calendar. */
export function status(charge, today) {
  if (!charge) return 'unpaid'
  if (charge.status === 'waived' || charge.computed_status === 'waived') return 'waived'
  if (charge.status === 'refunded' && num(charge.paid_amount) <= 0) return 'refunded'
  const paid = num(charge.paid_amount)
  if (num(charge.amount) - paid <= 0) return 'paid'
  if (charge.due_date && today && charge.due_date < today) return 'overdue'
  return paid > 0 ? 'part_paid' : 'unpaid'
}

export const isOpen = (charge, today) => ['unpaid', 'part_paid', 'overdue'].includes(status(charge, today))

/** Words for when a charge is due, from today's point of view. */
export function dueWords(dueDate, today) {
  if (!dueDate) return 'No due date'
  const d = daysBetween(today, dueDate)
  if (d === 0) return 'Due today'
  if (d === 1) return 'Due tomorrow'
  if (d > 1 && d < 7) return `Due in ${d} days`
  if (d === -1) return '1 day overdue'
  if (d < -1) return `${-d} days overdue`
  return `Due ${new Date(`${dueDate}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`
}

/** The money at a glance. Waived charges count for nothing; refunds come off what came in. */
export function summary(charges, transactions, today) {
  let outstanding = 0, overdue = 0
  const owing = new Set(), late = new Set()
  for (const c of charges) {
    const s = status(c, today)
    if (!['unpaid', 'part_paid', 'overdue'].includes(s)) continue
    const left = num(c.remaining)
    outstanding += left
    owing.add(c.child_id)
    if (s === 'overdue') { overdue += left; late.add(c.child_id) }
  }
  const month = today.slice(0, 7)
  let thisMonth = 0
  let cashToBank = 0, cashCount = 0
  for (const t of transactions) {
    const sign = t.transaction_type === 'refund' ? -1 : 1
    if ((t.payment_date || '').slice(0, 7) === month) thisMonth += sign * num(t.amount)
    if (t.payment_method === 'cash' && t.transaction_type !== 'refund' && !t.reconciled) { cashToBank += num(t.amount); cashCount += 1 }
  }
  return {
    outstanding: round2(outstanding), overdue: round2(overdue), thisMonth: round2(thisMonth),
    cashToBank: round2(cashToBank), cashCount, owingCount: owing.size, lateCount: late.size,
  }
}

/** One line for the banner. */
export function heroLine(s) {
  if (!s.owingCount) return 'All paid up'
  const who = s.owingCount === 1 ? '1 person' : `${s.owingCount} people`
  return `${money(s.outstanding)} from ${who}`
}

export function money(n) {
  const v = num(n)
  return `£${v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/**
 * What needs someone, most urgent first:
 *   overdue       charges past their due date with money left on them
 *   overpaid      more came in than was charged (two people paid, or card + cash)
 *   due_soon      due within the next 7 days and nothing paid
 *   cash          cash taken that nobody has said is banked
 *   setup         no way for families to pay you yet
 */
export function needsYou({ charges = [], transactions = [], today, setup = null }) {
  const items = []
  for (const c of charges) {
    const s = status(c, today)
    if (s === 'overdue') {
      items.push({ kind: 'overdue', key: `overdue:${c.id}`, charge: c, rank: 0, sort: c.due_date || '', amount: num(c.remaining) })
    } else if (s !== 'waived' && num(c.paid_amount) > num(c.amount) && num(c.amount) > 0) {
      items.push({ kind: 'overpaid', key: `overpaid:${c.id}`, charge: c, rank: 1, sort: c.created_at || '', amount: round2(num(c.paid_amount) - num(c.amount)) })
    } else if ((s === 'unpaid') && c.due_date && daysBetween(today, c.due_date) <= 7) {
      items.push({ kind: 'due_soon', key: `due:${c.id}`, charge: c, rank: 2, sort: c.due_date, amount: num(c.remaining) })
    }
  }
  const cash = transactions.filter(t => t.payment_method === 'cash' && t.transaction_type !== 'refund' && !t.reconciled)
  if (cash.length) {
    items.push({ kind: 'cash', key: 'cash', rank: 3, sort: '', count: cash.length, amount: round2(cash.reduce((s, t) => s + num(t.amount), 0)) })
  }
  if (setup && !setup.bank && !setup.cards && charges.some(c => isOpen(c, today))) {
    items.push({ kind: 'setup', key: 'setup', rank: 4, sort: '' })
  }
  return items.sort((a, b) => a.rank - b.rank || (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0))
}

/**
 * Charges grouped by what they are for ("Thorpe Park trip"), so a trip for
 * twenty reads as one line with a progress bar rather than twenty rows.
 */
export function groupByItem(charges, today) {
  const groups = new Map()
  for (const c of charges) {
    const key = `${(c.title || '').trim().toLowerCase()}|${c.charge_type || ''}|${c.due_date || ''}`
    if (!groups.has(key)) groups.set(key, { key, title: (c.title || '').trim() || 'Untitled', charge_type: c.charge_type, due_date: c.due_date || null, charges: [], latest: '' })
    const g = groups.get(key)
    g.charges.push(c)
    if ((c.created_at || '') > g.latest) g.latest = c.created_at || ''
  }
  return [...groups.values()].map(g => {
    let expected = 0, collected = 0, outstanding = 0, paid = 0, waived = 0, late = 0
    for (const c of g.charges) {
      const s = status(c, today)
      if (s === 'waived') { waived += 1; continue }
      expected += num(c.amount)
      collected += Math.min(num(c.paid_amount), num(c.amount))
      if (s === 'paid' || s === 'refunded') paid += 1
      else outstanding += num(c.remaining)
      if (s === 'overdue') late += 1
    }
    const counted = g.charges.length - waived
    return {
      ...g, count: g.charges.length, counted, paid, waived, late,
      expected: round2(expected), collected: round2(collected), outstanding: round2(outstanding),
      progress: expected > 0 ? Math.min(1, collected / expected) : 1,
      done: counted === paid,
    }
  }).sort((a, b) => (a.done - b.done) || (b.late - a.late) || (a.due_date && b.due_date ? (a.due_date < b.due_date ? -1 : 1) : a.due_date ? -1 : b.due_date ? 1 : 0) || (a.latest < b.latest ? 1 : -1))
}

/** Free-text search over the person's name and what the charge is for. */
export function matches(charge, child, q) {
  const s = (q || '').trim().toLowerCase()
  if (!s) return true
  const name = child ? `${child.first_name || ''} ${child.last_name || ''}`.toLowerCase() : ''
  return name.includes(s) || (charge.title || '').toLowerCase().includes(s)
}

/**
 * How much of a payment can still be given back. Refunds are separate rows
 * that don't point at the payment they undo, so the cap is the smaller of the
 * payment itself and what is still counted as paid on its charge. Without it,
 * refunding the same £20 twice took the charge below nothing.
 */
export function refundable(tx, charge) {
  if (!tx || tx.transaction_type === 'refund') return 0
  const left = charge ? num(charge.paid_amount) : num(tx.amount)
  return round2(Math.max(0, Math.min(num(tx.amount), left)))
}

/** Can a family pay this charge by card right now? */
export function cardReady(connect, charge, today) {
  return !!(connect && connect.configured && connect.chargesEnabled && charge && isOpen(charge, today) && num(charge.remaining) >= MIN_CARD_AMOUNT)
}

export function payLink(origin, token) {
  return `${String(origin || '').replace(/\/+$/, '')}/fees/${token}`
}

/** UK bank details: sort code as 12-34-56, account number 8 digits. Returns { value, error }. */
export function cleanBank({ name, sortCode, accountNumber, hint }) {
  const sc = String(sortCode || '').replace(/\D/g, '')
  const an = String(accountNumber || '').replace(/\D/g, '')
  const out = {
    bank_account_name: String(name || '').trim() || null,
    bank_sort_code: sc ? `${sc.slice(0, 2)}-${sc.slice(2, 4)}-${sc.slice(4, 6)}` : null,
    bank_account_number: an || null,
    bank_reference_hint: String(hint || '').trim() || null,
  }
  if (sc && sc.length !== 6) return { error: 'A sort code is 6 numbers, like 12-34-56.' }
  if (an && an.length !== 8) return { error: 'An account number is 8 numbers.' }
  if ((sc || an) && !out.bank_account_name) return { error: 'Add the name on the account, so families know they have it right.' }
  if (!!sc !== !!an) return { error: 'Add both the sort code and the account number.' }
  return { value: out }
}

export const hasBank = s => !!(s && s.bank_sort_code && s.bank_account_number)

/** The reference families should use, so a transfer can be matched to the right person. */
export function bankReference(charge, child) {
  const name = child ? `${child.first_name || ''} ${(child.last_name || '').slice(0, 1)}`.trim() : ''
  const what = (charge?.title || '').trim()
  return `${name} ${what}`.trim().toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').slice(0, 18)
}

/** Every open charge for one person, oldest due first; for "Record a payment" without a charge in hand. */
export function openForChild(charges, childId, today) {
  return charges.filter(c => c.child_id === childId && isOpen(c, today))
    .sort((a, b) => (a.due_date || '9999') < (b.due_date || '9999') ? -1 : 1)
}

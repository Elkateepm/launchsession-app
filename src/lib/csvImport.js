// CSV donation import: parsing, header mapping and preview classification.
// The server RPC re-checks duplicates and validity; this preview exists so
// nobody imports blind.

export const IMPORT_FIELDS = [
  { key: 'donor_name', label: 'Donor name', required: false },
  { key: 'email', label: 'Email', required: false },
  { key: 'amount', label: 'Amount (£)', required: true },
  { key: 'date', label: 'Date', required: true },
  { key: 'method', label: 'Method', required: false },
  { key: 'reference', label: 'Reference', required: false },
  { key: 'notes', label: 'Notes', required: false },
]

export const IMPORT_TEMPLATE = 'donor_name,email,amount,date,method,reference,notes\nJane Smith,jane@example.org,25.00,2026-12-01,cash,,\n'

// Minimal RFC-4180-ish parser: quoted cells, escaped quotes, CRLF.
export function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  const src = String(text || '').replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++ } else quoted = false
      } else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some(c => c.trim() !== '')) rows.push(row)
      row = []
    } else cell += ch
  }
  row.push(cell)
  if (row.some(c => c.trim() !== '')) rows.push(row)
  if (!rows.length) return { headers: [], rows: [] }
  const headers = rows[0].map(h => h.trim())
  return { headers, rows: rows.slice(1) }
}

const HEADER_HINTS = {
  donor_name: ['donor', 'name', 'supporter', 'payer'],
  email: ['email', 'e-mail'],
  amount: ['amount', 'value', 'gift', 'total', '£'],
  date: ['date', 'when'],
  method: ['method', 'payment', 'type'],
  reference: ['reference', 'ref', 'id'],
  notes: ['notes', 'note', 'comment', 'message'],
}

export function guessMapping(headers) {
  const mapping = {}
  const used = new Set()
  IMPORT_FIELDS.forEach(f => {
    const idx = headers.findIndex((h, i) => !used.has(i) && HEADER_HINTS[f.key].some(hint => h.toLowerCase().includes(hint)))
    mapping[f.key] = idx >= 0 ? idx : -1
    if (idx >= 0) used.add(idx)
  })
  return mapping
}

const METHODS = { cash: 'cash', card: 'card', 'bank transfer': 'bank_transfer', bank_transfer: 'bank_transfer', cheque: 'cheque', check: 'cheque', 'direct debit': 'other', other: 'other' }

export function normaliseRow(cells, mapping) {
  const get = (key) => {
    const i = mapping[key]
    return i >= 0 && i < cells.length ? String(cells[i]).trim() : ''
  }
  const amount = Number(get('amount').replace(/[£,]/g, ''))
  let date = get('date')
  const uk = date.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (uk) date = `${uk[3]}-${uk[2].padStart(2, '0')}-${uk[1].padStart(2, '0')}`
  const method = METHODS[get('method').toLowerCase()] || 'other'
  return {
    donor_name: get('donor_name'),
    email: get('email').toLowerCase(),
    amount: Number.isFinite(amount) ? amount : '',
    date,
    method,
    reference: get('reference'),
    notes: get('notes'),
  }
}

export function rowProblem(row, today) {
  if (row.amount === '' || !(Number(row.amount) > 0)) return 'Amount is missing or not a number'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return 'Date needs to be YYYY-MM-DD or DD/MM/YYYY'
  if (row.date > today) return 'Date is in the future'
  if (!row.donor_name && !row.email) return 'Donor name or email is needed'
  return ''
}

export function duplicateKey(row) {
  return `${(row.email || row.donor_name || '').toLowerCase()}|${row.date}|${Number(row.amount).toFixed(2)}|${row.reference || ''}`
}

// Classifies preview rows against donations already in the ledger (same
// donor+date+amount+reference rule the server applies) and against each
// other, so a file with internal duplicates shows them before import.
export function previewRows(rows, existingDonations, today) {
  const seen = new Set((existingDonations || []).map(d => duplicateKey({
    email: d.supporter_email || '', donor_name: d.donor_name, date: d.donation_date, amount: d.amount, reference: d.reference || '',
  })))
  return rows.map(row => {
    const problem = rowProblem(row, today)
    if (problem) return { row, state: 'invalid', problem }
    const key = duplicateKey(row)
    if (seen.has(key)) return { row, state: 'duplicate', problem: '' }
    seen.add(key)
    return { row, state: 'new', problem: '' }
  })
}

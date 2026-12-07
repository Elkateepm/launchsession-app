import { parseCsv, guessMapping, normaliseRow, previewRows } from './csvImport'

test('parses quoted cells and CRLF', () => {
  const { headers, rows } = parseCsv('donor_name,amount,notes\r\n"Smith, Jane",25,"said ""thanks"""\r\n')
  expect(headers).toEqual(['donor_name', 'amount', 'notes'])
  expect(rows).toEqual([['Smith, Jane', '25', 'said "thanks"']])
})

test('guesses header mapping from common spreadsheet labels', () => {
  const m = guessMapping(['Donor', 'Email address', 'Gift amount', 'Date received', 'Payment type', 'Ref'])
  expect(m).toMatchObject({ donor_name: 0, email: 1, amount: 2, date: 3, method: 4, reference: 5 })
})

test('normalises UK dates, pounds and methods', () => {
  const row = normaliseRow(['Jane Smith', 'JANE@Test.Invalid', '£1,250.50', '01/12/2026', 'Bank transfer', 'R1', ''], guessMapping(['donor_name', 'email', 'amount', 'date', 'method', 'reference', 'notes']))
  expect(row).toMatchObject({ amount: 1250.5, date: '2026-12-01', method: 'bank_transfer', email: 'jane@test.invalid' })
})

test('preview classifies new, duplicate and invalid rows', () => {
  const today = '2026-12-07'
  const existing = [{ donor_name: 'Jane Smith', supporter_email: 'jane@test.invalid', donation_date: '2026-12-01', amount: 25, reference: '' }]
  const rows = [
    { donor_name: 'Jane Smith', email: 'jane@test.invalid', amount: 25, date: '2026-12-01', method: 'cash', reference: '', notes: '' },
    { donor_name: 'Tom Baker', email: '', amount: 10, date: '2026-12-02', method: 'cash', reference: '', notes: '' },
    { donor_name: 'Tom Baker', email: '', amount: 10, date: '2026-12-02', method: 'cash', reference: '', notes: '' },
    { donor_name: '', email: '', amount: '', date: 'not-a-date', method: 'other', reference: '', notes: '' },
  ]
  const out = previewRows(rows, existing, today)
  expect(out.map(r => r.state)).toEqual(['duplicate', 'new', 'duplicate', 'invalid'])
})

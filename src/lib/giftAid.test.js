import { reclaimFor, reclaimTotal, splitDonorName, buildGiftAidScheduleCsv, giftAidDeclarationText } from './giftAid'

describe('Gift Aid reclaim', () => {
  test('is 25% of the donation, rounded to pence', () => {
    expect(reclaimFor(100)).toBe(25)
    expect(reclaimFor(10.5)).toBe(2.63)
    expect(reclaimFor(0)).toBe(0)
    expect(reclaimFor('abc')).toBe(0)
  })
  test('totals per-gift rounding, not rounding of the total', () => {
    // 3 × £0.10 gifts reclaim 3 × £0.03 = £0.09, not 25% of £0.30 (£0.08).
    expect(reclaimTotal([0.1, 0.1, 0.1])).toBe(0.09)
  })
})

describe('HMRC schedule', () => {
  test('splits donor names for the schedule columns', () => {
    expect(splitDonorName('Jane Mary Smith')).toEqual({ first: 'Jane Mary', last: 'Smith' })
    expect(splitDonorName('Prince')).toEqual({ first: 'Prince', last: '' })
    expect(splitDonorName('')).toEqual({ first: '', last: '' })
  })
  test('builds the GOV.UK schedule columns with overseas handling', () => {
    const csv = buildGiftAidScheduleCsv([
      { donor_name: 'Jane Smith', address_line1: '1 High Street', postcode: 'SW1A 1AA', country: 'GB', donation_date: '2026-12-01', amount: 50 },
      { donor_name: 'Hans Weber', address_line1: 'Hauptstr 2', postcode: '10115', country: 'DE', donation_date: '2026-12-02', amount: 20 },
    ])
    const lines = csv.split('\n')
    expect(lines[0]).toBe('Title,First name,Last name,House name or number,Postcode,Aggregated donations,Sponsored event,Donation date,Amount,Overseas')
    expect(lines[1]).toContain('Jane,Smith,1 High Street,SW1A 1AA')
    expect(lines[1]).toContain('2026-12-01,50.00,')
    expect(lines[2]).toContain('Hans,Weber,Hauptstr 2,,')
    expect(lines[2].endsWith(',X')).toBe(true)
  })
  test('quotes cells containing commas', () => {
    const csv = buildGiftAidScheduleCsv([
      { donor_name: 'Jane Smith', address_line1: 'Flat 2, 1 High Street', postcode: 'SW1A 1AA', country: 'GB', donation_date: '2026-12-01', amount: 5 },
    ])
    expect(csv).toContain('"Flat 2, 1 High Street"')
  })
})

describe('declaration wording', () => {
  test('names the charity and the tax responsibility', () => {
    const text = giftAidDeclarationText('Riverside Youth Club')
    expect(text).toContain('Riverside Youth Club')
    expect(text).toContain('UK taxpayer')
    expect(text).toContain('past 4 years')
  })
})

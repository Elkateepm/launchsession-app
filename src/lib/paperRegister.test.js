import { spareLines,
  londonIso, londonHHMM, sheetDates, defaultTimes, entryFromAttendance, entryProblem, patchFor,
  paperChanges, saveBatches, correctionRows, earliestIn, paperSheetFolder, printSheetHtml, sheetBrand, PAPER_ABSENCE, PAPER_NOTE,
} from './paperRegister'

const winter = { id: 's1', session_date: '2026-12-04', start_time: '18:00:00', end_time: '20:30:00' }
const summer = { ...winter, session_date: '2026-07-03' }
const late = { ...winter, start_time: '22:00', end_time: '01:00', end_date: '2026-12-05' }
const row = (id, att) => ({ child: { id, first_name: id }, att })

describe('London times', () => {
  test('GMT and BST wall-clock times become the right instants', () => {
    expect(londonIso('2026-12-04', '18:00')).toBe('2026-12-04T18:00:00.000Z')
    expect(londonIso('2026-07-03', '18:00')).toBe('2026-07-03T17:00:00.000Z')
    expect(londonHHMM('2026-07-03T17:00:00.000Z')).toBe('18:00')
  })
  test('nonsense in, null out', () => {
    expect(londonIso('2026-12-04', '25:00')).toBe(null)
    expect(londonIso('', '18:00')).toBe(null)
    expect(londonHHMM(null)).toBe('')
  })
  test('a session past midnight takes early out-times on its end date', () => {
    expect(sheetDates(late)).toEqual({ inDate: '2026-12-04', outDate: '2026-12-05', crosses: true })
    expect(defaultTimes(winter)).toEqual({ in: '18:00', out: '20:30' })
  })
})

describe('entries', () => {
  test('read back from what the register already says', () => {
    expect(entryFromAttendance({ status: 'signed_out', signed_in_at: '2026-12-04T18:05:00Z', signed_out_at: '2026-12-04T20:31:00Z' })).toEqual({ kind: 'in_out', in: '18:05', out: '20:31' })
    expect(entryFromAttendance({ status: 'absent' }).kind).toBe('absent')
    expect(entryFromAttendance({ status: 'expected' }).kind).toBe(null)
  })
  test('times are checked', () => {
    expect(entryProblem({ kind: 'in', in: '' }, winter)).toMatch(/arrived/)
    expect(entryProblem({ kind: 'in_out', in: '18:00', out: '' }, winter)).toMatch(/left/)
    expect(entryProblem({ kind: 'in_out', in: '19:00', out: '18:00' }, winter)).toMatch(/before they arrived/)
    expect(entryProblem({ kind: 'in_out', in: '22:00', out: '00:30' }, late)).toBe(null)
    expect(entryProblem({ kind: 'absent' }, winter)).toBe(null)
  })
})

describe('patches', () => {
  test('in and out on the session date, marked as from paper', () => {
    const p = patchFor({ kind: 'in_out', in: '18:00', out: '20:30' }, { id: 'a', status: 'expected' }, summer, 'u1')
    expect(p).toMatchObject({ status: 'signed_out', signed_in_at: '2026-07-03T17:00:00.000Z', signed_out_at: '2026-07-03T19:30:00.000Z', signed_in_by: 'u1', signed_out_by: 'u1', collection_note: PAPER_NOTE, absence_reason: null })
  })
  test('out after midnight lands on the next day', () => {
    expect(patchFor({ kind: 'in_out', in: '22:00', out: '00:45' }, null, late, 'u1').signed_out_at).toBe('2026-12-05T00:45:00.000Z')
  })
  test('keeps who signed them in, and an existing collection note', () => {
    const att = { id: 'a', status: 'signed_in', signed_in_at: '2026-12-04T18:05:00Z', signed_in_by: 'door', collection_note: 'Nan' }
    expect(patchFor({ kind: 'in_out', in: '18:05', out: '20:00' }, att, winter, 'u1')).toMatchObject({ signed_in_by: 'door', signed_out_by: 'u1', collection_note: 'Nan' })
  })
  test('absent clears times; in-only clears the departure', () => {
    expect(patchFor({ kind: 'absent' }, { id: 'a', status: 'expected' }, winter, 'u1')).toMatchObject({ status: 'absent', absence_reason: PAPER_ABSENCE, signed_in_at: null })
    expect(patchFor({ kind: 'in', in: '18:10' }, { id: 'a', status: 'expected' }, winter, 'u1')).toMatchObject({ status: 'signed_in', signed_out_at: null })
  })
  test('nothing to save when the sheet agrees with the register', () => {
    const att = { id: 'a', status: 'signed_out', signed_in_at: '2026-12-04T18:00:00Z', signed_out_at: '2026-12-04T20:30:00Z' }
    expect(patchFor({ kind: 'in_out', in: '18:00', out: '20:30' }, att, winter, 'u1')).toBe(null)
    expect(patchFor({ kind: 'absent' }, { status: 'absent' }, winter, 'u1')).toBe(null)
    expect(patchFor({ kind: null }, null, winter, 'u1')).toBe(null)
  })
})

describe('saving', () => {
  const rows = [
    row('c1', { id: 'a1', status: 'expected' }), row('c2', { id: 'a2', status: 'expected' }),
    row('c3', { id: 'a3', status: 'expected' }), row('c4', null), row('c5', { id: 'a5', status: 'expected' }), row('c6', { id: 'a6', status: 'expected' }),
  ]
  const entries = {
    c1: { kind: 'in_out', in: '18:00', out: '20:30' }, c2: { kind: 'in_out', in: '18:00', out: '20:30' },
    c3: { kind: 'absent' }, c4: { kind: 'in_out', in: '18:20', out: '20:30' }, c5: { kind: 'in', in: '' }, c6: { kind: null },
  }
  const { changes, problems } = paperChanges({ rows, entries, session: winter, userId: 'u1' })

  test('only real changes, problems reported by name', () => {
    expect(changes.map(c => c.child.id)).toEqual(['c1', 'c2', 'c3', 'c4'])
    expect(problems.map(p => p.child.id)).toEqual(['c5'])
  })
  test('identical patches share one update; new people are one insert', () => {
    const { updates, inserts } = saveBatches(changes, { orgId: 'o', sessionId: 's1' })
    expect(updates.map(u => u.ids)).toEqual([['a1', 'a2'], ['a3']])
    expect(inserts).toEqual([expect.objectContaining({ org_id: 'o', session_id: 's1', child_id: 'c4', status: 'signed_out' })])
  })
  test('a closed register logs each change as a correction', () => {
    const rowsOut = correctionRows(changes, { orgId: 'o', sessionId: 's1', userId: 'u1' })
    expect(rowsOut[0]).toMatchObject({ attendance_id: 'a1', previous_status: 'expected', new_status: 'signed_out', reason: 'Typed up from the paper register', corrected_by: 'u1' })
    expect(rowsOut[3].attendance_id).toBe(null)
  })
  test('earliest arrival and the photo folder', () => {
    expect(earliestIn(changes)).toBe('2026-12-04T18:00:00.000Z')
    expect(paperSheetFolder('o', 's1')).toBe('o/registers/s1')
  })
})

describe('printed sheet', () => {
  const org = { name: 'Livity & Co', logo_url: 'https://x.supabase.co/storage/v1/object/public/org-logos/l.png', primary_color: '#E05A2B' }
  const html = printSheetHtml({ session: { ...winter, title: 'Club <b>', location: 'Hall' }, org, brand: { primary: '#E05A2B', ink: '#B23E14', base: '#9A3412' }, people: [
    { first_name: 'Zed', last_name: 'Adams' }, { first_name: 'Amy', last_name: 'Zane', allergies: 'nuts' },
  ], blankLines: 2 })
  test('everyone expected, surname order, medical flag, blank lines', () => {
    expect(html.indexOf('Zed')).toBeLessThan(html.indexOf('Amy'))
    expect(html).toContain('⚕ medical')
    expect((html.match(/<tr[ >]/g) || []).length).toBe(1 + 2 + 2)
    expect(html).toContain('18:00–20:30')
  })
  test('branded: logo, band in the brand colour, colours kept when printing', () => {
    expect(html).toContain('src="https://x.supabase.co/storage/v1/object/public/org-logos/l.png"')
    expect(html).toContain('background:#9A3412')
    expect(html).toContain('print-color-adjust:exact')
    expect(html).toContain('border-top:3px solid #E05A2B')
  })
  test('escapes names and titles, and prints no medical detail', () => {
    expect(html).toContain('Club &lt;b&gt;')
    expect(html).toContain('Livity &amp; Co')
    expect(html).not.toContain('nuts')
  })
  test('fills a page with spare lines by default, never fewer than 10', () => {
    expect(spareLines(0)).toBe(25)
    expect(spareLines(5)).toBe(20)
    expect(spareLines(40)).toBe(10)
    const sheet = printSheetHtml({ session: winter, org, people: [{ first_name: 'A', last_name: 'B' }] })
    expect((sheet.match(/<tr class="blank">/g) || []).length).toBe(24)
    expect(sheet).toContain('24 spare lines')
  })
  test('spare lines can be added or removed on screen, and the controls do not print', () => {
    const controls = html.slice(html.indexOf('class="no-print"'), html.indexOf('<div class="band">'))
    for (const call of ['lines(-5)', 'lines(5)', 'lines(10)', 'window.print()']) expect(controls).toContain(call)
    expect(html).toContain("querySelectorAll('tr.blank')")
    expect(html).toContain('@media print{.no-print{display:none!important}')
  })
  test('no logo: initials; unsafe logo URLs and colours are not used', () => {
    const b = sheetBrand({ name: 'Leith Youth Club', logo_url: 'javascript:alert(1)', primary_color: 'red;}' })
    expect(b).toMatchObject({ logo: '', initials: 'LY', primary: '#1B9AAA' })
    expect(printSheetHtml({ session: winter, org: { name: 'Leith Youth Club' }, people: [] })).toContain('>LY<')
  })
})

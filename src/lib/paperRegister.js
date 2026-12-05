import { withAlpha } from './withAlpha'

// Typing up a paper register after the session.
//
// When the door is too busy for a phone (or there is no signal), staff tick a
// printed sheet and enter it afterwards. The photo of the sheet is kept with
// the register as evidence; the people are entered here by hand. Nothing is
// read from the photo automatically: that would send a page of children's
// names to an AI service, which this app does not do.
//
// The rules are pure so they can be tested: times are London wall-clock times
// on the session's own date, and only rows that actually change are saved.

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/
export const hhmm = t => (t ? String(t).slice(0, 5) : '')
export const isTime = t => HHMM.test(String(t || ''))

const londonParts = d => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(d).map(p => [p.type, p.value]))

// A London wall-clock time on a date, as an ISO instant. Works across BST/GMT
// by measuring London's offset at that moment rather than assuming one.
export function londonIso(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || !isTime(time)) return null
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const wanted = Date.UTC(y, m - 1, d, hh, mm)
  let guess = wanted
  for (let i = 0; i < 2; i++) {
    const p = londonParts(new Date(guess))
    const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute)
    guess += wanted - shown
  }
  return new Date(guess).toISOString()
}

// HH:MM in London for an instant, or ''.
export function londonHHMM(iso) {
  if (!iso) return ''
  const p = londonParts(new Date(iso))
  return `${p.hour}:${p.minute}`
}

// The day the sheet's times belong to. A session that crosses midnight takes
// its out-times on end_date when they are earlier than the start.
export function sheetDates(session) {
  const start = session?.session_date || null
  const crosses = !!(session?.start_time && session?.end_time && hhmm(session.end_time) < hhmm(session.start_time))
  const tomorrow = start && crosses ? new Date(Date.parse(start + 'T12:00:00Z') + 86400000) : null
  const next = tomorrow ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(tomorrow) : start
  return { inDate: start, outDate: crosses ? (session.end_date > start ? session.end_date : next) : start, crosses }
}

export function defaultTimes(session) {
  return { in: hhmm(session?.start_time) || '', out: hhmm(session?.end_time) || '' }
}

// What the register already says for someone, as a paper entry.
export function entryFromAttendance(att) {
  if (!att) return { kind: null }
  if (att.status === 'signed_out') return { kind: 'in_out', in: londonHHMM(att.signed_in_at), out: londonHHMM(att.signed_out_at) }
  if (att.status === 'signed_in') return { kind: 'in', in: londonHHMM(att.signed_in_at), out: '' }
  if (att.status === 'absent') return { kind: 'absent' }
  return { kind: null }
}

// A problem with one entry, or null.
export function entryProblem(entry, session) {
  if (!entry?.kind || entry.kind === 'absent') return null
  if (!isTime(entry.in)) return 'Add the time they arrived.'
  if (entry.kind === 'in_out') {
    if (!isTime(entry.out)) return 'Add the time they left.'
    const { crosses } = sheetDates(session)
    if (!crosses && entry.out < entry.in) return 'They left before they arrived.'
  }
  return null
}

// Keep the exact original instant when a minute field hasn't changed. Entering
// a departure must not round a live arrival or move it to a different day.
export function patchFor(entry, att, session) {
  if (!entry?.kind || entryProblem(entry, session)) return null
  const now = entryFromAttendance(att)
  if (now.kind === entry.kind && (entry.kind === 'absent'
    || (now.in === entry.in && (entry.kind === 'in' || now.out === entry.out)))) return null
  if (entry.kind === 'absent') return { status: 'absent', signed_in_at: null, signed_out_at: null }
  const { inDate, outDate, crosses } = sheetDates(session)
  const arrivalDay = crosses && entry.in <= hhmm(session.end_time) ? outDate : inDate
  const departureDay = crosses && entry.out < entry.in ? outDate : arrivalDay
  return {
    status: entry.kind === 'in' ? 'signed_in' : 'signed_out',
    signed_in_at: now.in === entry.in ? att.signed_in_at : londonIso(arrivalDay, entry.in),
    signed_out_at: entry.kind === 'in' ? null : now.out === entry.out ? att.signed_out_at : londonIso(departureDay, entry.out),
  }
}

// rows: [{ child, att }]; entries: { [childId]: entry }.
// Returns { changes: [{ child, att, patch }], problems: [{ child, problem }] }.
export function paperChanges({ rows, entries, session }) {
  const changes = []
  const problems = []
  rows.forEach(({ child, att }) => {
    const entry = entries[child.id]
    if (!entry?.kind) return
    const original = entryFromAttendance(att)
    if (entry.kind === original.kind && entry.in === original.in && entry.out === original.out) return
    const problem = entryProblem(entry, session)
    if (problem) { problems.push({ child, problem }); return }
    const patch = patchFor(entry, att, session)
    if (patch?.signed_out_at && Date.parse(patch.signed_out_at) < Date.parse(patch.signed_in_at)) {
      problems.push({ child, problem: 'They left before they arrived.' })
      return
    }
    if (patch) changes.push({ child, att, patch })
  })
  return { changes, problems }
}

// Send the original marks too. If another device changed one while the
// sheet was open, the database rejects the batch instead of overwriting it.
export function paperEntries(changes) {
  return changes.map(({ child, att, patch }) => ({
    ...(child.newWalkIn ? { first_name: child.first_name, last_name: child.last_name } : { child_id: child.id }),
    attendance_id: att?.id || null, previous_status: att?.status || null,
    previous_in: att?.signed_in_at || null, previous_out: att?.signed_out_at || null,
    status: patch.status, arrived: patch.signed_in_at, departed: patch.signed_out_at,
  }))
}

export const paperSheetFolder = (orgId, sessionId) => `${orgId}/registers/${sessionId}`

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// The sheet to print for the door: everyone expected, columns that match the
// type-up screen (In, Out, Collected by, Absent), and blank lines for walk-ins.
// Medical flags are printed because whoever holds the sheet is the one who
// needs them; nothing else from the record is.
//
// Branded like the rest of the app: the organisation's logo on a white plate
// and a band in its colour (`brand` from orgBrand: primary, ink, base), with
// print-color-adjust so browsers do not drop the colour when printing.
const HEX = /^#[0-9a-f]{6}$/i
const safeUrl = u => (/^https:\/\/[^\s"'<>]+$/i.test(String(u || '')) ? String(u) : '')
export function sheetBrand(org, brand = {}) {
  const pick = (v, d) => (HEX.test(String(v || '')) ? v : d)
  const primary = pick(brand.primary || org?.primary_color, '#1B9AAA')
  return {
    primary,
    ink: pick(brand.ink, primary),
    band: pick(brand.base || brand.ink, primary),
    logo: safeUrl(org?.logo_url || org?.icon_url),
    name: org?.name || '',
    initials: (org?.name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase(),
  }
}

// Spare lines for walk-ins: enough to fill a page (25 rows), never fewer
// than 10. Eight was too few for a drop-in night, and a full list printed none
// worth having.
export const spareLines = expected => Math.max(10, 25 - (expected || 0))

export function printSheetHtml({ session, org, brand, orgName, people, blankLines = spareLines(people?.length) }) {
  const b = sheetBrand(org || { name: orgName }, brand)
  const sorted = [...people].sort((a, c) => `${a.last_name} ${a.first_name}`.localeCompare(`${c.last_name} ${c.first_name}`))
  const cell = 'padding:9px 8px;border:1px solid #cbd5e1'
  const btn = (bg, fg, border) => `min-height:44px;padding:0 16px;border-radius:10px;border:1px solid ${border};background:${bg};color:${fg};font-weight:700;font-size:14px;cursor:pointer;font-family:inherit`
  const flag = c => (c.allergies || c.medical_notes || c.has_epipen || c.has_asthma) ? ' <span style="color:#b91c1c;font-weight:800;font-size:11px">⚕ medical</span>' : ''
  const rows = sorted.map((c, i) => `<tr${i % 2 ? ' class="alt"' : ''}><td style="${cell};font-weight:700">${esc(c.first_name)} ${esc(c.last_name)}${flag(c)}</td><td style="${cell}"></td><td style="${cell}"></td><td style="${cell}"></td><td style="${cell};text-align:center">☐</td></tr>`).join('')
  const blanks = Array.from({ length: blankLines }, () => `<tr class="blank"><td style="${cell};height:22px"></td><td style="${cell}"></td><td style="${cell}"></td><td style="${cell}"></td><td style="${cell};text-align:center">☐</td></tr>`).join('')
  const when = session?.session_date ? new Date(`${session.session_date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''
  const time = [hhmm(session?.start_time), hhmm(session?.end_time)].filter(Boolean).join('–')
  const logo = b.logo
    ? `<img src="${esc(b.logo)}" alt="" style="display:block;height:44px;width:auto;max-width:180px;object-fit:contain">`
    : `<span style="font-weight:900;font-size:20px;color:${b.ink}">${esc(b.initials)}</span>`
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Paper register — ${esc(session?.title)}</title>
<style>*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:system-ui,sans-serif;color:#0f172a;margin:0;padding:20px}
.band{display:flex;align-items:center;gap:16px;background:${b.band};color:#fff;border-radius:14px;padding:14px 18px;margin-bottom:14px}
.plate{background:#fff;border-radius:10px;padding:6px 10px;min-width:44px;min-height:44px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
h1{font-size:20px;margin:0}.org{font-size:12px;font-weight:700;opacity:.85;text-transform:uppercase;letter-spacing:.6px;margin:0 0 2px}
p{margin:0 0 12px;color:#475569;font-size:13px}table{width:100%;border-collapse:collapse;font-size:13px}
th{${cell};text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.5px;background:${b.band};color:#fff;border-color:${b.band}}
tr.alt td{background:${withAlpha(b.primary, '0d')}}.foot{margin-top:12px;display:flex;justify-content:space-between;font-size:11px;color:#64748b;border-top:3px solid ${b.primary};padding-top:8px}
@media print{.no-print{display:none!important}body{padding:0}tr{page-break-inside:avoid}thead{display:table-header-group}}</style>
</head><body>
<div class="no-print" style="float:right;display:flex;gap:8px;align-items:center;margin:0 0 10px 10px;flex-wrap:wrap;justify-content:flex-end">
<span id="spare" style="font-size:13px;color:#475569">${blankLines} spare lines</span>
<button onclick="lines(-5)" style="${btn('#fff', '#334155', '#cbd5e1')}">− 5 lines</button>
<button onclick="lines(5)" style="${btn('#fff', '#334155', '#cbd5e1')}">+ 5 lines</button>
<button onclick="lines(10)" style="${btn('#fff', '#334155', '#cbd5e1')}">+ 10 lines</button>
<button onclick="window.print()" style="${btn(b.band, '#fff', b.band)}">Print</button></div>
<div class="band"><span class="plate">${logo}</span><div><div class="org">${esc(b.name)}</div><h1>${esc(session?.title)}</h1></div></div>
<p>${esc(when)}${time ? ` · ${esc(time)}` : ''}${session?.location ? ` · ${esc(session.location)}` : ''} · ${sorted.length} expected. Write times as HH:MM. Type it up afterwards from the register's “Type up a paper register”.</p>
<table><thead><tr><th style="width:34%">Name</th><th style="width:12%">In</th><th style="width:12%">Out</th><th>Collected by</th><th style="width:8%">Absent</th></tr></thead><tbody>${rows}${blanks}</tbody></table>
<div class="foot"><span>${esc(b.name)} · paper register</span><span>Taken by: ______________________</span></div>
<script>
// Spare lines can be added or taken away before printing. Only blank lines
// are removed, never anyone on the list.
var spareRow=document.querySelector('tr.blank');spareRow=spareRow&&spareRow.cloneNode(true);
function lines(n){var body=document.querySelector('tbody');if(!spareRow)return;
if(n>0){for(var i=0;i<n;i++)body.appendChild(spareRow.cloneNode(true))}
else{var b=body.querySelectorAll('tr.blank');for(var j=0;j<-n&&j<b.length;j++)b[b.length-1-j].remove()}
document.getElementById('spare').textContent=body.querySelectorAll('tr.blank').length+' spare lines'}
</script></body></html>`
}

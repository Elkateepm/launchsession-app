import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { format, differenceInDays } from 'date-fns'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import {
  personName, filterAccidentRows, sortAccidentRows,
  accidentStats, buildAccidentCsv, accidentCsvFilename,
  fetchAllAccidentRows, ACCIDENT_RENDER_BATCH,
} from './accidentBook'

// ─── ACCIDENT BOOK ───────────────────────────────────────────
// The reading and chasing side of the injury log.
//
// The first version listed injuries and nothing else, which made it a record
// you could write to and never finish. An injury logged at five o'clock with
// "parent not told yet" -- the honest thing to record at the time -- stayed
// that way for ever, because there was no way to say they had since been told.
// Everything outstanding now leads somewhere.
//
// Ordering is by what still needs doing rather than by date: an insurer asks
// what happened, but a manager on Monday morning asks what is unfinished.
//
// RLS decides what comes back: an org admin sees every injury in the
// organisation, anyone else sees only the ones they logged. This screen does no
// filtering of its own and must not start: a list that looks complete but is
// quietly filtered in the client is worse than one that is obviously partial.
//
// The whole book is loaded, in ranged pages (fetchAllAccidentRows): it used
// to stop at the newest 300, so search, the stats and the "Everything" CSV
// silently subset any organisation past 300 entries. Rendering is batched
// (ACCIDENT_RENDER_BATCH at a time, with a plain "showing X of Y" line) so
// a long book stays usable on a phone, but that batch is display only --
// search, counts and export always cover every loaded entry.

const NOTIFY_METHODS = ['In person at collection', 'Phone call', 'Text message', 'Email']

const card = { background: 'var(--surface)', border: '1px solid #E9EDF2', borderRadius: 14, padding: '13px 15px' }
const flag = (bg, fg) => ({ fontSize: 10.5, fontWeight: 800, padding: '3px 9px', borderRadius: 99, background: bg, color: fg })
const btn = (bg, fg, border) => ({
  minHeight: 38, padding: '0 13px', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit',
  fontSize: 12, fontWeight: 800, background: bg, color: fg, border: border || 'none',
})

export default function InjuryLog({ org, session, isAdmin }) {
  const terms = useTerms()
  const myId = session?.user?.id
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('outstanding')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [notifyFor, setNotifyFor] = useState(null)
  const [visibleCount, setVisibleCount] = useState(ACCIDENT_RENDER_BATCH)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      // Every entry RLS allows, page by page, with the exact count checked
      // against the rows collected. The id tiebreak keeps the page
      // boundaries stable when entries share a timestamp.
      const data = await fetchAllAccidentRows((from, to) => supabase
        .from('child_injuries')
        .select('*, child:children(first_name, last_name, group_name), session:sessions(title, session_date)', { count: 'exact' })
        .order('occurred_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to))
      setRows(data)
    } catch (err) {
      // Nothing partial is shown or exported: a book that looks complete
      // but is missing its oldest entries is the failure this fixes.
      setRows([])
      setError(`${err?.message || 'Something went wrong.'} No partial list is shown — try again in a moment.`)
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load, org?.id])

  // Only the person who logged it or an org admin may change it, which is what
  // the policies allow. Offering a button that the database will refuse is
  // worse than not offering it.
  const canEdit = useCallback((r) => isAdmin || r.reported_by === myId, [isAdmin, myId])

  const outstanding = useMemo(
    () => rows.filter(r => !r.parent_notified || r.follow_up_needed), [rows])
  const hospital = useMemo(() => rows.filter(r => r.sent_to_hospital), [rows])
  const parentNotInformed = useMemo(() => rows.filter(r => !r.parent_notified), [rows])
  const stats = useMemo(() => accidentStats(rows), [rows])

  // The filter chip and the search combine, and the unfinished-first
  // ordering survives both -- searching must not bury an untold parent.
  const shown = useMemo(
    () => sortAccidentRows(filterAccidentRows(rows, filter, search)),
    [filter, rows, search])

  // Display batching only: `shown` (search, counts, CSV) is always the
  // full matching set; `visible` is the slice currently rendered.
  const visible = shown.slice(0, visibleCount)
  useEffect(() => { setVisibleCount(ACCIDENT_RENDER_BATCH) }, [filter, search])

  // Admin-only, because only an admin is looking at the whole book: anyone
  // else's rows are just their own entries, and a file called
  // "accident-book-…" that quietly held a subset would mislead whoever it
  // was handed to. Exports what is currently filtered and searched -- the
  // full matching set, not just the rendered batch -- so the count on the
  // button is the count in the file.
  // There is no audit trail for exports yet -- no generic audit helper
  // exists in the app to write one to.
  const exportCsv = () => {
    const csv = buildAccidentCsv(shown, { unknownPerson: `Unknown ${terms.person}` })
    // The BOM is what makes Excel read the file as UTF-8 rather than
    // mangling accented names.
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = accidentCsvFilename()
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const patch = async (row, values) => {
    setBusyId(row.id); setError('')
    const { error: err } = await supabase.from('child_injuries').update(values).eq('id', row.id)
    setBusyId(null)
    if (err) { setError(err.message); return false }
    await load()
    return true
  }

  const markParentTold = async (row, method) => {
    const ok = await patch(row, {
      parent_notified: true,
      parent_notified_at: new Date().toISOString(),
      parent_notified_by: myId || null,
      parent_notified_method: method || null,
    })
    if (ok) setNotifyFor(null)
  }

  const closeFollowUp = (row) => patch(row, { follow_up_needed: false })

  const FILTERS = [
    ['outstanding', `Needs doing (${outstanding.length})`],
    ['parent-not-informed', `Parent not informed (${parentNotInformed.length})`],
    ['hospital', `Hospital or doctor (${hospital.length})`],
    ['all', `Everything (${rows.length})`],
  ]

  const STATS = [
    ['Entries', stats.total],
    ['Parent not informed', stats.parentNotInformed],
    ['This week', stats.thisWeek],
  ]

  if (loading) return <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-faint)', fontSize: 13, fontWeight: 600 }}>Loading…</div>

  return (
    <div>
      {outstanding.length > 0 && (
        <div style={{
          background: 'var(--warn-bg)', border: '1.5px solid var(--warn-border)', borderRadius: 12,
          padding: '11px 14px', marginBottom: 14, fontSize: 12.5, fontWeight: 700, color: 'var(--warn-text)', lineHeight: 1.5,
        }}>
          <strong>{outstanding.length} {outstanding.length === 1 ? 'entry needs' : 'entries need'} finishing.</strong>{' '}
          {rows.filter(r => !r.parent_notified).length > 0 && `${rows.filter(r => !r.parent_notified).length} where a parent or carer has not been told. `}
          {rows.filter(r => r.follow_up_needed).length > 0 && `${rows.filter(r => r.follow_up_needed).length} with something still to do.`}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {STATS.map(([label, value]) => (
          <div key={label} style={{ ...card, flex: 1, minWidth: 0, padding: '10px 12px', textAlign: 'center' }}>
            <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)', lineHeight: 1.1 }}>{value}</div>
            <div style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 3 }}>{label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ display: 'flex', flex: '1 1 200px', minWidth: 0 }}>
          <input
            type="search"
            aria-label="Search the accident book"
            placeholder={`Search name, ${terms.session}, injury or what happened`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              flex: 1, minWidth: 0, minHeight: 44, padding: '0 13px', borderRadius: 10,
              border: '1.5px solid var(--border)', background: 'var(--surface)',
              color: 'var(--text)', fontFamily: 'inherit', fontSize: 14, fontWeight: 600,
              boxSizing: 'border-box',
            }}
          />
          {search && (
            <button onClick={() => setSearch('')} aria-label="Clear search" style={{
              minWidth: 44, minHeight: 44, marginLeft: 6, padding: '0 10px', borderRadius: 10,
              border: '1.5px solid var(--border)', background: 'var(--surface)',
              color: 'var(--text3)', cursor: 'pointer', fontFamily: 'inherit',
              fontSize: 12.5, fontWeight: 800,
            }}>Clear</button>
          )}
        </div>
        {isAdmin && (
          <button onClick={exportCsv} disabled={shown.length === 0} style={{
            minHeight: 44, padding: '0 14px', borderRadius: 10, fontFamily: 'inherit',
            border: '1.5px solid #0F172A', background: '#0F172A', color: '#fff',
            fontSize: 12.5, fontWeight: 800,
            cursor: shown.length === 0 ? 'default' : 'pointer',
            opacity: shown.length === 0 ? 0.45 : 1,
          }}>
            {`Export CSV (${shown.length} ${shown.length === 1 ? 'entry' : 'entries'})`}
          </button>
        )}
      </div>

      <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: 14 }}>
        {FILTERS.map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} style={{
            minHeight: 44, padding: '7px 12px', borderRadius: 99, cursor: 'pointer', fontFamily: 'inherit',
            border: `1.5px solid ${filter === k ? '#0F172A' : 'var(--border)'}`,
            background: filter === k ? '#0F172A' : 'var(--surface)',
            color: filter === k ? '#fff' : 'var(--text3)',
            fontSize: 12.5, fontWeight: 800,
          }}>{l}</button>
        ))}
      </div>

      {error && (
        <div style={{ background: '#FDEEEC', border: '1.5px solid #F3C2C2', color: '#8C2A20', borderRadius: 10, padding: '10px 12px', fontSize: 12.5, fontWeight: 700, marginBottom: 12 }}>{error}</div>
      )}

      {shown.length === 0 && (
        <div style={{ textAlign: 'center', padding: '34px 20px', color: 'var(--text-faint)' }}>
          <div style={{ fontSize: 32, marginBottom: 10 }}><Icon name="🩹" /></div>
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>
            {rows.length === 0 ? 'Nothing in the accident book yet.'
              : search.trim() ? `No entries match “${search.trim()}” here.`
                : filter === 'outstanding' ? 'Everything is finished — parents told, follow-ups closed.'
                  : filter === 'parent-not-informed' ? 'Every parent or carer has been told.'
                    : 'Nothing here.'}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {visible.map(r => {
          const name = personName(r, `Unknown ${terms.person}`)
          const isOpen = openId === r.id
          const editable = canEdit(r)
          const days = differenceInDays(new Date(), new Date(r.occurred_at))
          return (
            <div key={r.id} style={{
              ...card,
              borderLeft: `4px solid ${r.sent_to_hospital ? 'var(--danger-text)' : !r.parent_notified ? '#D97706' : r.follow_up_needed ? 'var(--warn-text)' : '#E9EDF2'}`,
            }}>
              <button onClick={() => setOpenId(isOpen ? null : r.id)} style={{
                width: '100%', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
              }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 3, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 14.5, fontWeight: 900, color: 'var(--text)', flex: 1, minWidth: 120 }}>{name}</div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-faint)', flexShrink: 0 }}>
                    {format(new Date(r.occurred_at), 'd MMM yyyy, HH:mm')}
                  </div>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text2)', lineHeight: 1.5, marginBottom: 7 }}>
                  {isOpen ? r.what_happened : (r.what_happened || '').slice(0, 120) + ((r.what_happened || '').length > 120 ? '…' : '')}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {r.injury_type && <span style={flag('var(--border-soft)', 'var(--text3)')}>{r.injury_type}</span>}
                  {r.body_part && <span style={flag('var(--border-soft)', 'var(--text3)')}>{r.body_part}</span>}
                  {r.sent_to_hospital && <span style={flag('#FDE7E7', '#A11')}>Hospital or doctor</span>}
                  <span style={r.parent_notified ? flag('#E4F5E8', '#1B7A34') : flag('#FDE7E7', '#A11')}>
                    {r.parent_notified ? 'Parent told' : `Parent not told${days > 0 ? ` · ${days}d` : ''}`}
                  </span>
                  {r.follow_up_needed && <span style={flag('#FDF0D5', '#8A5A00')}>Follow-up open</span>}
                  {r.session?.title && <span style={flag('var(--info-bg)', '#4338CA')}>{r.session.title}</span>}
                  {!r.child && r.child_name && <span style={flag('var(--warn-bg)', 'var(--warn-text)')}>Not matched to a {terms.person} yet</span>}
                </div>
                {!r.reported_by && (
                  <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 7 }}>
                    Reported without an account{r.reported_name ? ` by ${r.reported_name}` : ''}{r.reported_contact ? ` · ${r.reported_contact}` : ''}
                  </div>
                )}
              </button>

              {/* The two things that get left undone, actionable from the list
                  itself. Buried inside a detail view they stay undone. */}
              {editable && (!r.parent_notified || r.follow_up_needed) && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 11, paddingTop: 11, borderTop: '1px solid var(--border-soft)' }}>
                  {!r.parent_notified && (
                    <button disabled={busyId === r.id} onClick={() => setNotifyFor(notifyFor === r.id ? null : r.id)}
                      style={btn('var(--ok-text)', '#fff')}>
                      {busyId === r.id ? 'Saving…' : 'Parent has been told'}
                    </button>
                  )}
                  {r.follow_up_needed && (
                    <button disabled={busyId === r.id} onClick={() => closeFollowUp(r)}
                      style={btn('#fff', '#8A5A00', '1.5px solid #FDE68A')}>
                      Follow-up done
                    </button>
                  )}
                </div>
              )}

              {notifyFor === r.id && (
                <div style={{ marginTop: 10, padding: '11px 12px', background: 'var(--surface2)', borderRadius: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 }}>
                    How were they told?
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {NOTIFY_METHODS.map(m => (
                      <button key={m} onClick={() => markParentTold(r, m)} disabled={busyId === r.id}
                        style={btn('#fff', 'var(--text2)', '1.5px solid #E2E8F0')}>{m}</button>
                    ))}
                  </div>
                </div>
              )}

              {isOpen && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #E9EDF2', display: 'grid', gap: 9 }}>
                  {[['Where', r.location], ['Session', r.session?.title],
                    ['First aid given', r.first_aid_given], ['Treated by', r.treated_by],
                    ['Anyone who saw it', r.witnesses],
                    ['Parent told how', r.parent_notified ? (r.parent_notified_method || 'Not recorded') : null],
                    ['Parent told when', r.parent_notified && r.parent_notified_at ? format(new Date(r.parent_notified_at), 'd MMM yyyy, HH:mm') : null],
                    ['Follow-up', r.follow_up_needed ? (r.follow_up_notes || 'No detail recorded') : null],
                  ].filter(([, v]) => v).map(([k, v]) => (
                    <div key={k}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>{k}</div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text2)', lineHeight: 1.5 }}>{v}</div>
                    </div>
                  ))}
                  <div style={{ fontSize: 11, color: 'var(--text-faint)', fontWeight: 600 }}>
                    Logged {format(new Date(r.created_at), 'd MMM yyyy, HH:mm')}
                    {!editable && ' · only the person who logged this or an admin can change it'}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {shown.length > ACCIDENT_RENDER_BATCH && (
        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-faint)', lineHeight: 1.5, marginBottom: 10 }}>
            {visible.length < shown.length
              ? `Showing ${visible.length} of ${shown.length} matching entries. `
              : `Showing all ${shown.length} matching entries. `}
            Search, the counts above and CSV export cover the full book you can see
            ({rows.length} {rows.length === 1 ? 'entry' : 'entries'}), not just this screen.
          </div>
          {visible.length < shown.length && (
            <button
              onClick={() => setVisibleCount(c => c + ACCIDENT_RENDER_BATCH)}
              style={{
                minHeight: 44, padding: '0 18px', borderRadius: 10, cursor: 'pointer',
                fontFamily: 'inherit', border: '1.5px solid var(--border)',
                background: 'var(--surface)', color: 'var(--text)',
                fontSize: 13, fontWeight: 800,
              }}
            >
              {`Show more entries (${shown.length - visible.length} more)`}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

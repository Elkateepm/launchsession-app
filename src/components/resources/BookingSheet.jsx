import React, { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import { categoryMeta } from '../../lib/resourceHelpers'
import {
  atTime, checkDraft, clock, dayLabel, draftFor, durationWords, hhmm, isBookable, isLiveBooking,
  localDate, localTime, minutesOf, onDayWords, timesFromSession, weekStrip,
} from '../../lib/resourceBoard'
import { brandBtn, quietBtn, softBtn, field, smallBtn, ResourceThumb } from './resourceUi'

const DURATIONS = [30, 60, 120, 240]

/**
 * Booking a resource, changing a booking, or booking the same again next week.
 * Availability is checked as the person types, so there is no separate
 * "check" step: a clash shows at once with the next free time to move to.
 */
export default function BookingSheet({ org, resources, bookings, sessions, staff, venues, authUserId, from, onClose, onSaved }) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const [draft, setDraft] = useState(() => draftFor(from))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const [search, setSearch] = useState('')
  const [showNotes, setShowNotes] = useState(!!draft.notes)
  const dialogRef = useRef(null)
  const editing = !!draft.id
  const today = localDate(new Date())

  useEffect(() => {
    const esc = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    dialogRef.current?.focus()
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])

  const set = patch => { setDraft(d => ({ ...d, ...patch })); setError('') }
  const resource = resources.find(r => r.id === draft.resource_id) || null
  const session = sessions.find(s => s.id === draft.session_id) || null
  const sessionVenue = session?.venue_id ? (venues || []).find(v => v.id === session.venue_id) : null

  const pickable = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = resources.filter(r => !r.archived_at && (!q || `${r.name} ${r.location || ''} ${categoryMeta(r.category).label}`.toLowerCase().includes(q)))
    // Resources at the linked session's venue first, then bookable before not.
    return [...list].sort((a, b) =>
      (sessionVenue ? (a.venue_id === sessionVenue.id ? 0 : 1) - (b.venue_id === sessionVenue.id ? 0 : 1) : 0)
      || (isBookable(a) ? 0 : 1) - (isBookable(b) ? 0 : 1)
      || a.name.localeCompare(b.name))
  }, [resources, search, sessionVenue])

  const linkable = useMemo(() => sessions
    .filter(s => s.session_date >= today || s.id === draft.session_id)
    .sort((a, b) => (a.session_date + (a.start_time || '')).localeCompare(b.session_date + (b.start_time || '')))
    .slice(0, 60), [sessions, today, draft.session_id])

  const days = useMemo(() => weekStrip([], today, 7), [today])
  const check = useMemo(() => checkDraft(draft, resource, bookings), [draft, resource, bookings])
  const sameDay = useMemo(() => resource && draft.date
    ? bookings.filter(b => b.resource_id === resource.id && b.id !== draft.id && isLiveBooking(b) && localDate(b.start_time) === draft.date)
      .sort((a, b) => new Date(a.start_time) - new Date(b.start_time))
    : [], [bookings, resource, draft.date, draft.id])

  const duration = minutesOf(draft.end) - minutesOf(draft.start)
  const needsApproval = !!resource?.requires_approval
  const canSave = !check.problems.length && !saving

  const pickSession = id => {
    const s = sessions.find(x => x.id === id)
    const times = timesFromSession(s)
    set({ session_id: id, ...(times || {}), purpose: draft.purpose || (s ? s.title : '') })
  }
  const setDuration = mins => set({ end: hhmm(Math.min(minutesOf(draft.start) + mins, 24 * 60 - 1)) })
  const setStart = value => {
    // Keep the length the same when the start moves, as a calendar does.
    const len = duration > 0 ? duration : 60
    set({ start: value, end: value ? hhmm(Math.min(minutesOf(value) + len, 24 * 60 - 1)) : draft.end })
  }
  const moveToNextFree = () => {
    if (!check.nextFree) return
    const len = duration > 0 ? duration : 60
    const s = check.nextFree
    set({ date: localDate(s), start: localTime(s), end: hhmm(Math.min(s.getHours() * 60 + s.getMinutes() + len, 24 * 60 - 1)) })
  }

  const save = async () => {
    if (!canSave) return
    setSaving(true); setError('')
    const start = atTime(draft.date, draft.start).toISOString()
    const end = atTime(draft.date, draft.end).toISOString()
    const fields = {
      resource_id: resource.id, session_id: draft.session_id || null, assigned_to: draft.assigned_to || null,
      start_time: start, end_time: end, quantity: Number(draft.quantity) || 1,
      purpose: draft.purpose.trim() || null, notes: draft.notes.trim() || null,
    }
    let result
    if (editing) {
      // A booking sent back for changes goes back into the queue once changed.
      const status = draft.status === 'changes_requested' ? (needsApproval ? 'pending' : 'confirmed') : draft.status
      result = await supabase.from('resource_bookings').update({ ...fields, status }).eq('id', draft.id).select().single()
    } else {
      result = await supabase.from('resource_bookings').insert({ ...fields, org_id: org.id, requested_by: authUserId, status: needsApproval ? 'pending' : 'confirmed' }).select().single()
    }
    setSaving(false)
    if (result.error) {
      // The database's no-overlap rule is the final word if someone else got
      // there first between our check and the save.
      setError(String(result.error.message || '').includes('no_overlapping_bookings')
        ? 'Someone has just booked an overlapping time. Pick another slot.'
        : `That didn't save: ${result.error.message}`)
      return
    }
    setDone(result.data || { ...fields, status: needsApproval ? 'pending' : 'confirmed' })
    onSaved && onSaved(result.data)
  }

  const title = editing ? 'Change booking' : from?.again ? 'Book again' : 'Book something'

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: '#0f172a73', zIndex: 10000, display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 24 }}>
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 600, maxHeight: isMobile ? '94vh' : 'min(860px, 92vh)', background: 'var(--surface)', borderRadius: isMobile ? '22px 22px 0 0' : 24, display: 'flex', flexDirection: 'column', boxShadow: '0 30px 80px #00000040', outline: 'none', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: isMobile ? '16px 16px 12px' : '20px 24px 14px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.2, textTransform: 'uppercase', color: 'var(--org-ink, var(--text3))' }}>Resources</div>
            <h2 style={{ margin: '2px 0 0', fontFamily: 'var(--font-display, inherit)', fontSize: 22, fontWeight: 900, color: 'var(--text)' }}>{done ? (done.status === 'pending' ? 'Sent for approval' : editing ? 'Booking updated' : 'Booked') : title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ width: 40, height: 40, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name="✕" size={18} /></button>
        </div>

        {done ? (
          <Done booking={done} resource={resource} session={session} staff={staff} editing={editing}
            onClose={onClose} onAnother={() => { setDone(null); setDraft(draftFor({})); setSearch('') }} />
        ) : (
          <>
            <div style={{ overflowY: 'auto', padding: isMobile ? 16 : '18px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
              {error && <div role="alert" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', border: '1px solid var(--danger-border)', borderRadius: 12, padding: '10px 12px', fontSize: 13, fontWeight: 700 }}>{error}</div>}

              <section aria-labelledby="bk-what">
                <Label id="bk-what">What do you need?</Label>
                {resources.length > 8 && (
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search rooms, vehicles, kit…" aria-label="Search resources" style={{ ...field, marginBottom: 10 }} />
                )}
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(3, minmax(0, 1fr))', gap: 8, maxHeight: 236, overflowY: 'auto', padding: 2 }}>
                  {pickable.map(r => {
                    const on = r.id === draft.resource_id
                    const ok = isBookable(r)
                    const here = sessionVenue && r.venue_id === sessionVenue.id
                    return (
                      <button key={r.id} type="button" aria-pressed={on} disabled={!ok} onClick={() => set({ resource_id: r.id, quantity: 1 })}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', minHeight: 56, padding: '8px 10px', borderRadius: 14, cursor: ok ? 'pointer' : 'not-allowed', opacity: ok ? 1 : 0.5, fontFamily: 'inherit',
                          border: on ? '2px solid var(--org-solid)' : '1.5px solid var(--border)', background: on ? 'var(--org-tint, var(--surface2))' : 'var(--surface)' }}>
                        <ResourceThumb resource={r} size={34} />
                        <span style={{ minWidth: 0 }}>
                          <span style={{ display: 'block', fontSize: 13, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                          <span style={{ display: 'block', fontSize: 11.5, color: here ? 'var(--org-ink, var(--text3))' : 'var(--text3)', fontWeight: here ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {!ok ? (r.status === 'maintenance' ? 'In maintenance' : 'Unavailable') : here ? `At ${sessionVenue.name}` : categoryMeta(r.category).label}
                          </span>
                        </span>
                      </button>
                    )
                  })}
                  {pickable.length === 0 && <div style={{ gridColumn: '1 / -1', fontSize: 13, color: 'var(--text3)', padding: 8 }}>Nothing matches “{search}”.</div>}
                </div>
              </section>

              <section aria-labelledby="bk-session">
                <Label id="bk-session" htmlFor="bk-session-select" hint="optional">For a {terms.session}</Label>
                <select id="bk-session-select" value={draft.session_id} onChange={e => e.target.value ? pickSession(e.target.value) : set({ session_id: '' })} style={field}>
                  <option value="">Not linked to a {terms.session}</option>
                  {linkable.map(s => <option key={s.id} value={s.id}>{dayLabel(s.session_date, today)} · {s.title}{s.start_time ? ` · ${String(s.start_time).slice(0, 5)}` : ''}</option>)}
                </select>
                {session && <Hint>Day and times taken from the {terms.session}. Change them below if you need it for longer.</Hint>}
              </section>

              <section aria-labelledby="bk-when">
                <Label id="bk-when">When?</Label>
                <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4, marginBottom: 8 }} role="group" aria-label="Day">
                  {days.map(d => {
                    const on = d.date === draft.date
                    return (
                      <button key={d.date} type="button" aria-pressed={on} onClick={() => set({ date: d.date })}
                        style={{ flex: isMobile ? '0 0 auto' : '1 1 0', minWidth: 54, minHeight: 56, borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit', padding: '6px 8px',
                          border: on ? '2px solid var(--org-solid)' : '1.5px solid var(--border)', background: on ? 'var(--org-solid)' : 'var(--surface)', color: on ? 'var(--org-on-solid)' : 'var(--text)' }}>
                        <span style={{ display: 'block', fontSize: 11, fontWeight: 700, opacity: 0.85 }}>{d.isToday ? 'Today' : d.dow}</span>
                        <span style={{ display: 'block', fontSize: 17, fontWeight: 900 }}>{d.num}</span>
                      </button>
                    )
                  })}
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 12.5, fontWeight: 700, color: 'var(--text3)', marginBottom: 12 }}>
                  {days.some(d => d.date === draft.date) ? 'Or another day' : <span style={{ color: 'var(--org-ink, var(--text))' }}>{dayLabel(draft.date, today)}</span>}
                  <input type="date" value={draft.date} min={editing ? undefined : today} onChange={e => e.target.value && set({ date: e.target.value })}
                    style={{ ...field, width: 'auto', minHeight: 36, padding: '6px 10px', fontSize: 13 }} />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>From
                    <input type="time" step="900" value={draft.start} onChange={e => setStart(e.target.value)} style={{ ...field, marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>Until
                    <input type="time" step="900" value={draft.end} onChange={e => set({ end: e.target.value })} style={{ ...field, marginTop: 4 }} />
                  </label>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }} role="group" aria-label="How long">
                  {DURATIONS.map(m => (
                    <button key={m} type="button" aria-pressed={duration === m} onClick={() => setDuration(m)}
                      style={{ ...(duration === m ? softBtn : quietBtn), ...smallBtn, minHeight: 32 }}>{m === 240 ? 'Half day' : durationWords(m)}</button>
                  ))}
                  <button type="button" onClick={() => set({ start: '09:00', end: '17:00' })} aria-pressed={draft.start === '09:00' && draft.end === '17:00'}
                    style={{ ...(draft.start === '09:00' && draft.end === '17:00' ? softBtn : quietBtn), ...smallBtn, minHeight: 32 }}>All day</button>
                </div>
                {resource && sameDay.length > 0 && (
                  <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--text3)' }}>
                    <span style={{ fontWeight: 700, color: 'var(--text2)' }}>Already booked {onDayWords(draft.date, today)}:</span>{' '}
                    {sameDay.map(b => `${clock(b.start_time)}–${clock(b.end_time)}${b.purpose ? ` ${b.purpose}` : ''}`).join(' · ')}
                  </div>
                )}
              </section>

              <Verdict check={check} resource={resource} draft={draft} needsApproval={needsApproval} editing={editing} onMove={moveToNextFree} />

              <section aria-labelledby="bk-details" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <Label id="bk-details">Details</Label>
                <div style={{ display: 'grid', gridTemplateColumns: resource && resource.quantity_total > 1 ? (isMobile ? '1fr' : '2fr 1fr') : '1fr', gap: 10 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>What it's for
                    <input value={draft.purpose} onChange={e => set({ purpose: e.target.value })} placeholder="e.g. Leadership trip to the coast" style={{ ...field, marginTop: 4 }} />
                  </label>
                  {resource && resource.quantity_total > 1 && (
                    <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>How many
                      <input type="number" min="1" max={resource.quantity_total} value={draft.quantity} onChange={e => set({ quantity: e.target.value })} style={{ ...field, marginTop: 4 }} />
                    </label>
                  )}
                </div>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>Who's responsible
                  <select value={draft.assigned_to} onChange={e => set({ assigned_to: e.target.value })} style={{ ...field, marginTop: 4 }}>
                    <option value="">Nobody in particular</option>
                    {staff.map(s => <option key={s.id} value={s.id}>{s.full_name}{s.id === authUserId ? ' (you)' : ''}</option>)}
                  </select>
                </label>
                {showNotes ? (
                  <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>Notes
                    <textarea value={draft.notes} onChange={e => set({ notes: e.target.value })} rows={3} style={{ ...field, marginTop: 4, resize: 'vertical' }} />
                  </label>
                ) : (
                  <button type="button" onClick={() => setShowNotes(true)} style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, color: 'var(--org-ink, var(--text2))', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>+ Add a note</button>
                )}
              </section>
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', padding: isMobile ? '12px 16px calc(12px + env(safe-area-inset-bottom))' : '14px 24px', borderTop: '1px solid var(--border)', background: 'var(--surface)' }}>
              <button type="button" onClick={onClose} style={{ ...quietBtn, minHeight: 46 }}>Cancel</button>
              <button type="button" onClick={save} disabled={!canSave}
                style={{ ...brandBtn, minHeight: 46, flex: isMobile ? 1 : undefined, opacity: canSave ? 1 : 0.45, cursor: canSave ? 'pointer' : 'not-allowed' }}>
                {saving ? 'Saving…' : editing ? 'Save changes' : needsApproval ? 'Send for approval' : 'Book it'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function Label({ id, htmlFor, hint, children }) {
  const Tag = htmlFor ? 'label' : 'div'
  return <Tag id={id} htmlFor={htmlFor} style={{ display: 'block', fontSize: 14, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>
    {children}{hint && <span style={{ fontWeight: 600, color: 'var(--text-faint)', fontSize: 12 }}> · {hint}</span>}
  </Tag>
}
const Hint = ({ children }) => <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 6 }}>{children}</div>

// What will happen if they press the button, said before they press it.
function Verdict({ check, resource, draft, needsApproval, editing, onMove }) {
  if (!resource) return null
  const box = (tone, children) => (
    <div role="status" style={{ borderRadius: 14, padding: '12px 14px', fontSize: 13, lineHeight: 1.45, display: 'flex', gap: 10, alignItems: 'flex-start',
      background: `var(--${tone}-bg)`, border: `1px solid var(--${tone}-border, var(--border))`, color: `var(--${tone}-text)` }}>{children}</div>
  )
  if (check.problems.length) {
    return box('danger', <>
      <Icon name="⚠" size={18} style={{ marginTop: 1 }} />
      <div style={{ flex: 1 }}>
        {check.problems.map(p => <div key={p.key} style={{ fontWeight: 700 }}>{p.text}</div>)}
        {check.nextFree && (
          <button type="button" onClick={onMove} style={{ ...softBtn, ...smallBtn, marginTop: 8, background: 'var(--surface)', borderColor: 'var(--danger-border)', color: 'var(--danger-text)' }}>
            Move to {localDate(check.nextFree) === draft.date ? '' : `${dayLabel(localDate(check.nextFree), localDate(new Date()))} `}{clock(check.nextFree)}, the next free time
          </button>
        )}
      </div>
    </>)
  }
  return <>
    {check.warnings.length > 0 && box('warn', <><Icon name="ℹ️" size={18} style={{ marginTop: 1 }} /><div>{check.warnings.map(w => <div key={w.key}>{w.text}</div>)}</div></>)}
    {box('ok', <>
      <Icon name="✓" size={18} style={{ marginTop: 1 }} />
      <div><strong>{resource.name} is free</strong> {onDayWords(draft.date, localDate(new Date()))}, {draft.start}–{draft.end}.
        {!editing && needsApproval && <> It needs approval, so it waits in <em>Needs you</em> until someone approves it.</>}
      </div>
    </>)}
  </>
}

function Done({ booking, resource, session, staff, editing, onClose, onAnother }) {
  const who = staff.find(s => s.id === booking.assigned_to)
  const pending = booking.status === 'pending'
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <span aria-hidden="true" style={{ width: 52, height: 52, borderRadius: 16, background: pending ? 'var(--warn-bg)' : 'var(--ok-bg)', color: pending ? 'var(--warn-text)' : 'var(--ok-text)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name={pending ? '⏳' : '✓'} size={26} />
        </span>
        <div style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.5 }}>
          {pending ? 'It waits in Needs you until someone approves it or suggests another time.' : editing ? 'The new details are saved.' : 'It is on the board and in the calendar.'}
        </div>
      </div>
      <div style={{ background: 'var(--surface2)', borderRadius: 16, padding: 16, display: 'flex', gap: 14, alignItems: 'center' }}>
        {resource && <ResourceThumb resource={resource} size={48} />}
        <div style={{ minWidth: 0, fontSize: 13, color: 'var(--text3)', lineHeight: 1.6 }}>
          <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--text)' }}>{resource?.name}</div>
          <div>{dayLabel(localDate(booking.start_time), localDate(new Date()))} · {clock(booking.start_time)}–{clock(booking.end_time)}</div>
          {(session || booking.purpose) && <div>{session ? session.title : booking.purpose}</div>}
          {who && <div>{who.full_name} is responsible</div>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {!editing && <button type="button" onClick={onAnother} style={{ ...quietBtn, minHeight: 46 }}>Book something else</button>}
        <button type="button" onClick={onClose} style={{ ...brandBtn, minHeight: 46 }}>Done</button>
      </div>
    </div>
  )
}


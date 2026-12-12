import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { format, parseISO } from 'date-fns'
import SessionSheet, { flowButton, flowInput } from './SessionSheet'
import { useTerms } from '../../context/OrgContext'
import { correctHeadcount, countProblem, headcountTotal, headcountWords, loadHeadcount, showTally } from '../../lib/headcount'
import { useModuleAccess } from '../../context/ModuleAccessContext'
import { makeModuleLevel } from '../../lib/moduleAccess'
import { AFTER_ROLES, addAfter, addPeople, afterDefaults, afterTimesProblem, available, buildRoster, childMarkable, loadOptions, loadRoster, matches, notifyAddedToSession, removePerson, setWalkIn, teamMarkable } from '../../lib/sessionPeople'

// Who is coming to a session, from its card: a strip of three counts on the
// card, and a sheet to see everyone and add or take people off. Storage and
// the rules on what may come off live in lib/sessionPeople.js.

const STAFF_ROLES = ['owner', 'admin', 'manager', 'staff']
const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?'

/** What the signed-in person may change, per kind. The database checks again. */
export function usePeopleAccess(org, userRole) {
  const { levels } = useModuleAccess()
  return useMemo(() => {
    const level = makeModuleLevel(org, levels)
    const team = STAFF_ROLES.includes(userRole) && level('planner') === 'edit'
    // After a session has finished, only owners, admins and staff may correct
    // who was there (the database draws the same line on closed registers).
    const afterTeam = team && AFTER_ROLES.includes(userRole)
    return { team, young: team && level('registers') === 'edit', afterTeam, afterYoung: afterTeam && level('registers') === 'edit' }
  }, [org, levels, userRole])
}

function Avatars({ names }) {
  if (!names.length) return null
  const shown = names.slice(0, 3)
  return <span aria-hidden="true" style={{ display: 'inline-flex', marginRight: 2 }}>
    {shown.map((n, i) => <span key={i} title={n} style={{ width: 24, height: 24, borderRadius: 99, marginLeft: i ? -7 : 0, background: 'var(--org-a10)', color: 'var(--org-ink)', border: '2px solid var(--surface)', display: 'grid', placeItems: 'center', fontSize: 9.5, fontWeight: 900 }}>{initials(n)}</span>)}
    {names.length > 3 && <span style={{ width: 24, height: 24, borderRadius: 99, marginLeft: -7, background: 'var(--surface2)', color: 'var(--text2)', border: '2px solid var(--surface)', display: 'grid', placeItems: 'center', fontSize: 9.5, fontWeight: 900 }}>+{names.length - 3}</span>}
  </span>
}

/**
 * The card's row of people: young people, staff and volunteers, each a
 * button that opens the sheet at that list.
 */
export function PeopleStrip({ youngCount, youngLabel, walkIn, staffNames = [], volunteerNames = [], volunteerLimit, canEdit, past, isMobile, onOpen, extra }) {
  const terms = useTerms()
  const tile = (kind, value, label, names, need, open) => (
    <button key={kind} onClick={() => onOpen(kind)} aria-label={`${value} ${label}. ${canEdit ? (past ? 'See, or add who was there' : 'See, add or remove') : 'See who'}`}
      style={{ flex: isMobile ? '1 1 0' : '0 1 auto', minWidth: isMobile ? 0 : 150, position: 'relative', minHeight: 56, display: 'flex', alignItems: isMobile ? 'flex-start' : 'center', gap: isMobile ? 4 : 8, padding: isMobile ? '8px 8px 8px 10px' : '8px 12px', borderRadius: 12, border: `1px solid ${need ? 'var(--warn-text)' : open ? 'var(--org-a20)' : 'var(--border)'}`, background: need ? 'var(--warn-bg)' : open ? 'var(--org-a10)' : 'var(--surface2)', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', boxSizing: 'border-box' }}>
      {!isMobile && <Avatars names={names} />}
      <span style={{ minWidth: 0, flex: 1 }}>
        <strong style={{ display: 'block', fontSize: 17, lineHeight: 1.1 }}>{value}</strong>
        <span style={{ display: 'block', fontSize: 11.5, lineHeight: 1.25, color: 'var(--text3)', fontWeight: 700, ...(isMobile ? {} : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }) }}>{label}</span>
      </span>
      {canEdit && <span aria-hidden="true" style={{ ...(isMobile ? { position: 'absolute', top: 6, right: 6 } : {}), width: 22, height: 22, flexShrink: 0, borderRadius: 99, background: 'var(--org-a10)', color: 'var(--org-ink)', display: 'grid', placeItems: 'center', fontSize: 15, fontWeight: 900 }}>+</span>}
    </button>
  )
  const vols = volunteerNames.length
  return <div style={{ display: 'flex', gap: 8, flexWrap: isMobile ? 'nowrap' : 'wrap', alignItems: 'stretch', padding: '14px 0', marginTop: 10, borderTop: '1px solid var(--border-soft)' }}>
    {tile('young', youngCount, youngLabel || `${terms.people} expected`, [], false, walkIn)}
    {tile('staff', staffNames.length, terms.Staff, staffNames, false)}
    {tile('volunteers', volunteerLimit ? `${vols}/${volunteerLimit}` : vols, vols === 1 && !volunteerLimit ? 'Volunteer' : 'Volunteers', volunteerNames, !!volunteerLimit && vols < volunteerLimit && canEdit)}
    {extra}
  </div>
}

function Row({ person, action, busy }) {
  return <li style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--border-soft)' }}>
    <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 11, background: 'var(--org-a10)', color: 'var(--org-ink)', display: 'grid', placeItems: 'center', fontSize: 12.5, fontWeight: 900, flexShrink: 0 }}>{initials(person.name)}</span>
    <span style={{ flex: 1, minWidth: 0 }}>
      <span style={{ display: 'block', fontSize: 14, fontWeight: 800, overflowWrap: 'anywhere' }}>{person.name}</span>
      {person.sub && <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)' }}>{person.sub}</span>}
    </span>
    {action}
    {busy && <span className="sr-only">Saving</span>}
  </li>
}

/** "This is a walk-in session": the session form's Walk-ins setting, from the card. */
function WalkInCard({ on, canEdit, busy, onToggle, terms }) {
  const text = <span style={{ minWidth: 0, flex: 1 }}>
    <span style={{ display: 'block', fontSize: 14, fontWeight: 800 }}>This is a walk-in {terms.session}</span>
    <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.45, marginTop: 2 }}>
      {on ? `${terms.People} can turn up on the day and be signed in on the register. No list needed.` : `Turn on if ${terms.people} can just turn up. Otherwise only the people listed below are expected.`}
    </span>
  </span>
  const box = { display: 'flex', alignItems: 'center', gap: 12, width: '100%', boxSizing: 'border-box', padding: '12px 14px', marginBottom: 16, borderRadius: 12, border: `1px solid ${on ? 'var(--org-a20)' : 'var(--border)'}`, background: on ? 'var(--org-a10)' : 'var(--surface2)', color: 'var(--text)', textAlign: 'left', fontFamily: 'inherit' }
  if (!canEdit) return on ? <div style={box}><span aria-hidden="true" style={{ fontSize: 20 }}>🚪</span>{text}</div> : null
  return <button type="button" role="switch" aria-checked={on} onClick={onToggle} disabled={busy} style={{ ...box, cursor: busy ? 'default' : 'pointer', minHeight: 64 }}>
    <span aria-hidden="true" style={{ fontSize: 20 }}>🚪</span>
    {text}
    <span aria-hidden="true" style={{ position: 'relative', width: 44, height: 26, flexShrink: 0, borderRadius: 99, background: on ? 'var(--org-primary, #1B9AAA)' : 'var(--border2)', transition: 'background .15s' }}>
      <span style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 20, height: 20, borderRadius: 99, background: '#fff', boxShadow: '0 1px 2px #0003', transition: 'left .15s' }} />
    </span>
  </button>
}

/**
 * People counted at the door without names (lib/headcount.js). Before or
 * during the session it only shows the numbers: the tally is on the register.
 * After it, someone allowed to correct can set them, as a correction.
 */
function HeadcountCard({ session, headcount, canCorrect, onSaved, terms }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  if (!headcount) return null
  const total = headcountTotal(headcount)
  const shown = showTally(session, headcount)
  if (!canCorrect && !total) return null
  const box = { padding: '12px 14px', marginBottom: 16, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface2)' }
  if (!canCorrect || (!open && !draft)) {
    return <div style={box}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 800 }}>{total ? `${total} counted at the door` : shown ? 'Headcount at the door' : `Counted heads instead of names?`}</span>
          <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>
            {total ? `${headcountWords(headcount)}, without names.${headcount.correctedAt ? ' Corrected after the session.' : ''}` : shown ? `Nobody was counted at the door for this ${terms.session}.` : `Add how many came, new and returning, if the door counted rather than signed in.`}
          </span>
        </span>
        {canCorrect && <button onClick={() => { setDraft({ new: String(headcount.new), returning: String(headcount.returning) }); setOpen(true) }} style={{ ...flowButton, padding: '6px 12px', fontSize: 12.5 }}>{total ? 'Correct' : 'Add a headcount'}</button>}
      </div>
    </div>
  }
  const bad = countProblem(draft.new) || countProblem(draft.returning)
  const save = async () => {
    if (bad || saving) return
    setSaving(true); setProblem('')
    const { headcount: next, error } = await correctHeadcount(session.id, { new: Number(draft.new), returning: Number(draft.returning) }, headcount)
    setSaving(false)
    if (error) { setProblem(error.message); return }
    setDraft(null); setOpen(false); onSaved(next)
  }
  const field = (key, label) => <label style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}<br />
    <input type="number" inputMode="numeric" min="0" step="1" value={draft[key]} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} style={{ ...flowInput, width: 110, minHeight: 44, fontSize: 16 }} />
  </label>
  return <div style={box} role="group" aria-label="Correct the headcount">
    <span style={{ display: 'block', fontSize: 14, fontWeight: 800 }}>Headcount at the door</span>
    <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>People counted without names. Don’t include anyone on the list below: they are counted already. Saved as a correction made after the {terms.session}.</span>
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 10 }}>
      {field('new', 'New')}
      {field('returning', 'Returning')}
      <button onClick={save} disabled={!!bad || saving} style={{ ...flowButton, border: 0, background: 'var(--org-primary, #1B9AAA)', color: 'var(--org-on-primary, #fff)', fontWeight: 900, opacity: bad ? 0.5 : 1 }}>{saving ? 'Saving…' : 'Save headcount'}</button>
      <button onClick={() => { setDraft(null); setOpen(false); setProblem('') }} disabled={saving} style={flowButton}>Cancel</button>
    </div>
    {(bad || problem) && <p role="alert" style={{ margin: '8px 0 0', fontSize: 12.5, fontWeight: 700, color: 'var(--danger-text)' }}>{problem || bad}</p>}
  </div>
}

const STATUS_WORDS = { signed_in: 'Signed in', signed_out: 'Signed out', absent: 'Absent' }

/**
 * Where a session is in time: 'upcoming', 'live' (today and between its
 * times, or its register is open) or 'past'. `past` is the caller's own
 * verdict (the planner's finished test) and wins.
 */
export function sessionPhase(session, past, now = new Date()) {
  if (past) return 'past'
  if (session?.opened_at && !session?.closed_at) return 'live'
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map(p => [p.type, p.value]))
  const today = `${parts.year}-${parts.month}-${parts.day}`
  const clock = `${parts.hour}:${parts.minute}`
  const start = session?.start_time?.slice(0, 5)
  const end = session?.end_time?.slice(0, 5)
  if (session?.session_date === today && start && clock >= start && (!end || clock < end)) return 'live'
  return 'upcoming'
}

const PHASE_TITLES = { upcoming: 'Who’s coming', live: 'Who’s here', past: 'Who came' }

/** "16:02" in London from a stored instant, or ''. */
const clockOf = iso => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)) : ''

/** Did they come? Young people by their register mark, the team by attended. */
const came = (kind, p) => kind === 'young' ? p.status === 'signed_in' || p.status === 'signed_out' : !!p.attended

function Tally({ items }) {
  return <div role="group" aria-label="Attendance" style={{ display: 'grid', gridTemplateColumns: `repeat(${items.length}, 1fr)`, gap: 8, marginBottom: 16 }}>
    {items.map(([label, n, tone]) => <div key={label} style={{ padding: '10px 12px', borderRadius: 12, background: tone === 'ok' ? 'var(--ok-bg)' : tone === 'warn' ? 'var(--warn-bg)' : 'var(--surface2)', minWidth: 0 }}>
      <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.1, color: tone === 'ok' ? 'var(--ok-text)' : tone === 'warn' ? 'var(--warn-text)' : 'var(--text)' }}>{n}</div>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', marginTop: 2 }}>{label}</div>
    </div>)}
  </div>
}

/** A person to tick: someone to add, or (after a session) someone to mark as there. */
function PickRow({ o, on, onToggle, disabled }) {
  return <button onClick={onToggle} aria-pressed={on} disabled={disabled}
    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, padding: '6px 8px', margin: '2px 0', borderRadius: 10, border: `1px solid ${on ? 'var(--org-a20)' : 'transparent'}`, background: on ? 'var(--org-a10)' : 'transparent', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
    <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--surface2)', color: 'var(--text2)', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 900, flexShrink: 0 }}>{initials(o.name)}</span>
    <span style={{ flex: 1, minWidth: 0 }}>
      <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>{o.name}</span>
      {(o.sub || o.compliance === 'expired') && <span style={{ display: 'block', fontSize: 12, color: o.compliance === 'expired' ? 'var(--warn-text)' : 'var(--text3)' }}>{[o.sub, o.compliance === 'expired' ? 'Checks out of date' : ''].filter(Boolean).join(' · ')}</span>}
    </span>
    <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0, border: `2px solid ${on ? 'var(--org-primary, #1B9AAA)' : 'var(--border2)'}`, background: on ? 'var(--org-primary, #1B9AAA)' : 'transparent', color: 'var(--org-on-primary, #fff)', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 900 }}>{on ? '✓' : ''}</span>
  </button>
}

/** Backdating attendance on a finished session: what it does, and the times. */
function BackdateCard({ times, onTimes, problem, closed, canEdit, terms, young, date }) {
  const input = { ...flowInput, width: 110, minHeight: 44, fontSize: 16 }
  return <div role="note" aria-label="Backdate attendance" style={{ padding: '14px 16px', marginBottom: 14, borderRadius: 14, border: '1.5px dashed var(--org-a35, var(--border2))', background: 'var(--org-a05, var(--surface2))', color: 'var(--text)' }}>
    <strong style={{ display: 'block', fontSize: 15 }}>Backdate attendance</strong>
    <span style={{ display: 'block', fontSize: 12.5, lineHeight: 1.5, marginTop: 3, color: 'var(--text2)' }}>
      {canEdit
        ? <>Tick anyone below who came but was never signed in, or add someone who isn’t on the list. They’re recorded as <strong>there</strong>{date ? ` on ${date}` : ''} at these times, and count as attended in reports.{closed && young ? ' The register is closed, so each one is also logged as a correction made after the session.' : ''}</>
        : `This ${terms.session} has finished. Only owners, admins and staff with edit access can correct who was there.`}
    </span>
    {canEdit && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 10 }}>
      <label style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.5 }}>Arrived<br /><input type="time" value={times.in} onChange={e => onTimes({ ...times, in: e.target.value })} style={input} /></label>
      <label style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.5 }}>Left<br /><input type="time" value={times.out} onChange={e => onTimes({ ...times, out: e.target.value })} style={input} /></label>
      {problem && <span role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', fontWeight: 700, paddingBottom: 12 }}>{problem}</span>}
    </div>}
  </div>
}

/**
 * Everyone on one session, by kind, with add and remove. `onChanged` is
 * called once, when the sheet closes, if anything changed: the planner's
 * reload is org-wide and must not run on every tap.
 */
export function SessionPeopleSheet({ org, session, kind: startKind = 'young', access, past, onClose, onChanged }) {
  const terms = useTerms()
  const [kind, setKind] = useState(startKind)
  const [rows, setRows] = useState(null)
  const [options, setOptions] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(null)
  const [picked, setPicked] = useState(() => new Set())
  const [search, setSearch] = useState('')
  const [tell, setTell] = useState(true)
  const [note, setNote] = useState('')
  const [walkIn, setWalkInState] = useState(!!session.allow_walk_ins)
  const [headcount, setHeadcount] = useState(null)
  const changed = useRef(false)
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const cancelled = session.status === 'cancelled'
  const after = !!past && !cancelled
  const [times, setTimes] = useState(() => afterDefaults(session))
  const timesProblem = after ? afterTimesProblem(times, session) : null
  const canEdit = !cancelled && (after ? (kind === 'young' ? access.afterYoung : access.afterTeam) : (kind === 'young' ? access.young : access.team))
  const readOnly = cancelled || (after && !canEdit)

  const refresh = useCallback(async () => {
    try {
      const r = await loadRoster(org, session)
      if (alive.current) { setRows(r); setLoadError('') }
    } catch { if (alive.current) setLoadError('Could not load who is on this session. Check your connection and try again.') }
  }, [org, session])

  useEffect(() => {
    loadHeadcount(org.id, session.id).then(h => { if (alive.current) setHeadcount(h) })
  }, [org.id, session.id])

  useEffect(() => {
    refresh()
    loadOptions(org).then(o => { if (alive.current) setOptions(o) })
      .catch(() => { if (alive.current) setOptions({ young: [], staff: [], volunteers: [], failed: true }) })
  }, [org, refresh])

  useEffect(() => { setPicked(new Set()); setSearch(''); setProblem(''); setNote('') }, [kind])

  const roster = useMemo(() => {
    if (!rows) return null
    const children = Object.fromEntries((options?.young || []).map(o => [o.id, { first_name: o.name, group_name: o.group }]))
    const people = Object.fromEntries([...(options?.staff || []), ...(options?.volunteers || [])].map(o => [o.id, { full_name: o.name, job_title: o.sub }]))
    return buildRoster({ session, register: rows.register, team: rows.team, children, people })
  }, [rows, options, session])

  const close = () => { if (busy) return; if (changed.current) onChanged?.(); onClose() }

  const list = roster?.[kind] || []
  const choices = useMemo(() => options && roster ? available(options[kind] || [], roster[kind]) : [], [options, roster, kind])
  const markable = after && canEdit ? list.filter(p => kind === 'young' ? childMarkable(p.att || p) : teamMarkable({ signed_in_at: p.signedIn ? 'x' : null, attended: p.attended })) : []
  const markableIds = new Set(markable.map(p => p.id))
  const shown = choices.filter(o => matches(o, search))
  const groups = useMemo(() => {
    if (kind !== 'young') return []
    const by = {}
    for (const c of choices) if (c.group) (by[c.group] = by[c.group] || []).push(c.id)
    return Object.entries(by).sort(([a], [b]) => a.localeCompare(b))
  }, [choices, kind])

  const add = async ids => {
    setBusy('add'); setProblem(''); setNote('')
    const onList = new Map((roster?.[kind] || []).map(p => [p.id, p]))
    const { error } = after
      ? await addAfter(org, session, kind, ids.map(id => ({ id, att: onList.get(id)?.att || null, rowId: kind === 'young' ? undefined : onList.get(id)?.rowId })), times)
      : await addPeople(org, session, kind, ids)
    if (!alive.current) return
    if (error) { setProblem(error.message || 'That did not save. Try again.'); setBusy(null); return }
    changed.current = true; setPicked(new Set())
    await refresh()
    if (after) { if (alive.current) setNote(`Recorded ${ids.length === 1 ? '1 ' + nouns[kind](1) : `${ids.length} ${nouns[kind](ids.length)}`} as there, ${times.in}–${times.out}.`) }
    else if ((kind === 'volunteers' || kind === 'staff') && tell) {
      // Staff get the push (and its in-app notification) only: the email is
      // worded for volunteers. Young people are never notified from here.
      const { emailed, pushed } = await notifyAddedToSession(org, session, ids, { volunteerEmail: kind === 'volunteers' })
      if (alive.current) setNote(kind === 'volunteers'
        ? (emailed ? `Added, and emailed ${ids.length === 1 ? 'them' : `all ${ids.length}`} with a push notice.` : 'Added. The email could not be sent, so let them know yourself.')
        : (pushed ? `Added, with a push notice to ${ids.length === 1 ? 'them' : `all ${ids.length}`}.` : 'Added. The push notice could not be sent, so let them know yourself.'))
    }
    if (alive.current) setBusy(null)
  }
  const remove = async person => {
    setBusy(person.rowId); setProblem('')
    const { error } = await removePerson(org, session, kind, person)
    if (!alive.current) return
    if (error) setProblem(error.message || 'That did not save. Try again.')
    else { changed.current = true; await refresh() }
    setBusy(null)
  }
  const flipWalkIn = async () => {
    const next = !walkIn
    setBusy('walkin'); setProblem(''); setWalkInState(next)
    const { error } = await setWalkIn(org, session, next)
    if (!alive.current) return
    if (error) { setWalkInState(!next); setProblem(error.message || 'That did not save. Try again.') }
    else changed.current = true
    setBusy(null)
  }
  const toggle = id => setPicked(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next })

  const labels = { young: terms.People, staff: terms.Staff, volunteers: 'Volunteers' }
  const counts = { young: roster?.young.length ?? '…', staff: roster?.staff.length ?? '…', volunteers: roster?.volunteers.length ?? '…' }
  const nouns = { young: n => n === 1 ? terms.person : terms.people, staff: () => terms.Staff.toLowerCase(), volunteers: n => n === 1 ? 'volunteer' : 'volunteers' }
  const date = session.session_date ? format(parseISO(session.session_date), 'EEE d MMM') : ''
  const time = session.start_time ? ` · ${session.start_time.slice(0, 5)}${session.end_time ? `–${session.end_time.slice(0, 5)}` : ''}` : ''
  const cap = kind === 'young' ? session.max_capacity : kind === 'volunteers' ? session.volunteer_limit : null
  const over = cap && list.length + picked.size > cap

  const footer = canEdit && picked.size > 0 ? <div style={{ display: 'grid', gap: 10 }}>
    {(kind === 'volunteers' || kind === 'staff') && !after && <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>
      <input type="checkbox" checked={tell} onChange={e => setTell(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--org-primary, #1B9AAA)' }} />
      {kind === 'volunteers' ? 'Email them and send a push notice' : 'Send a push notice'}
    </label>}
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
    <button onClick={() => setPicked(new Set())} disabled={busy === 'add'} style={flowButton}>Clear</button>
    <button onClick={() => add([...picked])} disabled={busy === 'add' || !!timesProblem} style={{ ...flowButton, flex: 1, border: 0, background: 'var(--org-primary, #1B9AAA)', color: 'var(--org-on-primary, #fff)', fontWeight: 900 }}>
      {busy === 'add' ? (after ? 'Recording…' : 'Adding…') : after ? `Record ${picked.size} as there` : `Add ${picked.size} ${nouns[kind](picked.size)}`}
    </button>
  </div></div> : null

  const phase = cancelled ? 'upcoming' : sessionPhase(session, past)
  const cameList = after ? list.filter(p => came(kind, p)) : []
  const notCame = after ? list.filter(p => !came(kind, p)) : []
  const personRow = p => kind === 'young'
    ? { ...p, sub: [p.sub, after && came(kind, p) ? [clockOf(p.att?.signed_in_at) && `Arrived ${clockOf(p.att.signed_in_at)}`, clockOf(p.att?.signed_out_at) && `left ${clockOf(p.att.signed_out_at)}`].filter(Boolean).join(', ') : STATUS_WORDS[p.status]].filter(Boolean).join(' · ') }
    : { ...p, sub: [p.sub, p.signedIn && !after ? 'Signed in' : after && !p.attended ? 'Not marked as there' : ''].filter(Boolean).join(' · ') }

  return <SessionSheet modal title={PHASE_TITLES[phase]} subtitle={`${session.title}${date ? ` · ${date}${time}` : ''}`} onClose={close} busy={!!busy} footer={footer} width={600}>
    <div role="tablist" aria-label="Kind of person" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, padding: 4, borderRadius: 12, background: 'var(--surface2)', marginBottom: 16 }}>
      {['young', 'staff', 'volunteers'].map(k => <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
        style={{ minHeight: 44, borderRadius: 9, border: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 800, padding: '6px 4px', background: kind === k ? 'var(--surface)' : 'transparent', color: kind === k ? 'var(--text)' : 'var(--text3)', boxShadow: kind === k ? '0 1px 3px #0F172A1f' : 'none' }}>
        {labels[k]} <span style={{ color: 'var(--text3)' }}>{counts[k]}</span>
      </button>)}
    </div>

    {loadError && <p role="alert" style={{ padding: 12, borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 13 }}>{loadError} <button onClick={refresh} style={{ ...flowButton, minHeight: 36, padding: '4px 10px', marginLeft: 6 }}>Retry</button></p>}
    {note && <p role="status" style={{ padding: 12, borderRadius: 10, background: (note.startsWith('Added, and') || note.startsWith('Added, with') || note.startsWith('Recorded') || note.startsWith('Headcount saved')) ? 'var(--ok-bg)' : 'var(--warn-bg)', color: (note.startsWith('Added, and') || note.startsWith('Added, with') || note.startsWith('Recorded') || note.startsWith('Headcount saved')) ? 'var(--ok-text)' : 'var(--warn-text)', fontSize: 13, margin: '0 0 12px' }}>{note}</p>}
    {problem && <p role="alert" style={{ padding: 12, borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 13, margin: '0 0 12px' }}>{problem}</p>}

    {after && roster && <Tally items={[
      ['Came', cameList.length, 'ok'],
      [kind === 'young' ? 'Absent or not marked' : 'Not marked as there', notCame.length, notCame.length ? 'warn' : null],
      ...(kind === 'young' && headcount && headcountTotal(headcount) ? [['Counted at the door', headcountTotal(headcount), null]] : []),
    ]} />}

    {kind === 'young' && !after && <HeadcountCard session={session} headcount={headcount} canCorrect={after && canEdit} terms={terms}
      onSaved={h => { changed.current = true; setHeadcount(h); setNote(`Headcount saved: ${headcountTotal(h)} counted at the door.`) }} />}

    {kind === 'young' && !after && <WalkInCard on={walkIn} canEdit={!readOnly && access.team} busy={busy === 'walkin'} onToggle={flipWalkIn} terms={terms} />}

    {after && <>
      <section aria-label={`${labels[kind]} who came`}>
        <h3 style={{ fontSize: 14, margin: '0 0 4px' }}>Came{roster ? <span style={{ color: 'var(--text3)', fontWeight: 700 }}> · {cameList.length}</span> : null}</h3>
        {!roster ? <p style={{ color: 'var(--text3)', fontSize: 13 }}>Loading…</p>
          : cameList.length === 0 ? <p style={{ color: 'var(--text3)', fontSize: 13, margin: '6px 0 14px' }}>Nobody was signed in{kind === 'young' && headcount && headcountTotal(headcount) ? ' by name (see the headcount above)' : ''}.</p>
          : <ul style={{ listStyle: 'none', margin: '0 0 14px', padding: 0 }}>
            {cameList.map(p => <Row key={p.rowId} person={personRow(p)} action={<span style={{ fontSize: 11.5, color: 'var(--ok-text)', fontWeight: 800 }}>✓ Came</span>} />)}
          </ul>}
      </section>

      {kind === 'young' && <HeadcountCard session={session} headcount={headcount} canCorrect={after && canEdit} terms={terms}
        onSaved={h => { changed.current = true; setHeadcount(h); setNote(`Headcount saved: ${headcountTotal(h)} counted at the door.`) }} />}

      <BackdateCard times={times} onTimes={setTimes} problem={timesProblem} closed={!!session.closed_at} canEdit={canEdit} terms={terms} young={kind === 'young'} date={date} />

      {roster && notCame.length > 0 && <section aria-label={`${labels[kind]} who did not come`}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <h3 style={{ fontSize: 14, margin: '0 0 4px' }}>{kind === 'young' ? 'Absent or not marked' : 'Booked, not marked as there'}<span style={{ color: 'var(--text3)', fontWeight: 700 }}> · {notCame.length}</span></h3>
          {markable.length > 1 && <button onClick={() => setPicked(prev => new Set([...prev, ...markable.map(p => p.id)]))} disabled={busy === 'add'} style={{ ...flowButton, padding: '6px 12px', fontSize: 12.5 }}>Select all {markable.length}</button>}
        </div>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {notCame.map(p => markableIds.has(p.id)
            ? <li key={p.rowId}><PickRow o={{ ...personRow(p), sub: [p.sub, p.status === 'absent' ? 'Absent' : 'Not marked'].filter(Boolean).join(' · ') }} on={picked.has(p.id)} onToggle={() => toggle(p.id)} disabled={busy === 'add'} /></li>
            : <Row key={p.rowId} person={personRow(p)} action={null} />)}
        </ul>
      </section>}
    </>}

    {!after && <section aria-label={`${labels[kind]} on this ${terms.session}`}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <h3 style={{ fontSize: 14, margin: '0 0 4px' }}>{after ? 'On the list' : `On this ${terms.session}`}{cap ? <span style={{ color: over ? 'var(--warn-text)' : 'var(--text3)', fontWeight: 700 }}> · {list.length} of {cap}{kind === 'volunteers' ? ' places' : ''}</span> : null}</h3>
      </div>
      {!roster ? <p style={{ color: 'var(--text3)', fontSize: 13 }}>Loading…</p>
        : list.length === 0 ? <p style={{ color: 'var(--text3)', fontSize: 13, margin: '6px 0 0' }}>{kind === 'young' && walkIn ? `No list needed: anyone who turns up is signed in on the register. You can still add ${terms.people} you know are coming.` : `No ${labels[kind].toLowerCase()} on this ${terms.session} yet.`}</p>
        : <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {list.map(p => {
            const person = kind === 'young' ? { ...p, sub: [p.sub, STATUS_WORDS[p.status]].filter(Boolean).join(' · ') } : { ...p, sub: [p.sub, p.signedIn ? 'Signed in' : after && !p.attended ? 'Not marked as there' : ''].filter(Boolean).join(' · ') }
            if (markableIds.has(p.id)) return <li key={p.rowId}><PickRow o={{ ...person, sub: [person.sub, p.status === 'absent' ? '' : 'Not marked'].filter(Boolean).join(' · ') }} on={picked.has(p.id)} onToggle={() => toggle(p.id)} disabled={busy === 'add'} /></li>
            const action = !canEdit ? null
              : after ? <span style={{ fontSize: 11.5, color: 'var(--ok-text)', fontWeight: 700, textAlign: 'right', maxWidth: 110 }}>{kind === 'young' ? (p.status === 'signed_in' || p.status === 'signed_out' ? 'Attended' : '') : 'Attended'}</span>
              : p.removable ? <button onClick={() => remove(p)} disabled={!!busy} aria-label={`Remove ${p.name}`} style={{ ...flowButton, minWidth: 44, padding: '8px 12px', fontSize: 13, color: 'var(--danger-text)' }}>{busy === p.rowId ? '…' : 'Remove'}</button>
              : <span style={{ fontSize: 11.5, color: 'var(--text3)', fontWeight: 700, textAlign: 'right', maxWidth: 110 }}>{p.lead ? 'Change on Edit' : 'On the register'}</span>
            return <Row key={p.rowId} person={person} action={action} busy={busy === p.rowId} />
          })}
        </ul>}
    </section>}

    {cancelled && <p style={{ marginTop: 16, fontSize: 12.5, color: 'var(--text3)' }}>This {terms.session} is cancelled.</p>}
    {!readOnly && !canEdit && <p style={{ marginTop: 16, fontSize: 12.5, color: 'var(--text3)' }}>You can see who is coming, but your access does not let you change it.</p>}

    {canEdit && <section aria-label={`Add ${labels[kind].toLowerCase()}`} style={{ marginTop: 22 }}>
      <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>{after ? `Add ${labels[kind].toLowerCase()} who were there` : `Add ${labels[kind].toLowerCase()}`}</h3>
      {!options ? <p style={{ color: 'var(--text3)', fontSize: 13 }}>Loading your records…</p> : <>
        {options.failed && <p role="alert" style={{ fontSize: 13, color: 'var(--danger-text)' }}>Could not load your records. Close this and try again.</p>}
        {groups.length > 0 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {groups.map(([g, ids]) => <button key={g} onClick={() => after ? setPicked(prev => new Set([...prev, ...ids])) : add(ids)} disabled={!!busy} style={{ ...flowButton, minHeight: 40, padding: '6px 12px', fontSize: 12.5, borderRadius: 99, color: 'var(--org-ink)', background: 'var(--org-a10)', borderColor: 'var(--org-a20)' }}>+ All of {g} · {ids.length}</button>)}
        </div>}
        {choices.length > 6 && <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={`Search ${labels[kind].toLowerCase()}…`} aria-label={`Search ${labels[kind].toLowerCase()}`} style={{ ...flowInput, marginBottom: 8 }} />}
        {over && <p role="status" style={{ fontSize: 12.5, color: 'var(--warn-text)', margin: '0 0 8px' }}>That is more than the {cap} {kind === 'volunteers' ? 'volunteer places' : 'places'} set for this {terms.session}.</p>}
        {choices.length === 0 ? <p style={{ color: 'var(--text3)', fontSize: 13 }}>
          {kind === 'young' ? `Everyone on your ${terms.people} list is already on this ${terms.session}, or you have none yet.`
            : kind === 'staff' ? `All your ${terms.Staff.toLowerCase()} with a login are on this ${terms.session}.`
            : 'All your volunteers with an account are on this session. Approved volunteers without an account are invited from Volunteers first.'}
        </p> : <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {shown.map(o => {
            return <li key={o.id}><PickRow o={o} on={picked.has(o.id)} onToggle={() => toggle(o.id)} disabled={busy === 'add'} /></li>
          })}
          {shown.length === 0 && <li style={{ color: 'var(--text3)', fontSize: 13, padding: '8px 0' }}>No one matches that search.</li>}
        </ul>}
      </>}
    </section>}
  </SessionSheet>
}

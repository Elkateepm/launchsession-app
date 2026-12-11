import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { VolunteerDetailsCard } from './VolunteerDetails'
import { useModuleAccess } from '../../context/ModuleAccessContext'
import { savePrivateDetails } from '../../lib/memberPrivate'
import { PeopleProfileDrawer } from '../children/PeopleWorkspace'
import AskAdminLock from '../shared/AskAdminLock'
import { Avatar, daysUntil } from './vh_shared'
import Icon from '../../lib/icons'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useVetting } from '../../lib/jurisdiction'
import { todayInLondon } from '../../lib/today'
import { formatDuration, formatHours } from '../../lib/volunteerHours'
import { lockMessage } from '../../lib/sensitiveFields'
import {
  volunteerPerson, accountStatus, rowsForVolunteer, volunteerActivity,
  availabilityText, shortDate, howLongAgo,
} from '../../lib/volunteerProfile'

// The volunteer's profile window: the same side window Young People opens,
// for a volunteer. Works for someone with an account (user_profiles) and for
// someone still only on the organisation's records (volunteer_applications).
//
// Access is the database's: applications and member_private_details (DBS
// number, date of birth, address, emergency contact, notes) only come back to
// people with Personal details access. When that is closed we say so rather
// than show an empty field as "none".

const SESSION_COLUMNS = 'id, title, session_date, start_time, end_time, end_date, session_type, closed_at, cancelled_at, status, location'

const TONES = {
  ok: { color: 'var(--ok-text)', bg: 'var(--ok-bg)' },
  warn: { color: 'var(--warn-text)', bg: 'var(--warn-bg)' },
  neutral: { color: 'var(--text2)', bg: 'var(--border-soft)' },
}

const card = { background: 'var(--surface2)', borderRadius: 14, padding: 16, minWidth: 0 }
const cardTitle = { fontSize: 12, fontWeight: 800, color: 'var(--text)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }
const actionBtn = { minHeight: 44, padding: '0 16px', borderRadius: 10, fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }
const solidBtn = { ...actionBtn, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)' }
const ghostBtn = { ...actionBtn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }

function Row({ label, value, href }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', fontSize: 12.5, borderTop: '1px solid var(--border-soft)' }}>
      <span style={{ color: 'var(--text3)', flexShrink: 0 }}>{label}</span>
      {href
        ? <a href={href} style={{ fontWeight: 700, color: 'var(--org-ink)', textAlign: 'right', overflowWrap: 'anywhere', textDecoration: 'none' }}>{value}</a>
        : <span style={{ fontWeight: 700, color: 'var(--text)', textAlign: 'right', overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>{value}</span>}
    </div>
  )
}

function Stat({ label, value, sub }) {
  return (
    <div style={{ background: 'var(--surface2)', borderRadius: 12, padding: '12px 12px 10px', minWidth: 0 }}>
      <div style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text)', marginTop: 2, lineHeight: 1.15, overflowWrap: 'anywhere' }}>{value}</div>
      {sub && <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}>{sub}</div>}
    </div>
  )
}

function Tags({ items }) {
  if (!items?.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
      {items.map(s => <span key={s} style={{ fontSize: 11, fontWeight: 700, color: 'var(--org-ink)', background: 'var(--org-a05)', borderRadius: 99, padding: '3px 9px' }}>{s}</span>)}
    </div>
  )
}

const asList = v => Array.isArray(v) ? v.filter(Boolean).join(', ') : (typeof v === 'string' ? v : null)
const yesNo = v => v === true ? 'Yes' : v === false ? 'No' : null

export default function VolunteerProfileWindow({
  org, record, kind = 'profile', training = [], recognition = [], upcomingSessions = [],
  personalLocked = false, onClose, onMessage, onInvite, onRemove, onSaved,
}) {
  const isMobile = useIsMobile()
  const { levels } = useModuleAccess()
  const vet = useVetting()
  const person = useMemo(() => volunteerPerson(record, kind), [record, kind])
  const status = accountStatus(person)
  const tone = TONES[status.tone] || TONES.neutral
  const isProfile = person.kind === 'profile'

  const [rows, setRows] = useState([])
  const [sessionsById, setSessionsById] = useState({})
  const [loading, setLoading] = useState(isProfile)
  const [hoursHidden, setHoursHidden] = useState(false)

  // Their own team rows and every session on them: not the page's 60-day
  // list, so the totals cover all time and match the volunteer's Hours tab.
  useEffect(() => {
    if (!isProfile || !person.id || !org?.id) return undefined
    let alive = true
    ;(async () => {
      setLoading(true)
      const { data: teamRows, error } = await supabase.from('session_staff')
        .select('id, session_id, user_id, volunteer_id, role, signed_in_at, signed_out_at')
        .eq('org_id', org.id).or(`user_id.eq.${person.id},volunteer_id.eq.${person.id}`)
      const mine = rowsForVolunteer(teamRows || [], person.id)
      const ids = [...new Set(mine.map(r => r.session_id))]
      const found = {}
      for (let i = 0; i < ids.length; i += 150) {
        const { data } = await supabase.from('sessions').select(SESSION_COLUMNS).in('id', ids.slice(i, i + 150))
        for (const s of data || []) found[s.id] = s
      }
      if (!alive) return
      setHoursHidden(!!error)
      setRows(mine)
      setSessionsById(found)
      setLoading(false)
    })()
    return () => { alive = false }
  }, [isProfile, person.id, org?.id])

  const activity = useMemo(() => volunteerActivity(rows, sessionsById), [rows, sessionsById])
  const today = todayInLondon()

  const [notes, setNotes] = useState(person.notes || '')
  const [savingNotes, setSavingNotes] = useState(false)
  const [notesNote, setNotesNote] = useState('')
  const saveNotes = async () => {
    setSavingNotes(true)
    const { error } = await savePrivateDetails(person.id, { application_notes: notes })
    setSavingNotes(false)
    setNotesNote(error ? 'Not saved. Try again.' : 'Saved')
    if (!error) onSaved?.()
  }

  const [assignId, setAssignId] = useState('')
  const [assigning, setAssigning] = useState(false)
  const bookedIds = new Set(rows.map(r => r.session_id))
  const assignable = upcomingSessions.filter(s => s.session_date >= today && !bookedIds.has(s.id) && !s.cancelled_at)
  const assign = async () => {
    if (!assignId) return
    setAssigning(true)
    await supabase.from('session_staff').insert({ org_id: org.id, session_id: assignId, user_id: person.id, role: 'volunteer' })
    setAssigning(false)
    setAssignId('')
    onSaved?.()
    const s = upcomingSessions.find(x => x.id === assignId)
    if (s) {
      setSessionsById(prev => ({ ...prev, [s.id]: s }))
      setRows(prev => [...prev, { session_id: s.id, user_id: person.id, role: 'volunteer' }])
    }
  }

  const [busy, setBusy] = useState(false)
  const [actionNote, setActionNote] = useState(null)
  const runAction = async (fn, okText) => {
    setBusy(true); setActionNote(null)
    try { const done = await fn(); if (done !== false) setActionNote({ ok: true, text: okText }) } catch (err) { setActionNote({ ok: false, text: err.message }) }
    setBusy(false)
  }

  const dbsDays = daysUntil(person.dbs_expiry)
  const dbsState = !person.dbs_expiry ? null
    : dbsDays < 0 ? { text: `Expired ${shortDate(person.dbs_expiry)}`, color: 'var(--danger-text)' }
      : dbsDays <= 30 ? { text: `Expires ${shortDate(person.dbs_expiry)}`, color: 'var(--warn-text)' }
        : { text: `Valid until ${shortDate(person.dbs_expiry)}`, color: 'var(--ok-text)' }

  const raw = person.raw || {}
  const last = activity.lastVolunteered
  const next = activity.nextBooked
  const grid = { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 14 }
  const personalLock = <AskAdminLock compact />

  return (
    <PeopleProfileDrawer name={person.name} onClose={onClose} heading="Volunteer profile">
      <div style={{ background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)', padding: isMobile ? 16 : 22 }}>

        {/* Who they are */}
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', marginBottom: 16, flexWrap: 'wrap' }}>
          <Avatar name={person.name} photoUrl={person.photo_url} size={56} color={org?.primary_color || undefined} />
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)', overflowWrap: 'anywhere' }}>{person.name}</div>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>
              Volunteer{raw.job_title ? ` · ${raw.job_title}` : ''}{person.submitted_at ? ` · on your records since ${shortDate(person.submitted_at)}` : raw.created_at ? ` · joined ${shortDate(raw.created_at)}` : ''}
            </div>
            <Tags items={person.skills} />
          </div>
          <span style={{ fontSize: 11.5, fontWeight: 800, color: tone.color, background: tone.bg, borderRadius: 99, padding: '5px 11px', whiteSpace: 'nowrap' }}>
            {status.key === 'signed_up' ? '● ' : ''}{status.label}
          </span>
        </div>

        {personalLocked && (
          <AskAdminLock title="Some of this record is hidden from you" style={{ marginBottom: 14 }}>
            {lockMessage({ details: true })}
          </AskAdminLock>
        )}

        {/* Hours and activity */}
        {isProfile ? (
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, 1fr)', gap: 10, marginBottom: 18 }}>
            <Stat label="Hours in total" value={loading ? '…' : formatHours(activity.totalMinutes)} sub={activity.live ? 'On a session now' : null} />
            <Stat label="Hours this month" value={loading ? '…' : formatHours(activity.monthMinutes)} />
            <Stat label="Sessions done" value={loading ? '…' : activity.sessionCount} />
            <Stat label="Last volunteered" value={loading ? '…' : last ? howLongAgo(last.day, today) : 'Not yet'} sub={last ? shortDate(last.day) : null} />
          </div>
        ) : (
          <div style={{ ...card, marginBottom: 18, fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.5 }}>
            <Icon name="🕒" /> Hours and sessions start counting once {person.name.split(' ')[0]} is on LaunchSession and is signed in on a register.
          </div>
        )}
        {hoursHidden && (
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: -8, marginBottom: 14 }}>Session history needs Sessions access. Ask an admin.</div>
        )}

        <div style={grid}>
          {isProfile && (
            <div style={{ ...card, gridColumn: '1 / -1' }}>
              <div style={cardTitle}><Icon name="📅" /> When they volunteer</div>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 10, marginBottom: 10 }}>
                <div style={{ background: 'var(--surface)', borderRadius: 12, padding: 12, border: '1px solid var(--border-soft)' }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase' }}>Last volunteered</div>
                  {last ? (<>
                    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginTop: 3 }}>{last.session?.title || 'A session'}</div>
                    <div style={{ fontSize: 12, color: 'var(--text3)' }}>{shortDate(last.day)} · {last.live ? 'there now' : formatDuration(last.minutes)}</div>
                  </>) : <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 3 }}>{loading ? 'Loading…' : 'Not signed in on a register yet'}</div>}
                </div>
                <div style={{ background: 'var(--surface)', borderRadius: 12, padding: 12, border: '1px solid var(--border-soft)' }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase' }}>Next booked</div>
                  {next ? (<>
                    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginTop: 3 }}>{next.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--text3)' }}>{shortDate(next.session_date)}{next.start_time ? ` · ${next.start_time.slice(0, 5)}` : ''}</div>
                  </>) : <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 3 }}>{loading ? 'Loading…' : 'Nothing booked'}</div>}
                </div>
              </div>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', margin: '4px 0 2px' }}>Recent sessions</div>
              {activity.recent.length ? activity.recent.map(r => (
                <Row key={r.id} label={shortDate(r.day)} value={`${r.session?.title || 'Session'} · ${r.live ? 'there now' : formatDuration(r.minutes)}`} />
              )) : <div style={{ fontSize: 12, color: 'var(--text3)', padding: '4px 0' }}>{loading ? 'Loading…' : 'No sessions on the register yet.'}</div>}
            </div>
          )}

          {/* Contact */}
          <div style={card}>
            <div style={cardTitle}><Icon name="📞" /> Contact</div>
            <Row label="Email" value={person.email} href={person.email ? `mailto:${person.email}` : null} />
            <Row label="Phone" value={person.phone} href={person.phone ? `tel:${person.phone}` : null} />
            <Row label="Prefers" value={raw.preferred_contact || raw.communication_preference} />
            {personalLocked ? <div style={{ marginTop: 6 }}>{personalLock}</div> : (<>
              <Row label="Date of birth" value={shortDate(person.date_of_birth)} />
            </>)}
            {!person.email && !person.phone && <div style={{ fontSize: 12, color: 'var(--warn-text)', marginTop: 4 }}>No email or phone on file.</div>}
          </div>

          {/* Emergency contact */}
          <div style={card}>
            <div style={cardTitle}><Icon name="🆘" /> Emergency contact</div>
            {personalLocked ? personalLock : (person.emergency_contact_name || person.emergency_contact_phone) ? (<>
              <Row label="Name" value={person.emergency_contact_name} />
              <Row label="Relationship" value={person.emergency_contact_relationship} />
              <Row label="Phone" value={person.emergency_contact_phone} href={person.emergency_contact_phone ? `tel:${person.emergency_contact_phone}` : null} />
            </>) : <div style={{ fontSize: 12, color: 'var(--text3)' }}>None recorded</div>}
          </div>

          {!personalLocked && (
            <VolunteerDetailsCard key={person.id} org={org} record={raw} application={!isProfile}
              editable={levels?.personal_details === 'edit' && (isProfile || levels?.volunteers === 'edit')}
              onSaved={() => onSaved?.()} />
          )}

          {/* Skills & availability */}
          <div style={card}>
            <div style={cardTitle}><Icon name="✨" /> Skills & availability</div>
            <Row label="Available" value={availabilityText(person.availability) || 'Not given'} />
            <Row label="Interests" value={asList(person.interests)} />
            <Row label="Languages" value={asList(raw.languages)} />
            <Row label="Qualifications" value={asList(raw.qualifications)} />
            <Row label="Age groups" value={asList(raw.age_groups)} />
            {!person.skills?.length && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>No skills recorded</div>}
          </div>

          {/* Vetting */}
          <div style={card}>
            <div style={cardTitle}><Icon name="🛡️" /> {vet.scheme} & training</div>
            {dbsState ? <Row label={vet.scheme} value={<span style={{ color: dbsState.color }}>{dbsState.text}</span>} /> : <Row label={vet.scheme} value="Not on file" />}
            {personalLocked ? <div style={{ marginTop: 6 }}>{personalLock}</div> : <Row label="Number" value={person.dbs_number} />}
            {training.map(t => <Row key={t.id} label={String(t.training_type || 'Training').replace(/_/g, ' ')} value={t.status} />)}
            {recognition.map(r => <Row key={r.id} label={r.title} value={shortDate(r.awarded_at)} />)}
          </div>

          {/* Application answers */}
          <div style={{ ...card, gridColumn: '1 / -1' }}>
            <div style={cardTitle}><Icon name="📝" /> Application answers</div>
            {personalLocked && !isProfile ? personalLock : (<>
              <Row label="Experience" value={raw.experience} />
              <Row label="Volunteered before" value={yesNo(raw.volunteered_before) || (typeof raw.volunteered_before === 'string' ? raw.volunteered_before : null)} />
              <Row label="Group size" value={raw.group_size} />
              <Row label="Fun fact" value={raw.fun_fact} />
              {!personalLocked && (<>
                <Row label="Access needs" value={raw.accessibility_requirements} />
                <Row label="Medical" value={raw.medical_conditions} />
                <Row label="Dietary" value={raw.dietary_requirements} />
              </>)}
              <Row label="Agreements signed" value={raw.signed_at ? shortDate(raw.signed_at) : null} />
              {!isProfile && person.notes && <Row label="Notes" value={person.notes} />}
              {!raw.experience && !raw.fun_fact && !raw.group_size && !raw.signed_at && !(!isProfile && person.notes) && (
                <div style={{ fontSize: 12, color: 'var(--text3)' }}>No application answers on file.</div>
              )}
            </>)}
          </div>

          {/* Notes (private) and assign, for volunteers with an account */}
          {isProfile && (
            <div style={card}>
              <div style={cardTitle}><Icon name="🗒️" /> Notes</div>
              {personalLocked ? personalLock : (<>
                <textarea value={notes} onChange={e => { setNotes(e.target.value); setNotesNote('') }} rows={3} aria-label="Notes about this volunteer"
                  placeholder="Private notes about this volunteer…"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '9px 12px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 13, fontFamily: 'inherit', resize: 'vertical', background: 'var(--surface)', color: 'var(--text)' }} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
                  <button type="button" onClick={saveNotes} disabled={savingNotes} style={ghostBtn}>{savingNotes ? 'Saving…' : 'Save notes'}</button>
                  {notesNote && <span role="status" style={{ fontSize: 12, fontWeight: 700, color: notesNote === 'Saved' ? 'var(--ok-text)' : 'var(--danger-text)' }}>{notesNote}</span>}
                </div>
              </>)}
            </div>
          )}
          {isProfile && status.key === 'signed_up' && (
            <div style={card}>
              <div style={cardTitle}><Icon name="➕" /> Put on a session</div>
              <select value={assignId} onChange={e => setAssignId(e.target.value)} aria-label="Choose an upcoming session"
                style={{ width: '100%', minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 13, background: 'var(--surface)', color: 'var(--text)', fontFamily: 'inherit' }}>
                <option value="">Choose an upcoming session…</option>
                {assignable.map(s => <option key={s.id} value={s.id}>{s.title} · {shortDate(s.session_date)}</option>)}
              </select>
              <button type="button" onClick={assign} disabled={!assignId || assigning} style={{ ...solidBtn, marginTop: 8, width: '100%', opacity: assignId ? 1 : 0.5 }}>{assigning ? 'Adding…' : 'Add to session'}</button>
            </div>
          )}
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 18 }}>
          {isProfile && onMessage && <button type="button" onClick={onMessage} style={solidBtn}>Message {person.name.split(' ')[0]}</button>}
          {!isProfile && onInvite && person.email && (
            <button type="button" disabled={busy} onClick={() => runAction(() => onInvite(record), `Invite sent to ${person.email}.`)} style={{ ...solidBtn, opacity: busy ? 0.6 : 1 }}>
              {busy ? 'Sending…' : 'Invite to LaunchSession'}
            </button>
          )}
          {!isProfile && !person.email && <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text3)', alignSelf: 'center' }}>Add an email to invite them</span>}
          {!isProfile && onRemove && (
            <button type="button" disabled={busy} onClick={() => runAction(() => onRemove(record), 'Taken off the list.')} style={{ ...ghostBtn, color: 'var(--danger-text)' }}>Take off this list</button>
          )}
        </div>
        {actionNote && (
          <div role="status" style={{ marginTop: 12, fontSize: 12.5, fontWeight: 700, borderRadius: 10, padding: '8px 12px',
            color: actionNote.ok ? 'var(--ok-text)' : 'var(--danger-text)', background: actionNote.ok ? 'var(--ok-bg)' : 'var(--danger-bg)' }}>{actionNote.text}</div>
        )}
      </div>
    </PeopleProfileDrawer>
  )
}

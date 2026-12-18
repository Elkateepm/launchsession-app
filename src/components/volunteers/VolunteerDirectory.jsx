import React, { useState, useMemo } from 'react'
import { motion } from 'framer-motion'
import { Card, SectionTitle, Badge, Avatar, statusStyle, daysUntil, inputStyle, btnBrand, btnGhost, PURPLE } from './vh_shared'
import { teamMinutes } from '../../lib/volunteerHours'
import Icon from '../../lib/icons'
import { useVetting, localiseVetting } from '../../lib/jurisdiction'
import { todayInLondon } from '../../lib/today'
import VolunteerProfileWindow from './VolunteerProfileWindow'

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'available', label: 'Available' },
  { key: 'unavailable', label: 'Unavailable' },
  { key: 'pending', label: 'Pending' },
  { key: 'no_login', label: 'No login yet' },
  { key: 'dbs_expiring', label: 'DBS Expiring' },
]

function volunteerStats(v, sessionStaff, sessions) {
  const mine = sessionStaff.filter(ss => ss.volunteer_id === v.id || ss.user_id === v.id)
  const sessionsById = Object.fromEntries(sessions.map(s => [s.id, s]))
  // Hours and attendance come from the register: a session counts when they
  // were signed in on it (lib/volunteerHours.js), not because they were booked.
  const completed = mine.filter(ss => {
    const s = sessionsById[ss.session_id]
    return s && s.session_date <= todayInLondon()
  })
  const attended = completed.filter(ss => ss.signed_in_at)
  const hours = mine.reduce((sum, ss) => sum + teamMinutes(ss, sessionsById[ss.session_id]), 0) / 60
  const attendancePct = completed.length ? Math.round((attended.length / completed.length) * 100) : null
  const upcoming = mine
    .map(ss => sessionsById[ss.session_id])
    .filter(s => s && s.session_date >= todayInLondon())
    .sort((a, b) => a.session_date.localeCompare(b.session_date))[0]
  return { sessionsCompleted: attended.length, hours: Math.round(hours), attendancePct, nextSession: upcoming }
}

// People accepted onto the team without an invite are volunteer_applications
// rows (status 'approved'). They sit in the directory with everyone else,
// marked "No login yet", and can be invited from their card.
const recordName = a => a.full_name || `${a.first_name || ''} ${a.last_name || ''}`.trim()
export const asDirectoryEntry = a => ({ ...a, full_name: recordName(a), noLogin: true })

export default function VolunteerDirectory({ org, volunteers, sessionStaff, sessions, training, recognition, onMessageVolunteer, onDataChange, personalLocked = false, initialFilter = 'all', noLogin = [], onInvite, onRemoveRecord }) {
  const vet = useVetting()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState(initialFilter || 'all')
  const [selected, setSelected] = useState(null)
  const primary = org?.primary_color || PURPLE

  const everyone = useMemo(() => [...volunteers, ...noLogin.map(asDirectoryEntry)]
    .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')), [volunteers, noLogin])
  const filtered = useMemo(() => {
    return everyone.filter(v => {
      if (search && !(`${v.full_name} ${v.email}`.toLowerCase().includes(search.toLowerCase()))) return false
      if (filter === 'available') return (v.availability && Object.values(v.availability).some(Boolean))
      if (filter === 'unavailable') return !(v.availability && Object.values(v.availability).some(Boolean))
      if (filter === 'pending') return v.status === 'pending'
      if (filter === 'no_login') return !!v.noLogin
      if (v.noLogin && (filter === 'available' || filter === 'unavailable')) return false
      if (filter === 'dbs_expiring') { const d = daysUntil(v.dbs_expiry); return d !== null && d <= 30 }
      return true
    })
  }, [everyone, search, filter])

  return (
    <div>
      <SectionTitle icon="📇" title="Volunteer Directory" subtitle={`${everyone.length} volunteer${everyone.length !== 1 ? 's' : ''} in your organisation${noLogin.length ? ` · ${noLogin.length} without a login yet` : ''}`} />

      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search volunteers..."
          style={{ ...inputStyle, maxWidth: 280 }} />
        {FILTERS.map(f => (
          <button key={f.key} onClick={() => setFilter(f.key)} style={{
            padding: '7px 14px', borderRadius: 99, border: 'none', cursor: 'pointer', fontSize: 12.5, fontWeight: 700,
            background: filter === f.key ? 'var(--org-solid)' : 'var(--surface)', color: filter === f.key ? 'var(--org-on-solid)' : 'var(--text2)',
            boxShadow: filter === f.key ? 'none' : '0 1px 3px rgba(15,23,42,0.08)',
          }}>{localiseVetting(f.label, vet)}</button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Card style={{ textAlign: 'center', padding: '48px 24px' }}>
          <div style={{ fontSize: 36, marginBottom: 10 }}>📇</div>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>No volunteers match this view</div>
          <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 4 }}>Try a different search or filter.</div>
        </Card>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
          {filtered.map((v, i) => {
            if (v.noLogin) return <NoLoginCard key={`rec-${v.id}`} v={v} i={i} primary={primary} vet={vet} onOpen={() => setSelected(v)} onInvite={onInvite} />
            const stats = volunteerStats(v, sessionStaff, sessions)
            const st = v.status === 'pending' ? statusStyle('pending') : statusStyle(stats.attendancePct === null ? 'available' : (stats.attendancePct >= 60 ? 'available' : 'unavailable'))
            const spotlighted = recognition.some(r => r.volunteer_id === v.id && r.type === 'spotlight')
            return (
              <motion.div key={v.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
                whileHover={{ y: -3, boxShadow: '0 12px 30px rgba(15,23,42,0.1)' }}
                onClick={() => setSelected(v)}
                role="button" tabIndex={0} aria-label={`Open ${v.full_name || 'volunteer'}'s profile`}
                onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSelected(v) } }}
                style={{ background: 'var(--surface)', backdropFilter: 'blur(20px)', border: '1px solid rgba(15,23,42,0.06)', borderRadius: 20, padding: 16, cursor: 'pointer' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <Avatar name={v.full_name} photoUrl={v.photo_url} color={primary} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      {v.full_name || '—'} {spotlighted && <span title="Recognised"><Icon name="✨" /></span>}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text3)' }}>{v.email}</div>
                  </div>
                  <Badge bg={st.bg} color={st.color}>{st.label}</Badge>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 10 }}>
                  <MiniStat label="Sessions" value={stats.sessionsCompleted} />
                  <MiniStat label="Hours" value={stats.hours} />
                  <MiniStat label="Attend." value={stats.attendancePct !== null ? `${stats.attendancePct}%` : '—'} />
                </div>
                {(v.skills || []).length > 0 && (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
                    {v.skills.slice(0, 3).map(s => <Badge key={s} bg="rgba(124,92,252,0.1)" color={PURPLE}>{s}</Badge>)}
                  </div>
                )}
                <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginBottom: 10 }}>
                  {stats.nextSession ? `Next: ${stats.nextSession.title} · ${new Date(stats.nextSession.session_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : 'No upcoming sessions'}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button onClick={e => { e.stopPropagation(); onMessageVolunteer?.(v) }} style={{ ...btnGhost, flex: 1, padding: '7px 0', fontSize: 12 }}>Message</button>
                  <button onClick={e => { e.stopPropagation(); setSelected(v) }} style={{ ...btnBrand, flex: 1, padding: '7px 0', fontSize: 12 }}>Profile</button>
                </div>
              </motion.div>
            )
          })}
        </div>
      )}

      {selected?.noLogin && (
        <VolunteerProfileWindow org={org} kind="application" record={selected} personalLocked={personalLocked}
          onClose={() => setSelected(null)}
          onInvite={onInvite ? async a => { const ok = await onInvite(a); if (ok) setSelected(null); return false } : undefined}
          onRemove={onRemoveRecord ? async a => { const ok = await onRemoveRecord(a); if (ok) setSelected(null); return ok } : undefined} />
      )}
      {selected && !selected.noLogin && (
        <VolunteerProfileWindow
          org={org}
          kind="profile"
          record={selected}
          personalLocked={personalLocked}
          training={training.filter(t => t.volunteer_id === selected.id)}
          recognition={recognition.filter(r => r.volunteer_id === selected.id)}
          upcomingSessions={sessions}
          onClose={() => setSelected(null)}
          onMessage={() => { onMessageVolunteer?.(selected); setSelected(null) }}
          onSaved={onDataChange}
        />
      )}
    </div>
  )
}

function MiniStat({ label, value }) {
  return (
    <div style={{ background: 'var(--surface2)', borderRadius: 10, padding: '6px 4px', textAlign: 'center' }}>
      <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{value}</div>
      <div style={{ fontSize: 9.5, color: 'var(--text-faint)', fontWeight: 700, textTransform: 'uppercase' }}>{label}</div>
    </div>
  )
}

// A volunteer on the team who hasn't been sent a login. Same size as the
// other cards, so the directory reads as one list.
function NoLoginCard({ v, i, primary, vet, onOpen, onInvite }) {
  const [sending, setSending] = useState(false)
  const btn = { flex: 1, minHeight: 44, borderRadius: 11, fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }}
      data-testid={`directory-nologin-${v.id}`}
      onClick={onOpen} role="button" tabIndex={0} aria-label={`Open ${v.full_name || 'volunteer'}'s details`}
      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen() } }}
      style={{ background: 'var(--surface)', border: '1.5px dashed var(--border)', borderRadius: 20, padding: 16, cursor: 'pointer', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <Avatar name={v.full_name || v.email} color={primary} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{v.full_name || '—'}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[v.email || 'No email', v.phone].filter(Boolean).join(' · ')}</div>
        </div>
        <Badge bg="var(--surface2)" color="var(--text2)">No login yet</Badge>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 10, lineHeight: 1.4 }}>
        On your team. They can't see the volunteer portal or be added to sessions until they have a login.
      </div>
      {(v.skills || []).length > 0 && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
          {v.skills.slice(0, 3).map(s => <Badge key={s} bg="var(--org-a10, var(--surface2))" color="var(--org-ink)">{s}</Badge>)}
        </div>
      )}
      {!v.dbs_number && !v.dbs_certificate_path && (
        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--danger-text)', marginBottom: 10 }}>No {vet.scheme} info</div>
      )}
      <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
        {v.email && onInvite ? (
          <button type="button" disabled={sending}
            onClick={async e => { e.stopPropagation(); setSending(true); try { await onInvite(v) } finally { setSending(false) } }}
            style={{ ...btn, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', opacity: sending ? 0.6 : 1 }}>{sending ? 'Sending…' : 'Send invite'}</button>
        ) : (
          <span style={{ flex: 1, alignSelf: 'center', fontSize: 11.5, fontWeight: 700, color: 'var(--text-faint)' }}>{v.email ? '' : 'Add an email to invite'}</span>
        )}
        <button type="button" onClick={e => { e.stopPropagation(); onOpen() }} style={{ ...btn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }}>Details</button>
      </div>
    </motion.div>
  )
}

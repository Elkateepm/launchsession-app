import React from 'react'
import { motion } from 'framer-motion'
import { Card, SectionTitle, Badge } from './vh_shared'
import Icon from '../../lib/icons'
import { todayInLondon } from '../../lib/today'
import { sessionCover, isCancelled, when } from './volunteerAttention'

// How a session's volunteer cover looks. A session with no target is not
// given one: the old screen assumed 2, so a session with only its staff lead
// on it showed "Needs volunteers" to an organisation that has none.
export function coverLook(cover) {
  if (cover.state === 'covered') return { color: 'var(--ok-text)', bar: '#16A34A', label: 'Covered', pct: 100 }
  if (cover.state === 'short') {
    const pct = Math.round((cover.booked / cover.target) * 100)
    return cover.booked === 0
      ? { color: 'var(--danger-text)', bar: '#DC2626', label: `Needs ${cover.short}`, pct }
      : { color: 'var(--warn-text)', bar: '#D97706', label: `Needs ${cover.short} more`, pct }
  }
  if (cover.state === 'booked') return { color: 'var(--org-ink)', bar: 'var(--org-solid)', label: `${cover.booked} booked`, pct: null }
  return { color: 'var(--text3)', bar: null, label: 'No target set', pct: null }
}

export function coverCount(cover) {
  return cover.target ? `${cover.booked} of ${cover.target}` : `${cover.booked} booked`
}

const btn = { minHeight: 44, padding: '0 14px', borderRadius: 11, fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }

export default function VolunteersCoverage({ sessions, sessionStaff, volunteers, onAddVolunteers, onRequestCover, onSetTarget }) {
  const today = todayInLondon()
  const upcoming = sessions
    .filter(s => s.session_date >= today && !isCancelled(s))
    .sort((a, b) => `${a.session_date} ${a.start_time || ''}`.localeCompare(`${b.session_date} ${b.start_time || ''}`))

  return (
    <div>
      <SectionTitle icon="🗓️" title="Coverage" subtitle="Every upcoming session and how many volunteers are on it" />
      {upcoming.length === 0 ? (
        <Card style={{ textAlign: 'center', padding: '48px 24px' }}>
          <div style={{ fontSize: 36, marginBottom: 10 }}><Icon name="🗓️" /></div>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>No upcoming sessions</div>
          <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 4 }}>Coverage will appear here once sessions are scheduled.</div>
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {upcoming.map((s, i) => {
            const cover = sessionCover(s, sessionStaff)
            const look = coverLook(cover)
            const suggestions = cover.state === 'short'
              ? volunteers.filter(v => !cover.ids.has(v.id)).slice(0, 3)
              : []
            return (
              <motion.div key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }}
                data-testid={`cover-${s.id}`}
                style={{ background: 'var(--surface)', border: '1px solid var(--border-soft, var(--border))', borderRadius: 18, padding: 16 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{s.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>
                      {when(s.session_date, today)}{s.start_time ? ` · ${String(s.start_time).slice(0, 5)}` : ''}{s.end_time ? `–${String(s.end_time).slice(0, 5)}` : ''}{s.location ? ` · ${s.location}` : ''}
                    </div>
                  </div>
                  <Badge bg="var(--surface2)" color={look.color}>{look.label}</Badge>
                </div>
                {look.pct !== null && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                    <div style={{ flex: 1, height: 7, background: 'var(--surface3, var(--surface-hover))', borderRadius: 99, overflow: 'hidden' }}>
                      <motion.div initial={{ width: 0 }} animate={{ width: `${look.pct}%` }} transition={{ duration: 0.6, ease: 'easeOut' }}
                        style={{ height: '100%', background: look.bar, borderRadius: 99 }} />
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)', flexShrink: 0 }}>{coverCount(cover)}</div>
                  </div>
                )}
                {cover.state === 'no_target' && (
                  <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 12 }}>No volunteers on it yet, and it doesn't say how many it needs.</div>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button onClick={() => onAddVolunteers?.(s)} style={{ ...btn, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)' }}>Add volunteers</button>
                  {cover.state === 'short' && (
                    <button onClick={() => onRequestCover?.(s)} style={{ ...btn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>Ask for cover</button>
                  )}
                  {!cover.target && onSetTarget && (
                    <button onClick={() => onSetTarget(s)} style={{ ...btn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>Set a target</button>
                  )}
                  {suggestions.length > 0 && (
                    <span style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>Could help: {suggestions.map(v => (v.preferred_name || v.full_name || '').split(' ')[0]).join(', ')}</span>
                  )}
                </div>
              </motion.div>
            )
          })}
        </div>
      )}
    </div>
  )
}

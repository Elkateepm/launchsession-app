import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { displayTitle } from '../../lib/sessionForm'
import Icon from '../../lib/icons'
import OverlayPortal from '../shared/OverlayPortal'
import InjuryForm from '../incidents/InjuryForm'

// ─── QUICK ACTIONS ─────────────────────────────────────────────────────────
// The rail's quick actions used to be three safeguarding buttons that opened
// another page. They now follow the day: the jobs still open today come
// first, each finishing in place, then the record-it-now buttons (pre-filled
// with today's session), then the ways to start something.
//
// Every action reuses an existing flow — EndSessionFlow for closing a
// register, the reflection modal, session_staff assignment, the concern and
// injury forms, ReportShareSheet, the session wizard and the add-person
// chooser — so nothing here invents a new backend behaviour. Role gating
// matches the places those flows already live: closing a register needs
// registers edit + admin/owner/staff, assigning staff and reflecting need
// planner edit, an injury needs staff or above, a concern needs the
// safeguarding module.

// The UTC instant of midnight in Europe/London on the given London date.
// London is UTC or UTC+1, so midnight UTC is either that midnight or one
// hour earlier; reading the London hour at the guess tells us which.
export function londonDayStartIso(londonDateStr) {
  const guess = new Date(`${londonDateStr}T00:00:00Z`)
  const londonHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(guess))
  return new Date(guess.getTime() - (londonHour === 1 ? 3600000 : 0)).toISOString()
}

const timeOf = s => (s.start_time || '').slice(0, 5)
const endOf = s => (s.end_time || '').slice(0, 5)
const shortDate = iso => {
  if (!iso) return ''
  return new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}
const clockTime = iso => {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

const panelShell = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20, padding: 18, boxShadow: '0 12px 28px rgba(15,23,42,0.06)' }
const panelTitle = { margin: '0 0 4px', fontSize: 15, fontWeight: 900, color: 'var(--text, #111)' }
const groupLabel = { fontSize: 11, fontWeight: 850, letterSpacing: 1.1, textTransform: 'uppercase', color: 'var(--text3)', margin: '18px 0 8px' }
const rowBtn = {
  display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 56, padding: '10px 12px',
  border: '1px solid var(--border)', borderRadius: 14, background: 'var(--surface)',
  cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', marginBottom: 8,
}
const rowIcon = { width: 36, height: 36, borderRadius: 10, display: 'grid', placeItems: 'center', fontSize: 17, flexShrink: 0, background: 'var(--org-a10)', color: 'var(--org-ink)' }
const rowTitle = { fontSize: 13.5, fontWeight: 800, color: 'var(--text)', lineHeight: 1.3 }
const rowSub = { fontSize: 12, color: 'var(--text3)', lineHeight: 1.4, marginTop: 1 }
const doneRow = {
  display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 48, padding: '10px 12px',
  borderRadius: 14, background: 'var(--org-a05)', marginBottom: 8,
}
const badgeStyle = { fontSize: 11, fontWeight: 800, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 99, padding: '3px 9px', whiteSpace: 'nowrap' }
const badgeDoneStyle = { ...badgeStyle, color: 'var(--org-ink)', background: 'var(--org-a10)', borderColor: 'var(--org-border)' }

function Sheet({ title, subtitle, onClose, children, isMobile }) {
  return (
    <OverlayPortal>
      <div onMouseDown={e => { if (e.target === e.currentTarget) onClose() }} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 10700, display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 20 }}>
        <div role="dialog" aria-modal="true" aria-label={title} style={{
          background: 'var(--surface)', borderRadius: isMobile ? '24px 24px 0 0' : 22, width: '100%', maxWidth: isMobile ? '100%' : 460,
          maxHeight: isMobile ? '92vh' : '90vh', overflowY: 'auto', boxSizing: 'border-box', boxShadow: '0 32px 80px rgba(0,0,0,0.35)',
          padding: `${isMobile ? 16 : 22}px 20px calc(24px + env(safe-area-inset-bottom, 0px))`,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 6 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: 'var(--text)' }}>{title}</h2>
              {subtitle && <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text3)', lineHeight: 1.55 }}>{subtitle}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--surface2)', border: 'none', cursor: 'pointer', fontSize: 18, flexShrink: 0, color: 'var(--text2)' }}>×</button>
          </div>
          {children}
        </div>
      </div>
    </OverlayPortal>
  )
}

export default function QuickActionsPanel(props) {
  const {
    org, userProfile, people, terms, today, isMobile,
    todaySessions, sessionStaffList, openRegisters, signedInBySession, signedInStill,
    oldestReflection, reflectionsDue, reviewCount,
    canCloseRegisters, canAssignStaff, canReflect, canRaiseConcern, canLogInjury, canShare,
    canPlanSession, canAddPerson, defaultSession,
    onCloseRegister, onReflect, onStaffAssigned, onRaiseConcern, onShare, onNewSession, onAddPerson,
    onOpenAccidentBook, loggedRefresh,
  } = props

  const [dialog, setDialog] = useState(null) // 'close' | 'staff' | 'share' | null
  const [injuryOpen, setInjuryOpen] = useState(false)
  const [team, setTeam] = useState(null)
  const [assigning, setAssigning] = useState('')
  const [assignError, setAssignError] = useState('')
  const [copied, setCopied] = useState(false)
  const [logged, setLogged] = useState([])
  const [loggedTick, setLoggedTick] = useState(0)

  // Sessions that still need a team: today's, not closed, nobody assigned.
  const openToday = useMemo(() => (todaySessions || []).filter(s => !s.closed_at), [todaySessions])
  const unstaffed = useMemo(() => openToday.filter(s => (sessionStaffList[s.id] || []).length === 0), [openToday, sessionStaffList])
  const staffFor = s => sessionStaffList[s.id] || []

  const jobsOpen =
    (canCloseRegisters && openRegisters.length > 0 ? 1 : 0) +
    (canAssignStaff && unstaffed.length > 0 ? 1 : 0) +
    (canReflect && oldestReflection ? 1 : 0)
  const jobsDone =
    (canCloseRegisters && openToday.length > 0 && openRegisters.length === 0) ||
    (canAssignStaff && openToday.length > 0 && unstaffed.length === 0) ||
    (canReflect && reviewCount > 0 && !oldestReflection)

  const hasAnything =
    (canCloseRegisters && openToday.length > 0) ||
    (canAssignStaff && openToday.length > 0) ||
    (canReflect && (oldestReflection || reviewCount > 0)) ||
    canRaiseConcern || canLogInjury ||
    (canShare && todaySessions.length > 0) ||
    canPlanSession || canAddPerson

  // Concerns and injuries logged today, wherever they were raised — the
  // panel's own saves refresh this, and so do saves from the Hub's concern
  // form via loggedRefresh.
  useEffect(() => {
    if (!org?.id || !today) return undefined
    let cancelled = false
    const start = londonDayStartIso(today)
    Promise.all([
      supabase.from('cause_for_concern').select('id, child_name, created_at').eq('org_id', org.id).gte('created_at', start).order('created_at', { ascending: false }).limit(10),
      supabase.from('child_injuries').select('id, child_name, occurred_at, created_at').eq('org_id', org.id).gte('created_at', start).order('created_at', { ascending: false }).limit(10),
    ]).then(([c, i]) => {
      if (cancelled) return
      const rows = [
        ...(c.data || []).map(r => ({ key: `concern-${r.id}`, kind: 'Concern', child: r.child_name, at: r.created_at })),
        ...(i.data || []).map(r => ({ key: `injury-${r.id}`, kind: 'Injury', child: r.child_name, at: r.occurred_at || r.created_at })),
      ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 6)
      setLogged(rows)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [org?.id, today, loggedRefresh, loggedTick])

  const shareMessage = useMemo(() => {
    if (!todaySessions.length) return ''
    const lines = todaySessions.map(s => {
      const when = `${timeOf(s)}${endOf(s) ? `–${endOf(s)}` : ''}`
      const where = s.location ? ` — ${s.location}` : ''
      return `• ${when} ${displayTitle(s)}${where}`
    })
    const noun = (terms?.Sessions || 'Sessions').toLowerCase()
    return `Hi everyone — today's ${noun} at ${org?.name || ''} (${shortDate(today)}):\n${lines.join('\n')}`
  }, [todaySessions, org?.name, today, terms])

  const copyMessage = async () => {
    try { await navigator.clipboard.writeText(shareMessage); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    catch (e) { window.prompt('Copy this message:', shareMessage) }
  }

  const openStaffDialog = () => {
    setDialog('staff')
    setAssignError('')
    if (team !== null) return
    supabase.from('user_profiles').select('id, full_name, role, status').eq('org_id', org.id).order('full_name')
      .then(({ data }) => setTeam((data || []).filter(m => !m.status || m.status === 'active')))
      .catch(() => setTeam([]))
  }

  // Staff on a session are 'support' unless the session form made them
  // lead; volunteers keep the planner's 'volunteer' value. This mirrors
  // sessionSave.js and the planner's own assignment, so the register and
  // the Team-on count see the same rows.
  const assign = async (sessionId, member) => {
    const key = `${sessionId}:${member.id}`
    if (assigning) return
    setAssigning(key)
    setAssignError('')
    const { error } = await supabase.from('session_staff').insert({
      session_id: sessionId, user_id: member.id, org_id: org.id,
      role: member.role === 'volunteer' ? 'volunteer' : 'support', status: 'confirmed',
    })
    setAssigning('')
    if (error) { setAssignError('Could not add them — check your connection and try again.'); return }
    onStaffAssigned?.()
  }

  const roleLabel = m => (m.role === 'volunteer' ? 'Volunteer' : m.role ? m.role.charAt(0).toUpperCase() + m.role.slice(1) : 'Team')

  // Nothing this person can do from here: no empty titled card. This stays
  // after every hook above, so the hook count never changes between renders.
  if (!hasAnything) return null

  return (
    <div style={panelShell}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h3 style={panelTitle}>Quick actions</h3>
        {jobsOpen > 0 && <span style={badgeStyle}>{jobsOpen} need{jobsOpen === 1 ? 's' : ''} you now</span>}
        {jobsOpen === 0 && jobsDone && <span style={badgeDoneStyle}>All caught up ✓</span>}
      </div>

      {/* ── Needs you now ── */}
      {(canCloseRegisters && openToday.length > 0) || (canAssignStaff && openToday.length > 0) || (canReflect && (oldestReflection || reviewCount > 0)) ? (
        <>
          <h4 style={groupLabel}>Needs you now</h4>
          {canCloseRegisters && openRegisters.length > 0 && (
            <button type="button" onClick={() => setDialog('close')} style={rowBtn}>
              <span aria-hidden="true" style={rowIcon}><Icon name="registers" /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={rowTitle}>Close today&rsquo;s registers</span>
                <span style={{ display: 'block', ...rowSub }}>{openRegisters.length} still open · {signedInStill} {signedInStill === 1 ? 'young person' : 'young people'} still signed in</span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text3)' }}>›</span>
            </button>
          )}
          {canCloseRegisters && openToday.length > 0 && openRegisters.length === 0 && (
            <div style={doneRow}>
              <span aria-hidden="true" style={{ color: 'var(--org-ink)', fontSize: 16 }}><Icon name="check" /></span>
              <span style={{ fontSize: 13, fontWeight: 700 }}>All registers closed</span>
            </div>
          )}
          {canAssignStaff && unstaffed.length > 0 && (
            <button type="button" onClick={openStaffDialog} style={rowBtn}>
              <span aria-hidden="true" style={rowIcon}><Icon name="team" /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={rowTitle}>Put staff on today&rsquo;s sessions</span>
                <span style={{ display: 'block', ...rowSub }}>{unstaffed.length === openToday.length ? `Team on is 0 for all ${openToday.length} ${openToday.length === 1 ? 'session' : 'sessions'}` : `${unstaffed.length} of ${openToday.length} sessions still need staff`}</span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text3)' }}>›</span>
            </button>
          )}
          {canAssignStaff && openToday.length > 0 && unstaffed.length === 0 && (
            <div style={doneRow}>
              <span aria-hidden="true" style={{ color: 'var(--org-ink)', fontSize: 16 }}><Icon name="check" /></span>
              <span style={{ fontSize: 13, fontWeight: 700 }}>Staff on every session</span>
            </div>
          )}
          {canReflect && oldestReflection && (
            <button type="button" onClick={() => onReflect?.(oldestReflection)} style={rowBtn}>
              <span aria-hidden="true" style={rowIcon}><Icon name="📝" /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={rowTitle}>Write the oldest reflection</span>
                <span style={{ display: 'block', ...rowSub }}>{displayTitle(oldestReflection)} · waiting since {shortDate(oldestReflection.session_date)}{reflectionsDue > 1 ? ` · ${reflectionsDue} due` : ''}</span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text3)' }}>›</span>
            </button>
          )}
          {canReflect && reviewCount > 0 && !oldestReflection && (
            <div style={doneRow}>
              <span aria-hidden="true" style={{ color: 'var(--org-ink)', fontSize: 16 }}><Icon name="check" /></span>
              <span style={{ fontSize: 13, fontWeight: 700 }}>Reflections up to date</span>
            </div>
          )}
        </>
      ) : null}

      {/* ── Record it now ── */}
      {(canRaiseConcern || canLogInjury) && (
        <>
          <h4 style={groupLabel}>Record it now</h4>
          {canRaiseConcern && (
            <button type="button" onClick={() => onRaiseConcern?.(defaultSession)} style={rowBtn}>
              <span aria-hidden="true" style={{ ...rowIcon, background: 'var(--danger-bg)', color: 'var(--danger-text)' }}><Icon name="🛡" /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={rowTitle}>Raise a concern</span>
                <span style={{ display: 'block', ...rowSub }}>{defaultSession ? `Session already picked: ${displayTitle(defaultSession)}` : 'Straight to the Safeguarding Hub'}</span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text3)' }}>›</span>
            </button>
          )}
          {canLogInjury && (
            <button type="button" onClick={() => setInjuryOpen(true)} style={rowBtn}>
              <span aria-hidden="true" style={{ ...rowIcon, background: 'var(--warn-bg)', color: 'var(--warn-text)' }}><Icon name="🩹" /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={rowTitle}>Log an injury</span>
                <span style={{ display: 'block', ...rowSub }}>{defaultSession ? `For ${displayTitle(defaultSession)} — who, what happened, what you did` : 'Who, what happened, what you did'}</span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text3)' }}>›</span>
            </button>
          )}
          {logged.length > 0 && (
            <div style={{ marginTop: 4 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', marginBottom: 6 }}>Logged today</div>
              {logged.map(entry => (
                <div key={entry.key} style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 12.5, color: 'var(--text2)', padding: '5px 2px', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ fontWeight: 800, color: 'var(--text)' }}>{entry.kind}</span>
                  <span style={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.child || 'No name recorded'}</span>
                  <span style={{ color: 'var(--text3)', flexShrink: 0 }}>{clockTime(entry.at)}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── Share & start ── */}
      {(canShare && todaySessions.length > 0) || canPlanSession || canAddPerson ? (
        <>
          <h4 style={groupLabel}>Share &amp; start</h4>
          {canShare && todaySessions.length > 0 && (
            <button type="button" onClick={() => setDialog('share')} style={rowBtn}>
              <span aria-hidden="true" style={rowIcon}><Icon name="🔗" /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={rowTitle}>Share today</span>
                <span style={{ display: 'block', ...rowSub }}>A ready-made message with today&rsquo;s times &amp; venues</span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text3)' }}>›</span>
            </button>
          )}
          {canPlanSession && (
            <button type="button" onClick={() => onNewSession?.()} style={rowBtn}>
              <span aria-hidden="true" style={rowIcon}><Icon name="add" /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={rowTitle}>New {terms?.session || 'session'}</span>
                <span style={{ display: 'block', ...rowSub }}>From a project, or a one-off</span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text3)' }}>›</span>
            </button>
          )}
          {canAddPerson && (
            <button type="button" onClick={() => onAddPerson?.()} style={rowBtn}>
              <span aria-hidden="true" style={rowIcon}><Icon name="addChild" /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={rowTitle}>Add {terms?.person ? `a ${String(terms.person).toLowerCase()}` : 'a young person'}</span>
                <span style={{ display: 'block', ...rowSub }}>Name &amp; date of birth — consent link follows</span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text3)' }}>›</span>
            </button>
          )}
        </>
      ) : null}

      {/* Close registers: each still-open register closes through the same
          review flow the session card uses, one at a time. */}
      {dialog === 'close' && (
        <Sheet title="Close today's registers" subtitle="Each register closes through the usual review — signing everyone still in out first." onClose={() => setDialog(null)} isMobile={isMobile}>
          {openRegisters.map(s => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 2px', borderBottom: '1px solid var(--border)' }}>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{displayTitle(s)}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{timeOf(s)}{endOf(s) ? `–${endOf(s)}` : ''} · {(signedInBySession[s.id] || 0)} still signed in</span>
              </span>
              <button type="button" onClick={() => { setDialog(null); onCloseRegister?.(s) }} style={{ minHeight: 44, padding: '8px 14px', borderRadius: 10, border: 'none', background: 'var(--org-primary)', color: 'var(--org-on-primary, #fff)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }}>
                Review &amp; close
              </button>
            </div>
          ))}
        </Sheet>
      )}

      {/* Put staff on: the org's real team, not a fixed list. Tapping a name
          assigns them to that session; the Team-on count updates with the
          reload that follows. */}
      {dialog === 'staff' && (
        <Sheet title="Put staff on today's sessions" subtitle="Tap a name to add them to that session." onClose={() => setDialog(null)} isMobile={isMobile}>
          {assignError && <div role="alert" style={{ margin: '10px 0', fontSize: 13, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 12, padding: '10px 12px' }}>{assignError}</div>}
          {unstaffed.map(s => (
            <div key={s.id} style={{ padding: '12px 2px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{displayTitle(s)}</div>
              <div style={{ fontSize: 12, color: 'var(--text3)', margin: '2px 0 8px' }}>{timeOf(s)}{endOf(s) ? `–${endOf(s)}` : ''}{staffFor(s).length > 0 ? ` · ${staffFor(s).map(p => p.name).join(', ')}` : ' · Nobody assigned yet'}</div>
              {team === null ? (
                <div style={{ fontSize: 13, color: 'var(--text3)', padding: '6px 0' }}>Loading the team…</div>
              ) : team.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text3)', padding: '6px 0' }}>No team members found. Add them under Team first.</div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {team.filter(m => !staffFor(s).some(p => p.id === m.id)).map(m => (
                    <button key={m.id} type="button" disabled={assigning === `${s.id}:${m.id}`} onClick={() => assign(s.id, m)} style={{ minHeight: 44, padding: '8px 12px', borderRadius: 99, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', opacity: assigning === `${s.id}:${m.id}` ? 0.6 : 1 }}>
                      {m.full_name} · {roleLabel(m)}
                    </button>
                  ))}
                  {team.filter(m => !staffFor(s).some(p => p.id === m.id)).length === 0 && (
                    <span style={{ fontSize: 13, color: 'var(--text3)' }}>Everyone on the team is already on this session.</span>
                  )}
                </div>
              )}
            </div>
          ))}
          {unstaffed.length === 0 && (
            <div style={{ fontSize: 13, color: 'var(--text3)', padding: '12px 0' }}>Every session today already has staff.</div>
          )}
        </Sheet>
      )}

      {/* Share today: the message is written from today's sessions. The link
          and QR come from the existing report share sheet — the public forms
          already have real codes, so this does not invent a register link
          (there is no /registers/today route). */}
      {dialog === 'share' && (
        <Sheet title="Share today" subtitle="A ready-made message with today's times and venues." onClose={() => setDialog(null)} isMobile={isMobile}>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'inherit', fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', margin: '12px 0' }}>{shareMessage}</pre>
          <button type="button" onClick={copyMessage} style={{ width: '100%', minHeight: 46, borderRadius: 12, border: 'none', background: 'var(--org-primary)', color: 'var(--org-on-primary, #fff)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', marginBottom: 8 }}>
            {copied ? 'Copied ✓' : 'Copy message'}
          </button>
          <button type="button" onClick={() => { setDialog(null); onShare?.() }} style={{ width: '100%', minHeight: 46, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
            Report link &amp; QR code
          </button>
        </Sheet>
      )}

      {/* Log an injury, pre-attached to today's session — the same form and
          overlay the safeguarding chips use, so the record lands in the
          accident book exactly as it would from the session card. */}
      {injuryOpen && (
        <OverlayPortal>
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 10699, backdropFilter: 'blur(4px)' }} />
          <div style={{
            position: 'fixed', zIndex: 10700, background: 'var(--surface, #fff)',
            boxShadow: '0 32px 80px rgba(0,0,0,0.4)', textAlign: 'left',
            ...(isMobile
              ? { left: 0, right: 0, bottom: 0, top: 40, borderRadius: '20px 20px 0 0', overflowY: 'auto', WebkitOverflowScrolling: 'touch' }
              : { top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: 'min(620px,96vw)', maxHeight: '92dvh', overflowY: 'auto', borderRadius: 24 }),
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}>
            <InjuryForm
              org={org}
              userProfile={userProfile}
              session={defaultSession}
              people={people}
              onClose={() => setInjuryOpen(false)}
              onSaved={() => { setInjuryOpen(false); setLoggedTick(t => t + 1) }}
              onOpenBook={onOpenAccidentBook}
            />
          </div>
        </OverlayPortal>
      )}
    </div>
  )
}

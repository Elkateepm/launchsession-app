import { confirmInvite, inviteReceipt } from '../../lib/invitations'
import { inviteStatus } from '../../lib/inviteStatus'
import React, { useState, useEffect, useCallback, useMemo } from 'react'
import TwoStepRow from './TwoStepRow'
import { supabase } from '../../lib/supabase'
import { requestPasswordReset } from '../../lib/passwordReset'
import { useIsMobile } from '../../hooks/useIsMobile'
import MemberAccess from '../hr/MemberAccess'
import StaffHRProfile from '../hr/StaffHRProfile'
import { useDialogFocus } from '../hr/peopleHRShared'
import { InviteStaffModal } from '../hr/HRCentre'
import JoinRequests from './JoinRequests'
import { resendTeamInvite, cancelTeamInvite, canManageTeam } from './teamJoin'
import { resendVolunteerInvite, cancelVolunteerInvite } from '../volunteers/VolunteerInvites'
import Icon from '../../lib/icons'
import { CheckCircle2, ChevronRight, Inbox, Mail, ShieldCheck, UsersRound } from 'lucide-react'
import { orgBrand } from '../shared/OrgPageHero'
import TeamOverview from './TeamOverview'
import TeamDirectory, { Avatar, ROLE_LABELS, canReceiveMail, isInvited, scopes } from './TeamDirectory'

// The Team tab: who is in the organisation, what they are allowed to reach,
// and who is still waiting to be let in.
//
// Deliberately independent of the HR module. HR is a paid add-on and its
// tables are gated behind is_org_admin() AND module_can_view('hr'), so a
// manager -- who is exactly the person expected to approve a new starter --
// cannot read them. Everything here comes from user_profiles instead.

const CLEAR_FILTERS = { scope: 'all', search: '', role: 'all' }

// Roles an owner or admin can assign from this screen. Owner is absent on
// purpose: transferring ownership is not a dropdown decision.
const ASSIGNABLE_ROLES = ['admin', 'manager', 'staff', 'volunteer']

const card = {
  background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14,
  padding: 16, marginBottom: 10,
}

const input = {
  width: '100%', boxSizing: 'border-box', minHeight: 46, padding: '11px 13px', borderRadius: 11,
  border: '1px solid var(--border)', fontSize: 15, fontFamily: 'inherit', background: 'var(--surface)', color: 'var(--text)', outlineColor: 'var(--org-ink)',
}

const labelStyle = {
  display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text3)',
  marginBottom: 6, letterSpacing: 0.3,
}

// hasHR: whether this organisation's plan includes HR. Without it, Team is
// where people are invited and approved; with it, approvals live in HR.
export default function TeamCentre(props) {
  // A switch of organisation or viewer must also discard open profiles and recipients.
  return <TeamWorkspace key={`${props.org?.id}:${props.session?.user?.id}:${props.userProfile?.role}`} {...props} />
}

function TeamWorkspace({ org, session, userProfile, onNavigate, hasHR = true }) {
  const isMobile = useIsMobile()
  const primary = orgBrand(org).primary
  const myRole = userProfile?.role
  const isAdmin = ['owner', 'admin'].includes(myRole)
  const canDecide = canManageTeam(myRole)
  const myId = session?.user?.id || userProfile?.id
  const workspace = React.useRef(null)

  const [tab, setTab] = useState('people')
  const [people, setPeople] = useState([])
  const [invites, setInvites] = useState([])
  // Asked to join through the join link (team_join_requests). Only the roles
  // that can decide them can read them, so nobody else loads them.
  const [joinRequests, setJoinRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState(CLEAR_FILTERS)
  const [recipient, setRecipient] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const selected = people.find(p => p.id === selectedId)
  const openProfile = person => { setHrOpen(false); setSelectedId(person.id) }
  // Both views use the freshly loaded profile. Only one dialog owns keyboard focus.
  const [hrOpen, setHrOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [inviteBusy, setInviteBusy] = useState('')
  // Cancel asks once more inline, instead of a browser pop-up.
  const [confirmCancel, setConfirmCancel] = useState('')
  const [inviting, setInviting] = useState(null)

  const load = useCallback(async () => {
    if (!org?.id) { setLoading(false); return }
    setLoading(true)
    setLoadError('')
    try {
      const [p, inv, jr] = await Promise.all([
        supabase.from('user_profiles')
          .select('id, full_name, preferred_name, email, role, job_title, photo_url, approval_status, approved_at, approval_note, created_at, status, invite_email_status, invite_sent_at')
          .eq('org_id', org.id)
          .order('full_name', { ascending: true }),
        supabase.from('admin_invites')
          .select('id, email, full_name, role, created_at, invite_email_status, invite_sent_at')
          .eq('org_id', org.id).eq('status', 'pending')
          .order('created_at', { ascending: false }),
        canDecide
          ? supabase.from('team_join_requests')
            .select('id, full_name, email, phone, message, created_at')
            .eq('org_id', org.id).eq('status', 'pending')
            .order('created_at', { ascending: true })
          : Promise.resolve({ data: [] }),
      ])
      setPeople(p.data || [])
      setInvites(inv.data || [])
      setJoinRequests(jr.data || [])
      const queryError = p.error || inv.error || jr.error
      if (queryError) setLoadError(queryError.message || 'Some team information could not be loaded.')
    } catch (error) {
      setLoadError(error?.message || 'The team could not be loaded. Try again.')
    } finally {
      setLoading(false)
    }
  }, [org?.id, canDecide])

  useEffect(() => { load() }, [load])

  // Volunteer invites already have a profile. A staff invite only becomes
  // one on acceptance, so it has no account to open or give access to.
  const pending = useMemo(() => people.filter(p => p.approval_status === 'pending' && !isInvited(p)), [people])
  const rows = useMemo(() => [
    ...people.filter(p => p.approval_status !== 'pending' || isInvited(p)),
    ...invites.map(p => ({ ...p, inviteOnly: true, status: 'pending_invite' })),
  ], [people, invites])
  const counts = useMemo(() => ({
    active: rows.filter(scopes.active.includes).length,
    volunteers: rows.filter(scopes.volunteers.includes).length,
    invited: rows.filter(scopes.invited.includes).length,
    approvals: pending.length + joinRequests.length,
  }), [rows, pending.length, joinRequests.length])

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3200) }

  const decide = async (person, decision, note) => {
    const { error } = await supabase.from('user_profiles')
      .update({ approval_status: decision, approval_note: note || null })
      .eq('id', person.id)
    if (error) { flash(error.message); return }
    setSelectedId(null)
    flash(decision === 'approved'
      ? `${person.full_name || person.email} approved`
      : `${person.full_name || person.email} declined`)
    load()
  }

  const tabs = [
    ['people', 'Directory', UsersRound, rows.length],
    ['approvals', isMobile ? 'Requests' : 'Approvals', Inbox, counts.approvals],
    ['mail', isMobile ? 'Mail' : 'Internal mail', Mail],
  ]
  const switchTab = (next, person = null) => {
    setTab(next)
    setRecipient(person)
  }
  const filterTeam = key => {
    if (key === 'approvals') {
      switchTab(tab === key ? 'people' : key)
    } else {
      switchTab('people')
      setFilters({ ...CLEAR_FILTERS, scope: tab === 'people' && filters.scope === key ? 'all' : key })
    }
  }
  const writeTo = person => {
    switchTab('mail', person)
    workspace.current?.scrollIntoView?.({ block: 'start' })
  }
  const inviteActions = invite => canDecide && (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto', justifyContent: 'flex-end' }}>
      <button type="button" disabled={!!inviteBusy} onClick={async () => {
        if (!confirmInvite(org, invite, true)) return
        setInviteBusy(invite.id)
        try { flash(inviteReceipt(await resendTeamInvite({ org, inviteId: invite.id }), invite.email)) }
        catch (e) { flash(e.message) }
        finally { setInviteBusy(''); load() }
      }} style={inviteAction}>{inviteBusy === invite.id ? 'Working…' : 'Resend'}</button>
      {isAdmin && <button type="button" disabled={!!inviteBusy} onClick={async () => {
        if (confirmCancel !== invite.id) { setConfirmCancel(invite.id); setTimeout(() => setConfirmCancel(c => (c === invite.id ? '' : c)), 4000); return }
        setInviteBusy(invite.id); setConfirmCancel('')
        try { await cancelTeamInvite(invite.id); setInvites(list => list.filter(i => i.id !== invite.id)); flash('Invite cancelled') }
        catch (e) { flash(e.message) }
        finally { setInviteBusy('') }
      }} style={{ ...inviteAction, color: 'var(--danger-text)', borderColor: confirmCancel === invite.id ? 'var(--danger-text)' : 'var(--border)' }}>{confirmCancel === invite.id ? 'Tap again to cancel' : 'Cancel'}</button>}
    </div>
  )

  return (
    <div className="team-page" style={{ background: 'var(--surface2)', minHeight: '100%', padding: isMobile ? 12 : 24 }}>
      <style>{`
        @keyframes teamFade { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
        @keyframes teamOverlay { from { opacity: 0 } to { opacity: 1 } }
        @keyframes teamDrawer { from { opacity: 0; transform: translateY(14px) scale(.985) } to { opacity: 1; transform: none } }
        .team-page .team-enter { animation: teamFade .24s ease both }
        .team-page .team-open::after { content: ''; position: absolute; inset: 0; border-radius: inherit }
        .team-page .team-item, .team-page .team-jump { transition: transform .18s ease, box-shadow .18s ease }
        .team-page .team-picker:focus-within, .team-page button:focus-visible { outline: 2px solid var(--org-ink); outline-offset: 2px }
        .team-page .team-metric:focus-visible { outline-offset: -4px }
        .team-page .team-action:focus-visible { outline-color: #fff }
        @media (hover: hover) {
          .team-page .team-action:hover { transform: translateY(-2px) }
          .team-page .team-metric:hover { background: var(--org-tint) !important }
          .team-page .team-metric:hover .team-jump { transform: translate(2px,-2px) }
          .team-page .team-item:hover { box-shadow: 0 0 0 1px var(--org-border), 0 5px 20px var(--org-a05) }
          .team-page .team-picker:hover { border-color: var(--org-border) !important }
        }
        @media (prefers-reduced-motion: reduce) {
          .team-page .team-enter, .team-page .team-overlay, .team-page .team-item, .team-page button, .team-page .team-jump, .team-page [role=dialog] {
            animation: none !important; transition: none !important; transform: none !important
          }
        }
      `}</style>

      <TeamOverview org={org} mobile={isMobile} counts={counts} loading={loading}
        current={tab === 'people' ? filters.scope : tab} onFilter={filterTeam} onInvite={canDecide ? setInviting : null} />

      {toast && (
        <div role="status" className="team-enter" style={{
          background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', borderRadius: 12,
          padding: '12px 14px', marginBottom: 12, color: 'var(--ok-text)', fontSize: 13.5, fontWeight: 700,
        }}>{toast}</div>
      )}

      {loadError && (
        <div role="alert" className="team-enter" style={{
          background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 12,
          padding: '12px 14px', marginBottom: 12, color: 'var(--danger-text)', fontSize: 13,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
        }}>
          <span>{loadError}</span>
          <button onClick={() => load()} style={{
            minHeight: 44, padding: '0 12px', borderRadius: 9, border: '1px solid var(--danger-border)',
            background: 'var(--surface)', color: 'var(--danger-text)', font: 'inherit', fontWeight: 750, cursor: 'pointer',
          }}>Try again</button>
        </div>
      )}

      <section ref={workspace} className="team-enter" aria-label="Team workspace" style={{
        background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)',
        boxShadow: '0 3px 12px var(--glass-border)', scrollMarginTop: 12,
      }}>
        <div style={{ borderBottom: '1px solid var(--border)', padding: isMobile ? '0 6px' : '0 20px', display: 'flex', alignItems: 'center', gap: 5 }}>
          <div role="tablist" aria-label="Team workspace" style={{ display: 'flex', alignItems: 'stretch', flex: 1, minWidth: 0, gap: isMobile ? 0 : 16 }}>
            {tabs.map(([key, label, Symbol, count], index) => {
              const active = tab === key
              const review = key === 'approvals' && count > 0
              return (
                <button type="button" key={key} role="tab" id={'team-tab-' + key} aria-selected={active}
                  aria-controls={'team-panel-' + key} tabIndex={active ? 0 : -1}
                  onClick={() => { if (!active) switchTab(key) }}
                  onKeyDown={event => {
                    const targets = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }
                    if (!Object.hasOwn(targets, event.key)) return
                    event.preventDefault()
                    const next = tabs[targets[event.key]][0]
                    switchTab(next)
                    document.getElementById('team-tab-' + next)?.focus()
                  }}
                  style={{
                    display: 'inline-flex', justifyContent: 'center', alignItems: 'center', gap: isMobile ? 4 : 8, flex: isMobile ? '1 1 auto' : undefined,
                    minHeight: isMobile ? 54 : 64, padding: isMobile ? '0 3px' : '0 7px', border: 0, background: 'none',
                    boxShadow: active ? 'inset 0 -3px var(--org-ink)' : undefined,
                    fontSize: isMobile ? 12.5 : 14, fontWeight: active ? 800 : 650, color: active ? 'var(--org-ink)' : 'var(--text3)',
                  }}>
                  {!isMobile && <Symbol size={18} aria-hidden="true" />}{label}
                  {!loading && (review || (key === 'people' && !isMobile)) &&
                    <span style={{ padding: '3px 7px', fontSize: 11.5, borderRadius: 20, fontWeight: 750, color: review ? 'var(--warn-text)' : 'var(--org-ink)', background: review ? 'var(--warn-bg)' : 'var(--org-tint)' }}>{count}</span>}
                </button>
              )
            })}
          </div>
          {isAdmin && onNavigate && <button type="button" aria-label="Manage access" title="Manage access"
            onClick={() => onNavigate('settings', { section: 'access' })} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minWidth: 44, minHeight: 44,
              color: 'var(--org-ink)', fontSize: 13, fontWeight: 700, background: 'transparent', border: 0,
            }}><ShieldCheck size={18} />{!isMobile && 'Manage access'}</button>}
        </div>
        {loading && <div role="status" style={{ fontSize: 14, padding: 30, textAlign: 'center', color: 'var(--text3)' }}>Loading team…</div>}

        <div role="tabpanel" id="team-panel-people" aria-labelledby="team-tab-people" hidden={loading || tab !== 'people'}>
          <TeamDirectory org={org} mobile={isMobile} rows={rows} filters={filters} setFilters={setFilters}
            onClear={() => setFilters(CLEAR_FILTERS)} myId={myId} onOpen={openProfile} onMail={writeTo}
            onInvite={canDecide ? setInviting : null} renderInviteActions={inviteActions} />
        </div>
        <div role="tabpanel" id="team-panel-approvals" aria-labelledby="team-tab-approvals"
          hidden={loading || tab !== 'approvals'} style={{ padding: isMobile ? 12 : 20 }}>
          {counts.approvals === 0 && <div style={{ textAlign: 'center', padding: 24, fontSize: 15, fontWeight: 750 }}>
            <CheckCircle2 size={28} color="var(--ok-text)" style={{ display: 'block', margin: '0 auto 10px' }} />
            No requests waiting for approval
          </div>}
          {canDecide && pending.map(person => (
            <button key={person.id} type="button" onClick={() => hasHR ? onNavigate?.('hr') : openProfile(person)}
              style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', textAlign: 'left', gap: 16, color: 'var(--text)' }}>
              <Avatar person={person} size={38} />
              <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                <span style={{ fontWeight: 750, fontSize: 14 }}>{person.full_name || person.email}</span>
                <span style={{ display: 'block', color: 'var(--text3)', marginTop: 3, fontSize: 13 }}>
                  {ROLE_LABELS[person.role] || person.role} · {hasHR ? 'Review in HR' : 'Review profile'}
                </span>
              </span>
              <ChevronRight size={17} />
            </button>
          ))}
          {canDecide && (
            <JoinRequests org={org} requests={joinRequests} myRole={myRole} myId={myId} primary={primary}
              memberEmails={new Set(people.filter(p => !isInvited(p)).map(p => (p.email || '').toLowerCase()))}
              pendingByEmail={new Map(rows.filter(isInvited).map(p => [(p.email || '').toLowerCase(), p]))}
              onChanged={load} onFlash={flash} />
          )}
        </div>
        <div role="tabpanel" id="team-panel-mail" aria-labelledby="team-tab-mail" hidden={loading || tab !== 'mail'}>
          {!loading && tab === 'mail' && <InternalMail org={org} people={people} recipient={recipient} isMobile={isMobile} onFlash={flash} />}
        </div>
      </section>
      {selected && hrOpen && hasHR && (
        <StaffHRProfile org={org} userProfile={userProfile} person={selected} onClose={() => setHrOpen(false)} />
      )}

      {selected && (!hrOpen || !hasHR) && (
        <PersonDrawer
          person={selected} org={org} isMobile={isMobile}
          isAdmin={isAdmin} canDecide={canDecide} myRole={myRole}
          isSelf={selected.id === myId}
          onClose={() => setSelectedId(null)}
          onChanged={() => load()}
          onFlash={flash}
          onDecide={decide}
          onOpenHR={hasHR ? () => setHrOpen(true) : null}
        />
      )}
      {inviting && canDecide && (
        <InviteStaffModal initialMode={inviting} org={org} primary={primary} inviterRole={userProfile?.role} title="Invite someone" onClose={() => { setInviting(null); load() }}
          onSent={message => { setInviting(null); flash(message); load() }} />
      )}
    </div>
  )
}

function PersonDrawer({ person, org, isMobile, isAdmin, canDecide, myRole, isSelf, onClose, onChanged, onFlash, onDecide, onOpenHR }) {
  const [jobTitle, setJobTitle] = useState(person.job_title || '')
  const [role, setRole] = useState(person.role || 'staff')
  const [savingField, setSavingField] = useState(null)
  const [error, setError] = useState('')
  const [resetSent, setResetSent] = useState(false)

  const dialog = React.useRef(null)
  useDialogFocus(dialog, onClose)

  useEffect(() => {
    setJobTitle(person.job_title || '')
    setRole(person.role || 'staff')
    setError('')
    setResetSent(false)
  }, [person.id, person.job_title, person.role])

  // An owner's role is not editable from here, and nobody edits their own --
  // both are refused by the database trigger, so the control is disabled
  // rather than left to fail on save.
  const canEditRole = isAdmin && !isSelf && person.role !== 'owner'

  const saveJobTitle = async () => {
    setSavingField('job'); setError('')
    const { error: e } = await supabase.from('user_profiles')
      .update({ job_title: jobTitle.trim() || null }).eq('id', person.id)
    setSavingField(null)
    if (e) { setError(e.message); return }
    onFlash('Job title saved')
    onChanged()
  }

  const saveRole = async (next) => {
    setSavingField('role'); setError('')
    const { error: e } = await supabase.from('user_profiles')
      .update({ role: next }).eq('id', person.id)
    setSavingField(null)
    if (e) { setError(e.message); setRole(person.role || 'staff'); return }
    onFlash(`${person.full_name || person.email} is now ${ROLE_LABELS[next] || next}`)
    onChanged()
  }

  const sendReset = async () => {
    if (savingField === 'reset') return
    setSavingField('reset'); setError('')
    try {
      await requestPasswordReset(person.email, org)
      setResetSent(true)
      onFlash(`Password reset link requested for ${person.email}`)
    } catch (e) {
      setError('Could not send the reset email. Please try again.')
    } finally {
      setSavingField(null)
    }
  }

  return (
    <div className="team-overlay" onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(17,15,35,0.42)',
      display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center',
      padding: isMobile ? 0 : 16, animation: 'teamOverlay .18s ease both',
    }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={`Profile for ${person.preferred_name || person.full_name || person.email}`} tabIndex={-1} onClick={e => e.stopPropagation()} style={{
        background: 'var(--surface)', width: isMobile ? '100%' : 520, maxWidth: '100%',
        maxHeight: isMobile ? '92dvh' : '88vh', overflowY: 'auto', overscrollBehavior: 'contain', outline: 'none',
        borderRadius: isMobile ? '20px 20px 0 0' : 18, padding: 20, animation: 'teamDrawer .22s ease both',
      }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 16, margin: '-20px -20px 20px', padding: '22px 14px 22px 22px',
          background: orgBrand(org).hero, color: 'white',
        }}>
          <Avatar person={person} size={52} />
          <div style={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
            <div style={{ fontSize: 12, fontWeight: 650, marginBottom: 4 }}>{ROLE_LABELS[person.role] || person.role}</div>
            <div style={{ fontSize: 19, fontWeight: 800, fontFamily: 'var(--font-display)' }}>{person.preferred_name || person.full_name || person.email}</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>{person.email}</div>
          </div>
          <button className="team-action" onClick={onClose} style={{
            background: '#ffffff1a', borderRadius: '50%', border: '1px solid #ffffff33', color: 'white',
            fontSize: 15, minHeight: 44, minWidth: 44, fontFamily: 'inherit',
          }} aria-label="Close profile"><Icon name="✕" /></button>
        </div>

        {error && (
          <div style={{
            padding: '10px 12px', borderRadius: 10, background: 'var(--danger-bg)',
            border: '1px solid var(--danger-border)', color: 'var(--danger-text)', fontSize: 13, marginBottom: 14,
          }}>{error}</div>
        )}

        {isInvited(person) && canDecide && !isSelf && (
          <InvitedPanel person={person} org={org} onFlash={onFlash} onChanged={() => { onChanged(); onClose() }} />
        )}

        {person.approval_status === 'pending' && !isInvited(person) && canDecide && !isSelf && (
          <div style={{
            padding: 14, borderRadius: 12, background: 'var(--warn-bg)',
            border: '1px solid var(--warn-border)', marginBottom: 16,
          }}>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--warn-text)', marginBottom: 10 }}>
              This account is waiting for approval
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => onDecide(person, 'approved')} style={{
                flex: 1, minHeight: 44, borderRadius: 11, border: 'none', background: 'var(--org-solid)',
                color: 'var(--org-on-solid)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
              }}>Approve</button>
              <button onClick={() => onDecide(person, 'declined')} style={{
                flex: 1, minHeight: 44, borderRadius: 11, border: '1px solid var(--danger-border)',
                background: 'var(--surface)', color: 'var(--danger-text)', fontSize: 14, fontWeight: 800,
                cursor: 'pointer', fontFamily: 'inherit',
              }}>Decline</button>
            </div>
          </div>
        )}

        {isAdmin && !isInvited(person) && person.approval_status !== 'pending' && (
          <TwoStepRow person={person} isSelf={isSelf} onFlash={onFlash} />
        )}

        {onOpenHR && <button onClick={onOpenHR} style={{
          width: '100%', minHeight: 48, borderRadius: 12, marginBottom: 18,
          border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer',
          fontFamily: 'inherit', display: 'flex', alignItems: 'center',
          justifyContent: 'space-between', gap: 12, padding: '0 14px', textAlign: 'left',
        }}>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, color: 'var(--text)' }}>
              Open HR record
            </span>
            <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', marginTop: 1 }}>
              Employment, contract and probation
            </span>
          </span>
          <span style={{ color: 'var(--text-faint)', fontSize: 18, flexShrink: 0 }}>›</span>
        </button>}

        <div style={{ marginBottom: 16 }}>
          <label htmlFor="team-job" style={labelStyle}>JOB TITLE</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id="team-job" value={jobTitle} onChange={e => setJobTitle(e.target.value)}
              disabled={!isAdmin} placeholder="e.g. Youth Worker" style={input}
            />
            {isAdmin && (
              <button onClick={saveJobTitle} disabled={savingField === 'job'} style={{
                minHeight: 44, padding: '0 16px', borderRadius: 11, border: 'none',
                background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 14, fontWeight: 800,
                cursor: savingField === 'job' ? 'default' : 'pointer', fontFamily: 'inherit',
                opacity: savingField === 'job' ? 0.6 : 1,
              }}>{savingField === 'job' ? 'Saving…' : 'Save'}</button>
            )}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <label htmlFor="team-role" style={labelStyle}>ACCOUNT ROLE</label>
          <select
            id="team-role" value={role} disabled={!canEditRole || savingField === 'role'}
            onChange={e => { setRole(e.target.value); saveRole(e.target.value) }}
            style={{ ...input, minHeight: 44 }}
          >
            {!ASSIGNABLE_ROLES.includes(person.role) && <option value={person.role}>{ROLE_LABELS[person.role] || person.role}</option>}
            {ASSIGNABLE_ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 6, lineHeight: 1.45 }}>
            {person.role === 'owner'
              ? 'Owners cannot be changed from here.'
              : isSelf ? 'You cannot change your own role.'
              : !isAdmin ? 'Only an owner or admin can change a role.'
              : 'Admins reach every module. Managers can approve people but cannot change roles.'}
          </div>
        </div>

        <div style={{ marginBottom: 18 }}>
          <label style={labelStyle}>PASSWORD</label>
          <button onClick={sendReset} disabled={savingField === 'reset' || !person.email} style={{
            width: '100%', minHeight: 44, borderRadius: 11, border: '1px solid var(--border)',
            background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontWeight: 700,
            cursor: savingField === 'reset' ? 'default' : 'pointer', fontFamily: 'inherit',
          }}>
            {savingField === 'reset' ? 'Sending…' : resetSent ? 'Reset link sent ✓' : 'Send password reset link'}
          </button>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 6 }}>
            Emails {person.email} a link to set a new password. You never see it.
          </div>
        </div>

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
          <label style={labelStyle}>MODULE ACCESS</label>
          <MemberAccess member={{ ...person, role }} org={org} viewerRole={myRole} />
        </div>
      </div>
    </div>
  )
}

function InternalMail({ org, people, recipient, isMobile, onFlash }) {
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [audience, setAudience] = useState(recipient ? 'selected' : 'all_staff')
  const [picked, setPicked] = useState(recipient ? [recipient.id] : [])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState([])

  // Volunteers and parents live in their own portals and never see the bell
  // this is delivered to, so offering them as recipients would be a lie.
  const addressable = useMemo(() => people.filter(canReceiveMail), [people])

  const loadSent = useCallback(async () => {
    if (!org?.id) return
    const { data } = await supabase.from('internal_mail')
      .select('id, subject, body, audience, recipient_count, created_at')
      .eq('org_id', org.id).order('created_at', { ascending: false }).limit(20)
    setSent(data || [])
  }, [org?.id])

  useEffect(() => { loadSent() }, [loadSent])

  const send = async () => {
    setSending(true); setError('')
    const { error: e } = await supabase.rpc('send_internal_mail', {
      p_subject: subject,
      p_body: body,
      p_audience: audience,
      p_recipient_ids: audience === 'selected' ? picked : [],
    })
    setSending(false)
    if (e) { setError(e.message); return }
    onFlash('Internal mail sent')
    setSubject(''); setBody(''); setPicked([])
    loadSent()
  }

  const canSend = subject.trim() && body.trim()
    && (audience === 'all_staff' || picked.length > 0)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: !isMobile && sent.length ? 'minmax(0, 1.6fr) minmax(260px, 1fr)' : 'minmax(0, 1fr)' }}>
      <div style={{ padding: isMobile ? 14 : 22, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
          <Mail size={21} color="var(--org-ink)" />
          <h2 style={{ fontSize: 18, fontFamily: 'var(--font-display)', fontWeight: 800 }}>New internal mail</h2>
        </div>

        <label style={labelStyle}>TO</label>
        <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
          {[['all_staff', 'All staff'], ['selected', 'Choose people']].map(([k, l]) => (
            <button key={k} aria-pressed={audience === k} onClick={() => setAudience(k)} style={{
              padding: '9px 14px', borderRadius: 10, cursor: 'pointer', minHeight: 44,
              border: `1px solid ${audience === k ? 'transparent' : 'var(--border)'}`,
              background: audience === k ? 'var(--org-solid)' : 'var(--surface)',
              color: audience === k ? 'var(--org-on-solid)' : 'var(--text3)',
              fontSize: 13.5, fontWeight: 700, fontFamily: 'inherit',
            }}>{l}</button>
          ))}
        </div>

        {audience === 'selected' && picked.length > 0 && <div role="status" style={{ color: 'var(--org-ink)', marginBottom: 10, fontWeight: 700, fontSize: 13, overflowWrap: 'anywhere' }}>
          To {addressable.filter(p => picked.includes(p.id)).map(p => p.full_name || p.email).join(', ')}
        </div>}
        {audience === 'selected' && (
          <div style={{
            border: '1px solid var(--border)', borderRadius: 11, padding: 8,
            maxHeight: 220, overflowY: 'auto', marginBottom: 14,
          }}>
            {addressable.length === 0 && (
              <div style={{ fontSize: 13, color: 'var(--text3)', padding: 8 }}>No approved staff to write to yet.</div>
            )}
            {addressable.map(p => (
              <label key={p.id} style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '9px 8px',
                cursor: 'pointer', minHeight: 44,
              }}>
                <input
                  type="checkbox" checked={picked.includes(p.id)}
                  onChange={e => setPicked(s => e.target.checked
                    ? [...s, p.id] : s.filter(x => x !== p.id))}
                  style={{ width: 18, height: 18, accentColor: 'var(--org-solid)', flexShrink: 0 }}
                />
                <span style={{ fontSize: 13.5, color: 'var(--text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.full_name || p.email}
                  <span style={{ color: 'var(--text-faint)' }}> · {p.job_title || ROLE_LABELS[p.role] || p.role}</span>
                </span>
              </label>
            ))}
          </div>
        )}

        <label htmlFor="team-subject" style={labelStyle}>SUBJECT</label>
        <input id="team-subject" value={subject} onChange={e => setSubject(e.target.value)}
          placeholder="What is this about?" style={{ ...input, marginBottom: 14 }} />

        <label htmlFor="team-body" style={labelStyle}>MESSAGE</label>
        <textarea id="team-body" value={body} onChange={e => setBody(e.target.value)} rows={6}
          placeholder="Write your message…"
          style={{ ...input, marginBottom: 14, resize: 'vertical', lineHeight: 1.5 }} />

        {error && (
          <div style={{
            padding: '10px 12px', borderRadius: 10, background: 'var(--danger-bg)',
            border: '1px solid var(--danger-border)', color: 'var(--danger-text)', fontSize: 13, marginBottom: 12,
          }}>{error}</div>
        )}

        <button onClick={send} disabled={!canSend || sending} style={{
          width: '100%', minHeight: 46, borderRadius: 11, border: 'none',
          background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 15, fontWeight: 800,
          cursor: !canSend || sending ? 'default' : 'pointer', fontFamily: 'inherit',
          opacity: !canSend || sending ? 0.55 : 1,
        }}>{sending ? 'Sending…' : 'Send internal mail'}</button>

        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 8, lineHeight: 1.45 }}>
          Appears in LaunchSession notifications for staff, managers, admins and owners.
        </div>
      </div>

      {sent.length > 0 && (
        <div style={{ ...card, margin: isMobile ? 14 : 20, alignSelf: 'start', background: 'var(--surface2)', overflowWrap: 'anywhere' }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginBottom: 10 }}>Recently sent</div>
          {sent.map(m => (
            <div key={m.id} style={{ padding: '10px 0', borderTop: '1px solid var(--border-soft)' }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{m.subject}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>
                {m.recipient_count} recipient{m.recipient_count === 1 ? '' : 's'}
                {' · '}{new Date(m.created_at).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const inviteAction = { minHeight: 44, padding: '0 11px', borderRadius: 9, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 12, fontWeight: 750, cursor: 'pointer', whiteSpace: 'nowrap' }

// A volunteer who was invited but has not set a password yet: send the email
// again, or take the invite back. The same server actions as the Volunteers
// page's "Invited, not joined yet" list.
function InvitedPanel({ person, org, onFlash, onChanged }) {
  const [busy, setBusy] = useState('')
  const [confirm, setConfirm] = useState(false)
  const run = async kind => {
    if (kind === 'resend' && !confirmInvite(org, person, true)) return
    if (kind === 'cancel' && !confirm) { setConfirm(true); setTimeout(() => setConfirm(false), 4000); return }
    setBusy(kind)
    try {
      if (kind === 'resend') onFlash(inviteReceipt(await resendVolunteerInvite(org, person), person.email))
      else { await cancelVolunteerInvite(org, person); onFlash(`Invite to ${person.email} cancelled`); onChanged() }
    } catch (e) { onFlash(e.message) }
    if (kind === 'resend') onChanged()
    setBusy('')
  }
  return (
    <div style={{ padding: 14, borderRadius: 12, background: 'var(--info-bg)', border: '1px solid var(--border)', marginBottom: 16 }}>
      <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--info-text)' }}>{inviteStatus(person)}</div>
      <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 3, marginBottom: 10 }}>They join once they open the email and choose a password.</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => run('resend')} disabled={!!busy} style={{ flex: 1, minHeight: 44, borderRadius: 11, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', opacity: busy ? 0.6 : 1 }}>{busy === 'resend' ? 'Sending…' : 'Resend invite'}</button>
        <button type="button" onClick={() => run('cancel')} disabled={!!busy} style={{ flex: 1, minHeight: 44, borderRadius: 11, border: `1px solid ${confirm ? 'var(--danger-text)' : 'var(--danger-border)'}`, background: 'var(--surface)', color: 'var(--danger-text)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', opacity: busy ? 0.6 : 1 }}>{busy === 'cancel' ? 'Cancelling…' : confirm ? 'Tap again to cancel' : 'Cancel invite'}</button>
      </div>
    </div>
  )
}

import React, { useMemo, useState } from 'react'
import {
  ArrowUpDown, CalendarDays, ChevronDown, ChevronRight, LayoutGrid, List, Mail, Search,
  Send, ShieldCheck, UserRoundPlus, UsersRound, X,
} from 'lucide-react'
import { useTerms } from '../../context/OrgContext'
import { inviteStatus } from '../../lib/inviteStatus'
import { TEAM_ROLES } from '../../lib/accessModel'
import SignedImg from '../shared/SignedImg'
import Orbit, { orbitShown } from '../orbit/Orbit'

export const ROLE_LABELS = {
  owner: 'Owner', admin: 'Admin', manager: 'Manager',
  staff: 'Staff', volunteer: 'Volunteer', parent: 'Parent',
}

export const isInvited = person => person.status === 'pending_invite'
export const isActive = person => (!person.status || person.status === 'active')
  && (!person.approval_status || person.approval_status === 'approved')
export const canReceiveMail = person => isActive(person) && person.approval_status === 'approved' && TEAM_ROLES.includes(person.role)

const nameOf = person => person.preferred_name || person.full_name || person.email || 'Unnamed member'
const roleOf = person => ROLE_LABELS[person.role] || person.role || 'Unassigned'
const matchesRole = (person, role) => role === 'all' || person.role === role || (role === 'admin' && person.role === 'owner')
const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' })
const added = person => {
  const time = Date.parse(person.created_at)
  return Number.isFinite(time) ? dateFormat.format(time) : ''
}

export const scopes = {
  all: { empty: 'No team members yet', includes: () => true },
  active: { label: 'Active accounts', empty: 'No active accounts', includes: isActive },
  volunteers: { label: 'Active volunteers', empty: 'No active volunteers', includes: p => isActive(p) && p.role === 'volunteer' },
  invited: { label: 'Pending invites', empty: 'No pending invites', includes: isInvited },
}

const sortOptions = [
  ['az', 'Name A–Z'], ['za', 'Name Z–A'], ['new', 'Newest first'], ['old', 'Oldest first'],
]
const collator = new Intl.Collator('en-GB', { sensitivity: 'base', numeric: true })
function compare(a, b, order) {
  if (order === 'new' || order === 'old') {
    const first = Date.parse(a.created_at)
    const second = Date.parse(b.created_at)
    if (Number.isFinite(first) !== Number.isFinite(second)) return Number.isFinite(first) ? -1 : 1
    if (first !== second && Number.isFinite(first)) return order === 'new' ? second - first : first - second
  }
  return collator.compare(nameOf(a), nameOf(b)) * (order === 'za' ? -1 : 1)
}

const columns = {
  display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(90px, .85fr) minmax(100px, 1fr) 95px 155px',
  gap: 12, alignItems: 'center',
}
const truncate = { display: 'block', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const control = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
  minHeight: 44, borderRadius: 'var(--radius)', fontWeight: 650, fontSize: 13, minWidth: 0,
  background: 'var(--surface)', color: 'var(--text2)', border: '1px solid var(--border)',
}
const link = { ...control, padding: '0 14px', background: 'var(--org-tint)', color: 'var(--org-ink)', border: 0, fontWeight: 750 }
const muted = { fontSize: 12.5, lineHeight: 1.5, color: 'var(--text3)' }

export function Avatar({ person, size = 44 }) {
  const name = nameOf(person).trim() || '?'
  const parts = name.split(/\s+/)
  const initials = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 2)
  return (
    <span aria-hidden="true" style={{
      position: 'relative', width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden',
      background: 'var(--org-soft)', color: 'var(--org-ink)', display: 'grid', placeItems: 'center',
      fontWeight: 800, fontSize: size * .35, boxShadow: '0 0 0 3px var(--surface), 0 0 0 4px var(--org-border)',
    }}>
      {initials.toUpperCase()}
      {person.photo_url && <SignedImg bucket="staff-photos" src={person.photo_url} alt=""
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
    </span>
  )
}

function Status({ person }) {
  if (isInvited(person)) return (
    <span style={{ fontWeight: 650, fontSize: 12, lineHeight: 1.4, color: person.invite_email_status === 'failed' ? 'var(--danger-text)' : 'var(--info-text)' }}>
      {inviteStatus(person)}
    </span>
  )
  const active = isActive(person)
  const tone = active ? 'ok' : 'danger'
  const label = active ? 'Active' : person.approval_status === 'declined' ? 'Declined' : person.status === 'suspended' ? 'Suspended' : 'Inactive'
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 99, fontSize: 12, fontWeight: 700,
      padding: '5px 10px', color: `var(--${tone}-text)`, background: `var(--${tone}-bg)`,
    }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor' }} />{label}
    </span>
  )
}

function Picker({ label, icon: Symbol, value, options, onChange, mobile }) {
  return (
    <label className="team-picker" style={{ ...control, position: 'relative', padding: mobile ? '0 7px' : '0 12px', flex: mobile ? '1 1 0' : '1 1 auto' }}>
      {!mobile && <Symbol size={16} style={{ flexShrink: 0 }} aria-hidden="true" />}
      <span style={mobile ? { lineHeight: 1.25 } : truncate}>{options.find(([key]) => key === value)?.[1]}</span>
      <ChevronDown size={15} style={{ flexShrink: 0 }} aria-hidden="true" />
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  )
}

function InviteTile({ org, onInvite }) {
  return (
    <button type="button" onClick={() => onInvite('email')} className="team-item" style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 9, padding: 18,
      borderRadius: 'var(--radius-lg)', border: '1px dashed var(--org-border)', background: 'var(--org-tint)', color: 'var(--org-ink)',
    }}>
      {orbitShown(org) ? <Orbit mood="onboarding" size={64} interactive={false} /> : <UserRoundPlus size={32} />}
      <span style={{ fontSize: 17, fontWeight: 800, fontFamily: 'var(--font-display)' }}>Grow your team</span>
      <span style={{ ...muted, maxWidth: 260 }}>Invite someone by email or share a QR code in person.</span>
      <span style={{ ...control, padding: '0 16px', color: 'var(--org-ink)', marginTop: 3 }}><UserRoundPlus size={17} />Invite a team member</span>
    </button>
  )
}

function Entry({ person, grid, mobile, self, onOpen, onMail, renderInviteActions }) {
  const name = nameOf(person)
  const role = roleOf(person)
  const date = added(person)
  const isAccount = !person.inviteOnly
  const showMail = isAccount && !self && canReceiveMail(person)
  const badge = (
    <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center', color: 'var(--org-ink)', fontWeight: 700, fontSize: 12.5 }}>
      {['admin', 'owner'].includes(person.role) && <ShieldCheck aria-hidden="true" size={15} />}{role}
    </span>
  )
  const nameBlock = (
    <span style={{ display: 'block', minWidth: 0, flex: 1 }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        <span title={name} style={{ ...truncate, fontSize: grid ? 17 : 14.5, color: 'var(--text)', fontFamily: 'var(--font-display)', fontWeight: 800 }}>{name}</span>
        {self && <span style={{ color: 'var(--org-ink)', fontWeight: 700, fontSize: 11.5 }}>You</span>}
      </span>
      <span style={{ ...muted, ...truncate, marginTop: 3 }} title={grid ? person.job_title : person.email}>
        {grid ? <>{badge}{person.job_title && ` · ${person.job_title}`}</> : person.email || person.job_title}
      </span>
    </span>
  )
  const mailButton = showMail && (
    <button type="button" title="Write internal mail" aria-label={`Write internal mail to ${name}`} onClick={() => onMail(person)}
      style={{ ...control, flexShrink: 0, width: 44, color: 'var(--org-ink)', position: 'relative', zIndex: 1 }}><Send size={17} /></button>
  )
  const content = grid ? (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 15, padding: '4px 3px 0' }}>
        <Avatar person={person} size={52} />{nameBlock}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 20, ...muted }}>
        <Mail aria-hidden="true" size={15} style={{ flexShrink: 0 }} />
        <span style={truncate} title={person.email}>{person.email || 'No email address'}</span>
      </div>
      <div style={{ display: 'flex', gap: 9, alignItems: 'center', justifyContent: 'space-between', marginTop: 12, flexWrap: 'wrap' }}>
        <span style={{ ...muted, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          {date && <><CalendarDays size={15} aria-hidden="true" />Added {date}</>}
        </span>
        <Status person={person} />
      </div>
    </>
  ) : (
    <>
      <div style={{ display: 'flex', gap: 14, minWidth: 0, alignItems: 'center', flex: 1 }}>
        <Avatar person={person} size={mobile ? 38 : 42} />
        <span style={{ flex: 1, minWidth: 0 }}>
          {nameBlock}
          {mobile && <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>{badge}<Status person={person} /></span>}
        </span>
      </div>
      {!mobile && <>
        <span style={{ minWidth: 0 }}>{badge}
          {person.job_title && <span style={{ ...truncate, ...muted }} title={person.job_title}>{person.job_title}</span>}
        </span>
        <span><Status person={person} /></span>
        <span style={muted}>{date || '–'}</span>
      </>}
    </>
  )

  return (
    <div className="team-item" style={{
      ...(grid || mobile ? { display: 'flex', flexDirection: grid || !isAccount ? 'column' : 'row', gap: grid ? 16 : 10,
        alignItems: grid || !isAccount ? 'stretch' : 'center' } : columns),
      position: 'relative', minWidth: 0, padding: grid ? 18 : mobile ? '15px 4px' : '16px 14px',
      background: grid ? 'linear-gradient(135deg, var(--org-a05), transparent 62%), var(--surface)' : 'var(--surface)',
      borderStyle: 'solid', borderColor: 'var(--border)', borderWidth: grid ? 1 : '1px 0 0', borderRadius: grid ? 'var(--radius-lg)' : 0,
    }}>
      {grid ? <div style={{ flex: 1, minWidth: 0 }}>{content}</div> : content}
      {isAccount ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, justifyContent: 'flex-end' }}>
          {mailButton}
          <button type="button" className="team-open" onClick={() => onOpen(person)}
            aria-label={`${isInvited(person) ? 'Manage invite' : 'View profile'} for ${name}`}
            style={{ ...link, flex: 1, ...(!grid && { background: 'transparent', color: 'var(--text3)', flex: '0 0 44px', padding: 0 }) }}>
            {grid && (isInvited(person) ? 'Manage invite' : 'View profile')}<ChevronRight aria-hidden="true" size={17} />
          </button>
        </div>
      ) : renderInviteActions(person)}
    </div>
  )
}

export default function TeamDirectory({ org, rows, mobile, filters, setFilters, onClear, myId, onOpen, onMail, onInvite, renderInviteActions }) {
  const terms = useTerms()
  const [view, setView] = useState(null)
  const [sort, setSort] = useState('az')
  const { scope, search, role } = filters
  const grid = view ? view === 'grid' : !mobile && rows.length <= 6
  const roleOptions = [['all', 'All roles'], ['admin', 'Admins & owners'], ['manager', 'Managers'], ['staff', terms.Staff], ['volunteer', 'Volunteers'], ['parent', 'Parents']]
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter(p => scopes[scope].includes(p) && matchesRole(p, role) && (!q ||
      [p.full_name, p.preferred_name, p.email, p.job_title, roleOf(p), p.role === 'staff' && terms.Staff]
        .filter(Boolean).join(' ').toLowerCase().includes(q)
    )).sort((a, b) => compare(a, b, sort))
  }, [rows, scope, search, role, sort, terms.Staff])
  const hasFilter = scope !== 'all' || search !== '' || role !== 'all'
  const showInvite = grid && !hasFilter && onInvite && rows.length > 0 && rows.length < 3
  const layout = grid ? {
    display: 'grid', gap: 14, gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${mobile ? 330 : 280}px), 1fr))`,
    maxWidth: filtered.length === 1 && !showInvite ? 540 : undefined,
  } : {}

  return (
    <div style={{ padding: mobile ? 12 : 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
        <div className="team-picker" style={{ ...control, flex: mobile ? '1 1 0' : '1 1 210px', justifyContent: 'flex-start', gap: 10, paddingLeft: 13, color: 'var(--text3)', background: 'var(--surface2)' }}>
          <Search size={18} aria-hidden="true" />
          <input aria-label="Search team members" value={search} placeholder={mobile ? 'Search team' : 'Search name, email, role or job title'}
            onChange={e => setFilters({ ...filters, search: e.target.value })}
            style={{ background: 'none', color: 'var(--text)', fontSize: 14, flex: 1, minWidth: 0, minHeight: 44, outline: 0, border: 0 }} />
          {search && <button type="button" aria-label="Clear search" onClick={() => setFilters({ ...filters, search: '' })} style={{ ...control, minWidth: 44, background: 'none', border: 0 }}><X size={17} /></button>}
        </div>
        <div style={{ display: 'flex', flex: mobile ? '1 1 100%' : undefined, order: mobile ? 1 : 0, gap: 8, minWidth: 0 }}>
          <Picker mobile={mobile} icon={UsersRound} label="Filter by role" options={roleOptions} value={role} onChange={value => setFilters({ ...filters, role: value, scope: scope === 'volunteers' ? 'active' : scope })} />
          <Picker mobile={mobile} icon={ArrowUpDown} label="Sort team" options={sortOptions} value={sort} onChange={setSort} />
        </div>
        <div role="group" aria-label="Directory view" style={{ ...control, background: 'var(--surface2)', gap: 0 }}>
          {[[false, List, 'List'], [true, LayoutGrid, 'Grid']].map(([isGrid, Symbol, label]) => (
            <button type="button" key={label} aria-label={label + ' view'} title={label + ' view'} aria-pressed={grid === isGrid}
              onClick={() => setView(isGrid ? 'grid' : 'list')} style={{
                ...control, width: 44, border: 0, borderRadius: 'calc(var(--radius) - 2px)',
                background: grid === isGrid ? 'var(--org-tint)' : 'transparent', color: grid === isGrid ? 'var(--org-ink)' : 'var(--text3)',
                boxShadow: grid === isGrid ? '0 0 0 1px var(--org-border)' : undefined,
              }}><Symbol size={18} /></button>
          ))}
        </div>
      </div>
      {hasFilter && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
          <span role="status" style={{ ...muted, fontWeight: 650 }}>{scopes[scope].label || 'Results'} · {filtered.length} of {rows.length}</span>
          <button type="button" onClick={onClear} style={{ ...link, background: 'none', padding: '0 4px' }}><X size={15} />Clear filters</button>
        </div>
      )}
      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '26px 12px' }}>
          <UsersRound size={28} color="var(--org-ink)" />
          <h3 style={{ marginTop: 10, fontFamily: 'var(--font-display)', fontSize: 17 }}>
            {search || role !== 'all' ? 'No people match these filters' : scopes[scope].empty}
          </h3>
          {!hasFilter && onInvite && <button type="button" onClick={() => onInvite('email')} style={{ ...link, marginTop: 14 }}>Invite someone</button>}
        </div>
      ) : (
        <div style={layout}>
          {!mobile && !grid && <div aria-hidden="true" style={{
            ...columns, color: 'var(--text3)', fontWeight: 700, fontSize: 11.5, padding: '10px 14px',
            background: 'var(--surface2)', borderRadius: 'var(--radius) var(--radius) 0 0',
          }}>
            <span>Member</span><span>Role</span><span>Status</span><span>Added</span>
          </div>}
          {filtered.map(p => <Entry key={(p.inviteOnly ? 'invite:' : 'profile:') + p.id}
            person={p} grid={grid} mobile={mobile} self={!p.inviteOnly && p.id === myId}
            onOpen={onOpen} onMail={onMail} renderInviteActions={renderInviteActions} />)}
          {showInvite && <InviteTile org={org} onInvite={onInvite} />}
        </div>
      )}
    </div>
  )
}

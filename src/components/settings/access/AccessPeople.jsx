import { inviteStatus } from '../../../lib/inviteStatus'
import React, { useMemo, useState } from 'react'
import AccessAreaList from './AccessAreaList'
import {
  PRESETS, ROLE_LABEL, LEVEL_LABEL, isAdminRole, roleNoun, isSensitive, effectiveAccess, roleAccess, accessSummary,
  personalCount, matchingPreset,
} from '../../../lib/accessModel'

// People tab: everyone who uses the dashboard, what they can open in one line,
// and for the one picked, every area with its level and where it comes from.

export const personName = p => (p?.preferred_name || '').trim() || p?.full_name || p?.email || 'Team member'
const initials = name => name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
const ROLE_ORDER = { manager: 0, staff: 1, admin: 2, owner: 3 }

/** Managers, then staff, then admins; by name within each. */
export const sortTeam = members => [...members].sort((a, b) =>
  (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) || personName(a).localeCompare(personName(b)))

function Avatar({ name, size = 36 }) {
  return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: '50%', background: 'var(--org-solid)', color: 'var(--org-on-solid)', display: 'grid', placeItems: 'center', fontSize: size * 0.36, fontWeight: 800, flexShrink: 0 }}>{initials(name)}</span>
}

export function RoleChip({ role }) {
  const admin = isAdminRole(role)
  return <span style={{ fontSize: 10.5, fontWeight: 800, borderRadius: 999, padding: '2px 8px', background: admin ? 'var(--org-a05, var(--surface2))' : 'var(--surface2)', color: admin ? 'var(--org-ink)' : 'var(--text3)', border: '1px solid var(--border)' }}>{ROLE_LABEL[role] || role}</span>
}

export default function AccessPeople({ members, ctx, selectedId, onSelect, onSetLevel, onReset, onPreset, busy, isMobile, invites = [], onInvite }) {
  const [search, setSearch] = useState('')
  const sorted = useMemo(() => sortTeam(members), [members])
  const shown = search.trim()
    ? sorted.filter(p => `${personName(p)} ${p.email || ''} ${p.job_title || ''}`.toLowerCase().includes(search.trim().toLowerCase()))
    : sorted
  const selected = members.find(p => p.id === selectedId) || null
  const restrictable = members.filter(p => !isAdminRole(p.role))

  const list = (
    <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
      {onInvite && (
        <button type="button" onClick={onInvite}
          style={{ minHeight: 44, borderRadius: 12, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 13.5, fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer' }}>
          + Invite someone
        </button>
      )}
      {members.length > 6 && (
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Find someone" aria-label="Find someone"
          style={{ minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, fontFamily: 'inherit' }} />
      )}
      {!restrictable.length && (
        <div style={{ background: 'var(--surface2)', border: '1px dashed var(--border)', borderRadius: 14, padding: 14, fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.6 }}>
          Everyone here is an admin, so they can open everything. Invite managers or staff from <strong>People &amp; invitations</strong>, then choose here what each of them can open.
        </div>
      )}
      <div role="list" aria-label="Team" style={{ display: 'grid', gap: 6 }}>
        {shown.map(p => {
          const on = p.id === selectedId
          const own = personalCount(p, ctx.grants)
          return (
            <button key={p.id} type="button" role="listitem" aria-current={on ? 'true' : undefined} onClick={() => onSelect(p.id)}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', width: '100%', minHeight: 56, padding: '9px 11px',
                borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text)',
                border: `1.5px solid ${on ? 'var(--org-solid)' : 'var(--border)'}`, background: on ? 'var(--org-a05, var(--surface2))' : 'var(--surface)',
              }}>
              <Avatar name={personName(p)} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13.5, fontWeight: 800 }}>{personName(p)}</span>
                  <RoleChip role={p.role} />
                  {p.status === 'pending_invite' && <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--warn-text)' }}>{inviteStatus(p)}</span>}
                </span>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}>
                  {accessSummary(p, ctx)}{own ? ` · ${own} set just for them` : ''}
                </span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text-faint)', fontSize: 16 }}>›</span>
            </button>
          )
        })}
        {!shown.length && <div style={{ fontSize: 12.5, color: 'var(--text-faint)', padding: 8 }}>Nobody matches.</div>}
      </div>
      {invites.length > 0 && <InvitedList invites={invites} />}
    </div>
  )

  const editor = selected && (
    <PersonEditor person={selected} ctx={ctx} busy={busy} isMobile={isMobile}
      onBack={isMobile ? () => onSelect(null) : null}
      onSetLevel={onSetLevel} onReset={onReset} onPreset={onPreset} />
  )

  if (isMobile) return selected ? editor : list
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 320px) minmax(0, 1fr)', gap: 20, alignItems: 'start' }}>
      {list}
      {editor || (
        <div style={{ border: '1px dashed var(--border)', borderRadius: 16, padding: 28, textAlign: 'center', color: 'var(--text3)', fontSize: 13 }}>
          Pick someone to see and change what they can open.
        </div>
      )}
    </div>
  )
}

function PersonEditor({ person, ctx, busy, isMobile, onBack, onSetLevel, onReset, onPreset }) {
  const name = personName(person)
  const admin = isAdminRole(person.role)
  const roleName = ROLE_LABEL[person.role] || person.role
  const preset = matchingPreset(person, ctx)
  const own = personalCount(person, ctx.grants)

  const rowFor = key => {
    const now = effectiveAccess(person, key, ctx)
    const fromRole = roleAccess(person.role, key, ctx.defaults)
    const chip = {
      admin: 'Admins can open everything',
      plan: 'Not on your plan',
      person: `Set for ${name.split(' ')[0]}`,
      role: `From the ${roleName} role`,
      standard: now.level === 'none' && isSensitive(key) && person.role === 'staff'
        ? 'Sensitive: off until an admin turns it on'
        : `Standard for ${roleName}`,
    }[now.source]
    return {
      level: now.level, chip, chipTone: now.source === 'person' ? 'own' : now.source === 'plan' ? 'warn' : 'muted',
      locked: now.source === 'admin' || now.source === 'plan',
      canReset: now.source === 'person',
      resetLabel: `Back to ${roleName} (${LEVEL_LABEL[fromRole.level].toLowerCase()})`,
    }
  }

  const presetBtn = on => ({
    minHeight: 44, padding: '0 14px', borderRadius: 10, fontSize: 12.5, fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer',
    border: `1.5px solid ${on ? 'var(--org-solid)' : 'var(--border)'}`, background: on ? 'var(--org-solid)' : 'var(--surface)', color: on ? 'var(--org-on-solid)' : 'var(--text2)',
  })

  return (
    <section aria-label={`${name}'s access`} style={{ display: 'grid', gap: 16 }}>
      {onBack && (
        <button type="button" onClick={onBack} style={{ justifySelf: 'start', minHeight: 44, border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>
          ← Everyone
        </button>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Avatar name={name} size={46} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: 'var(--text)' }}>{name}</h3>
            <RoleChip role={person.role} />
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>
            {accessSummary(person, ctx)}{preset ? ` · matches “${preset.label}”` : ''}{own ? ` · ${own} set just for them` : ''}
          </div>
        </div>
      </div>

      {admin ? (
        <div style={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 14, padding: 16, fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>
          <strong style={{ color: 'var(--text)' }}>{roleName}s can open everything, and can't be limited here.</strong>{' '}
          That way an admin can always get back into this page. To limit what {name.split(' ')[0]} can open, change their role to Staff or Manager in <strong>People &amp; invitations</strong>, then come back here.
        </div>
      ) : (
        <>
          <div>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text2)', marginBottom: 8 }}>Start from</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {PRESETS.map(p => (
                <button key={p.key} type="button" title={p.hint} disabled={busy} aria-pressed={preset?.key === p.key}
                  onClick={() => window.confirm(`Give ${name} “${p.label}”? ${p.hint}. You can still change single areas afterwards.`) && onPreset(person, p)}
                  style={presetBtn(preset?.key === p.key)}>{p.label}</button>
              ))}
              <button type="button" disabled={busy || !own} title={own ? '' : `Nothing is set just for ${name.split(' ')[0]}`}
                onClick={() => window.confirm(`Clear everything set just for ${name}? They will get what the ${roleName} role gets.`) && onPreset(person, null)}
                style={{ ...presetBtn(false), opacity: own ? 1 : 0.5, cursor: own ? 'pointer' : 'default' }}>Same as {roleName} role</button>
            </div>
          </div>
          <AccessAreaList rowFor={rowFor} isMobile={isMobile} disabled={busy}
            onChange={(key, level) => onSetLevel(person, key, level)} onReset={key => onReset(person, key)} />
        </>
      )}
    </section>
  )
}

// Invited but not joined yet: what each will be able to open once they set a
// password. Their access becomes changeable here when their account exists.
function InvitedList({ invites }) {
  return (
    <section aria-label="Invited, not joined yet" style={{ marginTop: 6 }}>
      <h4 style={{ margin: '0 0 8px', fontSize: 11, fontWeight: 900, letterSpacing: 1, textTransform: 'uppercase', color: 'var(--text-faint)' }}>Invited, not joined yet</h4>
      <div style={{ display: 'grid', gap: 6 }}>
        {invites.map(inv => {
          const name = inv.full_name || inv.email
          const gets = isAdminRole(inv.role) ? 'Will be able to open everything'
            : inv.access_preset ? `Will get “${inv.access_preset}”`
            : `Will get what every ${roleNoun(inv.role)} gets`
          return (
            <div key={inv.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 11px', borderRadius: 12, border: '1px dashed var(--border)', background: 'var(--surface)' }}>
              <Avatar name={name} size={32} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{name}</span>
                  <RoleChip role={inv.role} />
                </span>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}>{gets}</span>
                <span style={{ display: 'block', fontSize: 12, fontWeight: 700, marginTop: 3 }}>{inviteStatus(inv)}</span>
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

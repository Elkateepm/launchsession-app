import React, { useState } from 'react'
import AccessAreaList from './AccessAreaList'
import { PRESETS, PERSON_ONLY, LEVEL_LABEL, roleAccess, standardLevel, orgHasModule, isSensitive } from '../../../lib/accessModel'

// Roles tab: what everyone on a role gets unless something is set for them
// personally. Shows the real level in every row instead of "Default".

const ROLES = [
  { key: 'manager', label: 'Managers', one: 'manager' },
  { key: 'staff', label: 'Staff', one: 'staff member' },
]

export default function AccessRoles({ ctx, members, onSetRole, onResetRole, onRolePreset, busy, isMobile }) {
  const [role, setRole] = useState('staff')
  const current = ROLES.find(r => r.key === role)
  const onRole = members.filter(m => m.role === role)
  const changed = Object.keys(ctx.defaults).filter(k => k.startsWith(`${role}:`)).length

  const rowFor = key => {
    if (ctx.org && !orgHasModule(ctx.org, key)) {
      return { level: 'none', chip: 'Not on your plan', chipTone: 'warn', locked: true, canReset: false }
    }
    const now = roleAccess(role, key, ctx.defaults)
    return {
      level: now.level,
      chip: now.source === 'role' ? (isSensitive(key) && now.level !== 'none' ? `Opened for every ${current.one} by an admin` : 'Changed for this organisation')
        : isSensitive(key) && now.level === 'none' ? 'Standard: off until an admin turns it on' : 'Standard',
      chipTone: now.source === 'role' ? 'own' : 'muted',
      locked: false,
      canReset: now.source === 'role',
      resetLabel: `Back to standard (${LEVEL_LABEL[standardLevel(role, key)].toLowerCase()})`,
    }
  }

  const tab = on => ({
    minHeight: 44, padding: '0 16px', borderRadius: 10, border: 'none', fontSize: 13, fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer',
    background: on ? 'var(--org-solid)' : 'transparent', color: on ? 'var(--org-on-solid)' : 'var(--text2)',
  })
  const btn = { minHeight: 44, padding: '0 14px', borderRadius: 10, fontSize: 12.5, fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer', border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div role="tablist" aria-label="Role" style={{ display: 'inline-flex', justifySelf: 'start', gap: 4, padding: 4, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)' }}>
        {ROLES.map(r => <button key={r.key} type="button" role="tab" aria-selected={role === r.key} onClick={() => setRole(r.key)} style={tab(role === r.key)}>{r.label}</button>)}
      </div>

      <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>
        What every {current.one} can open unless you set something for them personally on the People tab.{' '}
        {onRole.length ? `${onRole.length} ${onRole.length === 1 ? current.one : current.label.toLowerCase()} right now.` : `Nobody is a ${current.one} yet.`}
        {changed ? ` ${changed} area${changed === 1 ? '' : 's'} changed from the standard.` : ''}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {PRESETS.map(p => (
          <button key={p.key} type="button" title={p.hint} disabled={busy} style={btn}
            onClick={() => window.confirm(`Set every ${current.one} to “${p.label}”? ${p.hint}. People with their own settings keep them.`) && onRolePreset(role, p)}>
            {p.label}
          </button>
        ))}
        <button type="button" disabled={busy || !changed} style={{ ...btn, opacity: changed ? 1 : 0.55 }}
          onClick={() => window.confirm(`Put every area for ${current.label.toLowerCase()} back to the standard?`) && onRolePreset(role, null)}>
          Back to standard
        </button>
      </div>

      <AccessAreaList rowFor={rowFor} isMobile={isMobile} disabled={busy} skip={PERSON_ONLY}
        onChange={(key, level) => onSetRole(role, key, level)} onReset={key => onResetRole(role, key)} />

      <div style={{ fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.6 }}>
        Disciplinary records are never given to a whole role. Give them to one person at a time on the People tab.
      </div>
    </div>
  )
}

import React from 'react'
import { inviteAccessChoices } from '../../../lib/accessModel'

// "What can they open?" on the invite forms. The choice travels with the
// invite and becomes the person's own access settings when they join, so an
// admin doesn't have to find them in Team access afterwards.
export default function InviteAccessChoice({ role, value, onChange, name = 'invite-access' }) {
  const choices = inviteAccessChoices(role)
  return (
    <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
      <legend style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text3)', marginBottom: 6, padding: 0 }}>WHAT CAN THEY OPEN?</legend>
      <div style={{ display: 'grid', gap: 6 }}>
        {choices.map(c => {
          const on = value === c.key
          return (
            <label key={c.key} style={{
              display: 'flex', alignItems: 'flex-start', gap: 10, minHeight: 44, padding: '9px 12px', borderRadius: 11, cursor: 'pointer',
              border: `1.5px solid ${on ? 'var(--org-solid)' : 'var(--border)'}`, background: on ? 'var(--org-a05, var(--surface2))' : 'var(--surface)',
            }}>
              <input type="radio" name={name} value={c.key} checked={on} onChange={() => onChange(c.key)} style={{ marginTop: 3, accentColor: 'var(--org-solid)' }} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{c.label}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', lineHeight: 1.45 }}>{c.hint}</span>
              </span>
            </label>
          )
        })}
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 6, lineHeight: 1.5 }}>
        You can change any area afterwards in Settings → Team access.
      </div>
    </fieldset>
  )
}

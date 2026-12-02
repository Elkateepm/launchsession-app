import React, { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { ACCESS_MODULES, LEVEL_OPTIONS, UNGOVERNED_ROLES } from '../../lib/moduleAccess'
import { orgHasModule, isSensitive } from '../../lib/accessModel'
import Icon from '../../lib/icons'

// Per-member module access, shown in the staff drawer.
//
// Three states per module, and the difference between two of them matters:
//   - "Inherit"  = no grant row; the person follows their role's template
//   - "No access" = a grant row with level 'none'; an explicit revoke that
//                   survives a later change to the role template
// Collapsing those two into one control would mean an admin could not revoke
// one person without also changing everyone on that role.
export default function MemberAccess({ member, org, viewerRole }) {
  const [grants, setGrants] = useState({})
  const [defaults, setDefaults] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(null)
  const [error, setError] = useState('')

  // Roles this layer does not govern at all -- admins (always full access) and
  // the portal roles (never reach the dashboard). The database refuses grants
  // for all four, so showing the editor would only produce a failed save.
  const ungovernedReason = UNGOVERNED_ROLES[member?.role]
  // Mirrors the database trigger. Enforced there; reflected here so the
  // control is disabled rather than failing on save.
  const viewerMayEdit = viewerRole === 'admin' || viewerRole === 'owner'
    || (viewerRole === 'manager' && !ungovernedReason && member?.role !== 'manager')

  const load = useCallback(async () => {
    if (!member?.id) return
    setLoading(true)
    const [g, d] = await Promise.all([
      supabase.from('module_access_grants').select('module_key, level').eq('user_id', member.id),
      supabase.from('module_access_defaults').select('module_key, level').eq('org_id', org.id).eq('role', member.role || 'staff'),
    ])
    setGrants(Object.fromEntries((g.data || []).map(r => [r.module_key, r.level])))
    setDefaults(Object.fromEntries((d.data || []).map(r => [r.module_key, r.level])))
    setLoading(false)
  }, [member?.id, member?.role, org?.id])

  useEffect(() => { load() }, [load])

  const setLevel = async (moduleKey, value) => {
    setSaving(moduleKey)
    setError('')
    let e
    if (value === 'inherit') {
      ({ error: e } = await supabase.from('module_access_grants')
        .delete().eq('user_id', member.id).eq('module_key', moduleKey))
      if (!e) setGrants(g => { const n = { ...g }; delete n[moduleKey]; return n })
    } else {
      ({ error: e } = await supabase.from('module_access_grants')
        .upsert({ org_id: org.id, user_id: member.id, module_key: moduleKey, level: value, granted_by: (await supabase.auth.getUser()).data.user?.id },
                { onConflict: 'org_id,user_id,module_key' }))
      if (!e) setGrants(g => ({ ...g, [moduleKey]: value }))
    }
    setSaving(null)
    // The trigger raises a readable message for every refusal ("you cannot
    // grant a higher level than you have yourself", and so on), so surface it
    // verbatim rather than replacing it with a generic failure.
    setError(e ? e.message : '')
  }

  if (ungovernedReason) {
    const isAdminTarget = member?.role === 'admin' || member?.role === 'owner'
    return (
      <div style={{ background: 'var(--surface2)', borderRadius: 14, padding: 18, fontSize: 13, color: 'var(--text3)', lineHeight: 1.7 }}>
        <div style={{ fontWeight: 800, color: 'var(--text)', marginBottom: 6 }}>
          {isAdminTarget ? 'Full access' : 'Not applicable'}
        </div>
        {ungovernedReason}
      </div>
    )
  }

  if (loading) return <div style={{ padding: 20, color: 'var(--text-faint)', fontSize: 13 }}>Loading access…</div>

  return (
    <div>
      <div style={{ fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.6, marginBottom: 16 }}>
        Controls what {member.full_name || 'this person'} can reach. Enforced in the database, not just hidden in the menu.
        {!viewerMayEdit && <div style={{ color: 'var(--warn-text)', marginTop: 8, fontWeight: 700 }}>Only an admin can change this person's access.</div>}
      </div>

      {error && (
        <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)', borderRadius: 10, padding: '10px 14px', fontSize: 12.5, marginBottom: 12, lineHeight: 1.5 }}>
          {error}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {ACCESS_MODULES.map(m => {
          const inherited = defaults[m.key]
          const current = grants[m.key] !== undefined ? grants[m.key] : 'inherit'
          const orgHas = orgHasModule(org, m.key)
          // Sensitive information is an admin's call; the database refuses a manager's change.
          const adminOnly = isSensitive(m.key) && !(viewerRole === 'admin' || viewerRole === 'owner')
          return (
            <div key={m.key} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '11px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <span style={{ fontSize: 17 }}><Icon name={m.icon} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800 }}>{m.label}</div>
                  {m.hint && <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>{m.hint}</div>}
                </div>
                {!orgHas && (
                  <span style={{ background: 'var(--warn-bg)', color: 'var(--warn-text)', borderRadius: 8, padding: '3px 8px', fontSize: 10.5, fontWeight: 800 }}>
                    Not on your plan
                  </span>
                )}
              </div>
              <select
                value={current}
                disabled={!viewerMayEdit || adminOnly || saving === m.key}
                onChange={e => setLevel(m.key, e.target.value)}
                style={{
                  width: '100%', padding: '8px 10px', borderRadius: 9,
                  border: `1px solid ${current === 'none' ? 'var(--danger-border)' : 'var(--border)'}`,
                  background: viewerMayEdit ? 'var(--surface)' : 'var(--surface2)',
                  fontSize: 13, fontWeight: 600, color: 'var(--text)',
                  cursor: viewerMayEdit ? 'pointer' : 'not-allowed',
                }}>
                <option value="inherit">
                  Inherit from role{inherited ? ` (${LEVEL_OPTIONS.find(o => o.key === inherited)?.label})` : ''}
                </option>
                {LEVEL_OPTIONS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
              {adminOnly && viewerMayEdit && <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 6 }}>Sensitive information: only an admin can change this.</div>}
            </div>
          )
        })}
      </div>

      <div style={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 13px', fontSize: 11.5, color: 'var(--text3)', marginTop: 14, lineHeight: 1.6 }}>
        Removing <strong>Young People</strong> hides the directory and stops this person adding or editing a young
        person anywhere — but names still appear in the registers and sessions they can already reach, otherwise
        those screens would load empty.
      </div>

      <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 12, lineHeight: 1.6 }}>
        “Inherit” follows whatever the role template says, and changes with it. Setting a level here pins this
        person to it regardless.{' '}
        <span style={{ color: 'var(--text3)' }}>See everyone at once in Settings <Icon name="→" /> Team access.</span>
      </div>
    </div>
  )
}

import React, { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { useIsMobile } from '../../hooks/useIsMobile'
import { TEAM_ROLES, presetGrantRows, presetDefaultRows, MODULES_BY_KEY, LEVEL_LABEL } from '../../lib/accessModel'
import AccessPeople, { personName, sortTeam } from './access/AccessPeople'
import AccessRoles from './access/AccessRoles'
import AccessHistory from './access/AccessHistory'
import { InviteStaffModal } from '../hr/HRCentre'

// Team access: who can open which parts of the organisation.
//
// It used to be one grid of "Default" dropdowns for two roles, which said
// nothing about what anyone could actually do, while the per-person controls
// lived in a drawer in HR. Now:
//   People  -- everyone on the dashboard, what they can open, and one person's
//              areas with None / View / Full and where each level comes from
//   Roles   -- what every manager or staff member gets unless set personally
//   History -- every change to one person's access
//
// The rules are the database's (module_access(), the grant and default
// triggers); src/lib/accessModel.js mirrors them for display. A refused save
// shows the database's own message.

export default function AccessSection({ org, isAdmin }) {
  const isMobile = useIsMobile(900)
  const [tab, setTab] = useState('people')
  const [members, setMembers] = useState([])
  const [grants, setGrants] = useState({})
  const [defaults, setDefaults] = useState({})
  const [history, setHistory] = useState([])
  const [invites, setInvites] = useState([])
  const [showInvite, setShowInvite] = useState(false)
  const [me, setMe] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)

  const load = useCallback(async () => {
    if (!org?.id) return
    const [p, g, d, h, u, inv] = await Promise.all([
      supabase.from('user_profiles').select('id, full_name, preferred_name, email, role, status, job_title, invite_email_status, invite_sent_at').eq('org_id', org.id).in('role', TEAM_ROLES),
      supabase.from('module_access_grants').select('user_id, module_key, level').eq('org_id', org.id),
      supabase.from('module_access_defaults').select('role, module_key, level').eq('org_id', org.id),
      supabase.from('module_access_audit').select('id, actor_id, target_user, module_key, old_level, new_level, action, created_at').eq('org_id', org.id).order('created_at', { ascending: false }).limit(40),
      supabase.auth.getUser(),
      supabase.from('admin_invites').select('id, email, full_name, role, access_preset, created_at, invite_email_status, invite_sent_at').eq('org_id', org.id).eq('status', 'pending').in('role', ['admin', 'manager', 'staff']).order('created_at', { ascending: false }),
    ])
    const firstError = [p, g, d].find(r => r.error)?.error
    if (firstError) setNote({ ok: false, text: firstError.message })
    const people = p.data || []
    setMembers(people)
    setGrants(Object.fromEntries((g.data || []).map(r => [`${r.user_id}:${r.module_key}`, r.level])))
    setDefaults(Object.fromEntries((d.data || []).map(r => [`${r.role}:${r.module_key}`, r.level])))
    setHistory(h.data || [])
    setInvites(inv?.data || [])
    setMe(u?.data?.user?.id || null)
    // On a wide screen open the first person who can be limited, so the page
    // shows what it is for straight away.
    setSelectedId(prev => prev ?? (isMobile ? null : sortTeam(people)[0]?.id ?? null))
    setLoading(false)
  }, [org?.id, isMobile])

  useEffect(() => { load() }, [load])

  // Every save: run it, show the database's message if it refuses, reload.
  const save = async (work, okText) => {
    setBusy(true); setNote(null)
    const { error } = await work()
    if (error) setNote({ ok: false, text: error.message })
    else if (okText) setNote({ ok: true, text: okText })
    await load()
    setBusy(false)
  }
  const area = key => MODULES_BY_KEY[key]?.label || key

  const onSetLevel = (person, key, level) => save(
    () => supabase.from('module_access_grants').upsert(
      { org_id: org.id, user_id: person.id, module_key: key, level, granted_by: me },
      { onConflict: 'org_id,user_id,module_key' }),
    `${personName(person)}: ${area(key)} is now ${LEVEL_LABEL[level].toLowerCase()}.`)
  const onReset = (person, key) => save(
    () => supabase.from('module_access_grants').delete().eq('org_id', org.id).eq('user_id', person.id).eq('module_key', key),
    `${personName(person)}: ${area(key)} follows their role again.`)
  const onPreset = (person, preset) => save(
    () => preset
      ? supabase.from('module_access_grants').upsert(presetGrantRows(preset, { orgId: org.id, userId: person.id, grantedBy: me }), { onConflict: 'org_id,user_id,module_key' })
      : supabase.from('module_access_grants').delete().eq('org_id', org.id).eq('user_id', person.id),
    preset ? `${personName(person)} now has “${preset.label}”.` : `${personName(person)} now gets what their role gets.`)

  const onSetRole = (role, key, level) => save(
    () => supabase.from('module_access_defaults').upsert({ org_id: org.id, role, module_key: key, level }, { onConflict: 'org_id,role,module_key' }),
    `${role === 'manager' ? 'Managers' : 'Staff'}: ${area(key)} is now ${LEVEL_LABEL[level].toLowerCase()}.`)
  const onResetRole = (role, key) => save(
    () => supabase.from('module_access_defaults').delete().eq('org_id', org.id).eq('role', role).eq('module_key', key),
    `${role === 'manager' ? 'Managers' : 'Staff'}: ${area(key)} is back to the standard.`)
  const onRolePreset = (role, preset) => save(
    () => preset
      ? supabase.from('module_access_defaults').upsert(presetDefaultRows(preset, { orgId: org.id, role }), { onConflict: 'org_id,role,module_key' })
      : supabase.from('module_access_defaults').delete().eq('org_id', org.id).eq('role', role),
    preset ? `Every ${role === 'manager' ? 'manager' : 'staff member'} now has “${preset.label}”.` : `${role === 'manager' ? 'Managers are' : 'Staff are'} back to the standard.`)

  if (!isAdmin) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 24px', background: 'var(--surface2)', borderRadius: 16, border: '1.5px dashed var(--border)' }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}><Icon name="🔒" /></div>
        <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>Admins only</div>
        <div style={{ fontSize: 14, color: 'var(--text3)' }}>
          Only an admin can choose who can open what. Managers can still change one staff member at a time from their profile in HR.
        </div>
      </div>
    )
  }

  const ctx = { org, grants, defaults }
  const names = Object.fromEntries(members.map(m => [m.id, personName(m)]))
  const tabs = [
    { key: 'people', label: `People (${members.length})` },
    { key: 'roles', label: 'Roles' },
    { key: 'history', label: 'History' },
  ]

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '16px 18px' }}>
        <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--text)', marginBottom: 4 }}>Who can open what</div>
        <div style={{ fontSize: 13, color: 'var(--text3)', lineHeight: 1.6 }}>
          Choose what each person on your team can open: <strong>Full</strong> to change things, <strong>View</strong> to look only, or <strong>None</strong> to hide it.
          Admins can always open everything. Volunteers and parents use their own apps and aren't listed. Every choice is enforced by the database, not only hidden from the menu.
        </div>
      </div>

      <div role="tablist" aria-label="Team access" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', overflowX: 'auto' }}>
        {tabs.map(t => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); setNote(null) }}
            style={{ flex: '1 0 auto', minHeight: 44, padding: '0 16px', borderRadius: 9, border: 'none', fontSize: 13, fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap',
              background: tab === t.key ? 'var(--org-solid)' : 'transparent', color: tab === t.key ? 'var(--org-on-solid)' : 'var(--text2)' }}>
            {t.label}
          </button>
        ))}
      </div>

      {note && (
        <div role={note.ok ? 'status' : 'alert'} style={{ borderRadius: 10, padding: '10px 14px', fontSize: 13, fontWeight: 700, lineHeight: 1.5,
          color: note.ok ? 'var(--ok-text)' : 'var(--danger-text)', background: note.ok ? 'var(--ok-bg)' : 'var(--danger-bg)', border: `1px solid ${note.ok ? 'var(--ok-border)' : 'var(--danger-border)'}` }}>
          {note.text}
        </div>
      )}

      {loading ? (
        <div style={{ padding: 24, color: 'var(--text-faint)', fontSize: 13 }}>Loading your team…</div>
      ) : tab === 'people' ? (
        <AccessPeople members={members} ctx={ctx} selectedId={selectedId} onSelect={setSelectedId} busy={busy} isMobile={isMobile}
          invites={invites} onInvite={() => setShowInvite(true)}
          onSetLevel={onSetLevel} onReset={onReset} onPreset={onPreset} />
      ) : tab === 'roles' ? (
        <AccessRoles ctx={ctx} members={members} busy={busy} isMobile={isMobile}
          onSetRole={onSetRole} onResetRole={onResetRole} onRolePreset={onRolePreset} />
      ) : (
        <AccessHistory history={history} names={names} />
      )}

      {showInvite && (
        <InviteStaffModal org={org} inviterRole="admin" title="Invite someone"
          onClose={() => { setShowInvite(false); load() }}
          onSent={message => { setShowInvite(false); setNote({ ok: true, text: message }); load() }} />
      )}
    </div>
  )
}

import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { approveRegistration } from '../../lib/registrationApproval'

// People who signed up through this session's Invite and are waiting to be
// approved. Staff approve them here, at the door, and they join the register
// as Expected, ready to sign in. Shows nothing when there are none, when the
// account cannot see registration requests, or before the session_id column
// exists (the read then fails quietly).
export default function InviteSignups({ orgId, sessionId, authUserId, canApprove, onApproved, onToast }) {
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    if (!sessionId) return
    const { data, error } = await supabase.from('child_registration_requests').select('*')
      .eq('org_id', orgId).eq('session_id', sessionId).eq('status', 'pending')
      .order('submitted_at', { ascending: true })
    setRows(error ? [] : (data || []))
  }, [orgId, sessionId])

  useEffect(() => {
    load()
    const tick = () => { if (typeof document === 'undefined' || document.visibilityState === 'visible') load() }
    const timer = setInterval(tick, 30000)
    return () => clearInterval(timer)
  }, [load])

  if (!rows.length) return null

  const approve = async req => {
    if (busy) return
    setBusy(req.id)
    try {
      const { child, attendance } = await approveRegistration({ supabase, req, orgId, authUserId })
      setRows(prev => prev.filter(r => r.id !== req.id))
      onApproved?.(child, attendance)
      onToast?.(`${child.first_name} approved and added to the register`)
    } catch {
      onToast?.('Could not approve — please try again, or approve from Young People.')
    } finally { setBusy(null) }
  }

  return (
    <section aria-label="Signed up from your invite" style={{ marginTop: 12, padding: 12, borderRadius: 14, background: 'var(--rg-info-bg)', border: '1px solid var(--rg-line2)' }}>
      <div style={{ fontSize: 12, fontWeight: 900, color: 'var(--rg-text)', marginBottom: 8, letterSpacing: 0.2 }}>
        {rows.length} signed up from your invite
        <span style={{ fontWeight: 600, color: 'var(--rg-text3)' }}>{canApprove ? ' · approve to add them' : ' · waiting for staff to approve'}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {rows.map(r => (
          <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--rg-text)', overflowWrap: 'anywhere' }}>{[r.first_name, r.last_name].filter(Boolean).join(' ')}</div>
              {r.self_registered
                ? <div style={{ fontSize: 11.5, color: 'var(--rg-text3)' }}>18+ · signed up themselves</div>
                : r.parent_name && <div style={{ fontSize: 11.5, color: 'var(--rg-text3)' }}>Parent: {r.parent_name}</div>}
            </div>
            {canApprove && (
              <button type="button" onClick={() => approve(r)} disabled={!!busy} aria-label={`Approve ${r.first_name}`}
                style={{ minHeight: 44, padding: '0 14px', borderRadius: 11, border: 'none', background: 'var(--rg-cta-bg)', color: 'var(--rg-cta-text)', fontSize: 13, fontWeight: 800, cursor: busy ? 'default' : 'pointer', opacity: busy && busy !== r.id ? 0.5 : 1, fontFamily: 'inherit', flexShrink: 0 }}>
                {busy === r.id ? 'Approving…' : 'Approve'}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'

// Team > person: whether this person has two-step sign-in on, and for a lost
// or replaced phone, a reset. Owners and admins only; the database refuses
// everyone else, your own account, and people in other organisations
// (reset_two_step in migration 20261130120000_child_data_security).
export function twoStepLabel(on, role) {
  if (on) return { tone: 'ok', text: `On since ${new Date(on).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` }
  if (['owner', 'admin'].includes(role)) return { tone: 'warn', text: 'Off. Owners and admins need it.' }
  return { tone: 'muted', text: 'Off' }
}

export default function TwoStepRow({ person, isSelf, onFlash }) {
  const [on, setOn] = useState(undefined) // undefined loading, null off, date on
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let gone = false
    supabase.rpc('team_two_step').then(({ data, error: err }) => {
      if (gone) return
      if (err) { setOn(false); return } // not an admin, or offline: show nothing
      setOn((data || []).find(r => r.user_id === person.id)?.turned_on_at || null)
    })
    return () => { gone = true }
  }, [person.id])

  if (on === undefined || on === false) return null
  const label = twoStepLabel(on, person.role)
  const colour = { ok: 'var(--ok-text)', warn: 'var(--warn-text)', muted: 'var(--text3)' }[label.tone]

  const reset = async () => {
    setBusy(true); setError('')
    const { error: err } = await supabase.rpc('reset_two_step', { p_user_id: person.id })
    setBusy(false); setConfirming(false)
    if (err) { setError(err.message || 'That did not work. Try again.'); return }
    setOn(null)
    onFlash && onFlash(`Two-step sign-in reset for ${person.full_name || 'this person'}`)
  }

  return (
    <div style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Icon name={on ? '🛡️' : '🔒'} size={18} style={{ color: colour }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>Two-step sign-in</div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: colour }}>{label.text}</div>
        </div>
        {on && !isSelf && !confirming && (
          <button type="button" onClick={() => setConfirming(true)} style={{ minHeight: 36, padding: '0 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Reset</button>
        )}
      </div>
      {confirming && (
        <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.5 }}>
          Only for a lost or replaced phone. They sign in with their password once and set it up again. It is recorded in the HR log and they are told.
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button type="button" disabled={busy} onClick={reset} style={{ flex: 1, minHeight: 40, borderRadius: 10, border: '1px solid var(--danger-border)', background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>{busy ? 'Resetting…' : 'Yes, reset it'}</button>
            <button type="button" onClick={() => setConfirming(false)} style={{ flex: 1, minHeight: 40, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Keep it</button>
          </div>
        </div>
      )}
      {error && <div role="alert" style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, color: 'var(--danger-text)' }}>{error}</div>}
    </div>
  )
}

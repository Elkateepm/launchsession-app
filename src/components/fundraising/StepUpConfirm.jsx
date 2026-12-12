import React, { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useTurnstile, verificationMessage } from '../auth/useTurnstile'

// Step-up confirmation for sensitive money actions (exports, refunds, Gift Aid
// submission, Stripe changes). The database checks the capability; this checks
// the person: the signed-in admin re-enters their password, verified against
// Supabase Auth, before the action runs. Every action that passes through here
// is written to the fundraising audit log by its RPC or log call.
export default function StepUpConfirm({ title, body, confirmLabel = 'Confirm', onConfirm, onClose }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const { verify, widget } = useTurnstile('confirm_password')
  const [error, setError] = useState('')

  const confirm = async () => {
    if (busy) return
    if (!password) { setError('Enter your password to continue.'); return }
    setBusy(true); setError('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const email = session?.user?.email
      if (!email) throw new Error('no-session')
      const proof = await verify()
      const { error: err } = await supabase.auth.signInWithPassword({ email, password, ...proof })
      if (err) throw err
      await onConfirm()
      onClose()
    } catch (e) {
      setError(verificationMessage(e) || (e?.message === 'no-session'
        ? 'Your session has expired. Sign in again, then retry.'
        : 'That password did not match. Check it and try again.'))
      setBusy(false)
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={title} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: 16 }}>
      <div style={{ background: 'var(--surface)', borderRadius: 16, padding: 22, maxWidth: 420, maxHeight: '90dvh', overflowY: 'auto', width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>{title}</h3>
        {body && <p style={{ margin: '0 0 14px', fontSize: 13.5, lineHeight: 1.6, color: 'var(--text2)' }}>{body}</p>}
        <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', marginBottom: 6 }}>Confirm it is you — your password</label>
        <input
          type="password" value={password} autoComplete="current-password"
          onChange={e => setPassword(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') confirm() }}
          style={{ width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }}
        />
        {widget}
        {error && <div role="alert" style={{ fontSize: 13, color: 'var(--danger-text)', marginTop: 10 }}>{error}</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} disabled={busy} style={{ minHeight: 44, padding: '10px 16px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>Cancel</button>
          <button type="button" onClick={confirm} disabled={busy || !password} style={{ minHeight: 44, padding: '10px 18px', borderRadius: 10, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', fontWeight: 800, fontSize: 14, cursor: busy ? 'default' : 'pointer', fontFamily: 'inherit', opacity: busy || !password ? 0.6 : 1 }}>
            {busy ? 'Checking…' : confirmLabel}
          </button>
        </div>
        <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.5 }}>This action is recorded in the fundraising audit log.</p>
      </div>
    </div>
  )
}

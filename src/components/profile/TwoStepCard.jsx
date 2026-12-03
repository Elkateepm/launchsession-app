import React, { useCallback, useEffect, useState } from 'react'
import Icon from '../../lib/icons'
import { TwoStepSetup } from '../auth/TwoStep'
import { codeError, readTwoStep, requiredFromLabel, turnOff } from '../../lib/twoStep'

// Profile > Two-step sign-in. Anyone can turn it on. Owners and admins keep it
// on (the database requires it of them from the date in security_settings);
// everyone else can turn it off.
export default function TwoStepCard() {
  const [twoStep, setTwoStep] = useState(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [justOn, setJustOn] = useState(false)

  const refresh = useCallback(async () => {
    const state = await readTwoStep().catch(() => null)
    setTwoStep(state)
  }, [])
  useEffect(() => { refresh() }, [refresh])

  if (!twoStep) return null
  const on = !!twoStep.hasFactor
  const when = requiredFromLabel(twoStep.requiredFrom)

  const off = async () => {
    if (!window.confirm('Turn off two-step sign-in? Signing in will need only your password again.')) return
    setBusy(true)
    setError('')
    try {
      const err = await turnOff()
      if (err) setError(codeError(err))
      await refresh()
    } catch (err) {
      setError(codeError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="two-step-title" style={{ background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)', padding: 16, marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 38, height: 38, borderRadius: 11, background: on ? 'var(--ok-bg)' : 'var(--org-tint, var(--surface2))', color: on ? 'var(--ok-text)' : 'var(--org-strong, var(--text2))', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name={on ? '🛡️' : '🔒'} size={18} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="two-step-title" style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Two-step sign-in</h2>
          <p style={{ fontSize: 12.5, fontWeight: 600, color: on ? 'var(--ok-text)' : 'var(--text3)', margin: '2px 0 0' }}>
            {on ? 'On. A new sign-in asks for a code from your app.' : 'Off. Signing in needs only your password.'}
          </p>
        </div>
      </div>

      {!on && twoStep.required && (
        <p style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--warn-text)', background: 'var(--warn-bg)', borderRadius: 10, padding: '8px 10px', margin: '12px 0 0', lineHeight: 1.5 }}>
          {twoStep.enforced ? 'Owners and admins need it to open LaunchSession.' : `Owners and admins need it from ${when || 'soon'}.`}
        </p>
      )}

      {justOn && on && (
        <p role="status" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ok-text)', margin: '12px 0 0' }}>
          <Icon name="✓" size={14} style={{ marginRight: 4 }} />Turned on.
        </p>
      )}

      {!on && !open && (
        <button type="button" onClick={() => setOpen(true)}
          style={{ width: '100%', marginTop: 12, minHeight: 44, borderRadius: 12, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
          Set up
        </button>
      )}

      {!on && open && (
        <div style={{ marginTop: 14 }}>
          <TwoStepSetup startNow onCancel={() => setOpen(false)}
            onDone={async () => { setJustOn(true); setOpen(false); await refresh() }} />
        </div>
      )}

      {on && twoStep.required && (
        <p style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text3)', margin: '12px 0 0', lineHeight: 1.5 }}>
          Owners and admins keep it on. New phone? Another admin can reset it from Team, then you set it up again.
        </p>
      )}

      {on && !twoStep.required && (
        <button type="button" onClick={off} disabled={busy}
          style={{ width: '100%', marginTop: 12, minHeight: 44, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text3)', fontSize: 13.5, fontWeight: 800, cursor: busy ? 'default' : 'pointer', fontFamily: 'inherit' }}>
          {busy ? 'Turning off…' : 'Turn off'}
        </button>
      )}

      {error && <p role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', fontWeight: 700, margin: '8px 0 0' }}>{error}</p>}
    </section>
  )
}

import React, { useEffect, useRef, useState } from 'react'
import Icon from '../../lib/icons'
import { OrgLogo } from '../shared/OrgPageHero'
import {
  checkCode, cleanCode, codeError, groupKey, qrSrc, requiredFromLabel,
  startSetup, verifiedFactorId,
} from '../../lib/twoStep'

// Two-step sign-in screens (lib/twoStep.js has the rules).
//  TwoStepCodeScreen   after the password, for anyone who has it on
//  TwoStepSetupScreen  owners and admins who haven't turned it on yet
//  TwoStepSetup        the setting-up steps, also used on the profile page

const TEAL = 'var(--org-solid)'
const TEAL_DK = 'var(--org-strong, var(--text))'

const page = {
  minHeight: '100vh', background: 'linear-gradient(135deg, #0D1B2A 0%, #1B2A4A 60%, #1B4FA8 100%)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, boxSizing: 'border-box',
}
const card = {
  background: 'var(--surface)', borderRadius: 24, padding: '36px 26px 28px', maxWidth: 400, width: '100%',
  textAlign: 'center', boxShadow: '0 25px 60px rgba(0,0,0,0.3)', boxSizing: 'border-box',
}
const title = { fontSize: 20, fontWeight: 900, fontFamily: 'var(--font-display)', color: 'var(--text)', margin: '0 0 10px' }
const body = { fontSize: 13.5, color: 'var(--text3)', fontWeight: 600, lineHeight: 1.6, margin: '0 0 16px' }
const small = { fontSize: 12, color: 'var(--text3)', fontWeight: 600, lineHeight: 1.55, margin: 0 }
const primary = busy => ({
  width: '100%', padding: 12, borderRadius: 12, border: 'none', background: busy ? 'var(--text-faint)' : TEAL,
  color: busy ? '#fff' : 'var(--org-on-solid)', fontSize: 14, fontWeight: 800, cursor: busy ? 'default' : 'pointer', fontFamily: 'var(--font-display)',
})
const link = {
  background: 'none', border: 'none', padding: '10px 4px', minHeight: 44, cursor: 'pointer',
  fontSize: 13, fontWeight: 800, color: 'var(--text3)', fontFamily: 'var(--font-display)',
}

function Badge({ icon, tone = 'teal' }) {
  const bg = tone === 'amber' ? 'var(--warn-bg)' : 'var(--org-tint, var(--surface2))'
  const fg = tone === 'amber' ? 'var(--warn-text)' : TEAL_DK
  return (
    <div style={{ width: 72, height: 72, borderRadius: 20, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
      <Icon name={icon} size={34} style={{ color: fg }} />
    </div>
  )
}

function Logo({ org }) {
  return <div style={{ display: 'flex', justifyContent: 'center', margin: '0 0 20px' }}><OrgLogo org={org} height={48} maxWidth={200} /></div>
}

// One box for all six digits: phones fill it from the authenticator or the
// keyboard's suggestion, and it sends itself once the sixth digit is in.
export function CodeInput({ id, value, onChange, onComplete, disabled, autoFocus = true }) {
  return (
    <input
      id={id} value={value} disabled={disabled} autoFocus={autoFocus}
      inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6}
      onChange={e => {
        const next = cleanCode(e.target.value)
        onChange(next)
        if (next.length === 6 && next !== value) onComplete?.(next)
      }}
      style={{
        width: '100%', boxSizing: 'border-box', padding: '12px 10px', borderRadius: 12,
        border: '1.5px solid var(--border)', fontSize: 26, fontWeight: 800, letterSpacing: 10,
        textAlign: 'center', fontFamily: 'var(--font-display)', outline: 'none', color: 'var(--text)',
      }}
    />
  )
}

function ErrorLine({ children }) {
  if (!children) return null
  return <p role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', fontWeight: 700, lineHeight: 1.5, margin: '8px 0 0' }}>{children}</p>
}

// ── After the password ────────────────────────────────────────────────────
export function TwoStepCodeScreen({ org, onDone, onSignOut }) {
  const [factorId, setFactorId] = useState(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let gone = false
    verifiedFactorId()
      .then(id => { if (!gone) setFactorId(id) })
      .catch(err => { if (!gone) setError(codeError(err)) })
    return () => { gone = true }
  }, [])

  const submit = async (value = code) => {
    if (busy) return
    if (value.length !== 6) { setError('Type all 6 digits.'); return }
    setBusy(true)
    setError('')
    try {
      const id = factorId || await verifiedFactorId()
      const err = await checkCode(id, value)
      if (err) { setError(codeError(err)); setCode(''); return }
      await onDone?.()
    } catch (err) {
      setError(codeError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={page}>
      <form style={card} onSubmit={e => { e.preventDefault(); submit() }}>
        <Logo org={org} />
        <Badge icon="📱" />
        <h1 style={title}>Enter your code</h1>
        <p style={body}>Open your authenticator app and type the 6-digit code for LaunchSession.</p>
        <label htmlFor="two-step-code" style={{ position: 'absolute', left: -9999 }}>6-digit code</label>
        <CodeInput id="two-step-code" value={code} disabled={busy}
          onChange={v => { setCode(v); setError('') }} onComplete={submit} />
        <ErrorLine>{error}</ErrorLine>
        <p style={{ ...small, margin: '8px 0 16px' }}>The code changes every 30 seconds.</p>
        <button type="submit" disabled={busy} style={primary(busy)}>{busy ? 'Checking…' : 'Sign in'}</button>
        <p style={{ ...small, margin: '16px 0 4px' }}>
          Lost or changed your phone? Ask another admin to reset two-step sign-in from Team.
        </p>
        <button type="button" onClick={onSignOut} style={link}>Sign out</button>
      </form>
    </div>
  )
}

// ── Setting it up ─────────────────────────────────────────────────────────
// step: start → scan → done. The same steps sit on the setup screen and in
// the profile page's Two-step sign-in card.
// A phone can't scan its own screen: there, adding it to the app with a tap
// comes first and the QR code is for scanning from another device.
const onPhone = () => {
  try { return window.matchMedia('(pointer: coarse)').matches } catch { return false }
}

export function TwoStepSetup({ onDone, onCancel, onBegin, startNow = false }) {
  const [step, setStep] = useState(startNow ? 'loading' : 'start')
  const [setup, setSetup] = useState(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const begun = useRef(false)

  const begin = async () => {
    setError('')
    setStep('loading')
    try {
      setSetup(await startSetup())
      setStep('scan')
      onBegin?.()
    } catch (err) {
      setError(codeError(err))
      setStep('start')
    }
  }

  useEffect(() => {
    if (startNow && !begun.current) { begun.current = true; begin() }
  }, [startNow]) // eslint-disable-line

  const submit = async (value = code) => {
    if (busy || !setup) return
    if (value.length !== 6) { setError('Type all 6 digits.'); return }
    setBusy(true)
    setError('')
    try {
      const err = await checkCode(setup.factorId, value)
      if (err) { setError(codeError(err)); setCode(''); return }
      setStep('done')
      await onDone?.()
    } catch (err) {
      setError(codeError(err))
    } finally {
      setBusy(false)
    }
  }

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText((setup?.secret || '').replace(/\s/g, ''))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* select it by hand */ }
  }

  if (step === 'done') {
    return (
      <div role="status" style={{ textAlign: 'center' }}>
        <Badge icon="🛡️" />
        <h2 style={{ ...title, fontSize: 18 }}>Two-step sign-in is on</h2>
        <p style={{ ...body, margin: 0 }}>Next time you sign in on a new phone or computer, LaunchSession will ask for a code from your app.</p>
      </div>
    )
  }

  if (step === 'start' || step === 'loading') {
    const loading = step === 'loading'
    return (
      <div>
        <ol style={{ textAlign: 'left', margin: '0 0 16px', padding: '0 0 0 20px', fontSize: 13, color: 'var(--text)', fontWeight: 600, lineHeight: 1.7 }}>
          <li>Get an authenticator app if you don't have one: Google Authenticator, Microsoft Authenticator, or your iPhone's Passwords app.</li>
          <li>Add LaunchSession to it. Takes a minute.</li>
          <li>Type the code it shows, to check it works.</li>
        </ol>
        <ErrorLine>{error}</ErrorLine>
        <button type="button" onClick={begin} disabled={loading} style={{ ...primary(loading), marginTop: error ? 12 : 0 }}>
          {loading ? 'Getting ready…' : 'Set up two-step sign-in'}
        </button>
        {onCancel && <button type="button" onClick={onCancel} style={{ ...link, width: '100%' }}>Cancel</button>}
      </div>
    )
  }

  // scan
  const phone = onPhone()
  const qrBlock = setup?.qr && (
    <div key="qr">
      <p style={{ ...body, margin: '0 0 10px' }}>{phone ? 'Or scan this from another phone or tablet:' : 'Scan this with your authenticator app.'}</p>
      <img src={qrSrc(setup.qr)} alt="QR code to add LaunchSession to your authenticator app"
        style={{ width: phone ? 140 : 176, height: phone ? 140 : 176, display: 'block', margin: '0 auto 16px', borderRadius: 12, border: '1.5px solid var(--border)', padding: 8, background: 'var(--surface)', boxSizing: 'border-box' }} />
    </div>
  )
  const keyBlock = (
    <div key="key" style={{ background: 'var(--surface2)', borderRadius: 12, padding: '10px 12px', margin: '0 0 16px', textAlign: 'left' }}>
      <p style={{ ...small, color: 'var(--text)', fontWeight: 800, marginBottom: 6 }}>{phone ? 'Add LaunchSession to your authenticator app' : 'On this phone?'}</p>
      {setup?.uri && (
        <a href={setup.uri} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: TEAL_DK, textDecoration: 'none', minHeight: 36 }}>
          <Icon name="↗" size={16} />Add to my authenticator app
        </a>
      )}
      <p style={{ ...small, margin: '6px 0 4px' }}>Or type this setup key into the app:</p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <code style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, letterSpacing: 0.5, wordBreak: 'break-all', color: 'var(--text)', userSelect: 'all' }}>{groupKey(setup?.secret)}</code>
        <button type="button" onClick={copyKey} aria-label="Copy setup key"
          style={{ flexShrink: 0, minHeight: 36, border: '1.5px solid var(--border)', background: 'var(--surface)', borderRadius: 10, padding: '6px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 800, color: copied ? 'var(--ok-text)' : 'var(--text)', fontFamily: 'var(--font-display)' }}>
          <Icon name={copied ? '✓' : '📋'} size={14} style={{ marginRight: 4 }} />{copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
  return (
    <form onSubmit={e => { e.preventDefault(); submit() }} style={{ textAlign: 'center' }}>
      {phone ? [keyBlock, qrBlock] : [qrBlock, keyBlock]}
      <label htmlFor="two-step-setup-code" style={{ display: 'block', fontSize: 13, fontWeight: 800, color: 'var(--text)', fontFamily: 'var(--font-display)', marginBottom: 8 }}>
        Then type the 6-digit code it shows
      </label>
      <CodeInput id="two-step-setup-code" value={code} disabled={busy} autoFocus={false}
        onChange={v => { setCode(v); setError('') }} onComplete={submit} />
      <ErrorLine>{error}</ErrorLine>
      <button type="submit" disabled={busy} style={{ ...primary(busy), marginTop: 14 }}>{busy ? 'Checking…' : 'Turn on'}</button>
      {onCancel && <button type="button" onClick={onCancel} style={{ ...link, width: '100%' }}>Cancel</button>}
    </form>
  )
}

// ── Owners and admins who haven't turned it on ────────────────────────────────
export function TwoStepSetupScreen({ org, state, onDone, onLater, onSignOut }) {
  const required = state?.enforced
  const when = requiredFromLabel(state?.requiredFrom)
  // Once the QR code is up, the reasons have been read: keep the code box in view.
  const [started, setStarted] = useState(false)
  return (
    <div style={page}>
      <div style={card}>
        <Logo org={org} />
        {!started && <Badge icon="🔒" tone={required ? 'amber' : 'teal'} />}
        <h1 style={title}>Turn on two-step sign-in</h1>
        {!started && (
          <p style={body}>
            Your account opens children's records, medical and safeguarding details, so it needs more than a password.
            {' '}After your password, LaunchSession will ask for a 6-digit code from an app on your phone.
          </p>
        )}
        {!started && !required && when && (
          <p style={{ ...small, background: 'var(--warn-bg)', color: 'var(--warn-text)', borderRadius: 10, padding: '8px 10px', margin: '0 0 16px' }}>
            Needed from {when}. Until then you can do it later.
          </p>
        )}
        {!started && required && (
          <p style={{ ...small, background: 'var(--warn-bg)', color: 'var(--warn-text)', borderRadius: 10, padding: '8px 10px', margin: '0 0 16px' }}>
            Owners and admins need it to open LaunchSession.
          </p>
        )}
        <TwoStepSetup onDone={onDone} onBegin={() => setStarted(true)} />
        {!required && onLater && <button type="button" onClick={onLater} style={{ ...link, width: '100%' }}>Not now</button>}
        <button type="button" onClick={onSignOut} style={{ ...link, width: '100%', paddingTop: 0 }}>Sign out</button>
      </div>
    </div>
  )
}

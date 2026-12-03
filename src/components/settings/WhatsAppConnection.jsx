import React, { useCallback, useEffect, useState } from 'react'
import { whatsappApi } from '../../lib/whatsappApi'

// Settings -> Integrations: the organisation's own WhatsApp Business account.

const btn = { minHeight: 44, padding: '0 16px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13.5, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }
const solid = { ...btn, border: '1px solid transparent', background: 'var(--org-solid)', color: 'var(--org-on-solid)' }
const text = { margin: 0, fontSize: 13.5, color: 'var(--text2, var(--text))', lineHeight: 1.6 }

// What Meta's answer about the message means for the person reading it.
export function readiness(s) {
  if (!s?.connected) return null
  if (s.ready) return { tone: 'ok', title: 'Ready to send', detail: 'Forms can go out on WhatsApp from the Forms page.' }
  if (s.template_status === 'PENDING' || s.template_status === 'IN_APPEAL') return { tone: 'warn', title: 'Waiting for Meta', detail: 'Meta is checking the message your forms are sent in. This can take up to a day. Until then, you can message people one at a time from Forms.' }
  if (s.template_status === 'MISSING') return { tone: 'danger', title: 'Connect again', detail: 'The message your forms are sent in has been removed from your WhatsApp account. Connecting again puts it back.' }
  return { tone: 'danger', title: 'Meta has not allowed the message', detail: 'Open WhatsApp Manager to see why "launchsession_form_link" was turned down or paused, and ask for another review.' }
}

const FIELDS = [
  { key: 'phone_number_id', label: 'Phone number ID', mode: 'numeric' },
  { key: 'waba_id', label: 'WhatsApp Business account ID', mode: 'numeric' },
  { key: 'token', label: 'Access token', secret: true },
]

export default function WhatsAppConnection({ isAdmin }) {
  const [status, setStatus] = useState(null)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({})
  const [needsPin, setNeedsPin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async refresh => {
    setBusy(true)
    const s = await whatsappApi('whatsapp_status', { refresh })
    setBusy(false); setStatus(s); setError(s.error || '')
  }, [])
  useEffect(() => { load(true) }, [load])

  const close = () => { setEditing(false); setForm({}); setNeedsPin(false); setError('') }
  const connect = async e => {
    e.preventDefault()
    setBusy(true); setError('')
    const r = await whatsappApi('whatsapp_connect', form)
    setBusy(false)
    if (r.needs_pin) setNeedsPin(true)
    if (!r.ok) { setError(r.error); return }
    close(); setStatus(r)
  }
  const disconnect = async () => {
    if (!window.confirm('Disconnect WhatsApp? Forms can still be sent one at a time from your own WhatsApp.')) return
    setBusy(true)
    const r = await whatsappApi('whatsapp_disconnect')
    setBusy(false)
    if (!r.ok) { setError(r.error); return }
    setStatus(r); setError('')
  }

  const ready = readiness(status)
  const field = f => (
    <div key={f.key}>
      <label htmlFor={`wa-${f.key}`} style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>{f.label}</label>
      <input id={`wa-${f.key}`} required type={f.secret ? 'password' : 'text'} inputMode={f.mode} autoComplete="off" data-1p-ignore value={form[f.key] || ''} onChange={e => setForm(v => ({ ...v, [f.key]: e.target.value }))}
        style={{ width: '100%', boxSizing: 'border-box', minHeight: 46, padding: '0 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, fontFamily: 'inherit' }} />
    </div>
  )

  if (!status) return <p role="status" style={text}>Checking WhatsApp…</p>
  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 620 }}>
      {status.connected && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{status.name || 'WhatsApp Business'}</div>
            <div style={{ fontSize: 13.5, color: 'var(--text3)', marginTop: 2 }}>{status.phone}</div>
          </div>
          {!status.ready && <button type="button" disabled={busy} onClick={() => load(true)} style={btn}>{busy ? 'Checking…' : 'Check again'}</button>}
          {isAdmin && !editing && <button type="button" disabled={busy} onClick={() => setEditing(true)} style={btn}>Change</button>}
          {isAdmin && <button type="button" disabled={busy} onClick={disconnect} style={{ ...btn, color: 'var(--danger-text)' }}>Disconnect</button>}
        </div>
      )}
      {ready && (
        <div role="status" style={{ padding: '12px 14px', borderRadius: 12, background: `var(--${ready.tone}-bg)`, color: `var(--${ready.tone}-text)`, fontSize: 13.5, lineHeight: 1.55 }}>
          <strong>{ready.title}.</strong> {ready.detail}
        </div>
      )}

      {!status.connected && !editing && (
        <>
          <p style={text}>Connect your WhatsApp Business account to send a form to everyone at once. Without it, you can still send forms one person at a time from your own WhatsApp.</p>
          {isAdmin ? <div><button type="button" onClick={() => setEditing(true)} style={solid}>Connect WhatsApp</button></div> : <p style={text}>An admin can connect it.</p>}
        </>
      )}

      {editing && (
        <form onSubmit={connect} style={{ display: 'grid', gap: 14 }}>
          <ol style={{ ...text, paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li>In <a href="https://business.facebook.com/wa/manage/home/" target="_blank" rel="noreferrer" style={{ color: 'var(--org-ink)', fontWeight: 700 }}>WhatsApp Manager</a>, add your number. A number already used in the WhatsApp app may stop working there, so a separate one is safer.</li>
            <li>Copy the phone number ID and the WhatsApp Business account ID.</li>
            <li>In Meta Business settings, open System users and make a token with the permissions <strong>whatsapp_business_messaging</strong> and <strong>whatsapp_business_management</strong>.</li>
          </ol>
          {FIELDS.map(field)}
          {needsPin && field({ key: 'pin', label: 'Two-step PIN (6 digits)', mode: 'numeric', secret: true })}
          <p style={{ ...text, fontSize: 12.5, color: 'var(--text3)' }}>The token is stored encrypted and is never shown again. Meta charges your organisation for each message.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" disabled={busy} style={solid}>{busy ? 'Connecting…' : 'Connect'}</button>
            <button type="button" onClick={close} style={btn}>Cancel</button>
          </div>
        </form>
      )}
      {error && <div role="alert" style={{ padding: '11px 14px', borderRadius: 11, background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.5 }}>{error}</div>}
    </div>
  )
}

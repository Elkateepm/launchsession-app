import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { loadQRLib } from '../shared/QRShareSheet'
import { toWaNumber, waLink } from '../../lib/whatsapp'
import { signupInviteUrl, inviteMessage, sessionWhen, smsLink, parseEmails } from './inviteLinks'

// The register's Invite: the public sign-up form for this session, shown as a
// QR code to scan at the door, or sent to a phone (text or WhatsApp) or to
// email. Whoever signs up lands in Registration requests linked to this
// session, and approving them puts them on this register as Expected.
//
// The link holds the organisation and the session id only. Text and WhatsApp
// open the sender's own apps with the message written; email goes through
// /api/send-form-email's registration invite, the same email Young People
// sends, now pointing at this session.

const WAYS = [
  { key: 'qr', label: 'QR code' },
  { key: 'phone', label: 'Text or WhatsApp' },
  { key: 'email', label: 'Email' },
]

const btn = { minHeight: 46, padding: '0 16px', borderRadius: 12, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none', boxSizing: 'border-box' }
const quiet = { ...btn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }
const solid = { ...btn, border: 'none', background: 'var(--org-solid, #2563EB)', color: 'var(--org-on-solid, #fff)' }
// WhatsApp's own dark green: white text stays readable on it.
const green = { ...btn, border: 'none', background: '#075E54', color: '#fff' }
const field = { width: '100%', boxSizing: 'border-box', minHeight: 48, padding: '12px 14px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, fontFamily: 'inherit' }
const hint = { margin: '8px 2px 0', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.5 }

function QR({ url, size, label }) {
  const ref = useRef(null)
  useEffect(() => {
    let cancelled = false
    loadQRLib().then(() => {
      if (cancelled || !ref.current || !window.QRCode) return
      ref.current.innerHTML = ''
      // eslint-disable-next-line no-new
      new window.QRCode(ref.current, { text: url, width: size, height: size, colorDark: '#0f172a', colorLight: '#ffffff' })
      ref.current.querySelectorAll('img').forEach(img => { img.alt = label })
      ref.current.querySelectorAll('canvas').forEach(c => c.setAttribute('aria-hidden', 'true'))
    })
    return () => { cancelled = true }
  }, [url, size, label])
  // qrcodejs draws a canvas and an <img> of the same code; the box sizes to
  // whichever it shows, with the quiet zone a scanner needs around it.
  return (
    <div role="img" aria-label={label} style={{ display: 'inline-block', padding: 14, background: '#fff', borderRadius: 16, boxShadow: '0 0 0 1px rgba(15,23,42,0.1)', lineHeight: 0 }}>
      <div ref={ref} data-testid="invite-qr" style={{ width: size, minHeight: size }} />
    </div>
  )
}

export default function InviteSheet({ org, session, onClose, origin = typeof window !== 'undefined' ? window.location.origin : '' }) {
  const isMobile = useIsMobile()
  const [way, setWay] = useState('qr')
  // Who fills in the form: a parent for a young person, or someone 18 or
  // over signing themselves up (a shorter form about "you").
  const [self, setSelf] = useState(false)
  const [big, setBig] = useState(false)
  const [copied, setCopied] = useState(false)
  const [phone, setPhone] = useState('')
  const [emails, setEmails] = useState('')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState(null)
  const url = signupInviteUrl(origin, org?.slug, session?.id, { self })
  const message = inviteMessage({ orgName: org?.name, session, url, self })
  const when = sessionWhen(session)

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') (big ? setBig(false) : onClose()) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [big, onClose])

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* no clipboard: the link is on screen */ }
  }
  const share = () => {
    if (navigator.share) navigator.share({ title: `Sign up: ${session?.title || ''}`, text: message, url }).catch(() => {})
    else copy()
  }

  const waNumber = toWaNumber(phone)
  const sms = smsLink(phone, message)
  const typedPhone = phone.trim().length > 0
  const { valid, invalid } = parseEmails(emails)

  const sendEmails = async () => {
    if (sending || !valid.length) return
    setSending(true)
    setResult(null)
    try {
      const { data: { session: auth } } = await supabase.auth.getSession()
      const res = await fetch('/api/send-form-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth?.access_token}` },
        body: JSON.stringify({ type: 'registration', emails: valid, session_id: session.id, ...(self ? { self: true } : {}) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.error) setResult({ error: data.error || 'Could not send — please try again.' })
      else if ((data.failed || []).length) setResult({ error: `Sent ${data.sent}. Not sent to ${data.failed.join(', ')}.` })
      else { setResult({ ok: `Invite emailed to ${data.sent} ${data.sent === 1 ? 'person' : 'people'}.` }); setEmails('') }
    } catch {
      setResult({ error: typeof navigator !== 'undefined' && navigator.onLine === false ? 'No connection — nothing was sent.' : 'Could not send — please try again.' })
    } finally { setSending(false) }
  }

  const qrLabel = `QR code to sign up for ${session?.title || 'this session'}`

  return createPortal(
    <div onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}
      style={{ position: 'fixed', inset: 0, zIndex: 10300, background: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 20 }}>
      <div role="dialog" aria-modal="true" aria-labelledby="invite-title"
        style={{ width: '100%', maxWidth: isMobile ? '100%' : 460, maxHeight: isMobile ? '94dvh' : '92vh', overflowY: 'auto', boxSizing: 'border-box', background: 'var(--surface)', color: 'var(--text)', borderRadius: isMobile ? '22px 22px 0 0' : 22, boxShadow: '0 32px 80px rgba(0,0,0,0.4)', padding: isMobile ? '18px 16px calc(18px + env(safe-area-inset-bottom, 0px))' : '22px 24px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="invite-title" style={{ margin: 0, fontSize: 19, fontWeight: 900, letterSpacing: -0.3 }}>Invite to sign up</h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text3)', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
              {session?.title}{when ? ` · ${when}` : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close invite" style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface2)', color: 'var(--text)', fontSize: 20, cursor: 'pointer' }}>×</button>
        </div>

        <div role="radiogroup" aria-label="Who is signing up" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
          {[[false, 'Under 18', 'A parent or carer fills it in'], [true, '18 or over', 'They sign themselves up']].map(([value, title, sub]) => {
            const on = self === value
            return (
              <button key={title} type="button" role="radio" aria-checked={on} onClick={() => { setSelf(value); setResult(null) }}
                style={{ minHeight: 56, padding: '8px 12px', borderRadius: 12, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', border: on ? '2px solid var(--org-solid, #2563EB)' : '1.5px solid var(--border)', background: on ? 'var(--org-a10, rgba(37,99,235,0.08))' : 'var(--surface)', color: 'var(--text)' }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 900 }}>{title}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{sub}</span>
              </button>
            )
          })}
        </div>

        <div role="tablist" aria-label="How to invite" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, padding: 4, borderRadius: 14, background: 'var(--surface2)', marginBottom: 16 }}>
          {WAYS.map(w => (
            <button key={w.key} type="button" role="tab" aria-selected={way === w.key} onClick={() => { setWay(w.key); setResult(null) }}
              style={{ minHeight: 44, borderRadius: 10, border: 'none', background: way === w.key ? 'var(--surface)' : 'transparent', boxShadow: way === w.key ? '0 1px 4px rgba(15,23,42,0.14)' : 'none', color: way === w.key ? 'var(--text)' : 'var(--text3)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
              {w.label}
            </button>
          ))}
        </div>

        {way === 'qr' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
            <QR url={url} size={isMobile ? 220 : 240} label={qrLabel} />
            <p style={{ ...hint, textAlign: 'center', maxWidth: 320 }}>{self ? 'They scan this with their phone camera' : 'Parents scan this with their phone camera'}, fill in the sign-up form, and it comes to you to approve. Approved, they join this register.</p>
            <button type="button" onClick={() => setBig(true)} style={{ ...solid, marginTop: 12, width: '100%' }}>Show it big for the door</button>
          </div>
        )}

        {way === 'phone' && (
          <div>
            <label htmlFor="invite-phone" style={{ display: 'block', fontSize: 13.5, fontWeight: 800, marginBottom: 8 }}>Mobile number</label>
            <input id="invite-phone" type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={e => setPhone(e.target.value)} placeholder="07700 900123" style={field} />
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 8, marginTop: 12 }}>
              <a href={waLink(waNumber, message)} target="_blank" rel="noreferrer" style={green} aria-label={waNumber ? 'Send on WhatsApp' : 'Choose who to send to in WhatsApp'}>
                {waNumber ? 'Send on WhatsApp' : 'Choose in WhatsApp'}
              </a>
              {sms
                ? <a href={sms} style={solid}>Send a text</a>
                : <button type="button" disabled style={{ ...solid, opacity: 0.45, cursor: 'default' }}>Send a text</button>}
            </div>
            <p style={hint}>
              {typedPhone && !waNumber ? 'That does not look like a mobile number WhatsApp can use, so WhatsApp will ask who to send it to. ' : ''}
              Opens your own WhatsApp or Messages with this written for you:
            </p>
            <div style={{ marginTop: 8, padding: '10px 12px', borderRadius: 12, background: 'var(--surface2)', fontSize: 13, lineHeight: 1.5, color: 'var(--text2)', overflowWrap: 'anywhere' }}>{message}</div>
          </div>
        )}

        {way === 'email' && (
          <div>
            <label htmlFor="invite-emails" style={{ display: 'block', fontSize: 13.5, fontWeight: 800, marginBottom: 8 }}>Email addresses</label>
            <textarea id="invite-emails" rows={3} value={emails} onChange={e => { setEmails(e.target.value); setResult(null) }} placeholder={self ? 'name@example.com' : 'parent@example.com'} autoComplete="off" style={{ ...field, resize: 'vertical' }} />
            <p style={hint}>One or more, separated by commas or new lines. They get {org?.name || 'your organisation'}'s sign-up email with a link for this session.</p>
            {invalid.length > 0 && <p role="alert" style={{ ...hint, color: 'var(--danger-text)' }}>Not an email address: {invalid.join(', ')}</p>}
            <button type="button" onClick={sendEmails} disabled={!valid.length || sending}
              style={{ ...solid, width: '100%', marginTop: 12, opacity: !valid.length || sending ? 0.5 : 1, cursor: !valid.length || sending ? 'default' : 'pointer' }}>
              {sending ? 'Sending…' : valid.length > 1 ? `Email the invite to ${valid.length} people` : 'Email the invite'}
            </button>
            {result && <p role="status" style={{ ...hint, fontWeight: 700, color: result.ok ? 'var(--ok-text)' : 'var(--danger-text)' }}>{result.ok || result.error}</p>}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
          <button type="button" onClick={copy} style={{ ...quiet, flex: 1 }}>{copied ? '✓ Link copied' : 'Copy link'}</button>
          <button type="button" onClick={share} style={{ ...quiet, flex: 1 }}>Share…</button>
        </div>
      </div>

      {big && (
        <div role="dialog" aria-modal="true" aria-label="Sign-up QR code" onClick={() => setBig(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 10310, background: '#fff', color: '#0f172a', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24, textAlign: 'center', cursor: 'pointer' }}>
          <div style={{ fontSize: 'clamp(22px, 4vw, 36px)', fontWeight: 900, letterSpacing: -0.5 }}>{self ? 'Scan to sign yourself up' : 'Scan to sign up'}</div>
          {self && <div style={{ fontSize: 'clamp(13px, 1.8vw, 18px)', color: '#334155', fontWeight: 700 }}>18 or over</div>}
          <div style={{ fontSize: 'clamp(14px, 2vw, 20px)', color: '#334155', fontWeight: 600, maxWidth: 560 }}>{org?.name} · {session?.title}</div>
          <QR url={url} size={Math.max(200, Math.min(typeof window !== 'undefined' ? Math.min(window.innerWidth - 60, window.innerHeight - 220) : 360, 520))} label={qrLabel} />
          <button type="button" onClick={() => setBig(false)} style={{ ...btn, border: '1.5px solid #CBD5E1', background: '#fff', color: '#0f172a' }}>Done</button>
        </div>
      )}
    </div>,
    document.body
  )
}

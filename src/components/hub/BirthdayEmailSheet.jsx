import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { birthdayEmail, birthdaySendKey, cleanNote, indexBirthdaySends, londonToday, NOTE_MAX } from '../../lib/birthdayEmail'

// The preview-and-confirm step for a birthday email. The preview is drawn
// from the same birthdayEmail() the server sends, inside a copy of the
// organisation's email header, so what staff approve is what the family gets.
// The server decides the recipient; the address shown here is only so staff
// can see which family it is going to.

/**
 * Which birthday messages these young people have already had this year.
 * Keyed "childId:year:channel:recipient", because each recipient and
 * channel is independent: the parent may be emailed and the young person
 * WhatsApped for the same birthday. A missing table (migration not
 * applied yet) reads as nothing sent; the server refuses the send in
 * that case anyway.
 */
export function useBirthdaySends(childIds) {
  const [sends, setSends] = useState({})
  const key = childIds.join(',')
  useEffect(() => {
    let live = true
    if (!key) { setSends({}); return undefined }
    supabase.from('birthday_emails')
      .select('child_id, birthday_year, channel, recipient, status, sent_at, sent_by_name')
      .in('child_id', key.split(','))
      .then(({ data }) => {
        if (!live) return
        setSends(indexBirthdaySends(data || []))
      }, () => {})
    return () => { live = false }
  }, [key])
  // A null row unmarks: the WhatsApp record is optimistic (the chat must
  // open inside the tap, before any request), so a failed record has to
  // be able to put that channel's button back.
  const markSent = useCallback((childId, year, row, recipient = row?.recipient || 'parent', channel = row?.channel || 'email') => setSends(s => {
    const key = birthdaySendKey(childId, year, channel, recipient)
    if (!row) { const next = { ...s }; delete next[key]; return next }
    return { ...s, [key]: row }
  }), [])
  return [sends, markSent]
}

/**
 * Record a WhatsApp birthday wish for one recipient. Resolves with the
 * stored WhatsApp row — the caller's own 'shared' row, or the earlier
 * WhatsApp row when someone already opened WhatsApp to that recipient
 * for this birthday. An earlier email, or a wish to the other recipient,
 * does not block it. Rejects only when nothing was recorded, so the card
 * can offer the WhatsApp button again.
 */
export async function recordBirthdayWhatsApp(childId, recipient = 'parent') {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/api/send-form-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify({ type: 'birthday_whatsapp', child_id: childId, recipient }),
  })
  const data = await res.json().catch(() => ({}))
  if (res.ok || data?.already) {
    return { channel: data.channel || 'whatsapp', recipient: data.recipient || recipient, status: data.status || 'shared', sent_at: data.sent_at || null, sent_by_name: data.sent_by_name || null }
  }
  throw new Error(data?.error || 'The WhatsApp wish could not be recorded.')
}

export default function BirthdayEmailSheet({ org, item, terms, senderName, recipient = 'parent', onClose, onSent }) {
  const isMobile = useIsMobile()
  const [note, setNote] = useState('')
  const [phase, setPhase] = useState('compose') // compose | sending | sent
  const [error, setError] = useState('')
  const person = item.person
  const today = londonToday()
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && phase !== 'sending') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, phase])

  const email = useMemo(() => birthdayEmail({
    child: person, orgName: org?.name, primaryColor: org?.primary_color, senderName, note, today, recipient,
  }), [person, org?.name, org?.primary_color, senderName, note, today, recipient])

  const send = async () => {
    setPhase('sending'); setError('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/send-form-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ type: 'birthday_email', child_id: person.id, recipient, note: cleanNote(note) }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok || data?.already) {
        onSent({ channel: data.channel || 'email', recipient: data.recipient || recipient, status: data.status || 'sent', sent_at: data.sent_at || null, sent_by_name: data.sent_by_name || null })
        if (data?.already) { setError(data.sent_by_name ? `${data.sent_by_name} has already emailed ${recipient === 'young_person' ? 'this young person' : 'this family'} for this birthday.` : `A birthday email has already gone to ${recipient === 'young_person' ? 'this young person' : 'this family'}.`); setPhase('sent'); return }
        setPhase('sent')
        return
      }
      setError(data?.error || 'The email could not be sent.')
      setPhase('compose')
    } catch {
      setError('No connection. Please try again.')
      setPhase('compose')
    }
  }

  const branded = org?.branding_enabled === true
  const primary = /^#[0-9A-Fa-f]{6}$/.test(org?.primary_color || '') ? org.primary_color : '#1B9AAA'
  const logo = org?.email_logo_url || org?.logo_url
  const first = String(person.first_name || '').trim()
  const btn = { minHeight: 44, padding: '0 18px', borderRadius: 12, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }

  return (
    <div role="presentation" onClick={() => phase !== 'sending' && onClose()}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 24 }}>
      <div role="dialog" aria-modal="true" aria-labelledby="bday-title" onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 560, maxHeight: isMobile ? '92vh' : '88vh', overflowY: 'auto', background: 'var(--surface, #fff)', color: 'var(--text)', borderRadius: isMobile ? '22px 22px 0 0' : 22, boxShadow: '0 24px 60px -20px rgba(15,23,42,.5)', padding: isMobile ? '18px 16px calc(18px + env(safe-area-inset-bottom))' : 24 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', fontSize: 21, background: 'linear-gradient(135deg, #FCE7F3, #FFEDD5)', flexShrink: 0 }}>🎂</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="bday-title" style={{ margin: 0, fontSize: 18, fontWeight: 900, letterSpacing: -0.2 }}>
              {phase === 'sent' ? (error ? 'Birthday email already sent' : 'Birthday email sent') : 'Send a birthday email'}
            </h2>
            <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 3, overflowWrap: 'anywhere' }}>
              {recipient === 'young_person'
                ? <>To {first || `this ${terms.person}`} directly{person.young_person_email ? ` · ${String(person.young_person_email).trim()}` : ''}</>
                : <>To {first ? `${first}'s` : `this ${terms.person}'s`} parent or carer{person.parent_email ? ` · ${String(person.parent_email).trim()}` : ''}</>}
            </div>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} disabled={phase === 'sending'}
            style={{ width: 44, height: 44, borderRadius: 12, border: 'none', background: 'var(--surface2)', color: 'var(--text2)', fontSize: 20, cursor: 'pointer', flexShrink: 0 }}>×</button>
        </div>

        {phase === 'sent' ? (
          <div style={{ marginTop: 18 }}>
            <div role="status" style={{ padding: 14, borderRadius: 14, background: 'var(--ok-bg, #ECFDF5)', color: 'var(--ok-text, #047857)', fontSize: 14, fontWeight: 700 }}>
              {error || `On its way from ${org?.name || 'your organisation'}. This recipient can only be emailed once for this birthday.`}
            </div>
            <button type="button" onClick={onClose} style={{ ...btn, width: '100%', marginTop: 14, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)' }}>Done</button>
          </div>
        ) : (
          <>
            <label htmlFor="bday-note" style={{ display: 'block', marginTop: 18, fontSize: 13, fontWeight: 800, color: 'var(--text2)' }}>Add a personal line <span style={{ fontWeight: 500, color: 'var(--text3)' }}>(optional)</span></label>
            <textarea id="bday-note" autoFocus={!isMobile} value={note} maxLength={NOTE_MAX} rows={3} onChange={e => setNote(e.target.value)}
              placeholder={first ? `e.g. Have a brilliant day, ${first}! See you on Friday.` : 'e.g. Have a brilliant day! See you on Friday.'}
              style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 6, padding: '10px 12px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit', resize: 'vertical', minHeight: 72 }} />
            <div style={{ fontSize: 11.5, color: 'var(--text3)', textAlign: 'right', marginTop: 3 }}>{note.length}/{NOTE_MAX}</div>

            <div style={{ marginTop: 10, fontSize: 11, fontWeight: 850, letterSpacing: 1, textTransform: 'uppercase', color: 'var(--text3)' }}>Preview</div>
            <div aria-label="Email preview" style={{ marginTop: 6, borderRadius: 14, overflow: 'hidden', border: '1px solid var(--border)', background: '#f4f6f9', colorScheme: 'light' }}>
              <div style={{ padding: '8px 12px', fontSize: 12.5, color: '#475569', background: '#fff', borderBottom: '1px solid #E2E8F0', overflowWrap: 'anywhere' }}>
                <strong style={{ color: '#0F172A' }}>{email.subject}</strong>
                <div>From {branded ? (org?.email_sender_name || org?.name) : `${org?.name || 'Your organisation'} via LaunchSession`}</div>
              </div>
              <div style={{ margin: 12, background: '#fff', borderRadius: 10, overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,.08)' }}>
                <div style={{ background: branded ? primary : '#0F172A', borderTop: `4px solid ${primary}`, padding: '18px 16px', textAlign: 'center' }}>
                  {logo
                    ? <span style={{ display: 'inline-block', background: '#fff', borderRadius: 12, padding: '8px 12px' }}><img src={logo} alt={org?.name || ''} style={{ display: 'block', maxHeight: 36, maxWidth: 150, objectFit: 'contain' }} /></span>
                    : <span style={{ fontSize: 18, fontWeight: 900, color: '#fff' }}>{org?.name}</span>}
                </div>
                {/* Built by birthdayEmail(), which escapes every value it is given. */}
                <div style={{ padding: '22px 18px', fontSize: 14.5, color: '#334155', lineHeight: 1.65, fontFamily: 'Arial, Helvetica, sans-serif' }} dangerouslySetInnerHTML={{ __html: email.html }} />
                <div style={{ borderTop: '1px solid #E2E8F0', padding: '12px 16px', textAlign: 'center', fontSize: 12, fontWeight: 700, color: '#0F172A' }}>{org?.email_footer_text || org?.name}</div>
              </div>
            </div>

            {error && <div role="alert" style={{ marginTop: 12, padding: '10px 12px', borderRadius: 12, background: 'var(--danger-bg, #FEF2F2)', color: 'var(--danger-text, #B91C1C)', fontSize: 13.5, fontWeight: 700 }}>{error}</div>}

            <div style={{ display: 'flex', gap: 10, marginTop: 16, flexDirection: isMobile ? 'column-reverse' : 'row', justifyContent: 'flex-end' }}>
              <button type="button" onClick={onClose} disabled={phase === 'sending'} style={{ ...btn, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>Cancel</button>
              <button type="button" onClick={send} disabled={phase === 'sending'}
                style={{ ...btn, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', opacity: phase === 'sending' ? 0.7 : 1 }}>
                {phase === 'sending' ? 'Sending…' : 'Send birthday email'}
              </button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 10, textAlign: isMobile ? 'center' : 'right' }}>One email to this recipient per birthday. Once it has gone, the button shows Emailed for everyone.</div>
          </>
        )}
      </div>
    </div>
  )
}

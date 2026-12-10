import React, { useEffect, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { whatsappPersonLink } from '../../../lib/sessionBroadcast'
import { flowButton } from '../SessionSheet'

const CHANNEL_LABEL = { email: 'Email', whatsapp: 'WhatsApp link', copy: 'Copied message' }
const AUDIENCE_LABEL = { everyone: 'Everyone involved', expected: 'Expected families', signed_in: 'Signed in only', staff: 'Staff & volunteers' }

export function broadcastWhen(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(iso))
}

/**
 * The delivery log: what went out, and who still needs a follow-up. Families
 * with no email on file get a personal WhatsApp button when a phone number
 * is recorded, with the same message prefilled.
 */
export function BroadcastLog({ result, shareText }) {
  const skipped = result?.skippedNoEmail || []
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {result?.channel === 'email' ? (
        <div style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', color: 'var(--ok-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.5 }}>
          Emailed individually to {result.sent} {result.sent === 1 ? 'person' : 'people'}
          {result.failed ? ` · ${result.failed} failed` : ''}
        </div>
      ) : (
        <div style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', color: 'var(--ok-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.5 }}>
          {result?.channel === 'whatsapp' ? 'WhatsApp link opened with your message ready to send.' : 'Message copied — paste it wherever it needs to go.'}
        </div>
      )}
      {result?.skippedOptedOut > 0 && (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)', lineHeight: 1.5 }}>
          {result.skippedOptedOut} {result.skippedOptedOut === 1 ? 'person has' : 'people have'} unsubscribed from email, so {result.skippedOptedOut === 1 ? 'they were' : 'they were'} not emailed.
        </p>
      )}
      {skipped.length > 0 && (
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--warn-text)', marginBottom: 8 }}>
            No email on file — follow up with {skipped.length} {skipped.length === 1 ? 'family' : 'families'}
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            {skipped.map((s, i) => {
              const link = whatsappPersonLink(s.parent_phone, shareText)
              return (
                <div key={s.person_key || i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderRadius: 10, background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', minWidth: 0 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{s.child_name || s.parent_name || 'Family'}</div>
                    <div style={{ fontSize: 12, color: 'var(--text3)' }}>{s.parent_phone ? 'Phone on file' : 'No phone on file either'}</div>
                  </div>
                  {link && (
                    <a href={link} target="_blank" rel="noreferrer" style={{ ...flowButton, display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0, textDecoration: 'none', color: '#fff', background: '#0B7A5A', borderColor: '#0B7A5A', padding: '8px 12px', fontSize: 13 }}>
                      <MessageCircle size={15} aria-hidden="true" /> WhatsApp
                    </a>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function HistoryRow({ b, senderName }) {
  const [open, setOpen] = useState(false)
  const [recipients, setRecipients] = useState(null)
  useEffect(() => {
    if (!open || recipients) return undefined
    let cancelled = false
    supabase.from('session_broadcast_recipients')
      .select('person_key, child_name, parent_name, parent_phone, source, status')
      .eq('broadcast_id', b.id)
      .then(({ data }) => { if (!cancelled) setRecipients(data || []) })
    return () => { cancelled = true }
  }, [open, recipients, b.id])
  const shareText = [b.subject, b.body].filter(Boolean).join('\n\n')
  const result = recipients && {
    channel: b.channel,
    sent: b.emailed_count,
    failed: b.failed_count,
    skippedOptedOut: recipients.filter(r => r.status === 'skipped_opted_out').length,
    skippedNoEmail: recipients.filter(r => r.status === 'skipped_no_email'),
  }
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 12, background: 'var(--surface)', overflow: 'hidden' }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        style={{ display: 'block', width: '100%', minHeight: 44, textAlign: 'left', padding: '11px 13px', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }}>
        <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{b.subject || 'Broadcast'}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', marginTop: 3, lineHeight: 1.5 }}>
          {CHANNEL_LABEL[b.channel] || b.channel} · {AUDIENCE_LABEL[b.audience] || b.audience} · {broadcastWhen(b.created_at)}{senderName ? ` · ${senderName}` : ''}
          {b.channel === 'email' ? ` · ${b.emailed_count} emailed${b.skipped_count ? ` · ${b.skipped_count} skipped` : ''}` : ` · ${b.recipient_count} people`}
        </span>
      </button>
      {open && (
        <div style={{ padding: '0 13px 13px', display: 'grid', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text2)', lineHeight: 1.6, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{b.body}</p>
          {result ? <BroadcastLog result={result} shareText={shareText} /> : <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>Loading delivery log…</p>}
        </div>
      )}
    </div>
  )
}

/** Past broadcasts for one session, newest first. */
export default function BroadcastHistory({ sessionId }) {
  const [rows, setRows] = useState(null)
  const [names, setNames] = useState({})
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    supabase.from('session_broadcasts')
      .select('id, sender_id, audience, subject, body, channel, status, recipient_count, emailed_count, failed_count, skipped_count, created_at')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(async ({ data, error: e }) => {
        if (cancelled) return
        if (e) { setError('Could not load past broadcasts.'); setRows([]); return }
        setRows(data || [])
        const ids = [...new Set((data || []).map(b => b.sender_id).filter(Boolean))]
        if (ids.length) {
          const { data: profiles } = await supabase.from('user_profiles').select('id, full_name').in('id', ids)
          if (!cancelled) setNames(Object.fromEntries((profiles || []).map(p => [p.id, p.full_name])))
        }
      })
    return () => { cancelled = true }
  }, [sessionId])
  if (rows === null) return <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>Loading broadcasts…</p>
  if (error) return <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--danger-text)' }}>{error}</p>
  if (!rows.length) return <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)', lineHeight: 1.5 }}>No broadcasts yet for this session. Messages you send to everyone involved will appear here.</p>
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {rows.map(b => <HistoryRow key={b.id} b={b} senderName={names[b.sender_id]} />)}
    </div>
  )
}

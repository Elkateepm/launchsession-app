import React, { useEffect, useState } from 'react'
import { MessageCircle, RotateCcw } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { broadcastCountsLine, plainFailureReason, recipientName, whatsappPersonLink } from '../../../lib/sessionBroadcast'
import { retrySessionBroadcast } from './broadcastApi'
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
 * The delivery log: what went out, what failed and why, and who still
 * needs a follow-up. A broadcast with failures never wears the green
 * "sent" styling: the banner turns amber, names the failure count, lists
 * everyone affected with a plain-English reason, and offers Retry failed
 * (which re-sends to those people only). Families with no email on file
 * get a personal WhatsApp button when a phone number is recorded.
 */
export function BroadcastLog({ result, shareText, onRetry }) {
  const skipped = result?.skippedNoEmail || []
  const optedOut = Array.isArray(result?.skippedOptedOut) ? result.skippedOptedOut : []
  const optedOutCount = Array.isArray(result?.skippedOptedOut) ? optedOut.length : (result?.skippedOptedOut || 0)
  const failedList = result?.failedRecipients || []
  const failed = result?.failed || 0
  const pending = result?.pending || 0
  const [retrying, setRetrying] = useState(false)
  const [retryError, setRetryError] = useState('')

  const doRetry = async () => {
    if (!onRetry || retrying) return
    setRetrying(true)
    setRetryError('')
    try {
      await onRetry()
    } catch (e) {
      setRetryError(e.message || 'The retry could not be sent. Nothing more was emailed.')
    } finally {
      setRetrying(false)
    }
  }

  // The same Retry failed action in two places: in the banner, where it
  // is visible without scrolling past a long failure list, and below the
  // list, where someone who has just read who failed expects it.
  const retryButton = onRetry && result?.channel === 'email' && (failed > 0 || pending > 0) ? (
    <button type="button" onClick={doRetry} disabled={retrying}
      style={{ ...flowButton, width: '100%', minHeight: 48, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: 'var(--org-primary, #2563EB)', color: 'var(--org-on-primary, #fff)', borderColor: 'transparent', opacity: retrying ? 0.65 : 1 }}>
      <RotateCcw size={16} aria-hidden="true" /> {retrying ? 'Retrying…' : `Retry failed (${failed + pending})`}
    </button>
  ) : null

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {result?.channel === 'email' ? (
        failed > 0 || pending > 0 ? (
          <div role="alert" style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', color: 'var(--warn-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.5 }}>
            {result.sent} emailed · {failed} failed{pending ? ` · ${pending} still to send` : ''}
            <span style={{ display: 'block', fontWeight: 600, marginTop: 3 }}>
              {failed === 1 ? '1 person did not get this message.' : `${failed} people did not get this message.`} Retry emails only them — nobody gets it twice.
            </span>
            {retryButton && <div style={{ marginTop: 10 }}>{retryButton}</div>}
          </div>
        ) : (
          <div style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', color: 'var(--ok-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.5 }}>
            Emailed individually to {result.sent} {result.sent === 1 ? 'person' : 'people'}
          </div>
        )
      ) : (
        <div style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', color: 'var(--ok-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.5 }}>
          {result?.channel === 'whatsapp' ? 'WhatsApp link opened with your message ready to send.' : 'Message copied — paste it wherever it needs to go.'}
        </div>
      )}
      {result?.incomplete && result?.error && (
        <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--warn-text)', lineHeight: 1.5 }}>{result.error}</p>
      )}
      {retryError && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--danger-text)', lineHeight: 1.5 }}>{retryError}</p>}
      {(failed > 0 || pending > 0) && result?.channel === 'email' && (
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--warn-text)', marginBottom: 8 }}>
            Did not receive it — {failed + pending} {failed + pending === 1 ? 'person' : 'people'}
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            {failedList.map((f, i) => (
              <div key={f.person_key || i} style={{ padding: '9px 12px', borderRadius: 10, background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{recipientName(f)}</div>
                <div style={{ fontSize: 12, color: 'var(--text3)', lineHeight: 1.5 }}>{plainFailureReason(f.error)}</div>
              </div>
            ))}
            {pending > 0 && failedList.length < failed + pending && (
              <div style={{ padding: '9px 12px', borderRadius: 10, background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.5 }}>
                {pending} {pending === 1 ? 'email is' : 'emails are'} still to send — Retry failed will finish them.
              </div>
            )}
          </div>
          {retryButton && <div style={{ marginTop: 10 }}>{retryButton}</div>}
        </div>
      )}
      {optedOutCount > 0 && (
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text3)', marginBottom: 8 }}>
            Unsubscribed from email — not emailed ({optedOutCount})
          </div>
          {optedOut.length > 0 && (
            <div style={{ display: 'grid', gap: 6 }}>
              {optedOut.map((s, i) => (
                <div key={s.person_key || i} style={{ padding: '9px 12px', borderRadius: 10, background: 'var(--surface2)', border: '1px solid var(--border)', minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{recipientName(s)}</div>
                  <div style={{ fontSize: 12, color: 'var(--text3)' }}>Has unsubscribed — reach them another way if it matters.</div>
                </div>
              ))}
            </div>
          )}
        </div>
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
                    <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{recipientName(s, 'Family')}</div>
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

function HistoryRow({ b, senderName, orgId }) {
  const [open, setOpen] = useState(false)
  const [recipients, setRecipients] = useState(null)
  const [counts, setCounts] = useState(null)
  const loadRecipients = () => supabase.from('session_broadcast_recipients')
    .select('person_key, display_name, first_name, child_name, parent_name, parent_phone, source, email, status, error')
    .eq('org_id', orgId).eq('broadcast_id', b.id)
    .then(({ data }) => data || [])
  useEffect(() => {
    if (!open || recipients) return undefined
    let cancelled = false
    loadRecipients().then(data => { if (!cancelled) setRecipients(data) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, recipients, b.id, orgId])
  const shareText = [b.subject, b.body].filter(Boolean).join('\n\n')
  const shown = counts || b
  const result = recipients && {
    channel: b.channel,
    sent: shown.emailed_count,
    failed: shown.failed_count,
    pending: Math.max(0, (shown.recipient_count || 0) - (shown.emailed_count || 0) - (shown.failed_count || 0) - (shown.skipped_count || 0)),
    failedRecipients: recipients.filter(r => r.status === 'failed'),
    skippedOptedOut: recipients.filter(r => r.status === 'skipped_opted_out'),
    skippedNoEmail: recipients.filter(r => r.status === 'skipped_no_email'),
  }
  const onRetry = async () => {
    const out = await retrySessionBroadcast(b.id)
    setCounts({
      emailed_count: out.sent, failed_count: out.failed,
      skipped_count: (out.skippedNoEmail?.length || 0) + (out.skippedOptedOut?.length || 0),
      recipient_count: out.recipientCount,
    })
    setRecipients(await loadRecipients())
  }
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 12, background: 'var(--surface)', overflow: 'hidden' }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        style={{ display: 'block', width: '100%', minHeight: 44, textAlign: 'left', padding: '11px 13px', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }}>
        <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{b.subject || 'Broadcast'}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', marginTop: 3, lineHeight: 1.5 }}>
          {CHANNEL_LABEL[b.channel] || b.channel} · {AUDIENCE_LABEL[b.audience] || b.audience} · {broadcastWhen(b.created_at)}{senderName ? ` · ${senderName}` : ''}
          {' · '}{broadcastCountsLine({ ...shown, channel: b.channel })}
        </span>
      </button>
      {open && (
        <div style={{ padding: '0 13px 13px', display: 'grid', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text2)', lineHeight: 1.6, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{b.body}</p>
          {result ? <BroadcastLog result={result} shareText={shareText} onRetry={b.channel === 'email' ? onRetry : undefined} /> : <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>Loading delivery log…</p>}
        </div>
      )}
    </div>
  )
}

/** Past broadcasts for one session, newest first. */
export default function BroadcastHistory({ sessionId, orgId }) {
  const [rows, setRows] = useState(null)
  const [names, setNames] = useState({})
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    supabase.from('session_broadcasts')
      .select('id, sender_id, audience, subject, body, channel, status, recipient_count, emailed_count, failed_count, skipped_count, created_at')
      .eq('org_id', orgId).eq('session_id', sessionId)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(async ({ data, error: e }) => {
        if (cancelled) return
        if (e) { setError('Could not load past broadcasts.'); setRows([]); return }
        setRows(data || [])
        const ids = [...new Set((data || []).map(b => b.sender_id).filter(Boolean))]
        if (ids.length) {
          const { data: profiles } = await supabase.from('user_profiles').select('id, full_name').eq('org_id', orgId).in('id', ids)
          if (!cancelled) setNames(Object.fromEntries((profiles || []).map(p => [p.id, p.full_name])))
        }
      })
    return () => { cancelled = true }
  }, [sessionId, orgId])
  if (rows === null) return <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>Loading broadcasts…</p>
  if (error) return <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--danger-text)' }}>{error}</p>
  if (!rows.length) return <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)', lineHeight: 1.5 }}>No broadcasts yet for this session. Messages you send to everyone involved will appear here.</p>
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {rows.map(b => <HistoryRow key={b.id} orgId={orgId} b={b} senderName={names[b.sender_id]} />)}
    </div>
  )
}

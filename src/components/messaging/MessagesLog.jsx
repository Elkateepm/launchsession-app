import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download, Mail, MessageCircle, Cake, Lock, RotateCcw, ChevronRight, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import { useModuleAccess } from '../../context/ModuleAccessContext'
import { canSee, PERSONAL } from '../../lib/sensitiveFields'
import { recipientName } from '../../lib/sessionBroadcast'
import { londonToday } from '../../lib/birthdayEmail'
import { broadcastWhen } from '../sessions/broadcast/BroadcastHistory'
import { retrySessionBroadcast } from '../sessions/broadcast/broadcastApi'
import Icon from '../../lib/icons'
import {
  PAGE_SIZE, toLogEntries, filterEntries, summariseEntries, countsEquation,
  entryChip, deliverySegments, recipientCounts, filterRecipients, resendTargets,
  recipientStatusLabel, recipientProblemReason, contactLine, buildRecipientsCsv,
  buildLogCsv, buildRecipientSearchIndex, buildRecipientFactsById, dominantFailure,
  isSkippedStatus,
} from './messagesLogShared'

// Messages log: every Broadcast and birthday message the organisation has
// sent, what it said, and proof of who received it. Redesigned 13 Dec 2026
// after Moe's phone screenshot showed stat cards and filter chips running
// off the right edge, titles truncating with the status chip off-screen,
// and "2 Problems" over two delivered emails (skipped counted as problems).
//
// The rules that make it provable:
//  - recipients = delivered + failed + skipped + shared + still to send,
//    everywhere, derived from the same buckets the rows show;
//  - green means everyone got it -- any failure turns the chip and the
//    banner amber/red with the count in it;
//  - skipped is explained with its reason, never counted as a problem;
//  - WhatsApp is only ever "shared", never delivered;
//  - resend touches failed recipients only, behind a confirm naming the
//    count, reusing the session broadcast retry the server already guards.

const AUDIENCE_LABEL = { everyone: 'Everyone involved', expected: 'Expected families', signed_in: 'Signed in only', staff: 'Staff & volunteers' }
const KIND_SEGMENTS = [
  { key: 'all', label: 'All' },
  { key: 'broadcast', label: 'Broadcasts' },
  { key: 'birthday', label: 'Birthdays' },
]
const STATUS_OPTIONS = [
  { key: 'all', label: 'All statuses' },
  { key: 'needs_action', label: 'Needs action' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'skipped', label: 'Skipped' },
  { key: 'shared', label: 'Shared' },
]
const CHANNEL_OPTIONS = [
  { key: 'all', label: 'All channels' },
  { key: 'email', label: 'Email' },
  { key: 'whatsapp', label: 'WhatsApp' },
]
const WHEN_OPTIONS = [
  { key: '7', label: '7 days' },
  { key: '30', label: '30 days' },
  { key: 'all', label: 'All time' },
]

const BROADCAST_COLUMNS = 'id, session_id, sender_id, audience, subject, body, channel, status, recipient_count, emailed_count, failed_count, skipped_count, created_at, sent_at, last_sent_at'
const RECIPIENT_COLUMNS = 'person_key, display_name, first_name, child_name, parent_name, parent_phone, source, email, status, error, sent_at'
// How much history one load carries. The summary and banner are computed
// from these rows, so if an organisation ever passes the cap the screen
// says so rather than quietly undercounting.
const LOAD_CAP = 300
// Payload guard for the recipient search/facts index over loaded broadcasts.
const RECIPIENT_INDEX_CAP = 10000

const TONES = {
  green: { bg: 'var(--ok-bg)', text: 'var(--ok-text)', border: 'var(--ok-border)', bar: '#22C55E' },
  red: { bg: 'var(--danger-bg)', text: 'var(--danger-text)', border: 'var(--danger-border)', bar: '#EF4444' },
  amber: { bg: 'var(--warn-bg)', text: 'var(--warn-text)', border: 'var(--warn-border)', bar: '#F59E0B' },
  blue: { bg: 'var(--info-bg)', text: 'var(--info-text)', border: 'var(--info-border)', bar: '#3B82F6' },
  grey: { bg: 'var(--surface2)', text: 'var(--text3)', border: 'var(--border)', bar: '#94A3B8' },
}

function Chip({ label, tone }) {
  const t = TONES[tone] || TONES.grey
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', flexShrink: 0, whiteSpace: 'nowrap',
      padding: '3px 9px', borderRadius: 99, fontSize: 11.5, fontWeight: 800,
      background: t.bg, color: t.text, border: `1px solid ${t.border}`,
    }}>{label}</span>
  )
}

function CountTile({ label, value, tone, on, onClick }) {
  const t = TONES[tone] || TONES.grey
  return (
    <button type="button" onClick={onClick} aria-pressed={on} style={{
      flex: '1 1 0', minWidth: 0, minHeight: 56, padding: '8px 6px', borderRadius: 12, cursor: 'pointer',
      background: t.bg, fontFamily: 'inherit', textAlign: 'center',
      border: on ? `2px solid ${t.text}` : `1px solid ${t.border}`,
    }}>
      <span style={{ display: 'block', fontSize: 19, fontWeight: 900, color: t.text, lineHeight: 1.1 }}>{value}</span>
      <span style={{ display: 'block', fontSize: 11, fontWeight: 800, color: t.text, marginTop: 2 }}>{label}</span>
    </button>
  )
}

function ProportionalBar({ counts }) {
  const total = counts.recipients || 0
  if (!total) return null
  const parts = [
    ['delivered', 'green'], ['failed', 'red'], ['shared', 'blue'], ['pending', 'amber'], ['skipped', 'grey'],
  ].filter(([k]) => counts[k] > 0)
  return (
    <div aria-hidden="true" style={{ display: 'flex', height: 10, borderRadius: 99, overflow: 'hidden', background: 'var(--surface3)' }}>
      {parts.map(([k, tone]) => (
        <span key={k} style={{ width: `${(counts[k] / total) * 100}%`, background: TONES[tone].bar, minWidth: counts[k] ? 3 : 0 }} />
      ))}
    </div>
  )
}

function channelIcon(entry) {
  if (entry.kind === 'birthday') return <Cake size={20} aria-hidden="true" />
  if (entry.channel === 'whatsapp') return <MessageCircle size={20} aria-hidden="true" />
  return <Mail size={20} aria-hidden="true" />
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function RecipientRow({ recipient, channel, canSeeContacts, name }) {
  const tone = recipient.status === 'failed' ? 'red'
    : recipient.status === 'sent' ? 'green'
      : recipient.status === 'shared' ? 'blue'
        : recipient.status === 'pending' ? 'amber' : 'grey'
  const reason = recipientProblemReason(recipient)
  const contact = contactLine(recipient, canSeeContacts)
  return (
    <div style={{
      display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, minWidth: 0,
      background: recipient.status === 'failed' ? 'var(--danger-bg)' : 'var(--surface2)',
      border: `1px solid ${recipient.status === 'failed' ? 'var(--danger-border)' : 'var(--border)'}`,
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{name}</div>
        {contact && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1, overflowWrap: 'anywhere' }}>{contact}</div>}
        {!contact && isSkippedStatus(recipient.status) && (
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>No email on file</div>
        )}
        {reason && (
          <div style={{
            fontSize: 12, marginTop: 2, lineHeight: 1.5,
            color: recipient.status === 'failed' ? 'var(--danger-text)' : 'var(--text3)',
            fontWeight: recipient.status === 'failed' ? 700 : 400,
          }}>{reason}</div>
        )}
        {recipient.status === 'shared' && channel !== 'copy' && (
          <div style={{ fontSize: 12, color: 'var(--info-text)', marginTop: 2, lineHeight: 1.5 }}>
            Opened in WhatsApp — delivery isn't confirmed back to LaunchSession.
          </div>
        )}
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0, display: 'grid', gap: 4, justifyItems: 'end' }}>
        <Chip label={recipientStatusLabel(recipient, channel)} tone={tone} />
        {recipient.sent_at && <div style={{ fontSize: 11.5, color: 'var(--text3)' }}>{broadcastWhen(recipient.sent_at)}</div>}
      </div>
    </div>
  )
}

function MessageDetailSheet({ entry, canSeeContacts, canResend, orgName, initialStatus, onClose, onResent }) {
  const isMobile = useIsMobile()
  const [recipients, setRecipients] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [statusFilter, setStatusFilter] = useState(initialStatus || 'all')
  const [query, setQuery] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [domainChecked, setDomainChecked] = useState(false)
  const [resending, setResending] = useState(false)
  const [resendNote, setResendNote] = useState('')
  const scrollRef = useRef(null)

  const loadRecipients = useCallback(async () => {
    if (entry.kind === 'broadcast') {
      const { data, error } = await supabase.from('session_broadcast_recipients')
        .select(RECIPIENT_COLUMNS).eq('broadcast_id', entry.broadcastId)
      if (error) { setLoadError('Could not load the delivery log for this message.'); setRecipients([]); return }
      setRecipients(data || [])
    } else {
      const child = entry.child || {}
      const direct = entry.recipientKind === 'young_person'
      setRecipients([{
        display_name: direct
          ? `${[child.first_name, child.last_name].filter(Boolean).join(' ') || 'Young person'} (direct)`
          : (child.parent_name || [child.first_name, child.last_name].filter(Boolean).join(' ') || 'Parent/carer'),
        email: direct ? (child.young_person_email || '') : (child.parent_email || ''),
        parent_phone: direct ? (child.young_person_phone || '') : (child.parent_phone || ''),
        status: entry.status,
        sent_at: entry.at,
        error: '',
      }])
    }
  }, [entry])

  useEffect(() => { loadRecipients() }, [loadRecipients])

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !resending) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, resending])

  const counts = useMemo(() => recipientCounts(recipients || []), [recipients])
  const shown = useMemo(
    () => filterRecipients(recipients || [], { status: statusFilter, search: query, canSeeContacts, nameOf: r => recipientName(r) }),
    [recipients, statusFilter, query, canSeeContacts],
  )
  const targets = useMemo(() => resendTargets(recipients || []), [recipients])
  const failure = useMemo(() => dominantFailure(recipients || []), [recipients])
  // Until the recipient rows land, the row's own counts stand in so the
  // chip never flashes a wrong state.
  const chip = recipients
    ? entryChip({ ...entry, deliveredCount: counts.delivered, failedCount: counts.failed, skippedCount: counts.skipped, sharedCount: counts.shared, pendingCount: counts.pending, recipientCount: counts.recipients })
    : entryChip(entry)
  const resendable = entry.kind === 'broadcast' && entry.channel === 'email' && targets.length > 0

  const copyContents = async () => {
    const text = [entry.subject, entry.body].filter(Boolean).join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
    } catch (e) {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  const exportProof = () => {
    downloadText(
      `messages-log-proof-${String(entry.at || '').slice(0, 10)}.csv`,
      buildRecipientsCsv(recipients || [], {
        channel: entry.channel, canSeeContacts, nameOf: r => recipientName(r),
        orgName, message: entry.subject, session: entry.context || '', sentAt: entry.at || '',
      }),
    )
  }

  const doResend = async () => {
    setResending(true)
    setResendNote('')
    try {
      const out = await retrySessionBroadcast(entry.broadcastId)
      await loadRecipients()
      setConfirming(false)
      setStatusFilter('all')
      const stillFailed = out?.failed || 0
      setResendNote(stillFailed > 0
        ? `Resent — ${stillFailed} still failed. The log below shows exactly who, and why.`
        : 'Resent to the people who missed it. Nobody who already received it was contacted again.')
      if (onResent) onResent()
    } catch (e) {
      setResendNote(e?.message || 'The resend could not be completed. Nothing extra was sent.')
    } finally {
      setResending(false)
    }
  }

  const pills = [
    { key: 'all', label: `All (${counts.recipients})` },
    ...(counts.failed ? [{ key: 'failed', label: `Failed (${counts.failed})` }] : []),
    ...(counts.skipped ? [{ key: 'skipped', label: `Skipped (${counts.skipped})` }] : []),
    ...(counts.shared ? [{ key: 'shared', label: `Shared (${counts.shared})` }] : []),
    ...(counts.pending ? [{ key: 'pending', label: `Still to send (${counts.pending})` }] : []),
    ...(counts.delivered ? [{ key: 'delivered', label: `Delivered (${counts.delivered})` }] : []),
  ]

  return (
    <div role="dialog" aria-modal="true" aria-label={`Message detail: ${entry.subject}`}
      onClick={() => { if (!resending) onClose() }}
      style={{
        // Above the mobile bottom bar (9999) and its Launch disc (10003):
        // the Branding publish sheet once hid its buttons under the bar.
        position: 'fixed', inset: 0, zIndex: 10800, background: 'rgba(15,23,42,0.5)',
        display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center',
        padding: isMobile ? 0 : 20,
      }}>
      <div onClick={e => e.stopPropagation()} style={{
        width: '100%', maxWidth: 640, maxHeight: isMobile ? '94dvh' : '90dvh',
        display: 'flex', flexDirection: 'column', background: 'var(--surface)',
        borderRadius: isMobile ? '20px 20px 0 0' : 20, overflow: 'hidden',
        boxShadow: '0 32px 80px rgba(0,0,0,0.4)',
      }}>
        <div style={{ padding: '14px 16px 10px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, flex: '1 1 200px', minWidth: 0, fontSize: 17, fontWeight: 900, color: 'var(--text)', overflowWrap: 'anywhere', lineHeight: 1.3 }}>{entry.subject}</h2>
              <Chip label={chip.label} tone={chip.tone} />
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 5, lineHeight: 1.55 }}>
              {entry.kind === 'broadcast'
                ? <>{AUDIENCE_LABEL[entry.audience] || entry.audience}{entry.sessionTitle ? ` · ${entry.sessionTitle}` : ''} · {broadcastWhen(entry.at)}{entry.senderName ? ` · sent by ${entry.senderName}` : ''}</>
                : <>{entry.recipientKind === 'young_person' ? 'Sent directly to the young person' : 'Sent to parent/carer'} · {broadcastWhen(entry.at)}{entry.senderName ? ` · sent by ${entry.senderName}` : ''}</>}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close message detail" style={{
            width: 44, height: 44, flexShrink: 0, borderRadius: 12, border: '1px solid var(--border)',
            background: 'var(--surface2)', color: 'var(--text)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}><X size={18} aria-hidden="true" /></button>
        </div>

        <div ref={scrollRef} style={{ overflowY: 'auto', padding: '14px 16px', display: 'grid', gap: 14, minWidth: 0 }}>
          {confirming && (
            <div role="alert" style={{ border: '1px solid var(--warn-border)', background: 'var(--warn-bg)', borderRadius: 14, padding: '13px 14px' }}>
              <div style={{ fontSize: 14.5, fontWeight: 900, color: 'var(--warn-text)' }}>
                Resend to the {targets.length} {targets.length === 1 ? 'person' : 'people'} who missed it?
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>
                Only the failed{counts.pending ? ' and still-to-send' : ''} recipients get it again.
                Delivered and skipped recipients are not contacted, so nobody gets a duplicate.
                {failure ? ` Commonest reason: ${failure.reason}` : ''}
              </p>
              {failure?.domain && (
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 10, fontSize: 13, color: 'var(--text2)', lineHeight: 1.5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={domainChecked} onChange={e => setDomainChecked(e.target.checked)}
                    style={{ width: 20, height: 20, flexShrink: 0, marginTop: 1 }} />
                  The sending domain has been verified — the provider rejection is fixed.
                </label>
              )}
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button type="button" disabled={resending || (failure?.domain && !domainChecked)} onClick={doResend} style={{
                  minHeight: 48, padding: '0 18px', borderRadius: 12, border: 'none', fontFamily: 'inherit',
                  background: 'var(--org-primary, #1B7FBD)', color: '#fff', fontSize: 14, fontWeight: 900,
                  cursor: resending ? 'default' : 'pointer', opacity: (resending || (failure?.domain && !domainChecked)) ? 0.55 : 1,
                }}>{resending ? 'Sending…' : `Resend to ${targets.length}`}</button>
                <button type="button" disabled={resending} onClick={() => setConfirming(false)} style={{
                  minHeight: 48, padding: '0 18px', borderRadius: 12, border: '1px solid var(--border)', fontFamily: 'inherit',
                  background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontWeight: 800, cursor: 'pointer',
                }}>Not yet</button>
              </div>
            </div>
          )}
          {resendNote && (
            <p role="status" style={{ margin: 0, fontSize: 13, color: 'var(--text2)', background: 'var(--info-bg)', border: '1px solid var(--info-border)', borderRadius: 12, padding: '11px 14px', lineHeight: 1.55 }}>{resendNote}</p>
          )}

          <div style={{ border: '1px solid var(--border)', borderRadius: 14, padding: '12px 14px', display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>
              {recipients ? countsEquation(counts) : 'Loading delivery log…'}
            </div>
            {recipients && <ProportionalBar counts={counts} />}
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: 0.6, textTransform: 'uppercase', color: 'var(--text3)', marginBottom: 7 }}>Exactly as sent</div>
            <div style={{ border: '1px solid var(--border)', borderRadius: 12, background: 'var(--surface2)', padding: '12px 14px' }}>
              <div style={{ fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.6, marginBottom: 8 }}>
                From {orgName} via LaunchSession · {broadcastWhen(entry.at)}
              </div>
              {(entry.kind === 'broadcast' || entry.channel === 'email') && entry.subject && (
                <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', marginBottom: 8, overflowWrap: 'anywhere' }}>{entry.subject}</div>
              )}
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.65, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{entry.body}</p>
              {entry.rebuilt && (
                <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text3)', lineHeight: 1.5 }}>
                  Wording rebuilt from the birthday template as sent. Any personal line added at send time is not stored, so it cannot be shown here.
                </p>
              )}
            </div>
            <button type="button" onClick={copyContents} style={{
              display: 'inline-flex', alignItems: 'center', gap: 7, minHeight: 44, marginTop: 8, padding: '0 16px', borderRadius: 12,
              border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)',
              fontSize: 13.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
            }}>
              <Copy size={15} aria-hidden="true" /> {copied ? 'Copied' : 'Copy message contents'}
            </button>
          </div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>
              Who got it{recipients ? ` — ${counts.recipients} ${counts.recipients === 1 ? 'person' : 'people'}` : ''}
            </div>
            {recipients && counts.recipients > 1 && (
              <>
                <div style={{ position: 'relative', marginBottom: 8 }}>
                  <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)', display: 'flex' }}><Icon name="search" size={16} /></span>
                  <input value={query} onChange={e => setQuery(e.target.value)}
                    placeholder={canSeeContacts ? 'Search recipient name or email…' : 'Search recipient name…'}
                    aria-label="Search recipients"
                    style={{ width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '0 12px 0 36px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', fontSize: 14, fontFamily: 'inherit', color: 'var(--text)', outline: 'none' }} />
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                  {pills.map(p => (
                    <button key={p.key} type="button" aria-pressed={statusFilter === p.key} onClick={() => setStatusFilter(p.key)} style={{
                      minHeight: 40, padding: '0 13px', borderRadius: 99, cursor: 'pointer', fontFamily: 'inherit',
                      border: statusFilter === p.key ? '1px solid transparent' : '1px solid var(--border)',
                      background: statusFilter === p.key ? 'var(--org-a10)' : 'transparent',
                      color: statusFilter === p.key ? 'var(--org-ink)' : 'var(--text2)',
                      fontSize: 12.5, fontWeight: statusFilter === p.key ? 900 : 700,
                    }}>{p.label}</button>
                  ))}
                </div>
              </>
            )}
            {loadError ? (
              <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--danger-text)' }}>{loadError}</p>
            ) : !recipients ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>Loading delivery log…</p>
            ) : shown.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>Nobody here matches that search or filter.</p>
            ) : (
              <div style={{ display: 'grid', gap: 6 }}>
                {shown.map((r, i) => (
                  <RecipientRow key={r.person_key || i} recipient={r} channel={entry.channel}
                    canSeeContacts={canSeeContacts} name={recipientName(r)} />
                ))}
              </div>
            )}
            {!canSeeContacts && recipients && recipients.length > 0 && (
              <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text3)', lineHeight: 1.5 }}>
                Contact details are hidden, and email search is off. An admin can open Personal details for you in Settings → Team access.
              </p>
            )}
            {resendable && !canResend && (
              <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.5 }}>
                Resending needs messaging edit access — ask a manager or admin to resend to the {targets.length} who missed it.
              </p>
            )}
          </div>
        </div>

        <div style={{
          padding: '12px 16px calc(12px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--border)',
          display: 'flex', gap: 8, flexWrap: 'wrap', background: 'var(--surface)',
        }}>
          {resendable && canResend ? (
            <button type="button" disabled={!recipients || resending} onClick={() => {
              setConfirming(true)
              if (scrollRef.current) scrollRef.current.scrollTop = 0
            }} style={{
              flex: '1 1 180px', minHeight: 52, padding: '0 18px', borderRadius: 14, border: 'none', fontFamily: 'inherit',
              background: 'var(--org-primary, #1B7FBD)', color: '#fff', fontSize: 15, fontWeight: 900, cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}>
              <RotateCcw size={17} aria-hidden="true" /> Resend to {targets.length} failed
            </button>
          ) : (
            <button type="button" onClick={onClose} style={{
              flex: '1 1 180px', minHeight: 52, padding: '0 18px', borderRadius: 14, border: 'none', fontFamily: 'inherit',
              background: 'var(--org-primary, #1B7FBD)', color: '#fff', fontSize: 15, fontWeight: 900, cursor: 'pointer',
            }}>Done</button>
          )}
          <button type="button" disabled={!recipients} onClick={exportProof} style={{
            flex: '1 1 150px', minHeight: 52, padding: '0 16px', borderRadius: 14, fontFamily: 'inherit',
            border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)',
            fontSize: 14, fontWeight: 900, cursor: recipients ? 'pointer' : 'default', opacity: recipients ? 1 : 0.6,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          }}>
            <Download size={16} aria-hidden="true" /> Export proof
          </button>
        </div>
      </div>
    </div>
  )
}

export default function MessagesLog({ org, userProfile }) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const { levels } = useModuleAccess()
  const canSeeContacts = canSee(levels, PERSONAL, userProfile?.role)
  const canResend = ['owner', 'admin', 'manager', 'staff'].includes(userProfile?.role)
    && (userProfile?.role === 'owner' || userProfile?.role === 'admin' || !levels || levels.messaging === 'edit')
  const [entries, setEntries] = useState(null)
  const [capped, setCapped] = useState(false)
  const [error, setError] = useState('')
  const [kind, setKind] = useState('all')
  const [status, setStatus] = useState('all')
  const [channel, setChannel] = useState('all')
  const [when, setWhen] = useState('30')
  const [search, setSearch] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [detail, setDetail] = useState(null) // { entry, initialStatus }

  const load = useCallback(async () => {
    setError('')
    const birthdayColumns = 'id, child_id, channel, recipient, status, sent_at, sent_by_name, birthday_date, created_at'
    const [broadcastsRes, birthdaysRes] = await Promise.all([
      supabase.from('session_broadcasts').select(BROADCAST_COLUMNS).eq('org_id', org.id).order('created_at', { ascending: false }).limit(LOAD_CAP),
      supabase.from('birthday_emails').select(birthdayColumns).eq('org_id', org.id).order('created_at', { ascending: false }).limit(LOAD_CAP),
    ])
    // Older databases may not carry birthday_emails.recipient yet; retry
    // without it rather than failing the whole screen.
    let birthdays = birthdaysRes.data
    if (birthdaysRes.error) {
      const retry = await supabase.from('birthday_emails')
        .select('id, child_id, channel, status, sent_at, sent_by_name, birthday_date, created_at')
        .eq('org_id', org.id).order('created_at', { ascending: false }).limit(LOAD_CAP)
      birthdays = retry.data
    }
    if (broadcastsRes.error) { setError('Could not load sent messages.'); setEntries([]); return }

    const broadcasts = broadcastsRes.data || []
    const birthdayRows = birthdays || []
    setCapped(broadcasts.length >= LOAD_CAP || birthdayRows.length >= LOAD_CAP)

    const sessionIds = [...new Set(broadcasts.map(b => b.session_id).filter(Boolean))]
    const senderIds = [...new Set(broadcasts.map(b => b.sender_id).filter(Boolean))]
    const childIds = [...new Set(birthdayRows.map(b => b.child_id).filter(Boolean))]
    const [sessionsRes, sendersRes, childrenRes] = await Promise.all([
      sessionIds.length ? supabase.from('sessions').select('id, title, session_date').in('id', sessionIds) : Promise.resolve({ data: [] }),
      senderIds.length ? supabase.from('user_profiles').select('id, full_name').in('id', senderIds) : Promise.resolve({ data: [] }),
      childIds.length
        ? supabase.from('children').select('id, first_name, last_name, parent_name, parent_email, parent_phone, date_of_birth, young_person_email, young_person_phone').in('id', childIds)
        : Promise.resolve({ data: [] }),
    ])
    let children = childrenRes.data
    if (childrenRes.error && childIds.length) {
      const retry = await supabase.from('children')
        .select('id, first_name, last_name, parent_name, parent_email, parent_phone, date_of_birth')
        .in('id', childIds)
      children = retry.data
    }

    // Recipient rows for the loaded broadcasts, fetched once: they power
    // recipient search and the exact per-row counts/reasons, so the list
    // reconciles without opening every detail. A failed load degrades to
    // the broadcast rows' own totals -- it must not take the log down.
    let recipientSearchById = null
    let recipientFactsById = null
    if (broadcasts.length) {
      const { data: indexRows } = await supabase.from('session_broadcast_recipients')
        .select('broadcast_id, display_name, parent_name, child_name, first_name, email, status, error')
        .in('broadcast_id', broadcasts.map(b => b.id))
        .order('sent_at', { ascending: false, nullsFirst: false })
        .limit(RECIPIENT_INDEX_CAP)
      recipientSearchById = buildRecipientSearchIndex(indexRows || [])
      recipientFactsById = buildRecipientFactsById(indexRows || [])
    }

    setEntries(toLogEntries({
      broadcasts, birthdays: birthdayRows, recipientSearchById, recipientFactsById,
      sessionsById: Object.fromEntries((sessionsRes.data || []).map(s => [s.id, s])),
      childrenById: Object.fromEntries((children || []).map(c => [c.id, c])),
      senderNames: Object.fromEntries((sendersRes.data || []).map(p => [p.id, p.full_name])),
      orgName: org.name,
      primaryColor: org.primary_color,
    }))
  }, [org.id, org.name, org.primary_color])

  useEffect(() => { load() }, [load])
  useEffect(() => { setVisibleCount(PAGE_SIZE) }, [kind, status, channel, when, search])

  const days = when === 'all' ? null : Number(when)
  const periodEntries = useMemo(
    () => filterEntries(entries || [], { days }),
    [entries, days],
  )
  const visible = useMemo(
    () => filterEntries(entries || [], { kind, status, channel, days, search, canSeeContacts }),
    [entries, kind, status, channel, days, search, canSeeContacts],
  )
  const filtersActive = kind !== 'all' || status !== 'all' || channel !== 'all' || search.trim() !== ''
  // The summary restates itself for a filtered view; the banner always
  // reflects the whole period, so a failure can never be filtered away.
  const summary = useMemo(
    () => summariseEntries(filtersActive ? visible : periodEntries),
    [filtersActive, visible, periodEntries],
  )
  const periodSummary = useMemo(() => summariseEntries(periodEntries), [periodEntries])
  const periodLabel = when === 'all' ? 'All time' : `Last ${when} days`

  const banner = useMemo(() => {
    if (!entries || periodEntries.length === 0) return null
    const firstFailed = periodEntries.find(e => e.failedCount > 0)
    if (firstFailed) {
      const n = periodSummary.failed
      const failure = firstFailed.failure
      const fix = failure?.domain
        ? 'Check the sending domain, then resend to just the people who missed it.'
        : failure?.mailbox
          ? 'Check the address with the family, then resend to just the people who missed it.'
          : 'Open the message to see who missed it and resend to just them.'
      return {
        tone: 'red',
        title: `${n} ${n === 1 ? 'person' : 'people'} didn't get their message${n === 1 ? '' : 's'}`,
        body: `${failure ? `${failure.reason} ` : ''}${fix}`,
        entry: firstFailed, initialStatus: 'failed',
      }
    }
    if (periodSummary.pending > 0) {
      return {
        tone: 'amber',
        title: `${periodSummary.pending} ${periodSummary.pending === 1 ? 'message is' : 'messages are'} still to send`,
        body: 'Open the message and resend to finish them — anyone already emailed is skipped.',
        entry: periodEntries.find(e => e.pendingCount > 0), initialStatus: 'pending',
      }
    }
    if (periodSummary.skipped > 0) {
      const n = periodSummary.skipped
      return {
        tone: 'blue',
        title: `Nothing failed. ${n} ${n === 1 ? 'recipient' : 'recipients'} skipped`,
        body: 'Skipped means we never sent it — usually no email on file. It is not counted as a problem.',
        entry: periodEntries.find(e => e.skippedCount > 0), initialStatus: 'skipped',
      }
    }
    if (periodSummary.shared > 0 && periodSummary.delivered === 0) {
      return {
        tone: 'blue',
        title: 'Shared on WhatsApp',
        body: 'WhatsApp shares are recorded as opened — delivery is never claimed, because WhatsApp does not confirm it back.',
        entry: periodEntries.find(e => e.sharedCount > 0), initialStatus: 'shared',
      }
    }
    return {
      tone: 'green',
      title: 'Everything delivered',
      body: `Every recipient in the ${when === 'all' ? 'log' : `last ${when} days`} got their message.`,
      entry: null, initialStatus: 'all',
    }
  }, [entries, periodEntries, periodSummary, when])

  const clearFilters = () => {
    setKind('all'); setStatus('all'); setChannel('all'); setSearch('')
  }

  const selectStyle = {
    width: '100%', minWidth: 0, minHeight: 48, padding: '0 8px', borderRadius: 12,
    border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)',
    fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
  }
  // From 1180 (a desktop with the side bar open) the summary and filters sit
  // in a column beside the list instead of above it, so the page uses the
  // width rather than a 920px strip down the middle.
  const twoPane = !useIsMobile(1180)
  const selectLabel = { display: 'block', fontSize: 11, fontWeight: 900, letterSpacing: 0.5, textTransform: 'uppercase', color: 'var(--text3)', marginBottom: 5 }

  return (
    <div style={{ maxWidth: twoPane ? 1320 : 920, width: '100%', margin: '0 auto', padding: isMobile ? '14px 12px 28px' : '20px 20px 36px', minWidth: 0, boxSizing: 'border-box' }}>
      <div style={{ marginBottom: 14 }}>
        <h1 style={{ margin: 0, fontSize: isMobile ? 20 : 23, fontWeight: 900, color: 'var(--text)', fontFamily: 'var(--font-display)', letterSpacing: -0.3 }}>Messages log</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text3)', lineHeight: 1.55, overflowWrap: 'anywhere' }}>
          Every Broadcast and birthday message {org.name} has sent — and who received it.
        </p>
      </div>

      {error && <p role="alert" style={{ fontSize: 13.5, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 12, padding: '11px 14px' }}>{error}</p>}

      {entries === null ? (
        <div style={{ display: 'grid', gap: 8 }}>
          {[0, 1, 2].map(i => <div key={i} style={{ height: 76, borderRadius: 14, background: 'var(--surface3)', opacity: 0.6 }} />)}
        </div>
      ) : entries.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '44px 20px', color: 'var(--text3)', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16 }}>
          <div style={{ display: 'inline-flex', width: 54, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', background: 'var(--org-a10)', color: 'var(--org-ink)', marginBottom: 12 }}>
            <Icon name="messaging" size={25} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>No messages sent yet</div>
          <p style={{ fontSize: 13.5, margin: '6px auto 0', lineHeight: 1.6, maxWidth: 380 }}>
            Broadcasts live on each {terms.session}'s card — open a {terms.session} and use Broadcast to message everyone involved. Birthday wishes are sent from the Birthdays card on Home. Everything sent will appear here, with proof of who got it.
          </p>
        </div>
      ) : (
        <div style={twoPane ? { display: 'grid', gridTemplateColumns: '380px minmax(0, 1fr)', gap: 22, alignItems: 'start' } : { display: 'contents' }}>
          <div style={twoPane ? { position: 'sticky', top: 16, minWidth: 0 } : { display: 'contents' }}>
          {periodEntries.length > 0 && (
            <section aria-label="Delivery summary" style={{ border: '1px solid var(--border)', borderRadius: 16, background: 'var(--surface)', padding: '14px 14px 12px', marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
                <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>
                  {summary.messages} {summary.messages === 1 ? 'message' : 'messages'} sent
                </div>
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text3)' }}>
                  {filtersActive ? 'Filtered view' : periodLabel}
                </div>
              </div>
              <div style={{ fontSize: 13, color: 'var(--text2)', margin: '5px 0 10px', lineHeight: 1.55 }}>{countsEquation(summary)}</div>
              <ProportionalBar counts={summary} />
              <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                <CountTile label="Delivered" value={summary.delivered} tone="green"
                  on={status === 'delivered'} onClick={() => setStatus(status === 'delivered' ? 'all' : 'delivered')} />
                <CountTile label="Failed" value={summary.failed} tone="red"
                  on={status === 'needs_action'} onClick={() => setStatus(status === 'needs_action' ? 'all' : 'needs_action')} />
                {summary.shared > 0 && (
                  <CountTile label="Shared" value={summary.shared} tone="blue"
                    on={status === 'shared'} onClick={() => setStatus(status === 'shared' ? 'all' : 'shared')} />
                )}
                <CountTile label="Skipped" value={summary.skipped} tone="grey"
                  on={status === 'skipped'} onClick={() => setStatus(status === 'skipped' ? 'all' : 'skipped')} />
              </div>
              {capped && (
                <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text3)', lineHeight: 1.5 }}>
                  Showing the most recent {LOAD_CAP} messages of each kind — older history is not included in these numbers.
                </p>
              )}
            </section>
          )}

          {banner && (
            <button type="button" disabled={!banner.entry}
              onClick={() => banner.entry && setDetail({ entry: banner.entry, initialStatus: banner.initialStatus })}
              style={{
                display: 'flex', gap: 10, alignItems: 'center', width: '100%', textAlign: 'left',
                border: `1px solid ${TONES[banner.tone].border}`, background: TONES[banner.tone].bg,
                borderRadius: 16, padding: '13px 14px', marginBottom: 14, fontFamily: 'inherit',
                cursor: banner.entry ? 'pointer' : 'default', boxSizing: 'border-box',
              }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14.5, fontWeight: 900, color: TONES[banner.tone].text, overflowWrap: 'anywhere' }}>{banner.title}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text2)', marginTop: 3, lineHeight: 1.55 }}>{banner.body}</span>
              </span>
              {banner.entry && <ChevronRight size={20} aria-hidden="true" style={{ color: TONES[banner.tone].text, flexShrink: 0 }} />}
            </button>
          )}

          <div style={{ position: 'relative', marginBottom: 10 }}>
            <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)', display: 'flex' }}><Icon name="search" size={16} /></span>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={`Search subject, ${terms.session}, recipient…`} aria-label="Search sent messages"
              style={{ width: '100%', boxSizing: 'border-box', minHeight: 48, padding: '0 12px 0 36px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', fontSize: 14, fontFamily: 'inherit', color: 'var(--text)', outline: 'none' }} />
          </div>

          <div role="group" aria-label="Message type" style={{
            display: 'flex', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden', marginBottom: 10,
          }}>
            {KIND_SEGMENTS.map((c, i) => (
              <button key={c.key} type="button" aria-pressed={kind === c.key} onClick={() => setKind(c.key)} style={{
                flex: '1 1 0', minWidth: 0, minHeight: 48, padding: '0 6px', border: 'none', fontFamily: 'inherit',
                borderLeft: i ? '1px solid var(--border)' : 'none',
                background: kind === c.key ? 'var(--org-a10)' : 'var(--surface)',
                color: kind === c.key ? 'var(--org-ink)' : 'var(--text2)',
                fontSize: 13.5, fontWeight: kind === c.key ? 900 : 700, cursor: 'pointer',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>{c.label}</button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 10 }}>
            <label style={{ minWidth: 0 }}>
              <span style={selectLabel}>Status</span>
              <select value={status} onChange={e => setStatus(e.target.value)} style={selectStyle} aria-label="Filter by status">
                {STATUS_OPTIONS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
            </label>
            <label style={{ minWidth: 0 }}>
              <span style={selectLabel}>Channel</span>
              <select value={channel} onChange={e => setChannel(e.target.value)} style={selectStyle} aria-label="Filter by channel">
                {CHANNEL_OPTIONS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
            </label>
            <label style={{ minWidth: 0 }}>
              <span style={selectLabel}>When</span>
              <select value={when} onChange={e => setWhen(e.target.value)} style={selectStyle} aria-label="Filter by date">
                {WHEN_OPTIONS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
            </label>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text3)', minWidth: 0 }}>
              <Lock size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>{canSeeContacts ? 'Contact details visible — email search is on.' : 'Contact details hidden — email search is off.'}</span>
            </div>
            <button type="button" disabled={visible.length === 0}
              onClick={() => downloadText(`messages-log-${londonToday()}.csv`, buildLogCsv(visible, { orgName: org.name }))}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 7, minHeight: 44, padding: '0 14px', borderRadius: 12,
                border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)',
                fontSize: 13, fontWeight: 800, cursor: visible.length ? 'pointer' : 'default',
                fontFamily: 'inherit', opacity: visible.length ? 1 : 0.55,
              }}>
              <Download size={15} aria-hidden="true" /> Export proof (CSV)
            </button>
          </div>

          </div>
          <div style={twoPane ? { minWidth: 0 } : { display: 'contents' }}>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 10 }}>
            Showing {Math.min(visibleCount, visible.length)} of {visible.length} {visible.length === 1 ? 'message' : 'messages'} · {periodLabel.toLowerCase()}
          </div>

          {periodEntries.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text3)', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>
                {when === '7' ? 'A quiet week' : 'A quiet month'}
              </div>
              <p style={{ fontSize: 13.5, margin: '6px auto 14px', lineHeight: 1.6, maxWidth: 380 }}>
                No Broadcasts or birthday wishes sent in the last {when} days. Nothing's wrong — there's just nothing to prove yet.
              </p>
              <button type="button" onClick={() => setWhen('all')} style={{
                minHeight: 48, padding: '0 18px', borderRadius: 12, border: 'none', fontFamily: 'inherit',
                background: 'var(--org-primary, #1B7FBD)', color: '#fff', fontSize: 14, fontWeight: 900, cursor: 'pointer',
              }}>View all time</button>
            </div>
          ) : visible.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px 20px', color: 'var(--text3)', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>No messages match</div>
              <p style={{ fontSize: 13.5, margin: '6px auto 14px', lineHeight: 1.6, maxWidth: 380 }}>
                {!canSeeContacts && search.includes('@')
                  ? 'Email search is off because contact details are hidden for your account. Try searching by name.'
                  : 'Try a different search, or clear the filters to see everything in this period.'}
              </p>
              <button type="button" onClick={clearFilters} style={{
                minHeight: 48, padding: '0 18px', borderRadius: 12, border: '1px solid var(--border)', fontFamily: 'inherit',
                background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontWeight: 900, cursor: 'pointer',
              }}>Clear search and filters</button>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {visible.slice(0, visibleCount).map(entry => {
                const chip = entryChip(entry)
                return (
                  <button key={entry.id} type="button" aria-label={`Open message: ${entry.subject}`}
                    onClick={() => setDetail({ entry, initialStatus: entry.failedCount > 0 ? 'failed' : 'all' })}
                    style={{
                      display: 'flex', gap: 12, alignItems: 'flex-start', width: '100%', minHeight: 44,
                      textAlign: 'left', padding: '12px 14px', border: '1px solid var(--border)', borderRadius: 14,
                      background: 'var(--surface)', cursor: 'pointer', fontFamily: 'inherit', boxSizing: 'border-box',
                    }}>
                    <span aria-hidden="true" style={{
                      width: 42, height: 42, borderRadius: 12, flexShrink: 0, display: 'flex',
                      alignItems: 'center', justifyContent: 'center',
                      background: entry.kind === 'birthday' ? 'var(--warn-bg)' : entry.channel === 'whatsapp' ? 'var(--ok-bg)' : 'var(--org-a10)',
                      color: entry.kind === 'birthday' ? 'var(--warn-text)' : entry.channel === 'whatsapp' ? 'var(--ok-text)' : 'var(--org-ink)',
                    }}>
                      {channelIcon(entry)}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <span style={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere', lineHeight: 1.35 }}>{entry.subject}</span>
                        <Chip label={chip.label} tone={chip.tone} />
                      </span>
                      <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', marginTop: 3, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                        {[entry.context, broadcastWhen(entry.at)].filter(Boolean).join(' · ')}
                      </span>
                      <span style={{ display: 'block', fontSize: 12.5, marginTop: 2, lineHeight: 1.5 }}>
                        {deliverySegments(entry).map((seg, i) => (
                          <React.Fragment key={i}>
                            {i > 0 && <span style={{ color: 'var(--text3)' }}> · </span>}
                            <span style={{ color: TONES[seg.tone].text, fontWeight: seg.tone === 'red' ? 900 : 700 }}>{seg.text}</span>
                          </React.Fragment>
                        ))}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {visible.length > visibleCount && (
            <button type="button" onClick={() => setVisibleCount(c => c + PAGE_SIZE)} style={{
              width: '100%', minHeight: 52, marginTop: 12, borderRadius: 14, border: '1px solid var(--border)',
              background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontWeight: 900, cursor: 'pointer', fontFamily: 'inherit',
            }}>Show more messages</button>
          )}
          </div>
        </div>
      )}

      {detail && (
        <MessageDetailSheet
          entry={detail.entry}
          initialStatus={detail.initialStatus}
          canSeeContacts={canSeeContacts}
          canResend={canResend}
          orgName={org.name}
          onClose={() => setDetail(null)}
          onResent={load}
        />
      )}
    </div>
  )
}

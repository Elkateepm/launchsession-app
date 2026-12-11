import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Download } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import { useModuleAccess } from '../../context/ModuleAccessContext'
import { canSee, PERSONAL } from '../../lib/sensitiveFields'
import { recipientName } from '../../lib/sessionBroadcast'
import { broadcastWhen } from '../sessions/broadcast/BroadcastHistory'
import Icon from '../../lib/icons'
import {
  PAGE_SIZE, toLogEntries, filterEntries, summariseEntries, deliverySummary,
  sortRecipientsProblemsFirst, recipientStatusLabel, recipientProblemReason,
  contactLine, buildRecipientsCsv, buildRecipientSearchIndex,
} from './messagesLogShared'

// Messages log: every Broadcast and birthday message the organisation has
// sent, what it said, and who received it. Read-only -- sending and retrying
// stay where they already live (session broadcasts, the Birthdays card), so
// this screen can be opened by anyone with messaging access without giving
// them a second way to send.

const AUDIENCE_LABEL = { everyone: 'Everyone involved', expected: 'Expected families', signed_in: 'Signed in only', staff: 'Staff & volunteers' }
const KIND_CHIPS = [
  { key: 'all', label: 'All' },
  { key: 'broadcast', label: 'Broadcasts' },
  { key: 'birthday', label: 'Birthdays' },
]
const STATUS_CHIPS = [
  { key: 'all', label: 'All statuses' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'problems', label: 'Problems' },
]

const BROADCAST_COLUMNS = 'id, session_id, sender_id, audience, subject, body, channel, status, recipient_count, emailed_count, failed_count, skipped_count, created_at, sent_at, last_sent_at'
const RECIPIENT_COLUMNS = 'person_key, display_name, first_name, child_name, parent_name, parent_phone, source, email, status, error, sent_at'
// Payload guard for the recipient search index. The index only covers the
// broadcasts currently loaded (25 at a time), and a broadcast rarely
// exceeds a few hundred recipients, so this cap is generous headroom; rows
// load newest-first so if it ever bites, the oldest broadcasts lose search
// coverage rather than the recent ones people actually search for.
const RECIPIENT_INDEX_CAP = 10000

function StatCard({ label, value, tone }) {
  return (
    <div style={{
      flex: '1 1 140px', minWidth: 130, padding: '12px 14px', borderRadius: 14,
      background: tone === 'warn' && value > 0 ? 'var(--warn-bg)' : 'var(--surface)',
      border: `1px solid ${tone === 'warn' && value > 0 ? 'var(--warn-border)' : 'var(--border)'}`,
    }}>
      <div style={{ fontSize: 22, fontWeight: 900, color: tone === 'warn' && value > 0 ? 'var(--warn-text)' : 'var(--text)', lineHeight: 1.1 }}>{value}</div>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', marginTop: 3, lineHeight: 1.35 }}>{label}</div>
    </div>
  )
}

function Chip({ label, on, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} style={{
      flexShrink: 0, minHeight: 40, padding: '0 14px', borderRadius: 99, cursor: 'pointer',
      border: on ? '1px solid transparent' : '1px solid var(--border)',
      background: on ? 'var(--org-a10)' : 'transparent',
      color: on ? 'var(--org-ink)' : 'var(--text2)', fontSize: 13, fontWeight: on ? 800 : 600, fontFamily: 'inherit',
    }}>{label}</button>
  )
}

function StatusPill({ entry }) {
  const problems = entry.problems > 0
  const label = entry.kind === 'birthday'
    ? (entry.channel === 'whatsapp' ? 'WhatsApp' : 'Email')
    : (entry.channel === 'whatsapp' ? 'WhatsApp' : entry.channel === 'copy' ? 'Copied' : 'Email')
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0,
      padding: '3px 9px', borderRadius: 99, fontSize: 11.5, fontWeight: 800,
      background: problems ? 'var(--warn-bg)' : 'var(--ok-bg)',
      color: problems ? 'var(--warn-text)' : 'var(--ok-text)',
      border: `1px solid ${problems ? 'var(--warn-border)' : 'var(--ok-border)'}`,
    }}>
      {label}{problems ? ` · ${entry.problems} problem${entry.problems === 1 ? '' : 's'}` : ''}
    </span>
  )
}

function RecipientRow({ recipient, channel, canSeeContacts, name }) {
  const problem = recipient.status === 'failed' || recipient.status === 'skipped_no_email'
  const reason = recipientProblemReason(recipient)
  const contact = contactLine(recipient, canSeeContacts)
  return (
    <div style={{
      display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 12px', borderRadius: 10, minWidth: 0,
      background: problem ? 'var(--warn-bg)' : 'var(--surface2)',
      border: `1px solid ${problem ? 'var(--warn-border)' : 'var(--border)'}`,
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{name}</div>
        {contact && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1, overflowWrap: 'anywhere' }}>{contact}</div>}
        {reason && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2, lineHeight: 1.5 }}>{reason}</div>}
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: problem ? 'var(--warn-text)' : 'var(--ok-text)' }}>{recipientStatusLabel(recipient, channel)}</div>
        {recipient.sent_at && <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}>{broadcastWhen(recipient.sent_at)}</div>}
      </div>
    </div>
  )
}

function MessageDetail({ entry, canSeeContacts, orgName }) {
  const [recipients, setRecipients] = useState(null)
  const [problemsOnly, setProblemsOnly] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    if (entry.kind === 'broadcast') {
      supabase.from('session_broadcast_recipients').select(RECIPIENT_COLUMNS)
        .eq('broadcast_id', entry.broadcastId)
        .then(({ data }) => { if (!cancelled) setRecipients(data || []) })
    } else {
      // A birthday wish has exactly one recipient: the parent/carer, or the
      // young person directly where the send was direct.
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
    return () => { cancelled = true }
  }, [entry])

  const sorted = useMemo(() => sortRecipientsProblemsFirst(recipients || []), [recipients])
  const shown = problemsOnly ? sorted.filter(r => r.status === 'failed' || r.status === 'skipped_no_email') : sorted
  const problemCount = sorted.filter(r => r.status === 'failed' || r.status === 'skipped_no_email').length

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

  const downloadCsv = () => {
    const csv = buildRecipientsCsv(recipients || [], {
      channel: entry.channel, canSeeContacts, nameOf: r => recipientName(r),
    })
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `messages-log-${entry.kind}-${String(entry.at || '').slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div style={{ padding: '0 14px 14px', display: 'grid', gap: 12 }}>
      <div style={{ fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.6 }}>
        {entry.kind === 'broadcast'
          ? <>{AUDIENCE_LABEL[entry.audience] || entry.audience}{entry.sessionTitle ? ` · ${entry.sessionTitle}` : ''} · {broadcastWhen(entry.at)}{entry.senderName ? ` · sent by ${entry.senderName}` : ''}</>
          : <>{entry.recipientKind === 'young_person' ? 'Sent directly to the young person' : 'Sent to parent/carer'} · {broadcastWhen(entry.at)}{entry.senderName ? ` · sent by ${entry.senderName}` : ''}</>}
      </div>

      <div style={{ border: '1px solid var(--border)', borderRadius: 12, background: 'var(--surface2)', padding: '12px 14px' }}>
        {entry.subject && entry.kind === 'broadcast' && (
          <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', marginBottom: 8, overflowWrap: 'anywhere' }}>{entry.subject}</div>
        )}
        {entry.kind === 'birthday' && entry.channel === 'email' && (
          <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', marginBottom: 8, overflowWrap: 'anywhere' }}>{entry.subject}</div>
        )}
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.65, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{entry.body}</p>
        {entry.rebuilt && (
          <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text3)', lineHeight: 1.5 }}>
            Wording rebuilt from the birthday template as sent. Any personal line added at send time is not stored, so it cannot be shown here.
          </p>
        )}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={copyContents} style={{
          display: 'inline-flex', alignItems: 'center', gap: 7, minHeight: 44, padding: '0 16px', borderRadius: 12,
          border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)',
          fontSize: 13.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
        }}>
          <Copy size={15} aria-hidden="true" /> {copied ? 'Copied' : 'Copy contents'}
        </button>
        <button type="button" onClick={downloadCsv} disabled={!recipients} style={{
          display: 'inline-flex', alignItems: 'center', gap: 7, minHeight: 44, padding: '0 16px', borderRadius: 12,
          border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)',
          fontSize: 13.5, fontWeight: 800, cursor: recipients ? 'pointer' : 'default', fontFamily: 'inherit', opacity: recipients ? 1 : 0.6,
        }}>
          <Download size={15} aria-hidden="true" /> Export recipients (CSV)
        </button>
      </div>

      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>
            Delivery log{recipients ? ` — ${sorted.length} ${sorted.length === 1 ? 'person' : 'people'}` : ''}
          </div>
          {problemCount > 0 && (
            <button type="button" onClick={() => setProblemsOnly(v => !v)} aria-pressed={problemsOnly} style={{
              minHeight: 40, padding: '0 13px', borderRadius: 99, cursor: 'pointer', fontFamily: 'inherit',
              border: problemsOnly ? '1px solid transparent' : '1px solid var(--warn-border)',
              background: problemsOnly ? 'var(--warn-bg)' : 'transparent',
              color: 'var(--warn-text)', fontSize: 12.5, fontWeight: 800,
            }}>{problemsOnly ? 'Show everyone' : `Problems only (${problemCount})`}</button>
          )}
        </div>
        {!recipients ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>Loading delivery log…</p>
        ) : shown.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>{problemsOnly ? 'No problems on this message.' : 'No recipients recorded.'}</p>
        ) : (
          <div style={{ display: 'grid', gap: 6 }}>
            {shown.map((r, i) => (
              <RecipientRow key={r.person_key || i} recipient={r} channel={entry.channel}
                canSeeContacts={canSeeContacts} name={recipientName(r)} />
            ))}
          </div>
        )}
        {entry.kind === 'broadcast' && entry.channel === 'email' && problemCount > 0 && (
          <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.5 }}>
            To re-send to the people who missed it, open this {entry.sessionTitle ? `${entry.sessionTitle} ` : ''}broadcast from its session and use Retry failed — nobody who already received it is emailed twice.
          </p>
        )}
        {!canSeeContacts && recipients && recipients.length > 0 && (
          <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text3)', lineHeight: 1.5 }}>
            Contact details are hidden. An admin can open Personal details for you in Settings → Team access.
          </p>
        )}
      </div>
    </div>
  )
}

export default function MessagesLog({ org, session: authSession, userProfile }) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const { levels } = useModuleAccess()
  const canSeeContacts = canSee(levels, PERSONAL, userProfile?.role)
  const [entries, setEntries] = useState(null)
  const [stats, setStats] = useState(null)
  const [error, setError] = useState('')
  const [kind, setKind] = useState('all')
  const [status, setStatus] = useState('all')
  const [search, setSearch] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [openId, setOpenId] = useState(null)
  const [hasMore, setHasMore] = useState(false)

  const load = useCallback(async (count) => {
    setError('')
    const since30 = new Date(Date.now() - 30 * 86400000).toISOString()
    const birthdayColumns = 'id, child_id, channel, recipient, status, sent_at, sent_by_name, birthday_date, created_at'
    const [broadcastsRes, birthdaysRes, broadcasts30Res, birthdays30Res] = await Promise.all([
      supabase.from('session_broadcasts').select(BROADCAST_COLUMNS).eq('org_id', org.id).order('created_at', { ascending: false }).limit(count),
      supabase.from('birthday_emails').select(birthdayColumns).eq('org_id', org.id).order('created_at', { ascending: false }).limit(count),
      supabase.from('session_broadcasts').select(BROADCAST_COLUMNS).eq('org_id', org.id).gte('created_at', since30).order('created_at', { ascending: false }).limit(300),
      supabase.from('birthday_emails').select(birthdayColumns).eq('org_id', org.id).gte('created_at', since30).order('created_at', { ascending: false }).limit(300),
    ])
    // Older databases may not carry birthday_emails.recipient yet; retry
    // without it rather than failing the whole screen.
    let birthdays = birthdaysRes.data
    let birthdays30 = birthdays30Res.data
    if (birthdaysRes.error) {
      const retry = await supabase.from('birthday_emails')
        .select('id, child_id, channel, status, sent_at, sent_by_name, birthday_date, created_at')
        .eq('org_id', org.id).order('created_at', { ascending: false }).limit(count)
      birthdays = retry.data
    }
    if (birthdays30Res.error) {
      const retry = await supabase.from('birthday_emails')
        .select('id, child_id, channel, status, sent_at, sent_by_name, birthday_date, created_at')
        .eq('org_id', org.id).gte('created_at', since30).order('created_at', { ascending: false }).limit(300)
      birthdays30 = retry.data
    }
    if (broadcastsRes.error) { setError('Could not load sent messages.'); setEntries([]); return }

    const broadcasts = broadcastsRes.data || []
    const birthdayRows = birthdays || []
    setHasMore(broadcasts.length >= count || birthdayRows.length >= count)

    const sessionIds = [...new Set([...broadcasts, ...(broadcasts30Res.data || [])].map(b => b.session_id).filter(Boolean))]
    const senderIds = [...new Set([...broadcasts, ...(broadcasts30Res.data || [])].map(b => b.sender_id).filter(Boolean))]
    const childIds = [...new Set([...birthdayRows, ...(birthdays30 || [])].map(b => b.child_id).filter(Boolean))]
    const [sessionsRes, sendersRes, childrenRes] = await Promise.all([
      sessionIds.length ? supabase.from('sessions').select('id, title, session_date').in('id', sessionIds) : Promise.resolve({ data: [] }),
      senderIds.length ? supabase.from('user_profiles').select('id, full_name').in('id', senderIds) : Promise.resolve({ data: [] }),
      childIds.length
        ? supabase.from('children').select('id, first_name, last_name, parent_name, parent_email, parent_phone, date_of_birth, young_person_email, young_person_phone').in('id', childIds)
        : Promise.resolve({ data: [] }),
    ])
    // young_person_* columns arrive with the direct-birthday feature; retry
    // without them where the database does not carry them yet.
    let children = childrenRes.data
    if (childrenRes.error && childIds.length) {
      const retry = await supabase.from('children')
        .select('id, first_name, last_name, parent_name, parent_email, parent_phone, date_of_birth')
        .in('id', childIds)
      children = retry.data
    }
    const shared = {
      sessionsById: Object.fromEntries((sessionsRes.data || []).map(s => [s.id, s])),
      childrenById: Object.fromEntries((children || []).map(c => [c.id, c])),
      senderNames: Object.fromEntries((sendersRes.data || []).map(p => [p.id, p.full_name])),
      orgName: org.name,
      primaryColor: org.primary_color,
    }

    // Recipient search index for the loaded broadcasts, fetched once with
    // the list so recipient name/email search is instant and local rather
    // than a debounced lookup per keystroke. The broadcast ids come from
    // the org-scoped query above (RLS on the recipients table is the
    // backstop), and "Load more" re-runs this load, extending coverage to
    // older broadcasts as they arrive. A failed index load degrades search
    // to subjects, sessions and senders -- it must not take the whole log
    // down with it.
    let recipientSearchById = null
    if (broadcasts.length) {
      const { data: indexRows } = await supabase.from('session_broadcast_recipients')
        .select('broadcast_id, display_name, parent_name, child_name, first_name, email')
        .in('broadcast_id', broadcasts.map(b => b.id))
        .order('sent_at', { ascending: false, nullsFirst: false })
        .limit(RECIPIENT_INDEX_CAP)
      recipientSearchById = buildRecipientSearchIndex(indexRows || [])
    }
    setEntries(toLogEntries({ broadcasts, birthdays: birthdayRows, recipientSearchById, ...shared }))

    // Header numbers come from a dedicated 30-day window, with the problems
    // count read from recipient rows so "no email on file" is exact rather
    // than folded into the broadcast row's skipped total.
    const entries30 = toLogEntries({ broadcasts: broadcasts30Res.data || [], birthdays: birthdays30 || [], ...shared })
    const summary = summariseEntries(entries30)
    const broadcast30Ids = (broadcasts30Res.data || []).map(b => b.id)
    if (broadcast30Ids.length) {
      const { data: problemRows } = await supabase.from('session_broadcast_recipients')
        .select('status').in('broadcast_id', broadcast30Ids).in('status', ['failed', 'skipped_no_email'])
      const birthdayProblems = entries30.filter(e => e.kind === 'birthday').reduce((sum, e) => sum + e.problems, 0)
      summary.problems = (problemRows || []).length + birthdayProblems
    }
    setStats(summary)
  }, [org.id, org.name, org.primary_color])

  useEffect(() => { load(visibleCount) }, [load, visibleCount])

  const visible = useMemo(
    () => filterEntries(entries || [], { kind, status, search, canSeeContacts }),
    [entries, kind, status, search, canSeeContacts],
  )

  return (
    <div style={{ maxWidth: 920, margin: '0 auto', padding: isMobile ? '14px 12px 28px' : '20px 20px 36px', minWidth: 0 }}>
      <div style={{ marginBottom: 14 }}>
        <h1 style={{ margin: 0, fontSize: isMobile ? 20 : 23, fontWeight: 900, color: 'var(--text)', fontFamily: 'var(--font-display)', letterSpacing: -0.3 }}>Messages log</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text3)', lineHeight: 1.55 }}>
          Every Broadcast and birthday message {org.name} has sent — what it said, and who received it.
        </p>
      </div>

      {stats && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <StatCard label="Messages sent (30 days)" value={stats.messages} />
          <StatCard label="Emails delivered" value={stats.emailsDelivered} />
          <StatCard label="WhatsApp shares" value={stats.whatsappShares} />
          <StatCard label="Problems needing attention" value={stats.problems} tone="warn" />
        </div>
      )}

      <div style={{ position: 'relative', marginBottom: 10 }}>
        <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)', display: 'flex' }}><Icon name="search" size={16} /></span>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder={`Search subject, ${terms.session}, recipient…`} aria-label="Search sent messages"
          style={{ width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '0 12px 0 36px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', fontSize: 14, fontFamily: 'inherit', color: 'var(--text)', outline: 'none' }} />
      </div>

      <div className="ls-hide-scrollbar" style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 14 }}>
        {KIND_CHIPS.map(c => <Chip key={c.key} label={c.label} on={kind === c.key} onClick={() => setKind(c.key)} />)}
        <span aria-hidden="true" style={{ width: 1, background: 'var(--border)', margin: '6px 2px', flexShrink: 0 }} />
        {STATUS_CHIPS.map(c => <Chip key={c.key} label={c.label} on={status === c.key} onClick={() => setStatus(c.key)} />)}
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
            Broadcasts live on each {terms.session}'s card — open a {terms.session} and use Broadcast to message everyone involved. Birthday wishes are sent from the Birthdays card on Home. Everything sent will appear here.
          </p>
        </div>
      ) : visible.length === 0 ? (
        <p style={{ fontSize: 13.5, color: 'var(--text3)', textAlign: 'center', padding: '28px 12px' }}>No messages match that search or filter.</p>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {visible.map(entry => {
            const open = openId === entry.id
            return (
              <div key={entry.id} style={{ border: '1px solid var(--border)', borderRadius: 14, background: 'var(--surface)', overflow: 'hidden' }}>
                <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : entry.id)}
                  style={{ display: 'flex', gap: 12, alignItems: 'center', width: '100%', minHeight: 44, textAlign: 'left', padding: '12px 14px', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }}>
                  <span aria-hidden="true" style={{
                    width: 42, height: 42, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'var(--org-a10)', color: 'var(--org-ink)',
                  }}>
                    <Icon name={entry.kind === 'birthday' ? '🎂' : 'messaging'} size={20} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.subject}</span>
                    <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', marginTop: 3, lineHeight: 1.5 }}>
                      {[entry.context, broadcastWhen(entry.at), deliverySummary(entry)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <StatusPill entry={entry} />
                </button>
                {open && <MessageDetail entry={entry} canSeeContacts={canSeeContacts} orgName={org.name} />}
              </div>
            )
          })}
        </div>
      )}

      {hasMore && entries && entries.length > 0 && (
        <button type="button" onClick={() => setVisibleCount(c => c + PAGE_SIZE)} style={{
          width: '100%', minHeight: 48, marginTop: 12, borderRadius: 14, border: '1px solid var(--border)',
          background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
        }}>Load more messages</button>
      )}
    </div>
  )
}

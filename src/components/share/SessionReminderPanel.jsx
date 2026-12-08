import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import NewsletterPreview from '../messaging/NewsletterPreview'
import { sendAll } from '../messaging/newsletterApi'
import { countBySource, formatWhen, isoToLondonLocal, londonLocalToIso } from '../messaging/newsletterShared'
import {
  REMINDER_TEMPLATE_KEY, reminderBlocks, reminderGroups, reminderPreheader, reminderProblem, reminderRow, reminderSubject, reminderTimes,
} from '../../lib/shareSession'

// ─── EMAIL REMINDERS FOR ONE SESSION ─────────────────────────────────────────
// A reminder is a newsletter whose audience is one session: the parents and
// carers of the young people booked on it, its staff, its volunteers. It is
// stored in `newsletters` (template_key 'session_reminder', audience
// { session_id }) and sent by /api/send-volunteer-broadcast, which resolves
// the people with resolve_session_reminder_audience. "Later" uses the same
// pg_cron scheduler as every newsletter, so a reminder set for the evening
// before goes out even with nobody signed in, and is skipped if the session
// is cancelled in the meantime.

const box = { background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 14, padding: 12 }
const label = { display: 'block', fontSize: 12.5, fontWeight: 800, color: 'var(--text2)', margin: '14px 0 6px' }
const input = { width: '100%', boxSizing: 'border-box', minHeight: 46, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, padding: '10px 12px', fontFamily: 'inherit' }
const chip = on => ({
  minHeight: 44, padding: '8px 14px', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 800,
  border: on ? '2px solid var(--org-primary)' : '1.5px solid var(--border)', background: on ? 'var(--org-a10)' : 'var(--surface)', color: on ? 'var(--org-ink)' : 'var(--text2)',
})
const STATUS_WORDS = { scheduled: 'Scheduled', sending: 'Sending', sent: 'Sent', draft: 'Not sent' }

export default function SessionReminderPanel({ org, terms, session, staffNames = [], userId }) {
  const groups = useMemo(() => reminderGroups(terms), [terms])
  const [picked, setPicked] = useState(['parent'])
  const [counts, setCounts] = useState(null)
  const [countError, setCountError] = useState('')
  const [subject, setSubject] = useState(() => reminderSubject(session, org))
  const [note, setNote] = useState('')
  const [showStaff, setShowStaff] = useState(true)
  const times = useMemo(() => reminderTimes(session), [session])
  const [when, setWhen] = useState('now')
  const [custom, setCustom] = useState(() => (times[0] ? isoToLondonLocal(times[0].iso) : ''))
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null) // { ok, text }
  const [existing, setExisting] = useState([])

  // One resolver call with every group on gives each group's count; each
  // person is counted once, under the first group they belong to.
  useEffect(() => {
    let off = false
    setCountError('')
    supabase.rpc('resolve_session_reminder_audience', { p_org_id: org.id, p_session_id: session.id, p_groups: ['parent', 'staff', 'volunteer'] })
      .then(({ data, error }) => {
        if (off) return
        if (error) { setCountError('Could not count who would get it.'); setCounts(null); return }
        setCounts({ all: countBySource(data), rows: data || [] })
      })
    return () => { off = true }
  }, [org.id, session.id])

  const loadExisting = useCallback(async () => {
    const { data } = await supabase.from('newsletters').select('id, subject, status, scheduled_at, sent_at, sent_count, recipient_count, last_error, created_at')
      .eq('org_id', org.id).eq('template_key', REMINDER_TEMPLATE_KEY).eq('audience->>session_id', session.id)
      .order('created_at', { ascending: false }).limit(10)
    setExisting(data || [])
  }, [org.id, session.id])
  useEffect(() => { loadExisting() }, [loadExisting])

  const reach = useMemo(() => {
    if (!counts) return null
    const rows = counts.rows.filter(r => picked.includes(r.source))
    return countBySource(rows)
  }, [counts, picked])

  const blocks = useMemo(() => reminderBlocks({ session, org, terms, note, staffNames, showStaff }), [session, org, terms, note, staffNames, showStaff])
  const scheduledIso = when === 'now' ? null : when === 'custom' ? londonLocalToIso(custom) : times.find(t => t.key === when)?.iso || null
  const problem = !picked.length ? 'Pick who it goes to.'
    : !subject.trim() ? 'Add a subject line.'
    : reach && reach.total === 0 ? 'Nobody in those groups has an email address on file.'
    : when !== 'now' ? reminderProblem(session, scheduledIso) : null

  const toggle = key => setPicked(p => (p.includes(key) ? p.filter(k => k !== key) : [...p, key]))

  const go = async () => {
    if (problem || busy) return
    const who = reach ? `${reach.total} ${reach.total === 1 ? 'person' : 'people'}` : 'everyone picked'
    if (when === 'now' && !window.confirm(`Email this reminder to ${who} now?`)) return
    setBusy(true); setResult(null)
    try {
      const row = reminderRow({ org, session, userId, groups: picked, subject: subject.trim(), blocks, scheduledIso })
      const { data, error } = await supabase.from('newsletters').insert([row]).select('id').single()
      if (error) throw new Error('Could not save the reminder.')
      if (scheduledIso) {
        setResult({ ok: true, text: `Scheduled for ${formatWhen(scheduledIso)}. It goes out by itself, and not at all if the ${terms?.session || 'session'} is cancelled.` })
      } else {
        const r = await sendAll(data.id)
        setResult({ ok: r.failed === 0, text: r.failed ? `Sent to ${r.sent}. ${r.failed} could not be delivered.` : `Sent to ${r.sent} ${r.sent === 1 ? 'person' : 'people'} ✓` })
      }
      loadExisting()
    } catch (e) {
      setResult({ ok: false, text: e.message || 'Something went wrong. Nothing was sent.' })
    } finally { setBusy(false) }
  }

  const cancel = async (n) => {
    if (!window.confirm('Cancel this scheduled reminder? It will not be sent.')) return
    await supabase.from('newsletters').delete().eq('id', n.id).eq('status', 'scheduled')
    loadExisting()
  }

  return (
    <div>
      <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--text3)', lineHeight: 1.55 }}>
        An email in your colours with the date, time and place, sent the same way as your newsletters. Anyone who has unsubscribed from your emails is left out.
      </p>

      <span style={label}>Who gets it</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 }}>
        {groups.map(g => {
          const on = picked.includes(g.key)
          const n = counts ? counts.all[g.key] : null
          return (
            <button key={g.key} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(g.key)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '10px 12px', borderRadius: 14, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', border: on ? '2px solid var(--org-primary)' : '1.5px solid var(--border)', background: on ? 'var(--org-a10)' : 'var(--surface)' }}>
              <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 900, background: on ? 'var(--org-solid, var(--org-primary))' : 'var(--surface2)', color: on ? 'var(--org-on-solid, #fff)' : 'transparent', border: on ? 'none' : '1.5px solid var(--border)' }}>✓</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 850, color: 'var(--text)' }}>{g.label}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)' }}>{g.hint}</span>
              </span>
              <span style={{ fontSize: 13, fontWeight: 850, color: 'var(--text2)', whiteSpace: 'nowrap' }}>{n === null ? '…' : `${n} ${n === 1 ? 'email' : 'emails'}`}</span>
            </button>
          )
        })}
      </div>
      {countError && <div role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', marginTop: 6 }}>{countError}</div>}
      {reach && reach.unsubscribed > 0 && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 6 }}>{reach.unsubscribed} {reach.unsubscribed === 1 ? 'person has' : 'people have'} unsubscribed and won't get it.</div>}

      <label style={label} htmlFor="reminder-subject">Subject</label>
      <input id="reminder-subject" value={subject} maxLength={140} onChange={e => setSubject(e.target.value)} style={input} />

      <label style={label} htmlFor="reminder-note">A note from you <span style={{ fontWeight: 600, color: 'var(--text3)' }}>(optional)</span></label>
      <textarea id="reminder-note" value={note} maxLength={600} rows={3} onChange={e => setNote(e.target.value)} placeholder="e.g. Wear trainers — we're outside if it's dry."
        style={{ ...input, minHeight: 84, resize: 'vertical', lineHeight: 1.5 }} />
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 13.5, fontWeight: 700, color: 'var(--text2)', cursor: 'pointer' }}>
        <input type="checkbox" checked={showStaff} onChange={e => setShowStaff(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--org-primary)' }} /> Say who's leading
      </label>

      <span style={label}>When</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="radiogroup" aria-label="When to send">
        {[{ key: 'now', label: 'Send now' }, ...times, { key: 'custom', label: 'Pick a time' }].map(t => (
          <button key={t.key} type="button" role="radio" aria-checked={when === t.key} onClick={() => setWhen(t.key)} style={chip(when === t.key)}>
            {t.label}{t.iso && <span style={{ display: 'block', fontSize: 11, fontWeight: 650, opacity: 0.8 }}>{formatWhen(t.iso)}</span>}
          </button>
        ))}
      </div>
      {when === 'custom' && (
        <input type="datetime-local" aria-label="Send at (UK time)" value={custom} onChange={e => setCustom(e.target.value)} style={{ ...input, marginTop: 8 }} />
      )}

      <button type="button" onClick={() => setPreview(v => !v)} aria-expanded={preview}
        style={{ width: '100%', minHeight: 44, border: '1.5px solid var(--border)', borderRadius: 12, background: 'var(--surface)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 800, color: 'var(--org-ink)', marginTop: 16 }}>
        {preview ? 'Hide the email' : 'Preview the email'}
      </button>
      {preview && <div style={{ ...box, marginTop: 10, padding: 6 }}><NewsletterPreview subject={subject} preheader={reminderPreheader(session)} blocks={blocks} org={org} device="phone" compact /></div>}

      {problem && <div style={{ fontSize: 12.5, color: 'var(--warn-text)', background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', borderRadius: 10, padding: '8px 11px', marginTop: 12 }}>{problem}</div>}
      <button type="button" onClick={go} disabled={!!problem || busy}
        style={{ width: '100%', minHeight: 50, marginTop: 12, borderRadius: 12, border: 'none', cursor: problem || busy ? 'not-allowed' : 'pointer', fontFamily: 'inherit', fontSize: 15, fontWeight: 850, background: problem ? 'var(--surface2)' : 'var(--org-solid, var(--org-primary))', color: problem ? 'var(--text3)' : 'var(--org-on-solid, #fff)' }}>
        {busy ? 'Working…' : when === 'now' ? `Send reminder${reach ? ` to ${reach.total}` : ''}` : 'Schedule reminder'}
      </button>
      {result && <div role="status" style={{ fontSize: 13, fontWeight: 700, marginTop: 10, padding: '9px 12px', borderRadius: 10, color: result.ok ? 'var(--ok-text)' : 'var(--danger-text)', background: result.ok ? 'var(--ok-bg)' : 'var(--danger-bg)', border: `1px solid ${result.ok ? 'var(--ok-border)' : 'var(--danger-border)'}` }}>{result.text}</div>}

      {existing.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 850, letterSpacing: 1.1, textTransform: 'uppercase', color: 'var(--text3)', marginBottom: 8 }}>Reminders for this {terms?.session || 'session'}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 }}>
            {existing.map(n => (
              <div key={n.id} style={{ ...box, display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.subject}</div>
                  <div style={{ fontSize: 12, color: 'var(--text3)' }}>
                    {STATUS_WORDS[n.status] || n.status}
                    {n.status === 'scheduled' && n.scheduled_at ? ` · ${formatWhen(n.scheduled_at)}` : ''}
                    {n.status === 'sent' ? ` · ${n.sent_count || 0} sent${n.sent_at ? ` · ${formatWhen(n.sent_at)}` : ''}` : ''}
                    {n.status === 'draft' && n.last_error ? ` · ${n.last_error}` : ''}
                  </div>
                </div>
                {n.status === 'scheduled' && <button type="button" onClick={() => cancel(n)} style={{ minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--danger-text)', fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer' }}>Cancel</button>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

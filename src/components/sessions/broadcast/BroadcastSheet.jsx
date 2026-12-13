import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, History, Megaphone, Radio, Search, Send, Users, X } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useTerms } from '../../../context/OrgContext'
import { useIsMobile } from '../../../hooks/useIsMobile'
import { getAuthBranding } from '../../auth/authBranding'
import { orgBrand } from '../../shared/OrgPageHero'
import SessionChats, { useSessionChats } from './SessionChats'
import { availableRoutes, phoneContacts, RouteSelector, ShareActions } from './BroadcastRoutes'
import SessionSheet, { flowButton, flowInput } from '../SessionSheet'
import BroadcastHistory, { BroadcastLog } from './BroadcastHistory'
import { retrySessionBroadcast, sendSessionBroadcast } from './broadcastApi'
import {
  AUDIENCES, REGISTER_STATUS_LABEL, TEMPLATES,
  audienceCounts, broadcastLastActivity, broadcastPreviewHtml, broadcastTimeLabel, buildShareMessage,
  findDuplicateBroadcast, isIncluded, pickerRows,
  recipientLine, sessionFacts, templatePrefill, validateBroadcast,
} from '../../../lib/sessionBroadcast'

const inline = { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }
const primary = { ...flowButton, ...inline, justifyContent: 'center', fontFamily: 'inherit', background: 'var(--org-solid)', color: 'var(--org-on-solid)', borderColor: 'transparent', fontWeight: 800 }
const panel = { minWidth: 0, alignContent: 'start', display: 'grid', gap: 14 }
const note = { fontSize: 13, margin: 0, color: 'var(--text3)', lineHeight: 1.5 }
const chip = {
  display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44,
  padding: '6px 10px', borderRadius: 10, border: '1px solid var(--border2)',
  background: 'var(--surface)', color: 'var(--text2)', fontSize: 13, fontWeight: 750,
  cursor: 'pointer', fontFamily: 'inherit',
}
const chipOn = { background: 'var(--org-a10)', color: 'var(--org-ink)', border: '1px solid var(--org-ink)' }
const sectionLabel = { fontSize: 11, fontWeight: 800, color: 'var(--org-ink)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }
const statusTone = {
  signed_in: { color: 'var(--ok-text)', bg: 'var(--ok-bg)' },
  expected: { color: 'var(--org-ink)', bg: 'var(--org-a10)' },
  absent: { color: 'var(--danger-text)', bg: 'var(--danger-bg)' },
  team: { color: 'var(--text2)', bg: 'var(--surface2)' },
}

function StatusChip({ status }) {
  const tone = statusTone[status] || statusTone.team
  return (
    <span style={{ fontSize: 11, fontWeight: 800, color: tone.color, background: tone.bg, borderRadius: 6, padding: '3px 7px', whiteSpace: 'nowrap' }}>
      {REGISTER_STATUS_LABEL[status] || status}
    </span>
  )
}

export default function BroadcastSheet({
  org, session, onClose, onRecorded, initialTab = 'compose', initialAudience = 'everyone',
  initialTemplate = 'reminder', initialBody,
}) {
  const narrow = useIsMobile(900)
  const brand = getAuthBranding(org)
  const colours = orgBrand({ primary_color: brand.primary })
  const grid = { display: 'grid', gap: narrow ? 18 : 24, gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1.42fr)' }
  const terms = useTerms()
  const facts = useMemo(() => sessionFacts(session), [session])
  const [tab, setTab] = useState(initialTab)
  const [view, setView] = useState('compose') // compose | picker | confirm | sending | done
  const [people, setPeople] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [senderName, setSenderName] = useState('')
  const [audience, setAudience] = useState(initialAudience)
  const [addedKeys, setAddedKeys] = useState([])
  const [templateKey, setTemplateKey] = useState(initialTemplate)
  const [subject, setSubject] = useState(() => templatePrefill(initialTemplate, session).subject)
  const [body, setBody] = useState(() => initialBody ?? templatePrefill(initialTemplate, session).body)
  const [chosen, setChosen] = useState(['email'])
  const [completed, setCompleted] = useState([])
  const [posted, setPosted] = useState({})
  const [recording, setRecording] = useState(false)
  const [shareError, setShareError] = useState('')
  const top = useRef(null)
  const [showPreview, setShowPreview] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const [sendError, setSendError] = useState('')
  const [result, setResult] = useState(null)
  const [recentBroadcasts, setRecentBroadcasts] = useState([])
  const previewFrame = useRef(null)
  const [previewHeight, setPreviewHeight] = useState(520)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setLoadError('')
    setPeople(null)
    async function load() {
      try {
        const { data, error } = await supabase.rpc('resolve_session_broadcast_audience', {
          p_session_id: session.id, p_audience: 'everyone', p_added_keys: [],
        })
        if (error) throw error
        if (active) setPeople(data || [])
      } catch {
        if (active) setLoadError('Couldn’t load the register.')
      }
    }
    load()
    return () => { active = false }
  }, [session.id, attempt])

  useEffect(() => {
    if (!top.current) return
    top.current.parentElement.scrollTop = 0
    if (view === 'confirm' || view === 'done' || view === 'picker') top.current.focus({ preventScroll: true })
  }, [view, tab])

  useEffect(() => {
    let active = true
    async function loadSender() {
      const { data } = await supabase.auth.getUser()
      if (!data?.user) return
      const { data: profile } = await supabase.from('user_profiles').select('full_name')
        .eq('org_id', org.id).eq('id', data.user.id).maybeSingle()
      if (active && profile?.full_name) setSenderName(profile.full_name)
    }
    loadSender().catch(() => {})
    return () => { active = false }
  }, [org.id])

  const counts = useMemo(() => audienceCounts(people || [], audience, addedKeys), [people, audience, addedKeys])
  const contacts = useMemo(() => phoneContacts(counts.included), [counts])
  const chats = useSessionChats(org.id, session.id, audience === 'staff' || audience === 'everyone')
  const routes = availableRoutes(counts, contacts, chats.threads, !!people)
  const selected = routes.filter(r => chosen.includes(r.key) && !r.disabled).map(r => r.key)
  const email = selected.includes('email')
  const manual = selected.some(k => k !== 'email' && k !== 'chat')
  const chat = selected.includes('chat')
  const shareText = useMemo(() => buildShareMessage({ subject, body }), [subject, body])
  const validation = !selected.length ? (people && !counts.willReceive ? 'No eligible email addresses. Select another route or change the audience.' : 'Select at least one route.')
    : subject.length > 200 || body.length > 5000 ? 'Use up to 200 characters for the subject and 5,000 for the message.'
    : validateBroadcast({ channel: email ? 'email' : 'copy', subject, body, counts })
  const busy = view === 'sending' || recording
  const audienceLabel = AUDIENCES.find(a => a.key === audience)?.label
  const emailCount = counts.willReceive + (counts.willReceive === 1 ? ' email' : ' emails')
  const previewHtml = useMemo(
    () => broadcastPreviewHtml({ org, senderName, subject, body }),
    [org, senderName, subject, body],
  )

  useEffect(() => {
    if (!showPreview) return undefined
    const el = previewFrame.current
    if (!el) return undefined
    const measure = () => {
      try {
        const h = el.contentDocument?.documentElement?.scrollHeight
        if (h) setPreviewHeight(Math.min(h + 4, 900))
      } catch { /* srcdoc is same-origin; stay quiet if measuring fails */ }
    }
    el.addEventListener('load', measure)
    const t = setTimeout(measure, 300)
    return () => { el.removeEventListener('load', measure); clearTimeout(t) }
  }, [showPreview, previewHtml, email, view, tab])

  const pickTemplate = (key) => {
    setTemplateKey(key)
    const prefill = templatePrefill(key, session)
    if (key === initialTemplate && initialBody != null) prefill.body = initialBody
    setSubject(prefill.subject)
    setBody(prefill.body)
  }

  const toggleAdded = (key) => setAddedKeys(keys => (keys.includes(key) ? keys.filter(k => k !== key) : [...keys, key]))
  const addedPeople = (people || []).filter(p => addedKeys.includes(p.person_key))

  const extraCount = addedPeople.filter(p => !isIncluded(p, audience)).length

  const record = channel => sendSessionBroadcast({
    sessionId: session.id, audience, addedKeys, templateKey, subject, body, channel,
  })

  const recordShare = async channel => {
    setRecording(true)
    setShareError('')
    try {
      await record(channel)
    } catch {
      setShareError('The share could not be saved to history. Check the app before sharing again.')
    } finally {
      setRecording(false)
    }
  }

  const sendEmail = async () => {
    if (busy || validation || !email || view !== 'confirm') return
    setView('sending')
    setSendError('')
    try {
      const out = await record('email')
      setResult({ ...out, channel: 'email' })
      setView('done')
      onRecorded?.()
    } catch (e) {
      setSendError(e.message || 'Couldn’t confirm the send. Check the history before trying again.')
      setView('confirm')
    }
  }

  // The confirm sheet warns when this exact message already went out
  // minutes ago: "Send another" pre-fills it, and one tired tap at the
  // end of a session should not mail every family twice. The server
  // separately refuses an identical send inside 2 minutes. The window
  // runs from the last send activity, so a Retry failed counts as
  // sending: the fetch therefore matches on any of the activity stamps,
  // not just when the broadcast was created.
  useEffect(() => {
    if (view !== 'confirm' || !email || tab !== 'compose') return undefined
    let cancelled = false
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    supabase.from('session_broadcasts')
      .select('audience, channel, subject, body, created_at, sent_at, last_sent_at')
      .eq('org_id', org.id).eq('session_id', session.id)
      .or(`last_sent_at.gte.${since},sent_at.gte.${since},created_at.gte.${since}`)
      .order('created_at', { ascending: false })
      .limit(10)
      .then(({ data }) => { if (!cancelled) setRecentBroadcasts(data || []) })
      .catch(() => { if (!cancelled) setRecentBroadcasts([]) })
    return () => { cancelled = true }
  }, [view, session.id, org.id, email, tab])

  const duplicate = view === 'confirm' && email
    ? findDuplicateBroadcast(recentBroadcasts, { audience, channel: 'email', subject, body })
    : null

  const retryFailed = async () => {
    if (busy) return
    setRecording(true)
    try {
      const out = await retrySessionBroadcast(result.broadcastId)
      setResult({ ...out, channel: 'email' })
      onRecorded?.()
    } finally {
      setRecording(false)
    }
  }

  const summaryLine = people && (
    `Parents/carers of ${counts.familyCount} · ${counts.staffCount} staff · ${counts.volunteerCount} volunteers · ${counts.willReceive} ${email ? 'will receive email' : 'available by email'}`
  )

  const picker = (
    <div style={{ display: 'grid', gap: 12 }}>
      <div>
        <div style={sectionLabel}>Add from register</div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)', lineHeight: 1.5 }}>
          Pick anyone on this {terms.session}'s register to add them to the audience. People the audience already covers are marked and never counted twice.
        </p>
      </div>
      <div style={{ position: 'relative' }}>
        <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)', pointerEvents: 'none' }}><Search size={16} aria-hidden="true" /></span>
        <input aria-label="Search the register" placeholder="Search the register…" value={pickerQuery}
          onChange={e => setPickerQuery(e.target.value)}
          style={{ ...flowInput, paddingLeft: 38 }} />
      </div>
      {(() => {
        const q = pickerQuery.trim().toLowerCase()
        const rows = pickerRows(people || [], audience, addedKeys)
          .filter(p => !q || `${p.display_name} ${p.parent_name || ''}`.toLowerCase().includes(q))
        const families = rows.filter(p => p.source === 'parent')
        const team = rows.filter(p => p.source !== 'parent')
        const renderRow = (p) => (
          <div key={p.person_key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 12, background: 'var(--surface)', minWidth: 0 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{p.display_name}</div>
              <div style={{ fontSize: 12, color: p.has_email ? 'var(--text3)' : 'var(--warn-text)', marginTop: 2 }}>{recipientLine(p)}</div>
              <div style={{ marginTop: 5 }}><StatusChip status={p.register_status} /></div>
            </div>
            {p.alreadyIncluded ? (
              <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-faint)', flexShrink: 0 }}>Already included</span>
            ) : (
              <button type="button" aria-pressed={p.added} onClick={() => toggleAdded(p.person_key)}
                style={{ ...chip, ...(p.added ? chipOn : {}), flexShrink: 0 }}>
                {p.added ? <><Check size={15} aria-hidden="true" /> Added</> : 'Add'}
              </button>
            )}
          </div>
        )
        return (
          <div style={{ display: 'grid', gap: 14 }}>
            {families.length > 0 && (
              <div>
                <div style={sectionLabel}>Families</div>
                <div style={{ display: 'grid', gap: 6 }}>{families.map(renderRow)}</div>
              </div>
            )}
            {team.length > 0 && (
              <div>
                <div style={sectionLabel}>Team</div>
                <div style={{ display: 'grid', gap: 6 }}>{team.map(renderRow)}</div>
              </div>
            )}
            {!rows.length && <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>Nobody on the register matches “{pickerQuery}”.</p>}
          </div>
        )
      })()}
    </div>
  )

  const compose = (
    <div style={{ ...panel, gap: 20 }}>
      <RouteSelector routes={routes} selected={selected} onChange={setChosen} compact={narrow} />
      {chats.unavailable && <p role="status" style={note}>Linked chats couldn’t be checked. Other routes are still available.</p>}
      <div style={grid}>
        <div style={panel}>
          <div>
            <div style={sectionLabel}>Audience</div>
            {loadError ? (
              <p role="alert" style={{ ...note, color: 'var(--danger-text)' }}>{loadError} <button type="button" onClick={() => setAttempt(n => n + 1)} style={flowButton}>Retry</button></p>
            ) : !people ? <p role="status" style={note}>Checking the register…</p> : <>
              <div style={{ display: 'grid', gap: 7 }} role="radiogroup" aria-label="Audience">
                {AUDIENCES.map(a => {
                  const c = audienceCounts(people, a.key, addedKeys)
                  const on = audience === a.key
                  return (
                    <button key={a.key} type="button" role="radio" aria-checked={on} onClick={() => {
                      setAudience(a.key)
                      if (a.key !== audience) setChosen(old => old.filter(k => k !== 'chat' && (k !== 'sms' || phoneContacts(c.included).length)))
                    }}
                      style={{ ...inline, textAlign: 'left', padding: '10px 12px', minHeight: 52, borderRadius: 12, border: '1px solid ' + (on ? 'var(--org-ink)' : 'var(--border)'), background: on ? 'var(--org-a10)' : 'var(--surface)', cursor: 'pointer', fontFamily: 'inherit' }}>
                      <span aria-hidden="true" style={{ width: 16, height: 16, flexShrink: 0, borderRadius: '50%', boxSizing: 'border-box', border: on ? '5px solid var(--org-ink)' : '1px solid var(--border2)', background: 'var(--surface)' }} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{a.label}</span>
                        <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{a.hint}</span>
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 800, color: on ? 'var(--org-ink)' : 'var(--text2)', flexShrink: 0 }}>{c.included.length}</span>
                    </button>
                  )
                })}
              </div>
              <button type="button" onClick={() => setView('picker')} style={{ ...flowButton, width: '100%', marginTop: 10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Users size={16} aria-hidden="true" /> Add from register
              </button>
              {addedPeople.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                  {addedPeople.map(p => (
                    <span key={p.person_key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 6px 6px 12px', borderRadius: 99, background: 'var(--org-a10)', border: '1px solid var(--org-a20)', fontSize: 12.5, fontWeight: 750, color: 'var(--org-ink)', maxWidth: '100%' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.display_name}</span>
                      <button type="button" aria-label={`Remove ${p.display_name}`} onClick={() => toggleAdded(p.person_key)}
                        style={{ width: 44, height: 44, borderRadius: 99, border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <X size={15} aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </>}
          </div>
          {people && <div aria-live="polite" style={{ display: 'grid', gap: 5, borderRadius: 12, padding: '12px 14px', background: 'var(--surface2)' }}>
            <div style={{ ...note, fontWeight: 700, color: 'var(--text)' }}>{summaryLine}</div>
            {!!counts.noEmailCount && <div style={{ ...note, color: 'var(--warn-text)' }}>{counts.noEmailCount} with no email on file</div>}
            {!!counts.optedOutCount && <div style={note}>{counts.optedOutCount} unsubscribed from email and will be skipped.</div>}
            {session.allow_walk_ins && !counts.familyCount && <div style={note}>Walk-in families appear when they sign in.</div>}
          </div>}
        </div>

        <div style={panel}>
          <div>
            <div style={sectionLabel}>Message template</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {TEMPLATES.map(t => (
                <button key={t.key} type="button" aria-pressed={templateKey === t.key} onClick={() => pickTemplate(t.key)}
                  style={{ ...chip, ...(templateKey === t.key ? chipOn : {}) }}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
              <div style={{ ...sectionLabel, marginBottom: 0 }}>Message</div>
              <div role="tablist" aria-label="Write or preview" style={{ display: 'flex', background: 'var(--surface2)', borderRadius: 99, padding: 3, border: '1px solid var(--border)' }}>
                {[['write', 'Write'], ['preview', 'Preview']].map(([k, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={(k === 'preview') === showPreview} onClick={() => setShowPreview(k === 'preview')}
                    style={{ minHeight: 44, padding: '6px 13px', borderRadius: 99, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 800, background: (k === 'preview') === showPreview ? 'var(--surface)' : 'transparent', color: (k === 'preview') === showPreview ? 'var(--text)' : 'var(--text3)', boxShadow: (k === 'preview') === showPreview ? '0 1px 4px rgba(15,23,42,0.12)' : 'none' }}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {showPreview ? (
              email ? (
                <iframe ref={previewFrame} title="Email preview" srcDoc={previewHtml} sandbox=""
                  style={{ width: '100%', maxWidth: 560, height: previewHeight, border: '1px solid var(--border)', borderRadius: 12, background: '#f4f6f9', display: 'block', margin: '0 auto' }} />
              ) : (
                <div style={{ padding: '14px 16px', borderRadius: 12, background: 'var(--surface2)', border: '1px solid var(--border)', fontSize: 14, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
                  {shareText || 'Your message will appear here.'}
                </div>
              )
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 750 }}>
                  Subject
                  <input aria-label="Subject" maxLength={200} value={subject} onChange={e => setSubject(e.target.value)} style={flowInput} placeholder="What is this about?" />
                </label>
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 750 }}>
                  Message
                  <textarea aria-label="Message" maxLength={5000} value={body} onChange={e => setBody(e.target.value)} rows={5}
                    style={{ ...flowInput, minHeight: 138, resize: 'vertical', lineHeight: 1.55 }} placeholder="Write your message…" />
                </label>
                <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                  {body.trim() ? `${body.trim().split(/\s+/).length} words · ${body.length} characters` : 'No message yet'}
                </div>
              </div>
            )}
            <p style={{ margin: '10px 0 0', padding: '10px 12px', borderRadius: 10, background: 'var(--surface2)', border: '1px solid var(--border)', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.55 }}>
              Session logistics only. Leave out safeguarding and medical details. Each email goes to one inbox.
            </p>
          </div>

        </div>
      </div>
    </div>
  )

  const sharePanel = (manual || chat) && <div style={panel}>
    {chat && <SessionChats threads={chats.threads} orgId={org.id} sessionId={session.id} text={shareText}
      posted={posted} onPost={id => setPosted(old => ({ ...old, [id]: shareText }))} busy={busy} setBusy={setRecording} />}
    {manual && <ShareActions selected={selected} contacts={contacts} text={shareText} record={recordShare} busy={busy}
      completed={completed} mark={key => setCompleted(old => old.includes(key) ? old : [...old, key])} />}
    {shareError && <p role="alert" style={{ ...note, color: 'var(--warn-text)' }}>{shareError}</p>}
  </div>

  const confirm = (
    <div style={grid}>
      <div style={panel}>
        <div style={{ background: 'var(--org-a10)', borderRadius: 14, padding: 16 }}>
          <h3 style={{ fontSize: 18, fontWeight: 850, margin: '0 0 6px' }}>
            {email ? `Send to ${counts.willReceive} ${counts.willReceive === 1 ? 'person' : 'people'}?` : 'Review your message'}
          </h3>
          <p style={{ ...note, color: 'var(--text2)' }}>
            {audienceLabel}{extraCount ? `, plus ${extraCount} added from the register` : ''}
            {email && <> · {emailCount}, sent individually
              {counts.noEmailCount ? ` · ${counts.noEmailCount} with no email on file` : ''}
              {counts.optedOutCount ? ` · ${counts.optedOutCount} unsubscribed` : ''}</>}
          </p>
        </div>
        {email && <details>
          <summary style={{ color: 'var(--org-ink)', cursor: 'pointer', fontSize: 13, fontWeight: 750, padding: '14px 0' }}>Check email recipients ({counts.willReceive})</summary>
          <div style={{ display: 'grid', gap: 6, maxHeight: 194, overflowY: 'auto', marginTop: 4 }}>
            {counts.emailRecipients.map(p => <div key={p.person_key} style={{ padding: '9px 12px', borderRadius: 10, background: 'var(--surface2)', overflowWrap: 'anywhere', ...note }}>
              <strong style={{ color: 'var(--text)' }}>{p.parent_name || p.display_name}</strong><br />{p.email}
            </div>)}
          </div>
        </details>}
        {duplicate && (
          <div role="alert" style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', color: 'var(--warn-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.5 }}>
            You sent this exact message at {broadcastTimeLabel(broadcastLastActivity(duplicate))} — send again?
            <span style={{ display: 'block', fontWeight: 600, marginTop: 3 }}>
              Everyone in this audience would get it a second time. Go back and change the words if this is a new message.
            </span>
          </div>
        )}
        {sendError && <p role="alert" style={{ ...note, color: 'var(--danger-text)' }}>{sendError}</p>}
      </div>
      <div style={panel}>
        <div style={{ padding: '15px 16px', borderRadius: 14, border: '1px solid var(--border)', background: 'var(--surface2)', color: 'var(--text)', fontSize: 14, lineHeight: 1.6, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
          {subject.trim() && <strong style={{ display: 'block', marginBottom: 10 }}>{subject.trim()}</strong>}
          {body.trim()}
        </div>
        {sharePanel}
      </div>
    </div>
  )

  const footerFor = () => {
    if (tab === 'history') return null
    if (view === 'picker') {
      return <button type="button" onClick={() => setView('compose')} style={{ ...primary, width: '100%' }}>
        Done · {addedKeys.length} picked ({extraCount} new to this audience)
      </button>
    }
    if (view === 'compose') {
      return <div style={{ ...inline, flexWrap: 'wrap', justifyContent: 'space-between', gap: '8px 14px' }}>
        {validation && people ? <span role="status" style={{ ...note, flex: '1 1 240px', color: 'var(--warn-text)' }}>{validation}</span>
          : <span style={{ ...note, fontSize: 12.5, fontWeight: 700 }}>{selected.length} {selected.length === 1 ? 'route' : 'routes'} selected · {audienceLabel}{extraCount ? ' +' + extraCount : ''}</span>}
        <button type="button" disabled={!!validation || !people} onClick={() => { setSendError(''); setView('confirm') }}
          style={{ ...primary, width: narrow ? '100%' : 'auto', minWidth: 200, opacity: validation || !people ? .55 : 1 }}>
          <Send size={16} aria-hidden="true" /> {email && !manual && !chat ? 'Review & send · ' + emailCount : 'Review broadcast'}
        </button>
      </div>
    }
    if (view === 'confirm' || view === 'sending') {
      return <div style={{ ...inline, justifyContent: 'space-between' }}>
        <button type="button" disabled={busy} onClick={() => { setCompleted([]); setShareError(''); setView('compose') }} style={flowButton}>Back</button>
        {email
          ? <button type="button" disabled={busy} onClick={sendEmail} style={{ ...primary, opacity: busy ? .65 : 1 }}>
            <Megaphone size={16} aria-hidden="true" /> {view === 'sending' ? 'Sending…' : 'Send email · ' + counts.willReceive}
          </button>
          : <button type="button" disabled={busy} onClick={onClose} style={primary}>Done</button>}
      </div>
    }
    return <div style={{ ...inline, justifyContent: 'space-between' }}>
      <button type="button" disabled={busy} onClick={() => { setResult(null); setCompleted([]); setShareError(''); setView('compose') }} style={flowButton}>Send another</button>
      <button type="button" disabled={busy} onClick={onClose} style={primary}>Done</button>
    </div>
  }

  return (
    <SessionSheet modal width={1040}
      headerStyle={{ background: colours.hero, color: '#fff', borderBottom: 0 }}
      title={<span style={{ ...inline, fontSize: narrow ? 19 : 23, fontWeight: 850, letterSpacing: '-.03em' }}><Radio size={24} aria-hidden="true" style={{ flexShrink: 0 }} /> Broadcast Station</span>}
      subtitle={<span style={{ color: '#fffffff0', display: 'block', overflowWrap: 'anywhere', maxHeight: '12dvh', overflowY: 'auto' }}>
        <strong>{facts.title}</strong> · {facts.date} · {facts.time}{facts.venue ? ' · ' + facts.venue : ''}
      </span>}
      onClose={onClose} busy={busy} footer={footerFor()}
      bodyStyle={{ padding: narrow ? 14 : '16px 22px 20px', overscrollBehavior: 'contain' }}
    >
      <div ref={top} tabIndex={-1} style={{ ...inline, outline: 'none', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 14 }}>
        <div role="tablist" aria-label="Broadcast" style={{ ...inline, gap: 3, background: 'var(--surface2)', borderRadius: 13, padding: 3, border: '1px solid var(--border)', width: narrow ? '100%' : 'auto' }}>
          {[['compose', view === 'done' ? 'Results' : 'New broadcast', Send], ['history', 'History', History]].map(([key, label, Icon]) => (
            <button key={key} type="button" disabled={busy} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              style={{ ...inline, flex: narrow ? '1 1 auto' : undefined, justifyContent: 'center', minHeight: 44, padding: '7px 11px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 800, background: tab === key ? 'var(--surface)' : 'transparent', color: tab === key ? 'var(--org-ink)' : 'var(--text3)', boxShadow: tab === key ? '0 1px 4px rgba(15,23,42,0.12)' : 'none' }}>
              <Icon size={15} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
        {tab === 'compose' && view === 'compose' && <span style={{ ...note, fontSize: 12.5, fontWeight: 650 }}>Select one or more delivery routes</span>}
      </div>
      {tab === 'history' ? (
        <div style={panel}>
          <p style={note}>Email results, WhatsApp shares and copies are recorded here. Check posts in Messaging and individual texts in your device’s apps.</p>
          <BroadcastHistory orgId={org.id} sessionId={session.id} />
        </div>
      ) : view === 'picker' ? picker
        : view === 'confirm' || view === 'sending' ? confirm
        : view === 'done' ? (
          <div style={manual || chat ? grid : panel}>
            <div style={panel}>
              <div role="status" style={{ fontSize: 17, fontWeight: 850, color: result?.failed || result?.pending ? 'var(--warn-text)' : 'var(--text)' }}>
                {result?.already ? 'Already processed · no duplicate email sent' : result?.failed || result?.pending ? 'Some emails did not go through' : 'Broadcast sent'}
              </div>
              <BroadcastLog result={result} shareText={shareText} onRetry={result?.broadcastId ? retryFailed : undefined} />
            </div>
            {sharePanel}
          </div>
        ) : compose}
    </SessionSheet>
  )
}

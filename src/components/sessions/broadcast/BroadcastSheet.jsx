import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Mail, Megaphone, MessageCircle, Search, Users, X } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useTerms } from '../../../context/OrgContext'
import SessionSheet, { flowButton, flowInput } from '../SessionSheet'
import BroadcastHistory, { BroadcastLog } from './BroadcastHistory'
import { retrySessionBroadcast, sendSessionBroadcast } from './broadcastApi'
import {
  AUDIENCES, REGISTER_STATUS_LABEL, TEMPLATES,
  audienceCounts, broadcastLastActivity, broadcastPreviewHtml, broadcastTimeLabel, buildShareMessage,
  findDuplicateBroadcast, pickerRows,
  recipientLine, sessionFacts, templatePrefill, validateBroadcast, whatsappShareLink,
} from '../../../lib/sessionBroadcast'

const CHANNELS = [
  { key: 'email', label: 'Email broadcast', icon: Mail, hint: 'Sent individually to each person' },
  { key: 'whatsapp', label: 'WhatsApp link', icon: MessageCircle, hint: 'Opens WhatsApp with the message ready' },
  { key: 'copy', label: 'Copy message', icon: Copy, hint: 'Paste it anywhere' },
]

const chip = {
  display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44,
  padding: '8px 13px', borderRadius: 99, border: '1px solid var(--border2)',
  background: 'var(--surface)', color: 'var(--text2)', fontSize: 13, fontWeight: 750,
  cursor: 'pointer', fontFamily: 'inherit',
}
const chipOn = { background: 'var(--org-a10)', color: 'var(--org-ink)', borderColor: 'var(--org-ink)' }
const sectionLabel = { fontSize: 11, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }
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

export default function BroadcastSheet({ org, session, onClose }) {
  const terms = useTerms()
  const facts = useMemo(() => sessionFacts(session), [session])
  const [tab, setTab] = useState('compose')
  const [view, setView] = useState('compose') // compose | picker | confirm | sending | done
  const [people, setPeople] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [senderName, setSenderName] = useState('')
  const [audience, setAudience] = useState('everyone')
  const [addedKeys, setAddedKeys] = useState([])
  const [templateKey, setTemplateKey] = useState('reminder')
  const [subject, setSubject] = useState(() => templatePrefill('reminder', session).subject)
  const [body, setBody] = useState(() => templatePrefill('reminder', session).body)
  const [channel, setChannel] = useState('email')
  const [showPreview, setShowPreview] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const [sendError, setSendError] = useState('')
  const [result, setResult] = useState(null)
  const [recentBroadcasts, setRecentBroadcasts] = useState([])
  const [copied, setCopied] = useState('')
  const previewFrame = useRef(null)
  const [previewHeight, setPreviewHeight] = useState(520)

  const loadPeople = () => {
    setLoadError('')
    supabase.rpc('resolve_session_broadcast_audience', {
      p_session_id: session.id, p_audience: 'everyone', p_added_keys: [],
    }).then(({ data, error }) => {
      if (error) { setLoadError('Could not load who is involved in this session.'); setPeople([]); return }
      setPeople(data || [])
    })
  }
  useEffect(loadPeople, [session.id])
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data?.user) return
      const { data: profile } = await supabase.from('user_profiles').select('full_name').eq('id', data.user.id).maybeSingle()
      if (profile?.full_name) setSenderName(profile.full_name)
    })
  }, [])

  const counts = useMemo(() => audienceCounts(people || [], audience, addedKeys), [people, audience, addedKeys])
  const shareText = useMemo(() => buildShareMessage({ subject, body }), [subject, body])
  const waLink = useMemo(() => whatsappShareLink(shareText), [shareText])
  const validation = validateBroadcast({ channel, subject, body, counts })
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
  }, [showPreview, previewHtml])

  const pickTemplate = (key) => {
    setTemplateKey(key)
    const prefill = templatePrefill(key, session)
    setSubject(prefill.subject)
    setBody(prefill.body)
  }

  const toggleAdded = (key) => setAddedKeys(keys => (keys.includes(key) ? keys.filter(k => k !== key) : [...keys, key]))
  const addedPeople = (people || []).filter(p => addedKeys.includes(p.person_key))

  const copyText = async (text, what) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
    } catch {
      window.prompt('Copy this:', text)
    }
    setTimeout(() => setCopied(''), 2500)
  }

  const recordAndFinish = async (chan) => {
    const out = await sendSessionBroadcast({
      sessionId: session.id, audience, addedKeys, templateKey, subject, body, channel: chan,
    })
    setResult({ ...out, channel: chan })
    setView('done')
  }

  const sendEmail = async () => {
    setView('sending')
    setSendError('')
    try {
      await recordAndFinish('email')
    } catch (e) {
      setSendError(e.message || 'Something went wrong. Nothing was sent.')
      setView('confirm')
    }
  }

  const sendWhatsApp = async () => {
    // Open WhatsApp inside the tap, then record the share.
    window.open(waLink, '_blank', 'noopener,noreferrer')
    setView('sending')
    setSendError('')
    try {
      await recordAndFinish('whatsapp')
    } catch (e) {
      setSendError(`WhatsApp opened, but the broadcast could not be recorded: ${e.message}`)
      setResult({ channel: 'whatsapp', sent: 0, failed: 0, skippedNoEmail: counts.noEmail, skippedOptedOut: counts.optedOutCount })
      setView('done')
    }
  }

  const sendCopy = async () => {
    await copyText(shareText, 'message')
    setView('sending')
    setSendError('')
    try {
      await recordAndFinish('copy')
    } catch (e) {
      setSendError(`Message copied, but the broadcast could not be recorded: ${e.message}`)
      setResult({ channel: 'copy', sent: 0, failed: 0, skippedNoEmail: counts.noEmail, skippedOptedOut: counts.optedOutCount })
      setView('done')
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
    if (view !== 'confirm') return undefined
    let cancelled = false
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    supabase.from('session_broadcasts')
      .select('audience, channel, subject, body, created_at, sent_at, last_sent_at')
      .eq('session_id', session.id)
      .or(`last_sent_at.gte.${since},sent_at.gte.${since},created_at.gte.${since}`)
      .order('created_at', { ascending: false })
      .limit(10)
      .then(({ data }) => { if (!cancelled) setRecentBroadcasts(data || []) })
      .catch(() => { if (!cancelled) setRecentBroadcasts([]) })
    return () => { cancelled = true }
  }, [view, session.id])

  const duplicate = view === 'confirm'
    ? findDuplicateBroadcast(recentBroadcasts, { audience, channel, subject, body })
    : null

  const retryFailed = async () => {
    const out = await retrySessionBroadcast(result.broadcastId)
    setResult({ ...out, channel: 'email' })
  }

  const summaryLine = people && (
    `Parents/carers of ${counts.familyCount} · ${counts.staffCount} staff · ${counts.volunteerCount} volunteers · ${counts.willReceive} will receive email`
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
    <div style={{ display: 'grid', gap: 18 }}>
      <div>
        <div style={sectionLabel}>Who gets it</div>
        {people === null ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)' }}>Working out who is involved…</p>
        ) : loadError ? (
          <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--danger-text)' }}>{loadError} <button type="button" onClick={loadPeople} style={{ ...flowButton, minHeight: 44, padding: '6px 12px' }}>Retry</button></p>
        ) : (
          <>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, fontWeight: 700, color: 'var(--text)', lineHeight: 1.5 }}>{summaryLine}</p>
            {counts.noEmailCount > 0 && (
              <p style={{ margin: '0 0 6px', fontSize: 12.5, color: 'var(--warn-text)', lineHeight: 1.5 }}>
                {counts.noEmailCount} {counts.noEmailCount === 1 ? 'family has' : 'families have'} no email on file — they'll be listed after sending so you can follow up by phone.
              </p>
            )}
            {counts.optedOutCount > 0 && (
              <p style={{ margin: '0 0 6px', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.5 }}>
                {counts.optedOutCount} {counts.optedOutCount === 1 ? 'person has' : 'people have'} unsubscribed from email and will be skipped.
              </p>
            )}
            {session.allow_walk_ins && counts.familyCount === 0 && (
              <p style={{ margin: '0 0 6px', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.5 }}>
                This is a walk-in {terms.session}: families appear here once they sign in.
              </p>
            )}
            <div style={{ display: 'grid', gap: 6, marginTop: 10 }} role="radiogroup" aria-label="Audience">
              {AUDIENCES.map(a => {
                const c = audienceCounts(people, a.key, addedKeys)
                const on = audience === a.key
                return (
                  <button key={a.key} type="button" role="radio" aria-checked={on} onClick={() => setAudience(a.key)}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, textAlign: 'left', padding: '10px 13px', borderRadius: 12, border: `1px solid ${on ? 'var(--org-ink)' : 'var(--border)'}`, background: on ? 'var(--org-a10)' : 'var(--surface)', cursor: 'pointer', fontFamily: 'inherit', minWidth: 0 }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{a.label}</span>
                      <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>{a.hint}</span>
                    </span>
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: on ? 'var(--org-ink)' : 'var(--text-faint)', flexShrink: 0 }}>{c.willReceive} emails</span>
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
                      style={{ width: 32, height: 32, borderRadius: 99, border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <X size={15} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div>
        <div style={sectionLabel}>Template</div>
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
                style={{ minHeight: 36, padding: '6px 13px', borderRadius: 99, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 800, background: (k === 'preview') === showPreview ? 'var(--surface)' : 'transparent', color: (k === 'preview') === showPreview ? 'var(--text)' : 'var(--text3)', boxShadow: (k === 'preview') === showPreview ? '0 1px 4px rgba(15,23,42,0.12)' : 'none' }}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {showPreview ? (
          channel === 'email' ? (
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
              <input aria-label="Subject" value={subject} onChange={e => setSubject(e.target.value)} style={flowInput} placeholder="What is this about?" />
            </label>
            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 750 }}>
              Message
              <textarea aria-label="Message" value={body} onChange={e => setBody(e.target.value)} rows={7}
                style={{ ...flowInput, minHeight: 150, resize: 'vertical', lineHeight: 1.55 }} placeholder="Write your message…" />
            </label>
            <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
              {body.trim() ? `${body.trim().split(/\s+/).length} words · ${body.length} characters` : 'No message yet'}
            </div>
          </div>
        )}
        <p style={{ margin: '10px 0 0', padding: '10px 12px', borderRadius: 10, background: 'var(--surface2)', border: '1px solid var(--border)', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.55 }}>
          Session logistics only — please don't include safeguarding or medical details in a broadcast. Each person is emailed individually; nobody sees anyone else's address.
        </p>
      </div>

      <div>
        <div style={sectionLabel}>Send by</div>
        <div style={{ display: 'grid', gap: 6 }} role="radiogroup" aria-label="Channel">
          {CHANNELS.map(c => {
            const on = channel === c.key
            const Icon = c.icon
            return (
              <button key={c.key} type="button" role="radio" aria-checked={on} onClick={() => setChannel(c.key)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, textAlign: 'left', padding: '10px 13px', borderRadius: 12, border: `1px solid ${on ? 'var(--org-ink)' : 'var(--border)'}`, background: on ? 'var(--org-a10)' : 'var(--surface)', cursor: 'pointer', fontFamily: 'inherit', minWidth: 0 }}>
                <Icon size={17} aria-hidden="true" style={{ flexShrink: 0, color: on ? 'var(--org-ink)' : 'var(--text3)' }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{c.label}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>{c.hint}</span>
                </span>
              </button>
            )
          })}
        </div>
        {channel === 'whatsapp' && (
          <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
            <div style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--surface2)', border: '1px solid var(--border)', fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
              {shareText || 'Write a message and the WhatsApp link will carry it.'}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => copyText(waLink, 'link')} style={{ ...flowButton, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Copy size={15} aria-hidden="true" /> {copied === 'link' ? 'Link copied' : 'Copy link'}
              </button>
              <button type="button" onClick={() => copyText(shareText, 'message')} style={{ ...flowButton, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Copy size={15} aria-hidden="true" /> {copied === 'message' ? 'Message copied' : 'Copy message'}
              </button>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-faint)', overflowWrap: 'anywhere' }}>{waLink}</p>
          </div>
        )}
        {channel === 'copy' && (
          <div style={{ marginTop: 10 }}>
            <button type="button" onClick={() => copyText(shareText, 'message')} style={{ ...flowButton, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Copy size={15} aria-hidden="true" /> {copied === 'message' ? 'Message copied' : 'Copy message'}
            </button>
          </div>
        )}
      </div>
      {validation && people && (
        <p role="status" style={{ margin: 0, fontSize: 12.5, color: 'var(--warn-text)', lineHeight: 1.5 }}>{validation}</p>
      )}
    </div>
  )

  const confirm = (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ padding: '14px 16px', borderRadius: 12, background: 'var(--surface2)', border: '1px solid var(--border)' }}>
        <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--text)' }}>
          {channel === 'email' ? `Send to ${counts.willReceive} ${counts.willReceive === 1 ? 'person' : 'people'}?`
            : channel === 'whatsapp' ? 'Open WhatsApp with this message?'
            : 'Copy this message?'}
        </div>
        <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text3)', lineHeight: 1.55 }}>
          {AUDIENCES.find(a => a.key === audience)?.label}
          {counts.addedCount ? `, plus ${counts.addedCount} added from the register` : ''}
          {channel === 'email' ? ` · ${counts.willReceive} emails, sent individually` : ` · for ${counts.totalPeople} ${counts.totalPeople === 1 ? 'person' : 'people'}`}
          {counts.noEmailCount ? ` · ${counts.noEmailCount} with no email on file` : ''}
          {counts.optedOutCount ? ` · ${counts.optedOutCount} unsubscribed` : ''}
        </p>
      </div>
      {duplicate && (
        <div role="alert" style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', color: 'var(--warn-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.5 }}>
          You sent this exact message at {broadcastTimeLabel(broadcastLastActivity(duplicate))} — send again?
          <span style={{ display: 'block', fontWeight: 600, marginTop: 3 }}>
            Everyone in this audience would get it a second time. Go back and change the words if this is a new message.
          </span>
        </div>
      )}
      <div>
        <div style={sectionLabel}>Message</div>
        <div style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
          {shareText}
        </div>
      </div>
      {sendError && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--danger-text)', lineHeight: 1.5 }}>{sendError}</p>}
    </div>
  )

  const footerFor = () => {
    if (tab === 'history') return null
    if (view === 'picker') {
      const newCount = addedKeys.filter(k => {
        const p = (people || []).find(x => x.person_key === k)
        return p && !pickerRows([p], audience, [])[0].alreadyIncluded
      }).length
      return (
        <button type="button" onClick={() => setView('compose')} style={{ ...flowButton, width: '100%', background: 'var(--org-primary, #2563EB)', color: 'var(--org-on-primary, #fff)', borderColor: 'transparent' }}>
          Done · {addedKeys.length} picked ({newCount} new to this audience)
        </button>
      )
    }
    if (view === 'compose') {
      return (
        <button type="button" disabled={!!validation || !people} onClick={() => setView('confirm')}
          style={{ ...flowButton, width: '100%', background: 'var(--org-primary, #2563EB)', color: 'var(--org-on-primary, #fff)', borderColor: 'transparent', opacity: validation || !people ? 0.55 : 1 }}>
          {channel === 'email' ? `Review & send · ${counts.willReceive} emails` : channel === 'whatsapp' ? 'Review WhatsApp link' : 'Review & copy'}
        </button>
      )
    }
    if (view === 'confirm') {
      return (
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => setView('compose')} style={{ ...flowButton, flex: 1 }}>Back</button>
          {channel === 'email' && (
            <button type="button" onClick={sendEmail} style={{ ...flowButton, flex: 2, background: 'var(--org-primary, #2563EB)', color: 'var(--org-on-primary, #fff)', borderColor: 'transparent', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Megaphone size={16} aria-hidden="true" /> Send email
            </button>
          )}
          {channel === 'whatsapp' && (
            <button type="button" onClick={sendWhatsApp} style={{ ...flowButton, flex: 2, background: '#0B7A5A', color: '#fff', borderColor: '#0B7A5A', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <MessageCircle size={16} aria-hidden="true" /> Open WhatsApp
            </button>
          )}
          {channel === 'copy' && (
            <button type="button" onClick={sendCopy} style={{ ...flowButton, flex: 2, background: 'var(--org-primary, #2563EB)', color: 'var(--org-on-primary, #fff)', borderColor: 'transparent', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Copy size={16} aria-hidden="true" /> Copy message
            </button>
          )}
        </div>
      )
    }
    if (view === 'sending') {
      return <button type="button" disabled style={{ ...flowButton, width: '100%', opacity: 0.7 }}>{channel === 'email' ? 'Sending…' : 'Recording…'}</button>
    }
    if (view === 'done') {
      return (
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => { setResult(null); setView('compose') }} style={{ ...flowButton, flex: 1 }}>Send another</button>
          <button type="button" onClick={onClose} style={{ ...flowButton, flex: 1, background: 'var(--org-primary, #2563EB)', color: 'var(--org-on-primary, #fff)', borderColor: 'transparent' }}>Done</button>
        </div>
      )
    }
    return null
  }

  return (
    <SessionSheet
      modal
      title={`Broadcast ${terms.session}`}
      subtitle={`${facts.title} · ${facts.date} · ${facts.time}${facts.venue ? ` · ${facts.venue}` : ''}`}
      onClose={onClose}
      busy={view === 'sending'}
      footer={footerFor()}
    >
      <div role="tablist" aria-label="Broadcast" style={{ display: 'flex', background: 'var(--surface2)', borderRadius: 99, padding: 3, border: '1px solid var(--border)', marginBottom: 16 }}>
        {[['compose', 'New broadcast'], ['history', 'History']].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            style={{ flex: 1, minHeight: 40, padding: '7px 10px', borderRadius: 99, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 800, background: tab === k ? 'var(--surface)' : 'transparent', color: tab === k ? 'var(--text)' : 'var(--text3)', boxShadow: tab === k ? '0 1px 4px rgba(15,23,42,0.12)' : 'none' }}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'history' ? (
        <BroadcastHistory sessionId={session.id} />
      ) : view === 'picker' ? picker
        : view === 'confirm' || view === 'sending' ? confirm
        : view === 'done' ? (
          <div style={{ display: 'grid', gap: 14 }}>
            <div style={{ fontSize: 16, fontWeight: 900, color: result?.failed || result?.pending ? 'var(--warn-text)' : 'var(--text)' }}>
              {result?.channel === 'email' && (result.failed || result.pending) ? 'Some emails did not go through' : 'Broadcast sent'}
            </div>
            {sendError && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--warn-text)', lineHeight: 1.5 }}>{sendError}</p>}
            {result && <BroadcastLog result={result} shareText={shareText} onRetry={result.channel === 'email' && result.broadcastId ? retryFailed : undefined} />}
          </div>
        ) : compose}
    </SessionSheet>
  )
}

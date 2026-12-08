import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import { QRCard } from '../shared/QRShareSheet'
import { BTN, BTN_BRAND, FormSheet } from './FormsLibrary'
import WhatsAppSend, { PeopleList, useWhatsapp } from './WhatsAppSend'
import FormPreviewSheet from './FormPreviewSheet'
import {
  AUDIENCES, audienceByKey, formsFor, formFromTemplate, sessionFormFor, recipientsFor, sessionDay, sessionFormLink,
} from './sessionFeedback'

// "Ask how it went": pick a session that has run, say who to ask, then email
// them, show a QR code or copy the link. One sheet rather than a wizard, because
// most people arrive from a session and have one choice left to make.

const label = { display: 'block', margin: '0 0 8px', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }
const errorBox = { padding: '11px 14px', borderRadius: 11, background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.45, marginTop: 12 }

/** "3 replies", "Asked, no replies yet" or "Not asked yet". Someone who may not
 *  read the replies is never told there are none. */
export const askedLabel = info =>
  info?.replies ? `${info.replies} ${info.replies === 1 ? 'reply' : 'replies'}` : info?.asked?.length ? (info.hidden ? 'Asked' : 'Asked, no replies yet') : 'Not asked yet'

function SessionList({ sessions, asked, onPick }) {
  const terms = useTerms()
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const list = sessions.filter(s => !q || `${s.title} ${sessionDay(s)}`.toLowerCase().includes(q)).slice(0, 40)
  return (
    <div>
      <input type="search" aria-label={`Find a ${terms.session}`} placeholder={`Find a ${terms.session} by name or day`} value={query} onChange={e => setQuery(e.target.value)}
        style={{ width: '100%', minHeight: 46, padding: '0 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, fontFamily: 'inherit', boxSizing: 'border-box', marginBottom: 10 }} />
      {list.length === 0 && <p style={{ margin: '18px 0', fontSize: 14, color: 'var(--text3)', textAlign: 'center' }}>{sessions.length ? 'Nothing matches that.' : `No ${terms.sessions} have run yet.`}</p>}
      <div style={{ display: 'grid', gap: 6 }}>
        {list.map(s => (
          <button key={s.id} type="button" onClick={() => onPick(s)} style={{ ...BTN, justifyContent: 'space-between', minHeight: 58, padding: '8px 14px', textAlign: 'left', whiteSpace: 'normal', width: '100%' }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{s.title}</span>
              <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--text3)', marginTop: 2 }}>{sessionDay(s)} · {askedLabel(asked[s.id])}</span>
            </span>
            <Icon name="chevron" />
          </button>
        ))}
      </div>
    </div>
  )
}

export default function SessionFeedbackSheet({ org, userId, isAdmin, forms, sessions, asked, sent, initialSession, initialAudience, onClose, onFormCreated, onSent, onReflect, onSetUpWhatsapp }) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const [session, setSession] = useState(initialSession || null)
  // Home's Post session review can open the sheet with the group already picked.
  const [audience, setAudience] = useState(initialSession && audienceByKey(initialAudience) ? initialAudience : null)
  const [formId, setFormId] = useState(null)
  const [by, setBy] = useState('email') // email | phone (WhatsApp)
  const whatsapp = useWhatsapp(by === 'phone')
  const [there, setThere] = useState(null) // { attendance, staff, people, volunteers, reflected }
  const [off, setOff] = useState(new Set())
  const [busy, setBusy] = useState(null)
  const [copied, setCopied] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null) // { sent, failed }

  const who = audienceByKey(audience)
  const choices = useMemo(() => (audience ? formsFor(audience, forms) : []), [audience, forms])
  const form = choices.find(f => f.id === formId) || choices[0] || null

  useEffect(() => {
    if (!session) return undefined
    let cancelled = false
    setThere(null)
    ;(async () => {
      const [att, team, refl] = await Promise.all([
        supabase.from('attendance').select('status, children(first_name, last_name, parent_name, parent_email, parent_phone)').eq('org_id', org.id).eq('session_id', session.id),
        supabase.from('session_staff').select('user_id, volunteer_id, role, attended').eq('org_id', org.id).eq('session_id', session.id),
        supabase.from('session_reflections').select('id').eq('org_id', org.id).eq('session_id', session.id),
      ])
      const staff = team.data || []
      const userIds = [...new Set([...staff.map(r => r.user_id), session.lead_staff_id].filter(Boolean))]
      const volIds = staff.map(r => r.volunteer_id).filter(Boolean)
      const [people, volunteers] = await Promise.all([
        userIds.length ? supabase.from('user_profiles').select('id, full_name, email, phone, role').eq('org_id', org.id).in('id', userIds) : { data: [] },
        volIds.length ? supabase.from('volunteers').select('id, first_name, last_name, email, phone').eq('org_id', org.id).in('id', volIds) : { data: [] },
      ])
      if (!cancelled) setThere({ attendance: att.data || [], staff, people: people.data || [], volunteers: volunteers.data || [], reflected: (refl.data || []).length > 0 })
    })()
    return () => { cancelled = true }
  }, [session, org.id])

  const { people: list, missing } = useMemo(
    () => (there && audience ? recipientsFor(audience, { session, ...there, by }) : { people: [], missing: [] }),
    [there, audience, session, by])
  const picked = list.filter(p => !off.has(p.id))

  const chooseAudience = key => { setAudience(key); setFormId(null); setOff(new Set()); setShowQr(false); setCopied(false); setError(''); setDone(null) }
  const chooseSession = s => { chooseAudience(null); setSession(s) }
  const toggle = id => setOff(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })

  // One feedback form per audience, reused for every session: an old one that
  // was closed or left as a draft is switched back on rather than copied.
  const takeReadyMade = async () => {
    setBusy('form'); setError('')
    const parked = sessionFormFor(audience, forms)
    const { data, error: e } = parked
      ? await supabase.from('org_forms').update({ status: 'active', is_active: true, visibility: 'public', closing_date: null, updated_by: userId || null }).eq('id', parked.id).select().single()
      : await supabase.from('org_forms').insert(formFromTemplate(audience, { orgId: org.id, userId })).select().single()
    setBusy(null)
    if (e || !data) { setError(`The form could not be made. ${e?.message || 'Please try again.'}`); return }
    onFormCreated(data)
    setFormId(data.id)
  }

  // The link only ties a reply to this session once the form is recorded
  // against it, so this runs for every way of sending.
  const record = useCallback(async () => {
    const row = sent.find(r => r.session_id === session.id && r.form_id === form.id)
    const now = new Date().toISOString()
    const { error: e } = row
      ? await supabase.from('session_forms').update({ created_at: now }).eq('org_id', org.id).eq('session_id', session.id).eq('form_id', form.id)
      : await supabase.from('session_forms').insert({ org_id: org.id, session_id: session.id, form_id: form.id })
    if (e) { setError('Replies could not be linked to this session. You may need edit access to Forms.'); return false }
    onSent({ session_id: session.id, form_id: form.id, created_at: now })
    return true
  }, [sent, session, form, org.id, onSent])

  const url = form && session ? sessionFormLink(window.location.origin, org, form, session) : ''

  const copy = async () => {
    setError('')
    // Copied before anything is saved: Safari refuses the clipboard once a
    // request has come between the tap and the copy.
    try { await navigator.clipboard.writeText(url) } catch (e) { window.prompt('Copy this link:', url) }
    if (await record()) { setCopied(true); setTimeout(() => setCopied(false), 2500) }
  }

  const qr = async () => {
    if (showQr) { setShowQr(false); return }
    setError(''); setBusy('qr')
    if (await record()) setShowQr(true)
    setBusy(null)
  }

  const email = async () => {
    setError(''); setBusy('email')
    try {
      if (!await record()) return
      const { data: { session: auth } } = await supabase.auth.getSession()
      let ok = 0
      const failed = []
      // The server takes 100 at a time.
      for (let i = 0; i < picked.length; i += 100) {
        const res = await fetch('/api/send-form-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth?.access_token}` },
          body: JSON.stringify({ form_id: form.id, session_id: session.id, emails: picked.slice(i, i + 100).map(p => p.email) }),
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) {
          setError(`${ok ? `Sent to ${ok}, then it stopped. ` : 'Nothing was sent. '}${body.error || 'Please try again.'}`)
          return
        }
        ok += body.sent || 0
        failed.push(...(body.failed || []))
      }
      if (!ok) { setError('None of the emails could be sent. Please try again, or copy the link.'); return }
      setDone({ sent: ok, failed })
    } catch (e) {
      setError('The emails could not be sent. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  if (done) return (
    <FormSheet title="Ask how it went" onClose={onClose}>
      <div role="status" style={{ textAlign: 'center', padding: '14px 6px 4px' }}>
        <motion.div initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 320, damping: 18 }}
          style={{ width: 72, height: 72, borderRadius: 99, margin: '0 auto 16px', background: who.color, color: '#fff', display: 'grid', placeItems: 'center' }}>
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.15, duration: 0.35 }} />
          </svg>
        </motion.div>
        <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)' }}>Sent to {done.sent} {done.sent === 1 ? 'person' : 'people'}</div>
        <p style={{ fontSize: 14, color: 'var(--text3)', lineHeight: 1.55, margin: '6px auto 0', maxWidth: 340 }}>Replies will appear in Forms, marked {session.title}.</p>
        {done.failed.length > 0 && <div style={{ ...errorBox, textAlign: 'left' }}>Could not send to {done.failed.join(', ')}.</div>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 20 }}>
        <button type="button" onClick={() => chooseAudience(null)} style={BTN}>Ask others too</button>
        <button type="button" onClick={onClose} style={BTN_BRAND}>Done</button>
      </div>
    </FormSheet>
  )

  return (
    <FormSheet title="Ask how it went" subtitle={session ? null : `Choose a ${terms.session} that has run.`} onClose={onClose} maxWidth={540}>
      {!session ? <SessionList sessions={sessions} asked={asked} onPick={chooseSession} /> : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 10px 10px 14px', borderRadius: 13, background: 'var(--surface-hover)', marginBottom: 18 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{session.title}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>{sessionDay(session)} · {askedLabel(asked[session.id])}</div>
            </div>
            <button type="button" onClick={() => chooseSession(null)} aria-label={`Choose another ${terms.session}`} style={{ ...BTN, flexShrink: 0 }}>Change</button>
          </div>

          <div id="ask-who" style={label}>Who do you want to ask?</div>
          <div role="group" aria-labelledby="ask-who" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            {AUDIENCES.map((a, i) => {
              const on = audience === a.key
              const quiet = audience && !on
              return (
                <motion.button key={a.key} type="button" aria-pressed={on} onClick={() => chooseAudience(a.key)}
                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.22 }} whileTap={{ scale: 0.97 }}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start', minHeight: 92, padding: 13, borderRadius: 15, border: `2px solid ${on ? 'var(--text)' : 'transparent'}`, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
                    background: quiet ? withAlpha(a.color, '26') : a.color, color: quiet ? 'var(--text)' : '#fff', transition: 'background 180ms ease, color 180ms ease',
                  }}>
                  <span aria-hidden="true" style={{ fontSize: 20, display: 'block', lineHeight: 1 }}><Icon name={a.icon} /></span>
                  <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, marginTop: 9, lineHeight: 1.25 }}>{a.label(terms)}</span>
                  {!isMobile && <span style={{ display: 'block', fontSize: 12.5, marginTop: 3, lineHeight: 1.35 }}>{a.hint}</span>}
                </motion.button>
              )
            })}
          </div>

          {who && (
            <motion.div key={audience} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} style={{ marginTop: 20 }}>
              {audience === 'staff' && there && !there.reflected && onReflect && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '10px 10px 10px 14px', borderRadius: 13, background: 'var(--warn-bg)', color: 'var(--warn-text)', marginBottom: 16 }}>
                  <span style={{ flex: '1 1 200px', fontSize: 13, fontWeight: 700, lineHeight: 1.45 }}>The {terms.session}'s own reflection has not been written yet.</span>
                  <button type="button" onClick={() => onReflect(session.id)} style={BTN}>Write it now</button>
                </div>
              )}

              {!form ? (
                isAdmin ? (
                  <div style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 15 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{who.template.name}</div>
                    <ol style={{ margin: '8px 0 14px', paddingLeft: 20, fontSize: 13.5, lineHeight: 1.65, color: 'var(--text2)' }}>
                      {who.template.fields.map(f => <li key={f.label}>{f.label}</li>)}
                    </ol>
                    <button type="button" onClick={takeReadyMade} disabled={busy === 'form'} style={{ ...BTN_BRAND, width: '100%', minHeight: 48 }}>{busy === 'form' ? 'Getting it ready…' : 'Use this form'}</button>
                    <p style={{ margin: '9px 0 0', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.5 }}>It is used again for every {terms.session}, and stays on the Feedback page rather than in Your forms. You can change the questions there.</p>
                  </div>
                ) : <p style={{ margin: 0, fontSize: 14, color: 'var(--text3)', lineHeight: 1.55 }}>There is no live form for this yet. Ask an admin to add one in Forms.</p>
              ) : (
                <>
                  <div style={{ marginBottom: 16 }}>
                    <label htmlFor="ask-form" style={label}>Form to send</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <select id="ask-form" value={form.id} onChange={e => { setFormId(e.target.value); setShowQr(false); setCopied(false) }}
                        style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '0 12px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontWeight: 700, fontFamily: 'inherit' }}>
                        {choices.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                      </select>
                      <button type="button" onClick={() => setPreviewing(true)} style={{ ...BTN, flexShrink: 0 }}><Icon name="👁" /> Preview</button>
                    </div>
                  </div>

                  <div role="group" aria-label="Send by" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4, padding: 4, borderRadius: 13, background: 'var(--surface-hover)', marginBottom: 16 }}>
                    {[['email', '✉️', 'Email'], ['phone', '💬', 'WhatsApp']].map(([key, icon, text]) => (
                      <button key={key} type="button" aria-pressed={by === key} onClick={() => { setBy(key); setOff(new Set()); setError('') }}
                        style={{ ...BTN, border: 'none', background: by === key ? 'var(--surface)' : 'transparent', color: by === key ? 'var(--text)' : 'var(--text3)', boxShadow: by === key ? '0 1px 3px rgba(15,23,42,0.12)' : 'none' }}><Icon name={icon} /> {text}</button>
                    ))}
                  </div>

                  {by === 'phone' && there ? (
                    <WhatsAppSend key={audience} org={org} form={form} session={session} url={url} people={list} missing={missing} status={whatsapp} onBefore={record} onSent={setDone} onSetUp={isAdmin ? onSetUpWhatsapp : undefined} />
                  ) : !there
                    ? <p role="status" style={{ fontSize: 13.5, color: 'var(--text3)', margin: '0 0 12px' }}>Finding who was there…</p>
                    : list.length
                      ? <PeopleList list={list} missing={missing} missingWhat="email address" off={off} onToggle={toggle} />
                      : <p style={{ fontSize: 13.5, color: 'var(--text3)', margin: '0 0 12px', lineHeight: 1.55 }}>There are no email addresses for this group on this {terms.session}. Share the link or QR code instead.</p>}

                  {by === 'email' && list.length > 0 && (
                    <button type="button" onClick={email} disabled={!picked.length || !!busy} style={{ ...BTN_BRAND, width: '100%', minHeight: 50, fontSize: 15, opacity: picked.length ? 1 : 0.55, marginBottom: 8 }}>
                      <Icon name="✉️" /> {busy === 'email' ? 'Sending…' : picked.length ? `Email ${picked.length} ${picked.length === 1 ? 'person' : 'people'}` : 'Choose who to email'}
                    </button>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                    <button type="button" aria-expanded={showQr} onClick={qr} disabled={!!busy} style={list.length ? BTN : BTN_BRAND}><Icon name="📱" /> {showQr ? 'Hide QR code' : 'Show QR code'}</button>
                    <button type="button" onClick={copy} disabled={!!busy} style={BTN}><Icon name={copied ? '✓' : '🔗'} /> {copied ? 'Copied' : 'Copy link'}</button>
                  </div>
                  {showQr && <div style={{ marginTop: 18 }}><QRCard icon={<Icon name="forms" />} title={session.title} subtitle={`Scan to answer: ${form.name}`} url={url} primary="var(--org-solid)" /></div>}
                </>
              )}
            </motion.div>
          )}
          {error && <div role="alert" style={errorBox}>{error}</div>}
        </>
      )}
      {previewing && url && <FormPreviewSheet url={url} title={form?.name} onClose={() => setPreviewing(false)} />}
    </FormSheet>
  )
}

import React, { useState, useEffect, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import { orgBrand } from '../shared/OrgPageHero'
import { QUICK_TEMPLATE } from '../../lib/quickReview'
import MoodFace from './MoodFace'

// Public form experience.
//
// Seen by parents and carers on a phone, usually once, often in a hurry, and it
// is the only part of LaunchSession most of them will ever see. So it carries
// the organisation's branding rather than ours, asks one section at a time when
// a form is long, and never shows a raw validation error.

// /forms/<org slug>/<form id>, read when the form loads.
const formPath = () => window.location.pathname.split('/forms/')[1]?.split('/').filter(Boolean) || []

// Invite links carry ?r=<recipient_id>, which ties the response to the invite
// that produced it. The shape is checked here rather than left to the database:
// a mangled value would fail the uuid cast and take the whole submission down
// with it, and losing a parent's consent to a truncated link is not acceptable.
// A well-formed but wrong id is harmless -- the RPC ignores any recipient that
// does not belong to this form.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const RECIPIENT_ID = (() => {
  try {
    const r = new URLSearchParams(window.location.search).get('r')
    return UUID_RE.test(r || '') ? r : null
  } catch { return null }
})()

// ?preview=1: staff looking at the form from inside the app. Everything works
// as it does for the person filling it in, except that nothing is sent: a
// preview must never become a real reply, and on a session's questionnaire a
// test answer would otherwise count towards its review.
export const isPreviewLink = () => {
  try { return new URLSearchParams(window.location.search).get('preview') === '1' } catch { return false }
}

// ?s=<session_id>, or a third part of the path in a WhatsApp button: the
// session this form is being asked about. Checked the same
// way, and read when the form loads. The database ignores one the form was not
// sent out for.
const sessionFromLink = () => {
  try {
    const s = new URLSearchParams(window.location.search).get('s') || formPath()[2]
    return UUID_RE.test(s || '') ? s : null
  } catch { return null }
}

const FALLBACK_LOGO_URL = 'https://ssahcqeqrxawmwtjpwvh.supabase.co/storage/v1/object/public/org-logos/email-assets/launchsession-fallback-badge.png'


// What the person filling in the form sees under a question. Emergency contact
// gets an explanation even on forms built before it had one: parents kept
// asking whether it meant themselves.
export const EMERGENCY_CONTACT_HINT = "If something happens at a session and we can't reach you, this is who we'll call next. Please choose someone other than you."
export function fieldHint(field) {
  if (field?.help) return field.help
  const isEmergencyName = field?.mapsTo === 'emergency_contact_name'
    || /^(first )?emergency contact( —|:)? ?name$/i.test(String(field?.label || '').trim())
  return isEmergencyName ? EMERGENCY_CONTACT_HINT : null
}

function isLightHex(hex) {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex || '')) return false
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 170
}

const SECTION_SIZE = 6

// Only split when there is genuinely a lot to answer. Breaking a seven-question
// form into two screens adds a click and helps nobody.
function chunkFields(fields, multiStep) {
  if (!multiStep || fields.length <= SECTION_SIZE + 2) return [fields]
  const out = []
  for (let i = 0; i < fields.length; i += SECTION_SIZE) out.push(fields.slice(i, i + SECTION_SIZE))
  return out
}

function QuickChoices({ field, value, onChange, invalid, accent, id }) {
  const options = field.options || []
  const faces = field.quickReview === 'mood' && options.length === 4
  const columns = faces ? 4 : options.length === 3 ? 3 : 2
  return (
    <div id={id} role="group" aria-labelledby={`${id}-label`} aria-describedby={invalid ? `${id}-error` : undefined}
      style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 7 }}>
      {options.map((option, i) => {
        const selected = value === option
        return (
          <button key={option} type="button" aria-pressed={selected}
            onClick={() => onChange(selected && !field.required ? '' : option)}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              position: 'relative', minWidth: 0, minHeight: 46, gap: 7, padding: faces ? '12px 3px' : '9px 6px',
              border: `1px solid ${selected ? accent : invalid ? '#DC2626' : 'var(--border2)'}`,
              borderRadius: 12, background: selected ? accent : 'var(--surface)',
              color: selected ? '#fff' : 'var(--text)', fontFamily: 'inherit', fontSize: 14,
              fontWeight: 700, lineHeight: 1.3, overflowWrap: 'anywhere', cursor: 'pointer',
            }}>
            {faces && <span aria-hidden="true"><MoodFace score={1 - i / 3} size={34} ring /></span>}
            <span style={faces ? { minHeight: '2.6em', display: 'grid', alignItems: 'center' } : undefined}>{option}</span>
            {selected && <span aria-hidden="true" style={{
              position: 'absolute', top: -5, right: -3, width: 19, height: 19, borderRadius: '50%',
              background: accent, color: '#fff', border: '2px solid var(--surface)', fontSize: 11, lineHeight: '15px',
            }}>✓</span>}
          </button>
        )
      })}
    </div>
  )
}

function FieldInput({ field, value, onChange, invalid, accent, id }) {
  const base = {
    width: '100%', boxSizing: 'border-box', padding: '14px 15px', borderRadius: 12,
    border: `1.5px solid ${invalid ? '#DC2626' : 'var(--border)'}`,
    // 16px keeps iOS Safari from zooming the viewport on focus.
    fontSize: 16, fontFamily: 'inherit', outline: 'none', background: 'var(--surface)',
    color: 'var(--text)', transition: 'border-color 150ms ease, box-shadow 150ms ease',
  }
  const onFocus = e => { e.target.style.borderColor = accent; e.target.style.boxShadow = `0 0 0 3px ${withAlpha(accent, '22')}` }
  const onBlur = e => { e.target.style.borderColor = invalid ? '#DC2626' : 'var(--border)'; e.target.style.boxShadow = 'none' }
  const common = { id, onFocus, onBlur, 'aria-invalid': invalid || undefined, 'aria-describedby': fieldHint(field) ? `${id}-hint` : undefined }

  switch (field.type) {
    case 'textarea':
      return <textarea {...common} value={value || ''} onChange={e => onChange(e.target.value)} rows={field.quickReview ? 2 : 4}
        style={{ ...base, resize: 'vertical', minHeight: field.quickReview ? 68 : 104 }} />

    case 'checkbox':
      return (
        <label htmlFor={id} style={{
          display: 'flex', alignItems: 'flex-start', gap: 12, cursor: 'pointer',
          padding: '14px 15px', borderRadius: 12, background: value ? `${withAlpha(accent, '0F')}` : '#fff',
          border: `1.5px solid ${value ? accent : invalid ? '#DC2626' : 'var(--border)'}`,
          transition: 'background 150ms ease, border-color 150ms ease',
        }}>
          <input {...common} type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)}
            style={{ marginTop: 2, width: 20, height: 20, flexShrink: 0, accentColor: accent }} />
          <span style={{ fontSize: 15, color: 'var(--text)', lineHeight: 1.45 }}>
            {/* Must match the builder preview, or staff approve wording that
                respondents never see. */}
            {field.checkboxText || field.label}
            {field.required && <span style={{ color: 'var(--danger-text)' }}> *</span>}
          </span>
        </label>
      )

    case 'select':
      if (field.quickReview) return <QuickChoices {...{ field, value, onChange, invalid, accent, id }} />
      // Short option lists render as tappable cards. On a phone these are
      // faster and far clearer than a native picker wheel.
      if ((field.options || []).length <= 5) {
        return (
          <div role="radiogroup" aria-labelledby={`${id}-label`} style={{ display: 'grid', gap: 8 }}>
            {(field.options || []).map((o, i) => {
              const active = value === o
              return (
                <button key={i} type="button" role="radio" aria-checked={active}
                  onClick={() => onChange(o)}
                  style={{
                    textAlign: 'left', padding: '14px 15px', borderRadius: 12, cursor: 'pointer',
                    border: `1.5px solid ${active ? accent : invalid ? '#DC2626' : 'var(--border)'}`,
                    background: active ? `${withAlpha(accent, '0F')}` : '#fff',
                    color: 'var(--text)', fontSize: 15.5, fontWeight: active ? 700 : 500,
                    fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 11,
                    transition: 'background 150ms ease, border-color 150ms ease',
                  }}>
                  <span style={{
                    width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
                    border: `2px solid ${active ? accent : 'var(--text-faint)'}`,
                    background: active ? accent : 'var(--surface)',
                    boxShadow: active ? 'inset 0 0 0 3.5px #fff' : 'none',
                  }} />
                  {o}
                </button>
              )
            })}
          </div>
        )
      }
      return (
        <select {...common} value={value || ''} onChange={e => onChange(e.target.value)} style={base}>
          <option value="">Choose one…</option>
          {(field.options || []).map((o, i) => <option key={i} value={o}>{o}</option>)}
        </select>
      )

    case 'date':   return <input {...common} type="date" value={value || ''} onChange={e => onChange(e.target.value)} style={base} />
    case 'number': return <input {...common} type="number" inputMode="decimal" value={value || ''} onChange={e => onChange(e.target.value)} style={base} />
    case 'email':  return <input {...common} type="email" inputMode="email" autoComplete="email" value={value || ''} onChange={e => onChange(e.target.value)} placeholder="name@example.com" style={base} />
    case 'phone':  return <input {...common} type="tel" inputMode="tel" autoComplete="tel" value={value || ''} onChange={e => onChange(e.target.value)} placeholder="07123 456789" style={base} />
    default:       return <input {...common} type="text"
      {...(field.quickReview === 'name' ? { autoComplete: 'off', maxLength: 80 } : {})} value={value || ''} onChange={e => onChange(e.target.value)} style={base} />
  }
}

function Shell({ org, primary, secondary, children }) {
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--surface2)', paddingBottom: 48 }}>
      {isPreviewLink() && (
        <div role="note" style={{ position: 'sticky', top: 0, zIndex: 5, padding: '9px 16px', textAlign: 'center', background: '#1E293B', color: '#fff', fontSize: 13, fontWeight: 700 }}>
          Preview — nothing you enter here is sent
        </div>
      )}
      <div style={{
        background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`,
        padding: '26px 20px 34px',
      }}>
        <div style={{ maxWidth: 620, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 54, height: 54, borderRadius: 15, background: 'var(--surface)', flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 6px 18px rgba(0,0,0,0.16)', overflow: 'hidden',
          }}>
            <img src={org?.logo_url || FALLBACK_LOGO_URL} alt=""
              style={{
                width: org?.logo_url ? '100%' : 42, height: org?.logo_url ? '100%' : 42,
                objectFit: 'contain', padding: org?.logo_url ? 6 : 0,
              }} />
          </div>
          <div style={{
            fontSize: 19, fontWeight: 900, letterSpacing: -0.3, minWidth: 0,
            color: isLightHex(primary) && isLightHex(secondary) ? 'var(--text)' : '#fff',
          }}>{org?.name}</div>
        </div>
      </div>

      <div style={{ maxWidth: 620, margin: '-18px auto 0', padding: '0 16px' }}>{children}</div>

      <div style={{ textAlign: 'center', marginTop: 22, fontSize: 11.5, color: 'var(--text-faint)' }}>
        Powered by LaunchSession
      </div>
    </div>
  )
}

// About how long a form takes on a phone. Written answers take the longest;
// counting every question as twelve seconds promised a parent two minutes for
// the injury form's three written answers and eight more.
const SECONDS = { textarea: 60, select: 10, radio: 10, checkbox: 8, date: 15 }
export function minutesFor(fields) {
  const seconds = fields.reduce((sum, f) => sum + (SECONDS[f.type] || 20), 0)
  return Math.max(1, Math.ceil(seconds / 60))
}

// A safeguarding form says this before the first question, not in the
// thank-you message after the last.
function EmergencyNote() {
  return (
    <div role="note" style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, marginBottom: 18,
      background: 'var(--danger-bg)', border: '1.5px solid var(--danger-border)', color: 'var(--danger-text)',
    }}>
      <span style={{ flex: 1, fontSize: 15, fontWeight: 800, lineHeight: 1.45 }}>If a child is in immediate danger, call 999 now.</span>
      <a href="tel:999" style={{
        flexShrink: 0, minHeight: 44, padding: '0 14px', borderRadius: 11, display: 'inline-flex', alignItems: 'center',
        background: 'var(--danger-text)', color: '#fff', fontSize: 14.5, fontWeight: 900, textDecoration: 'none',
      }}>Call 999</a>
    </div>
  )
}

function Card({ children, pad = 24 }) {
  return (
    <div style={{
      background: 'var(--surface)', borderRadius: 20, padding: pad,
      border: '1px solid #ECE9F5', boxShadow: '0 12px 32px -20px rgba(15,23,42,0.35)',
    }}>{children}</div>
  )
}

// The session a form is about, so nobody has to guess which one they are rating.
function AboutSession({ about }) {
  if (!about) return null
  const day = about.session_date
    ? new Date(`${about.session_date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    : null
  return (
    <div style={{ marginBottom: 14, padding: '11px 14px', borderRadius: 12, background: 'var(--surface-hover)', fontSize: 15, lineHeight: 1.45, color: 'var(--text)', overflowWrap: 'anywhere' }}>
      <strong>{about.title}</strong>{day && <span style={{ color: 'var(--text2)' }}>, {day}</span>}
    </div>
  )
}

export default function PublicForm() {
  const [sessionId] = useState(sessionFromLink)
  const [about, setAbout] = useState(null)
  const [org, setOrg] = useState(null)
  const [form, setForm] = useState(null)
  const [status, setStatus] = useState('loading')  // loading | intro | ready | notfound | submitting | done
  const [data, setData] = useState({})
  const [step, setStep] = useState(0)
  const [invalid, setInvalid] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    const [ORG_SLUG, FORM_ID] = formPath()
    if (!ORG_SLUG || !FORM_ID) { setStatus('notfound'); return }
    let cancelled = false
    ;(async () => {
      // One security-definer call. It returns a form only if it is public, live,
      // in date, and the slug matches its owning organisation -- so a form id
      // cannot be read under another org's URL.
      const { data: rows, error: rpcErr } = await supabase
        .rpc('get_public_form', { p_org_slug: ORG_SLUG, p_form_id: FORM_ID })
      if (cancelled) return
      if (rpcErr || !rows?.length) { setStatus('notfound'); return }

      const row = rows[0]
      setOrg({
        name: row.org_name,
        logo_url: row.org_logo_url,
        // A per-form accent overrides the org colour where one is set; almost
        // no form sets one, which is the intended default.
        primary_color: row.accent_color || row.org_primary_color,
        secondary_color: row.org_secondary_color,
      })
      setForm(row)
      // Open standard QR reviews straight away. Keep any introduction the organisation wrote.
      const direct = row.fields?.some(f => f.quickReview) && !row.intro_text && !row.multi_step && row.description === QUICK_TEMPLATE.desc
      setStatus(direct ? 'ready' : 'intro')
      if (!sessionId) return
      // Only a label: the form opens the same without it.
      const { data: ran } = await supabase.rpc('get_public_form_session', { p_form_id: FORM_ID, p_session_id: sessionId })
      if (!cancelled && ran?.[0]?.title) setAbout(ran[0])
    })()
    return () => { cancelled = true }
  }, [sessionId])

  const primary = org?.primary_color || '#7C5CFC'
  // Buttons carry white text, so they take the organisation's ink, which
  // orgBrand keeps dark enough for it. The primary-to-secondary fade they used
  // fell to about 1.8:1 against white at an amber end.
  const buttonColour = orgBrand({ primary_color: primary }).ink
  const isConcern = form?.creates_record === 'concern'
  const secondary = (org?.secondary_color && org.secondary_color.toLowerCase() !== primary.toLowerCase())
    ? org.secondary_color : '#6366F1'

  const fields = useMemo(() => form?.fields || [], [form])
  const sections = useMemo(() => chunkFields(fields, form?.multi_step), [fields, form])
  const isLast = step >= sections.length - 1
  const quick = fields.some(f => f.quickReview)

  const setField = (label, value) => {
    setData(d => ({ ...d, [label]: value }))
    setInvalid(list => list.filter(l => l !== label))
  }

  // A submission with no identifiable name is close to useless to whoever has
  // to review it, so take the most likely one from the answers themselves.
  const nameFrom = answers => {
    const key = Object.keys(answers).find(k => /name/i.test(k) && !/school|contact|gp|surgery/i.test(k))
    return key ? String(answers[key] || '').slice(0, 120) : null
  }

  // Submission is a click handler rather than a native form submit, so the
  // browser no longer runs its own type validation. An invalid email address
  // would otherwise pass simply for being non-empty.
  const formatProblem = fl => {
    const raw = String(data[fl.label] ?? '').trim()
    if (!raw) return null
    if (fl.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw)) return 'That email address does not look right.'
    if (fl.type === 'phone' && raw.replace(/[^\d]/g, '').length < 7) return 'That phone number looks too short.'
    if (fl.type === 'number' && Number.isNaN(Number(raw))) return 'Please enter a number.'
    return null
  }

  const validateSection = () => {
    const section = sections[step] || []

    const badFormat = section.filter(fl => formatProblem(fl))
    if (badFormat.length) {
      setInvalid(badFormat.map(fl => fl.label))
      setError(formatProblem(badFormat[0]))
      const bi = fields.findIndex(fl => fl.label === badFormat[0].label)
      document.getElementById(`fld-${bi}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return false
    }

    const missing = section
      .filter(fl => fl.required && (fl.type === 'checkbox' ? !data[fl.label] : !String(data[fl.label] ?? '').trim()))
      .map(fl => fl.label)
    setInvalid(missing)
    if (missing.length) {
      setError(missing.length === 1
        ? `Please answer: ${missing[0]}`
        : `Please answer the ${missing.length} highlighted questions.`)
      // Scroll to the first thing they missed rather than leaving them to hunt
      // for a red border on a long screen.
      const firstIdx = fields.findIndex(fl => fl.label === missing[0])
      document.getElementById(`fld-${firstIdx}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      return false
    }
    setError('')
    return true
  }

  const next = () => { if (validateSection()) { setStep(s => s + 1); window.scrollTo({ top: 0, behavior: 'smooth' }) } }
  const back = () => { setError(''); setStep(s => Math.max(0, s - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }) }

  const submit = async () => {
    if (!validateSection()) return
    if (isPreviewLink()) { setStatus('done'); return }
    setStatus('submitting')
    const answers = quick
      ? Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]).filter(([, v]) => v !== ''))
      : data
    const reply = { p_form_id: form.id, p_data: answers, p_name: nameFrom(answers), p_recipient_id: RECIPIENT_ID }
    let { error: e } = await supabase.rpc('submit_public_form', sessionId ? { ...reply, p_session_id: sessionId } : reply)
    // PGRST202: this database does not know about sessions on replies yet. The
    // reply still has to arrive.
    if (e?.code === 'PGRST202' && sessionId) ({ error: e } = await supabase.rpc('submit_public_form', reply))
    if (e) {
      // The answers are still in state. Saying so is the difference between
      // trying again and giving up.
      setError("We couldn't send your form just then. Your answers are still here — please try again.")
      setStatus('ready')
      return
    }
    setStatus('done')
  }

  if (status === 'loading') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100dvh', background: 'var(--surface2)' }}>
        <div style={{ width: 40, height: 40, border: '3px solid var(--border)', borderTop: '3px solid #7C5CFC', borderRadius: '50%', animation: 'ls-spin 0.8s linear infinite' }} />
        <style>{'@keyframes ls-spin { to { transform: rotate(360deg); } }'}</style>
      </div>
    )
  }

  if (status === 'notfound') {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100dvh',
        background: 'var(--surface2)', flexDirection: 'column', gap: 10, padding: 24, textAlign: 'center',
      }}>
        <div style={{ fontSize: 34 }}><Icon name="🔍" /></div>
        <div style={{ fontSize: 19, fontWeight: 800, color: 'var(--text)' }}>This form isn't available</div>
        <div style={{ fontSize: 14.5, color: 'var(--text3)', maxWidth: 340, lineHeight: 1.6 }}>
          It may have closed, or the link may be out of date. If someone sent it to you,
          ask them for the current link.
        </div>
      </div>
    )
  }

  if (status === 'done') {
    return (
      <Shell org={org} primary={primary} secondary={secondary}>
        <Card pad={30}>
          <div style={{ textAlign: 'center' }}>
            <div style={{
              width: 62, height: 62, borderRadius: '50%', margin: '0 auto 16px',
              background: 'var(--ok-bg)', color: 'var(--ok-text)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30,
            }}><Icon name="✓" /></div>
            <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>Thank you</div>
            <div style={{ fontSize: 15, color: 'var(--text3)', lineHeight: 1.6, marginBottom: 18 }}>
              {form.confirmation_message || `Your response has been sent to ${org?.name}.`}
            </div>
            <div style={{
              display: 'inline-block', padding: '10px 16px', borderRadius: 12,
              background: 'var(--surface2)', fontSize: 13.5, color: 'var(--text2)', fontWeight: 600,
            }}>{form.name}</div>
            <div style={{ fontSize: 13, color: 'var(--text-faint)', marginTop: 18 }}>{isPreviewLink() ? 'Preview: this is what people see after sending. Nothing was sent.' : 'You can close this page.'}</div>
          </div>
        </Card>
      </Shell>
    )
  }

  if (status === 'intro') {
    const mins = minutesFor(fields)
    return (
      <Shell org={org} primary={primary} secondary={secondary}>
        <Card pad={28}>
          {isConcern && <EmergencyNote />}
          <AboutSession about={about} />
          <h1 style={{ fontSize: 25, fontWeight: 900, color: 'var(--text)', margin: '0 0 10px', lineHeight: 1.25 }}>
            {form.name}
          </h1>
          {(form.intro_text || form.description) && (
            <p style={{ fontSize: 15.5, color: 'var(--text3)', lineHeight: 1.65, margin: '0 0 18px' }}>
              {form.intro_text || form.description}
            </p>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 22 }}>
            <span style={{ padding: '6px 12px', borderRadius: 99, background: 'var(--org-a05)', color: 'var(--org-ink)', fontSize: 12.5, fontWeight: 700 }}>
              {fields.length} question{fields.length === 1 ? '' : 's'}
            </span>
            <span style={{ padding: '6px 12px', borderRadius: 99, background: 'var(--surface-hover)', color: 'var(--text2)', fontSize: 12.5, fontWeight: 700 }}>
              About {mins} minute{mins === 1 ? '' : 's'}
            </span>
          </div>
          <button onClick={() => setStatus('ready')} style={{
            width: '100%', padding: '16px', borderRadius: 14, border: 'none',
            background: buttonColour, color: '#fff',
            fontSize: 16.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
            boxShadow: `0 10px 26px -12px ${primary}`,
          }}>Start</button>
        </Card>
      </Shell>
    )
  }

  const current = sections[step] || []
  const pct = sections.length > 1 ? ((step + 1) / sections.length) * 100 : null

  return (
    <Shell org={org} primary={primary} secondary={secondary}>
      <Card>
        {pct !== null && (
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 7 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text3)' }}>
                Step {step + 1} of {sections.length}
              </span>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--org-ink)' }}>{Math.round(pct)}%</span>
            </div>
            <div style={{ height: 7, background: 'var(--surface-hover)', borderRadius: 7, overflow: 'hidden' }}>
              <div style={{
                width: `${pct}%`, height: '100%', borderRadius: 7,
                background: `linear-gradient(90deg, ${primary}, ${secondary})`,
                transition: 'width 280ms ease',
              }} />
            </div>
          </div>
        )}

        {isConcern && step === 0 && <EmergencyNote />}
        {step === 0 && <AboutSession about={about} />}
        {pct === null && (
          <h1 style={{ fontSize: 21, fontWeight: 900, color: 'var(--text)', margin: '0 0 18px' }}>{form.name}</h1>
        )}

        {quick && step === 0 && (
          <p style={{ fontSize: 14, color: 'var(--text3)', margin: '-6px 0 20px', lineHeight: 1.5 }}>
            {fields.filter(f => f.required).length === 1 && fields.some(f => f.required && f.quickReview === 'mood')
              ? 'Only the rating is required. Tell us a little more if you like.'
              : 'Questions marked with a star are required.'}
          </p>
        )}
        <div style={{ display: 'grid', gap: 20 }}>
          {current.map(field => {
            const idx = fields.indexOf(field)
            const id = `fld-${idx}`
            const bad = invalid.includes(field.label)
            return (
              <div key={id}>
                {field.type !== 'checkbox' && (
                  <label htmlFor={id} id={`${id}-label`} style={{
                    display: 'block', fontSize: 15, fontWeight: 700, color: 'var(--text)',
                    marginBottom: 8, lineHeight: 1.45,
                  }}>
                    {field.label}
                    {field.required && <span style={{ color: 'var(--danger-text)' }}> *</span>}
                  </label>
                )}
                {fieldHint(field) && (
                  <div id={`${id}-hint`} style={{ fontSize: 13.5, color: 'var(--text3)', margin: '-2px 0 9px', lineHeight: 1.5 }}>
                    {fieldHint(field)}
                  </div>
                )}
                <FieldInput
                  id={id}
                  field={field}
                  value={data[field.label]}
                  onChange={v => setField(field.label, v)}
                  invalid={bad}
                  accent={field.quickReview ? buttonColour : primary}
                />
                {bad && (
                  <div id={`${id}-error`} role="alert" style={{ fontSize: 13, color: 'var(--danger-text)', marginTop: 7 }}>
                    This one is needed before you can continue.
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {error && (
          <div role="alert" style={{
            marginTop: 18, padding: '12px 14px', borderRadius: 12,
            background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)',
            fontSize: 14, lineHeight: 1.5,
          }}>{error}</div>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
          {step > 0 && (
            <button onClick={back} style={{
              padding: '15px 20px', borderRadius: 14, border: '1.5px solid var(--border)',
              background: 'var(--surface)', color: 'var(--text2)', fontSize: 15.5, fontWeight: 700,
              cursor: 'pointer', fontFamily: 'inherit',
            }}>Back</button>
          )}
          <button
            onClick={isLast ? submit : next}
            disabled={status === 'submitting'}
            style={{
              flex: 1, padding: '16px', borderRadius: 14, border: 'none',
              background: status === 'submitting' ? 'var(--text-faint)' : buttonColour,
              color: '#fff', fontSize: 16.5, fontWeight: 800,
              cursor: status === 'submitting' ? 'wait' : 'pointer', fontFamily: 'inherit',
              boxShadow: status === 'submitting' ? 'none' : `0 10px 26px -12px ${primary}`,
            }}
          >
            {status === 'submitting' ? 'Sending…' : isLast ? (quick ? 'Send feedback' : 'Submit') : 'Continue'}
          </button>
        </div>
      </Card>
    </Shell>
  )
}

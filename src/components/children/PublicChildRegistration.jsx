import React, { useState, useEffect, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import {
  GENDERS, ETHNICITY_GROUPS, RELIGIONS, LANGUAGES, YEAR_GROUPS, ANSWERS, CIRCUMSTANCES, yearGroupFor, tidyPostcode,
} from '../../lib/youngPersonFields'
import { inviteSessionId, inviteIsSelf, sessionWhen } from '../registers/inviteLinks'
import { audiencePalette } from '../shared/signupQr'
import { privacyUrl } from '../../lib/privacyLink'

const ORG_SLUG = window.location.pathname.split('/register-child/')[1]?.split('/').filter(Boolean)[0]

const MAX_CHILDREN = 10

const inp = { width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 14, fontFamily: 'inherit', outline: 'none', background: 'var(--surface)' }
const label = { fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', display: 'block', marginBottom: 5 }
const section = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '20px 22px', marginBottom: 16 }
const sectionTitle = { fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 14 }

function Field({ children }) {
  return <div style={{ marginBottom: 14 }}>{children}</div>
}

const uid = () => Math.random().toString(36).slice(2, 9)

const londonToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())

function Select({ value, onChange, children, label: aria }) {
  return <select aria-label={aria} value={value} onChange={e => onChange(e.target.value)} style={{ ...inp, appearance: 'auto' }}>{children}</select>
}

// Yes / No / Not sure, tap again to clear. Same answers as the staff form.
function Answer({ label: text, value, onChange, primary }) {
  return (
    <div role="radiogroup" aria-label={text} style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 13.5, color: 'var(--text2)', fontWeight: 600, marginBottom: 6 }}>{text}</div>
      <div style={{ display: 'flex', border: '1.5px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
        {ANSWERS.map(([k, l], i) => {
          const on = value === k
          return (
            <button key={k} type="button" role="radio" aria-checked={on} onClick={() => onChange(on ? '' : k)}
              style={{ flex: 1, minHeight: 42, padding: '0 8px', border: 'none', borderLeft: i ? '1px solid var(--border)' : 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700,
                background: on ? primary : 'var(--surface)', color: on ? '#fff' : 'var(--text2)' }}>
              {k === 'not_sure' ? 'Not sure' : l}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const blankChild = () => ({
  key: uid(),
  first_name: '', last_name: '', date_of_birth: '', school: '', year_group: '',
  gender: '', pronouns: '', ethnicity: '', first_language: '', religion: '',
  disability: '', free_school_meals: '', young_carer: '', looked_after: '', sen: '',
  allergies: '', medical_notes: '', has_asthma: false, has_diabetes: false,
  takes_medication: false, medication_details: '', has_epipen: false,
  has_behaviour_plan: false, behaviour_plan_notes: '',
  travel_consent: false, consent_photo_internal: false, consent_photo_public: false,
  consent_trip: false, consent_medical: false, consent_data_sharing: false,
  authorised_collectors: '',
  notes: '',
})

const CONSENTS = [
  ['travel_consent', 'This child can travel home independently'],
  ['consent_photo_internal', 'I consent to photos being taken for the organisation\'s own use (displays, reports and records)'],
  ['consent_photo_public', 'I consent to photos being used publicly (website, social media and publicity)'],
  ['consent_trip', 'I consent to this child taking part in off-site trips'],
  ['consent_medical', 'I consent to staff administering basic first aid / emergency medical treatment if needed'],
  ['consent_data_sharing', 'I consent to my data being shared with relevant partner organisations where necessary'],
]

export const RELATIONSHIPS = ['Mother', 'Father', 'Carer', 'Guardian', 'Other']

// The 18-and-over version (&self=1): the same consents, said by the person
// about themselves. Travelling home alone is not asked of an adult.
const SELF_CONSENTS = [
  ['consent_photo_internal', 'I consent to photos of me being taken for the organisation\'s own use (displays, reports and records)'],
  ['consent_photo_public', 'I consent to photos of me being used publicly (website, social media and publicity)'],
  ['consent_trip', 'I consent to taking part in off-site trips'],
  ['consent_medical', 'I consent to staff giving me basic first aid / emergency medical treatment if needed'],
  ['consent_data_sharing', 'I consent to my data being shared with relevant partner organisations where necessary'],
]

/** Whole years old on `today` (YYYY-MM-DD), or null. */
export function ageOn(dob, today) {
  if (!dob || !today) return null
  const [y, m, d] = dob.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  if (!y || !ty) return null
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0)
}

const MEDICAL_FLAGS = [
  ['has_asthma', 'Has asthma'], ['has_diabetes', 'Has diabetes'],
  ['takes_medication', 'Takes regular medication'], ['has_epipen', 'Carries an EpiPen'],
  ['has_behaviour_plan', 'Has a support / behaviour plan'],
]

// One child's whole record: details, medical, consents.
//
// Consents live here rather than being asked once for the family, because a
// parent can reasonably allow photographs of one child and not another, and
// consent has to be given per person rather than inherited from a sibling.
// Nothing here is ever pre-ticked from a previous child for the same reason.
function ChildCard({ child, index, total, primary, open, today, onToggle, onChange, onRemove, self = false, adultSignupUrl = null }) {
  const set = (k, v) => onChange({ ...child, [k]: v })
  const suggestedYear = yearGroupFor(child.date_of_birth, today)
  const setDob = v => {
    const next = { ...child, date_of_birth: v }
    // Fill the school year from the date of birth unless the parent chose one.
    if (!child.year_group || child.year_group === yearGroupFor(child.date_of_birth, today)) next.year_group = yearGroupFor(v, today) || ''
    onChange(next)
  }
  const name = child.first_name.trim() || `Young person ${index + 1}`
  const incomplete = !child.first_name.trim()

  const they = self ? 'you' : 'them'
  return (
    <div style={self ? undefined : { border: `1.5px solid ${open ? primary : 'var(--border)'}`, borderRadius: 14, marginBottom: 12, background: 'var(--surface)', overflow: 'hidden' }}>
      {!self && <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px' }}>
        <button type="button" onClick={onToggle} aria-expanded={open}
          style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
          <span style={{
            width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center',
            justifyContent: 'center', fontSize: 12, fontWeight: 800,
            background: incomplete ? 'var(--border-soft)' : 'var(--org-a10)', color: incomplete ? 'var(--text-faint)' : 'var(--org-ink)',
          }}>{index + 1}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
            {incomplete && <span style={{ display: 'block', fontSize: 11.5, color: 'var(--warn-text)', marginTop: 1 }}>Needs a first name</span>}
          </span>
          <span style={{ color: 'var(--text-faint)', fontSize: 13 }}>{open ? '▲' : '▼'}</span>
        </button>
        {total > 1 && (
          <button type="button" onClick={onRemove} aria-label={`Remove ${name}`}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-faint)', fontSize: 15, padding: 4 }}><Icon name="✕" /></button>
        )}
      </div>}

      {(open || self) && (
        <div style={self ? undefined : { padding: '4px 16px 18px', borderTop: '1px solid var(--border-soft)' }}>
          {/* Asked on the first step when someone signs themselves up. */}
          {!self && <>
          <div style={{ ...sectionTitle, marginTop: 14, fontSize: 13 }}>About them</div>
          <Field><label style={label}>First name *</label><input style={inp} value={child.first_name} onChange={e => set('first_name', e.target.value)} /></Field>
          <Field><label style={label}>Last name</label><input style={inp} value={child.last_name} onChange={e => set('last_name', e.target.value)} /></Field>
          <Field>
            <label style={label}>Date of birth</label>
            <input type="date" max={today} style={inp} value={child.date_of_birth} onChange={e => setDob(e.target.value)} />
            {adultSignupUrl && (ageOn(child.date_of_birth, today) ?? 0) >= 18 && (
              <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 6, lineHeight: 1.45 }}>
                This date of birth is 18 or over. If they are registering themselves, they should use the{' '}
                <a href={adultSignupUrl} style={{ color: 'var(--org-ink)', fontWeight: 800 }}>adult participant form (18+)</a>{' '}
                instead — no parent or carer details needed.
              </div>
            )}
          </Field>
          <Field><label style={label}>School or college</label><input style={inp} value={child.school} onChange={e => set('school', e.target.value)} /></Field>
          <Field>
            <label style={label}>School year</label>
            <Select label="School year" value={child.year_group} onChange={v => set('year_group', v)}>
              <option value="">Choose…</option>
              {YEAR_GROUPS.map(y => <option key={y} value={y}>{y}</option>)}
            </Select>
            {suggestedYear && child.year_group === suggestedYear && <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 4 }}>Worked out from their date of birth. Change it if it's wrong.</div>}
          </Field>
          </>}

          <div style={{ ...sectionTitle, marginTop: self ? 0 : 20, fontSize: 13, marginBottom: 4 }}>A bit more about {they}</div>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 12, lineHeight: 1.5 }}>
            All optional, and every list has “Prefer not to say”. Funders ask us for these, and they only ever appear as totals in reports.
          </div>
          <Field>
            <label style={label}>Gender</label>
            <Select label="Gender" value={child.gender} onChange={v => set('gender', v)}>
              <option value="">Choose…</option>
              {GENDERS.map(g => <option key={g} value={g}>{g}</option>)}
            </Select>
          </Field>
          <Field><label style={label}>Pronouns</label><input style={inp} value={child.pronouns} onChange={e => set('pronouns', e.target.value)} placeholder="e.g. she/her" /></Field>
          <Field>
            <label style={label}>Ethnicity</label>
            <Select label="Ethnicity" value={child.ethnicity} onChange={v => set('ethnicity', v)}>
              <option value="">Choose…</option>
              {ETHNICITY_GROUPS.map(([group, list]) => (
                <optgroup key={group} label={group}>{list.map(e => <option key={e} value={e}>{e}</option>)}</optgroup>
              ))}
              <option value="Prefer not to say">Prefer not to say</option>
            </Select>
          </Field>
          <Field><label style={label}>First language</label><input style={inp} list="reg-languages" value={child.first_language} onChange={e => set('first_language', e.target.value)} placeholder="Choose or type" /></Field>
          <Field>
            <label style={label}>Religion or belief</label>
            <Select label="Religion or belief" value={child.religion} onChange={v => set('religion', v)}>
              <option value="">Choose…</option>
              {RELIGIONS.map(r => <option key={r} value={r}>{r}</option>)}
            </Select>
          </Field>
          {/* Free school meals, young carer and looked after are about children. */}
          {CIRCUMSTANCES.filter(([k]) => !self || k === 'disability').map(([k, l]) => <Answer key={k} label={l} value={child[k]} onChange={v => set(k, v)} primary={primary} />)}

          <div style={{ ...sectionTitle, marginTop: 20, fontSize: 13 }}>Medical &amp; support needs</div>
          <Field><label style={label}>Allergies</label><input style={inp} value={child.allergies} onChange={e => set('allergies', e.target.value)} placeholder="e.g. Peanuts, tree nuts — leave blank if none" /></Field>
          <Field><label style={label}>Medical notes</label><textarea style={{ ...inp, minHeight: 60, resize: 'vertical' }} value={child.medical_notes} onChange={e => set('medical_notes', e.target.value)} /></Field>
          {MEDICAL_FLAGS.map(([k, l]) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--text2)', marginBottom: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={child[k]} onChange={e => set(k, e.target.checked)} /> {l}
            </label>
          ))}
          {child.takes_medication && <Field><label style={label}>Medication details</label><textarea style={{ ...inp, minHeight: 50, resize: 'vertical' }} value={child.medication_details} onChange={e => set('medication_details', e.target.value)} /></Field>}
          {child.has_behaviour_plan && <Field><label style={label}>Support plan notes</label><textarea style={{ ...inp, minHeight: 50, resize: 'vertical' }} value={child.behaviour_plan_notes} onChange={e => set('behaviour_plan_notes', e.target.value)} /></Field>}
          <Field><label style={label}>Special educational needs (SEN)</label><input style={inp} value={child.sen} onChange={e => set('sen', e.target.value)} placeholder="e.g. EHCP for autism. Leave blank if none" /></Field>
          {self && <Field><label style={label}>School, college or work</label><input style={inp} value={child.school} onChange={e => set('school', e.target.value)} /></Field>}

          <div style={{ ...sectionTitle, marginTop: 20, fontSize: 13 }}>Permissions &amp; consents</div>
          {!self && <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 12, lineHeight: 1.5 }}>
            These are asked separately for each young person — they aren't copied between siblings.
          </div>}
          {(self ? SELF_CONSENTS : CONSENTS).map(([k, l]) => (
            <label key={k} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, color: 'var(--text2)', marginBottom: 12, cursor: 'pointer', lineHeight: 1.4 }}>
              <input type="checkbox" checked={child[k]} onChange={e => set(k, e.target.checked)} style={{ marginTop: 2 }} /> {l}
            </label>
          ))}
          {!self && (
            <Field>
              <label style={label}>Who else may collect this child? (optional)</label>
              <input style={inp} value={child.authorised_collectors} onChange={e => set('authorised_collectors', e.target.value)} placeholder="e.g. Grandmother, Jane Lee" />
              <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 4 }}>Names of people you allow to collect them from sessions, other than you.</div>
            </Field>
          )}
          <Field><label style={label}>Anything else we should know about {they}?</label><textarea style={{ ...inp, minHeight: 60, resize: 'vertical' }} value={child.notes} onChange={e => set('notes', e.target.value)} /></Field>
        </div>
      )}
    </div>
  )
}

// News and events, kept apart from the messages the organisation needs to
// send about sessions. Never pre-ticked.
function MarketingTick({ family, setF, org }) {
  return (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, color: 'var(--text2)', marginTop: 6, cursor: 'pointer', lineHeight: 1.4, minHeight: 44 }}>
      <input type="checkbox" checked={family.marketing_consent} onChange={e => setF('marketing_consent', e.target.checked)} style={{ marginTop: 2 }} />
      <span>Keep me updated with news and events from {org.name} (optional — this is separate from messages about sessions)</span>
    </label>
  )
}

// Also rendered inside the app by HandoverRegistration, when staff hand their
// own phone to a parent. Then the slug comes in as a prop (the URL is the
// app's, not /register-child/...) and the thank-you screen offers the next
// family a fresh form instead of leaving the last one's answers on screen.
export default function PublicChildRegistration({ slug: slugProp, onRegisterAnother } = {}) {
  const slug = slugProp || ORG_SLUG
  const [org, setOrg] = useState(undefined) // undefined = loading, null = not found
  const [step, setStep] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const today = useMemo(londonToday, [])
  // The 18-and-over link (&self=1): the person fills it in about themselves,
  // one person, no parent. A phone handed over in the app is never this.
  const self = useMemo(() => !onRegisterAnother && inviteIsSelf(typeof window !== 'undefined' ? window.location.search : ''), [onRegisterAnother])

  // Shared across every child on this form.
  const [family, setFamily] = useState({
    parent_name: '', parent_relationship: '', parent_relationship_other: '',
    parent_phone: '', parent_email: '', address: '', postcode: '',
    emergency_contact_name: '', emergency_contact_phone: '',
    marketing_consent: false,
  })
  const setF = (k, v) => setFamily(f => ({ ...f, [k]: v }))

  const [children, setChildren] = useState([blankChild()])
  const [openKey, setOpenKey] = useState(null)

  useEffect(() => { setOpenKey(children[0]?.key || null) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!slug) { setOrg(null); return }
    // Public-safe view -- no auth context here (parent registration form).
    supabase.from('organisations_public').select('id, name, slug, logo_url, primary_color, secondary_color, privacy_url')
      .eq('slug', slug).maybeSingle().then(({ data }) => setOrg(data || null))
  }, [slug])

  // A link from a register's Invite names one session (?s=<id>). Shown at the
  // top and sent with the form, so approving it puts them on that register.
  // A session that has closed, or a link that is not one, is simply ignored.
  const [forSession, setForSession] = useState(null)
  useEffect(() => {
    // A phone handed over in the app (onRegisterAnother) is not on a link.
    const id = onRegisterAnother ? null : inviteSessionId(window.location.search)
    if (!slug || !id) return undefined
    let live = true
    supabase.rpc('public_session_for_signup', { p_org_slug: slug, p_session_id: id })
      .then(({ data, error }) => { if (live && !error && data?.id) setForSession(data) })
    return () => { live = false }
  }, [slug, onRegisterAnother])

  const primary = org?.primary_color || '#1B9AAA'
  const secondary = org?.secondary_color || '#123B30'

  const updateChild = (i, next) => setChildren(cs => cs.map((c, j) => (j === i ? next : c)))
  const removeChild = (i) => setChildren(cs => cs.filter((_, j) => j !== i))
  const addChild = () => {
    if (children.length >= MAX_CHILDREN) return
    const c = blankChild()
    setChildren(cs => [...cs, c])
    setOpenKey(c.key)
  }

  const namedChildren = children.filter(c => c.first_name.trim())
  const me = children[0]
  const setMe = (k, v) => updateChild(0, { ...me, [k]: v })
  const myAge = ageOn(me.date_of_birth, today)
  const tooYoung = self && myAge !== null && myAge < 18

  const emergencyOk = family.emergency_contact_name.trim().length > 0 && family.emergency_contact_phone.trim().length > 0
  const postcodeOk = /^[A-Za-z]{1,2}\d[A-Za-z\d]?\s*\d[A-Za-z]{2}$/.test(family.postcode.trim())
    || family.postcode.trim().toUpperCase() === 'GIR 0AA'
  const addressOk = family.address.trim().length > 0 && postcodeOk
  const relationship = family.parent_relationship === 'Other'
    ? family.parent_relationship_other.trim()
    : family.parent_relationship
  const canContinue = () => {
    if (step === 1 && self) return me.first_name.trim().length > 0 && myAge !== null && myAge >= 18 && !!(family.parent_phone.trim() || family.parent_email.trim()) && emergencyOk && addressOk
    if (step === 1) return family.parent_name.trim().length > 0 && relationship.length > 0 && (family.parent_phone.trim() || family.parent_email.trim()) && emergencyOk && addressOk
    if (step === 2) return namedChildren.length > 0 && namedChildren.length === children.length
    return true
  }

  const submit = async () => {
    setSubmitting(true)
    setError('')
    const { error: err } = await supabase.rpc('submit_child_registrations', {
      p_org_slug: org.slug,
      // Signing up themselves: their own name and contact go in the contact
      // fields, which staff see as "Contact" for anyone 18 or over.
      p_parent_name: self ? `${me.first_name} ${me.last_name}`.trim() : family.parent_name.trim(),
      p_parent_phone: family.parent_phone || null,
      p_parent_email: family.parent_email || null,
      p_emergency_contact_name: family.emergency_contact_name || null,
      p_emergency_contact_phone: family.emergency_contact_phone || null,
      // `key` is a React list key and has no business being sent.
      // The home address is asked once and saved on every child, like the
      // parent's contact details.
      p_children: children.map(({ key, ...rest }) => ({
        ...rest,
        parent_relationship: self ? '' : relationship,
        marketing_consent: family.marketing_consent,
        ...(self ? { self_registered: true, travel_consent: true, year_group: '' } : {}),
        address: family.address.trim(),
        postcode: family.postcode ? tidyPostcode(family.postcode) || '' : '',
      })),
      ...(forSession ? { p_session_id: forSession.id } : {}),
    })
    setSubmitting(false)
    if (err) {
      // The function raises readable messages for the things a parent can
      // actually fix (a bad date, a name left blank, the 10-child cap), so
      // show those rather than burying them under a generic apology.
      setError(err.message || "Something went wrong submitting this — please try again, or contact the organisation directly.")
      return
    }
    setDone(true)
  }

  if (org === undefined) return <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-faint)', fontFamily: 'system-ui' }}>Loading…</div>
  if (org === null) return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'system-ui', textAlign: 'center', padding: 20 }}>
      <div><div style={{ fontSize: 40, marginBottom: 10 }}><Icon name="🔍" /></div><div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text2)' }}>We couldn't find that organisation's registration page.</div></div>
    </div>
  )

  if (done) {
    if (self) {
      return (
        <div style={{ minHeight: '100dvh', background: 'var(--surface2)', fontFamily: 'system-ui, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'var(--surface)', borderRadius: 20, padding: 40, maxWidth: 460, textAlign: 'center', boxShadow: '0 20px 60px rgba(15,23,42,0.08)' }}>
            <div style={{ fontSize: 46, marginBottom: 14 }}><Icon name="✅" /></div>
            <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>You're signed up</div>
            <div style={{ fontSize: 14, color: 'var(--text3)', lineHeight: 1.5 }}>
              Thanks {me.first_name.trim()} — your details have been sent to {org.name} for review{forSession ? `, for ${forSession.title}` : ''}. They'll be in touch once they've been approved.
            </div>
          </div>
        </div>
      )
    }
    const names = children.map(c => c.first_name.trim()).filter(Boolean)
    const list = names.length === 1
      ? `${names[0]}'s details have`
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}'s details have`
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--surface2)', fontFamily: 'system-ui, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ background: 'var(--surface)', borderRadius: 20, padding: 40, maxWidth: 460, textAlign: 'center', boxShadow: '0 20px 60px rgba(15,23,42,0.08)' }}>
          <div style={{ fontSize: 46, marginBottom: 14 }}><Icon name="✅" /></div>
          <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>
            {names.length > 1 ? `${names.length} registrations received` : 'Registration received'}
          </div>
          <div style={{ fontSize: 14, color: 'var(--text3)', lineHeight: 1.5 }}>
            Thanks — {list} been sent to {org.name} for review{forSession ? `, for ${forSession.title}` : ''}. They'll be in touch once they've been approved.
          </div>
          {onRegisterAnother && (
            <>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginTop: 18 }}>Please hand the phone back.</div>
              <button onClick={onRegisterAnother} style={{ marginTop: 16, minHeight: 46, padding: '0 22px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }}>
                Register another family
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  // The audience colour matches the QR sheet and poster for this form:
  // sky blue for a young person, violet for an adult participant.
  const audience = audiencePalette(self ? 'adult' : 'child')
  const switchLink = { color: '#fff', fontSize: 13, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3, display: 'inline-block', padding: '4px 6px' }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--surface2)', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`, padding: '28px 20px', color: '#fff', textAlign: 'center', borderBottom: `6px solid ${audience.base}` }}>
        {org.logo_url && <img src={org.logo_url} alt="" style={{ width: 52, height: 52, borderRadius: 14, objectFit: 'contain', background: 'var(--logo-backdrop)', padding: 6, boxSizing: 'border-box', marginBottom: 10 }} />}
        <div style={{ fontSize: 20, fontWeight: 900 }}>{org.name}</div>
        <div style={{ fontSize: 13.5, opacity: 0.85, marginTop: 2 }}>{self ? 'Adult participant sign-up · 18 or over' : 'Register a young person'}</div>
        {/* Say plainly who this form is for — someone who scanned the wrong
            QR code at a busy session should know within a second, and have
            the other form one tap away. */}
        <div style={{ display: 'inline-block', marginTop: 12, padding: '8px 14px', borderRadius: 99, background: audience.base, color: audience.onBase, border: `1px solid ${audience.dark}`, fontSize: 13, fontWeight: 800 }}>
          {self ? "You're signing up as an adult participant (18+)" : "You're signing up as a parent or carer registering a young person"}
        </div>
        {/* Every form links to the other two, so scanning the wrong code
            at a busy session is one tap to put right. A phone handed over
            in the app stays on the young-person form staff opened. */}
        {!onRegisterAnother && (
          <div style={{ marginTop: 8 }}>
            {self ? (
              <a href={`/register-child/${org.slug}`} style={switchLink}>
                Registering a young person instead? Switch to that form →
              </a>
            ) : (
              <a href={`/register-child/${org.slug}?self=1`} style={switchLink}>
                Signing up yourself (18 or over)? Switch to the adult participant form →
              </a>
            )}
            <br />
            <a href={`/register-volunteer/${org.slug}`} style={switchLink}>
              Want to volunteer instead? Switch to the volunteer form →
            </a>
          </div>
        )}
        {forSession && (
          <div data-testid="signup-session" style={{ display: 'inline-block', marginTop: 12, padding: '8px 14px', borderRadius: 12, background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.35)', fontSize: 13.5, lineHeight: 1.4 }}>
            <div style={{ fontWeight: 900 }}>Signing up for {forSession.title}</div>
            {sessionWhen(forSession) && <div style={{ opacity: 0.9 }}>{sessionWhen(forSession)}</div>}
          </div>
        )}
      </div>

      <div style={{ maxWidth: 560, margin: '0 auto', padding: '24px 16px 60px' }}>
        <div style={{ display: 'flex', gap: 6, marginBottom: 18 }}>
          {['Your details', self ? 'About you' : 'Young people', 'Review'].map((s, i) => (
            <div key={s} style={{ flex: 1, textAlign: 'center' }}>
              <div style={{ height: 4, borderRadius: 99, background: step > i ? primary : 'var(--border)', marginBottom: 5 }} />
              <div style={{ fontSize: 10, fontWeight: 700, color: step === i + 1 ? 'var(--org-ink)' : 'var(--text-faint)' }}>{s}</div>
            </div>
          ))}
        </div>

        {/* STEP 1 (18 or over) — the person themselves */}
        {step === 1 && self && (
          <div style={section}>
            <div style={sectionTitle}>Your details</div>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 16, lineHeight: 1.5 }}>
              This form is for adult participants aged 18 or over registering themselves — no parent or carer details needed. If you're under 18, please ask a parent or carer to fill in the young person form for you.
            </div>
            <Field><label htmlFor="me-first" style={label}>First name *</label><input id="me-first" style={inp} autoComplete="given-name" value={me.first_name} onChange={e => setMe('first_name', e.target.value)} /></Field>
            <Field><label htmlFor="me-last" style={label}>Last name</label><input id="me-last" style={inp} autoComplete="family-name" value={me.last_name} onChange={e => setMe('last_name', e.target.value)} /></Field>
            <Field>
              <label htmlFor="me-dob" style={label}>Date of birth *</label>
              <input id="me-dob" type="date" max={today} style={inp} autoComplete="bday" value={me.date_of_birth} onChange={e => setMe('date_of_birth', e.target.value)} />
              {tooYoung && <div role="alert" style={{ fontSize: 12, color: 'var(--danger-text)', marginTop: 5, fontWeight: 600 }}>You need to be 18 or over to sign yourself up. Please ask a parent or carer to fill in the form for you.</div>}
            </Field>
            <Field><label htmlFor="me-phone" style={label}>Mobile</label><input id="me-phone" type="tel" style={inp} autoComplete="tel" value={family.parent_phone} onChange={e => setF('parent_phone', e.target.value)} /></Field>
            <Field><label htmlFor="me-email" style={label}>Email</label><input id="me-email" type="email" style={inp} autoComplete="email" value={family.parent_email} onChange={e => setF('parent_email', e.target.value)} /></Field>
            <div style={{ fontSize: 11.5, color: 'var(--text3)', margin: '-6px 0 12px' }}>A mobile number or an email, so {org.name} can reach you.</div>
            <Field><label style={label}>Home address *</label><input style={inp} autoComplete="street-address" value={family.address} onChange={e => setF('address', e.target.value)} placeholder="House number and street" /></Field>
            <Field><label style={label}>Postcode *</label><input style={{ ...inp, textTransform: 'uppercase' }} autoComplete="postal-code" value={family.postcode} onChange={e => setF('postcode', e.target.value)} /></Field>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', margin: '6px 0 10px', lineHeight: 1.5 }}>
              <strong style={{ color: 'var(--text2)' }}>Emergency contact *:</strong> someone we can reach in an emergency if something happens to you at a session.
            </div>
            <Field><label style={label}>Emergency contact name *</label><input style={inp} value={family.emergency_contact_name} onChange={e => setF('emergency_contact_name', e.target.value)} /></Field>
            <Field><label style={label}>Emergency contact phone *</label><input type="tel" style={inp} value={family.emergency_contact_phone} onChange={e => setF('emergency_contact_phone', e.target.value)} /></Field>
            <MarketingTick family={family} setF={setF} org={org} />
          </div>
        )}

        {/* STEP 1 — asked once for the whole family */}
        {step === 1 && !self && (
          <div style={section}>
            <div style={sectionTitle}>Your details</div>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 16, lineHeight: 1.5 }}>
              You only need to fill these in once, however many young people you're registering.
            </div>
            <Field><label style={label}>Parent / carer name *</label><input style={inp} value={family.parent_name} onChange={e => setF('parent_name', e.target.value)} /></Field>
            <Field>
              <label style={label}>Your relationship to the young person *</label>
              <Select label="Your relationship to the young person" value={family.parent_relationship} onChange={v => setF('parent_relationship', v)}>
                <option value="">Choose…</option>
                {RELATIONSHIPS.map(r => <option key={r} value={r}>{r}</option>)}
              </Select>
            </Field>
            {family.parent_relationship === 'Other' && (
              <Field><label style={label}>Please say how you are related *</label><input style={inp} value={family.parent_relationship_other} onChange={e => setF('parent_relationship_other', e.target.value)} placeholder="e.g. Aunt, foster carer, social worker" /></Field>
            )}
            <Field><label style={label}>Phone</label><input type="tel" style={inp} value={family.parent_phone} onChange={e => setF('parent_phone', e.target.value)} /></Field>
            <Field><label style={label}>Email</label><input type="email" style={inp} value={family.parent_email} onChange={e => setF('parent_email', e.target.value)} /></Field>
            <Field><label style={label}>Home address *</label><input style={inp} autoComplete="street-address" value={family.address} onChange={e => setF('address', e.target.value)} placeholder="House number and street" /></Field>
            <Field><label style={label}>Postcode *</label><input style={{ ...inp, textTransform: 'uppercase' }} autoComplete="postal-code" value={family.postcode} onChange={e => setF('postcode', e.target.value)} /></Field>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', margin: '6px 0 10px', lineHeight: 1.5 }}>
              <strong style={{ color: 'var(--text2)' }}>Emergency contact *:</strong> someone we can reach in an emergency if something happens at a session and we can't reach you. Please choose someone other than you.
            </div>
            <Field><label style={label}>Emergency contact name *</label><input style={inp} value={family.emergency_contact_name} onChange={e => setF('emergency_contact_name', e.target.value)} /></Field>
            <Field><label style={label}>Emergency contact phone *</label><input type="tel" style={inp} value={family.emergency_contact_phone} onChange={e => setF('emergency_contact_phone', e.target.value)} /></Field>
            <MarketingTick family={family} setF={setF} org={org} />
          </div>
        )}

        {/* STEP 2 (18 or over) — about you */}
        {step === 2 && self && (
          <div style={section}>
            <div style={sectionTitle}>About you</div>
            <ChildCard self child={me} index={0} total={1} primary={primary} open today={today}
              onToggle={() => {}} onChange={next => updateChild(0, next)} onRemove={() => {}} />
            <datalist id="reg-languages">{LANGUAGES.map(l => <option key={l} value={l} />)}</datalist>
          </div>
        )}

        {/* STEP 2 — one card per child */}
        {step === 2 && !self && (
          <div>
            <div style={{ ...section, paddingBottom: 8 }}>
              <div style={sectionTitle}>Who are you registering?</div>
              <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 16, lineHeight: 1.5 }}>
                Add each young person below. Tap a name to fill in their details, medical needs and consents.
              </div>

              {children.map((c, i) => (
                <ChildCard
                  key={c.key}
                  child={c}
                  index={i}
                  total={children.length}
                  primary={primary}
                  open={openKey === c.key}
                  today={today}
                  onToggle={() => setOpenKey(k => (k === c.key ? null : c.key))}
                  onChange={next => updateChild(i, next)}
                  onRemove={() => removeChild(i)}
                  adultSignupUrl={onRegisterAnother ? null : `/register-child/${org.slug}?self=1`}
                />
              ))}

              <datalist id="reg-languages">{LANGUAGES.map(l => <option key={l} value={l} />)}</datalist>

              {children.length < MAX_CHILDREN ? (
                <button type="button" onClick={addChild} style={{
                  width: '100%', padding: '13px', borderRadius: 11, marginBottom: 14,
                  border: `1.5px dashed ${primary}`, background: 'transparent', color: 'var(--org-ink)',
                  fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit',
                }}>+ Add another young person</button>
              ) : (
                <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 14 }}>
                  That's the maximum of {MAX_CHILDREN} on one form. Please submit any others separately.
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 3 — review */}
        {step === 3 && (
          <div style={section}>
            <div style={sectionTitle}>Review before submitting</div>

            <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Your details</div>
            {[
              self ? ['Name', `${me.first_name} ${me.last_name}`.trim()] : ['Parent / carer', family.parent_name],
              ...(self ? [] : [['Relationship', relationship]]),
              ...(self ? [['Date of birth', me.date_of_birth]] : []),
              ['Contact', [family.parent_phone, family.parent_email].filter(Boolean).join(' · ')],
              ['Address', [family.address.trim(), family.postcode ? tidyPostcode(family.postcode) : ''].filter(Boolean).join(', ')],
              ['Emergency contact', [family.emergency_contact_name, family.emergency_contact_phone].filter(Boolean).join(' · ')],
              ['News and events', family.marketing_consent ? 'Yes, keep me updated' : ''],
            ].map(([k, v]) => v ? (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--border-soft)', fontSize: 13 }}>
                <span style={{ color: 'var(--text3)' }}>{k}</span><span style={{ fontWeight: 700, color: 'var(--text)', textAlign: 'right' }}>{v}</span>
              </div>
            ) : null)}

            {children.map((c, i) => (
              <div key={c.key} style={{ marginTop: 20 }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
                  {self ? 'About you' : `Young person ${i + 1}`}
                </div>
                {[
                  ...(self ? [] : [['Name', `${c.first_name} ${c.last_name}`.trim()], ['Date of birth', c.date_of_birth]]),
                  [self ? 'School, college or work' : 'School', c.school],
                  ...(self ? [] : [['School year', c.year_group]]),
                  ['About them', [c.gender, c.pronouns, c.ethnicity, c.first_language, c.religion].filter(Boolean).join(' · ')],
                  ...CIRCUMSTANCES.filter(([k]) => !self || k === 'disability').map(([k, l]) => [l, (ANSWERS.find(([a]) => a === c[k]) || [])[1]]),
                  ...(self ? [] : [['May collect', c.authorised_collectors]]),
                  ['Allergies', c.allergies || 'None recorded'],
                  ['SEN', c.sen],
                  ['Consents given', (self ? SELF_CONSENTS : CONSENTS).filter(([k]) => c[k]).length
                    ? (self ? SELF_CONSENTS : CONSENTS).filter(([k]) => c[k]).map(([k]) => ({
                        consent_photo_internal: 'Photos (internal)', consent_photo_public: 'Photos (public)',
                        consent_trip: 'Trips', consent_medical: 'Medical',
                        consent_data_sharing: 'Data sharing', travel_consent: 'Independent travel',
                      })[k]).join(', ')
                    : 'None selected'],
                ].map(([k, v]) => v ? (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--border-soft)', fontSize: 13 }}>
                    <span style={{ color: 'var(--text3)' }}>{k}</span><span style={{ fontWeight: 700, color: 'var(--text)', textAlign: 'right' }}>{v}</span>
                  </div>
                ) : null)}
              </div>
            ))}

            {error && <div style={{ marginTop: 14, color: 'var(--danger-text)', fontSize: 12.5, fontWeight: 600 }}>{error}</div>}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          {step > 1 && <button onClick={() => setStep(s => s - 1)} style={{ flex: 1, padding: '13px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}><Icon name="←" /> Back</button>}
          {step < 3 ? (
            <button onClick={() => canContinue() && setStep(s => s + 1)} disabled={!canContinue()}
              style={{ flex: 2, padding: '13px', borderRadius: 10, border: 'none', background: canContinue() ? primary : 'var(--text-faint)', color: '#fff', fontWeight: 800, fontSize: 14, cursor: canContinue() ? 'pointer' : 'default' }}>
              Continue →
            </button>
          ) : (
            <button onClick={submit} disabled={submitting}
              style={{ flex: 2, padding: '13px', borderRadius: 10, border: 'none', background: primary, color: '#fff', fontWeight: 800, fontSize: 14, cursor: submitting ? 'default' : 'pointer', opacity: submitting ? 0.7 : 1 }}>
              {submitting ? 'Submitting…' : self ? 'Sign me up' : `Submit ${children.length > 1 ? `${children.length} registrations` : 'registration'}`}
            </button>
          )}
        </div>

        {step === 2 && children.length > namedChildren.length && (
          <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--warn-text)', marginTop: 10 }}>
            Every young person needs at least a first name before you can continue.
          </div>
        )}

        <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text3)', marginTop: 16 }}>
          <a href={privacyUrl(org)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--org-ink)', fontWeight: 700, display: 'inline-block', padding: '6px 8px' }}>How we use your information</a>
        </div>
        <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-faint)', marginTop: 4 }}><Icon name="🔒" /> Your information is sent securely and only visible to {org.name}.</div>
        <div style={{ textAlign: 'center', fontSize: 10.5, color: 'var(--text-faint)', marginTop: 6 }}>Powered by LaunchSession</div>
      </div>
    </div>
  )
}

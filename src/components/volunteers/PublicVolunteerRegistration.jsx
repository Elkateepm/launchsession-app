import React, { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { jurisdictionFor, localiseVetting } from '../../lib/jurisdiction'
import Icon from '../../lib/icons'
import { audiencePalette } from '../shared/signupQr'
import { privacyUrl } from '../../lib/privacyLink'
import { ageOn } from '../children/PublicChildRegistration'
import { ETHNICITY_GROUPS } from '../../lib/youngPersonFields'
import { applyBrandPalette } from '../../lib/brandColors'
import { applyBrandTheme } from '../../lib/brandTheme'

const ORG_SLUG = window.location.pathname.split('/register-volunteer/')[1]?.split('/').filter(Boolean)[0]

// The form wears the organisation's brand. Its colours arrive as the --org-*
// variables, set when the organisation loads (as the Volunteer Portal does):
// --org-solid with --org-on-solid is the fill and text pair that stays
// readable, and --org-ink is brand-coloured text that passes on white.
const inp = { width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 12, border: '1.5px solid var(--border)', fontSize: 14, fontFamily: 'inherit', outline: 'none', background: 'var(--surface)', color: 'var(--text)', transition: 'border-color .15s ease, box-shadow .15s ease' }
const label = { fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', display: 'block', marginBottom: 5 }
const pill = (active) => ({ minHeight: 44, padding: '8px 14px', borderRadius: 99, border: `1.5px solid ${active ? 'var(--org-solid)' : 'var(--border)'}`, background: active ? 'var(--org-solid)' : 'var(--surface)', color: active ? 'var(--org-on-solid)' : 'var(--text2)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' })
const pageBg = 'linear-gradient(180deg, var(--org-a10) 0%, transparent 420px), var(--surface2)'
const cardFrame = { background: 'var(--surface)', border: '1px solid var(--org-a20)', borderRadius: 20, overflow: 'hidden', boxShadow: '0 24px 48px -32px var(--org-a60)' }

// Focus and hover in the brand colour: inline styles can't say :focus.
const BRAND_CSS = `
.pvr-field:focus { border-color: var(--org-solid) !important; box-shadow: 0 0 0 3px var(--org-a20); }
.pvr-pill:hover { border-color: var(--org-solid) !important; }
.pvr-pill:focus-visible, .pvr-btn:focus-visible { outline: 3px solid var(--org-a35); outline-offset: 2px; }
.pvr-btn { transition: transform .15s ease, filter .15s ease; }
.pvr-btn:not(:disabled):hover { filter: brightness(1.06); transform: translateY(-1px); }
@media (prefers-reduced-motion: reduce) { .pvr-field, .pvr-btn { transition: none; } .pvr-btn:not(:disabled):hover { transform: none; } }
`

const STEPS_TOTAL = 5

// One step of the form as a card in the organisation's colours: a stripe of
// its two brand colours, its logo, and which step this is.
function BrandCard({ org, stripe, step, title, children }) {
  return (
    <section aria-labelledby="pvr-card-title" style={{ ...cardFrame, marginBottom: 16 }}>
      <div aria-hidden="true" style={{ height: 6, background: stripe }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '18px 22px 0' }}>
        {org.logo_url && <img src={org.logo_url} alt="" style={{ width: 40, height: 40, borderRadius: 12, objectFit: 'contain', background: 'var(--logo-backdrop)', padding: 4, boxSizing: 'border-box', border: '1px solid var(--org-a20)', flexShrink: 0 }} />}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--org-ink)' }}>Step {step} of {STEPS_TOTAL}</div>
          <h2 id="pvr-card-title" style={{ margin: '2px 0 0', fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em', lineHeight: 1.25 }}>{title}</h2>
        </div>
      </div>
      <div style={{ padding: '16px 22px 20px' }}>{children}</div>
    </section>
  )
}

const SKILL_OPTIONS = ['Coaching', 'First Aid', 'Driving', 'Mentoring', 'Admin & Office', 'Cooking / Catering', 'Music / Arts', 'Safeguarding Lead']
const REFERRAL_OPTIONS = ['Friend or family', 'Social media', 'Website or search', 'Poster or flyer', 'School or college', 'Volunteer centre', 'Event', 'Other']
const AVAILABILITY_OPTIONS = ['Weekday mornings', 'Weekday afternoons', 'Weekday evenings', 'Weekends', 'School holidays']

function Field({ children }) {
  return <div style={{ marginBottom: 14 }}>{children}</div>
}

// A photo of the DBS certificate: images (phone camera included) or a PDF,
// up to 10 MB, as the volunteer-dbs bucket accepts.
export const DBS_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
export const DBS_FILE_MAX = 10 * 1024 * 1024
export function dbsFileProblem(file) {
  if (!file) return ''
  if (!DBS_FILE_TYPES.includes(file.type)) return 'Please choose a photo (JPG, PNG, HEIC) or a PDF.'
  if (file.size > DBS_FILE_MAX) return 'That file is over 10 MB. Please choose a smaller photo.'
  return ''
}
function dbsFileName(applicationId, file) {
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf' }[file.type]
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('')
  return `${applicationId}/dbs-${rand}.${ext}`
}

function toggleInArray(arr, val) {
  return arr.includes(val) ? arr.filter(v => v !== val) : [...arr, val]
}

export default function PublicVolunteerRegistration() {
  const [org, setOrg] = useState(undefined) // undefined = loading, null = not found
  const vet = jurisdictionFor(org).vetting
  const [step, setStep] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const [needsVerification, setNeedsVerification] = useState(false)
  const [error, setError] = useState('')
  const [photoWarning, setPhotoWarning] = useState('')
  const [form, setForm] = useState({
    first_name: '', last_name: '', date_of_birth: '', email: '', phone: '',
    address: '', postcode: '',
    emergency_contact_name: '', emergency_contact_phone: '',
    skills: [], availability: [],
    has_dbs: '', dbs_number: '', dbs_expiry: '', dbs_file: null, notes: '',
    referral_source: '', referral_detail: '', ethnicity: '',
    marketing_consent: false,
  })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    if (!ORG_SLUG) { setOrg(null); return }
    // Public-safe view -- no auth context here (volunteer registration form).
    // '*' rather than a column list: the view holds only public-safe columns,
    // and nation/city (for DBS vs PVG wording) arrive with 20261207190000
    // without this page failing on a database that has not caught up.
    supabase.from('organisations_public').select('*')
      .eq('slug', ORG_SLUG).maybeSingle().then(({ data }) => {
        // Before the first render with the organisation, so the card never
        // shows in LaunchSession's colours first.
        if (data) { applyBrandPalette(data.primary_color || '#1B9AAA'); applyBrandTheme(data) }
        setOrg(data || null)
      })
  }, [])

  const primary = org?.primary_color || '#1B9AAA'
  const secondary = org?.secondary_color || '#123B30'
  const stripe = `linear-gradient(90deg, ${primary} 0%, ${secondary} 100%)`

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
  const age = ageOn(form.date_of_birth, today)
  const junior = age !== null && age >= 16 && age < 18
  const postcodeOk = /^[A-Za-z]{1,2}\d[A-Za-z\d]?\s*\d[A-Za-z]{2}$/.test(form.postcode.trim())
    || form.postcode.trim().toUpperCase() === 'GIR 0AA'
  const referralOk = form.referral_source.length > 0
    && (form.referral_source !== 'Other' || form.referral_detail.trim().length > 0)
  const canContinue = () => {
    if (step === 1) return form.first_name.trim().length > 0 && age !== null && age >= 16 && (form.phone.trim() || form.email.trim())
      && form.address.trim().length > 0 && postcodeOk && referralOk
    if (step === 2) return form.emergency_contact_name.trim().length > 0 && form.emergency_contact_phone.trim().length > 0
    // Step 4: they say whether they have a DBS, so "nothing filled in" is never ambiguous.
    if (step === 4) return form.has_dbs !== '' && !dbsFileProblem(form.dbs_file)
    return true
  }

  const submit = async () => {
    setSubmitting(true)
    setError('')
    const { data: applicationId, error: err } = await supabase.rpc('submit_volunteer_application', {
      p_org_slug: org.slug,
      p_first_name: form.first_name.trim(), p_last_name: form.last_name.trim() || null,
      p_email: form.email || null, p_phone: form.phone || null, p_dob: form.date_of_birth || null,
      p_emergency_contact_name: form.emergency_contact_name || null, p_emergency_contact_phone: form.emergency_contact_phone || null,
      p_skills: form.skills.length ? form.skills : null, p_availability: form.availability.length ? form.availability : null,
      p_dbs_number: form.has_dbs === 'yes' ? form.dbs_number.trim() || null : null,
      p_dbs_expiry: form.has_dbs === 'yes' ? form.dbs_expiry || null : null,
      p_dbs_status: form.has_dbs || null,
      p_referral_source: form.referral_source,
      p_referral_detail: form.referral_source === 'Other' ? form.referral_detail.trim() : null,
      p_marketing_consent: form.marketing_consent,
      p_ethnicity: form.ethnicity || null,
      p_notes: form.notes || null,
      p_address: form.address.trim() || null, p_postcode: form.postcode.trim() || null,
    })
    if (err) {
      setSubmitting(false)
      // The function raises readable messages for things the applicant can fix.
      setError(err.message || "Something went wrong submitting this — please try again, or contact the organisation directly.")
      return
    }

    // The DBS photo goes under the new application's id, which only this
    // applicant was given. A failed upload doesn't lose the application: the
    // team still see it, flagged as having no certificate on file.
    let photoNote = ''
    if (form.has_dbs === 'yes' && form.dbs_file && applicationId) {
      const path = dbsFileName(applicationId, form.dbs_file)
      const { error: upErr } = await supabase.storage.from('volunteer-dbs').upload(path, form.dbs_file, { contentType: form.dbs_file.type, upsert: false })
      const { error: attachErr } = upErr ? { error: upErr } : await supabase.rpc('attach_volunteer_dbs_certificate', { p_application_id: applicationId, p_path: path })
      if (attachErr) photoNote = `Your application is in, but the ${vet.scheme} photo didn't upload. ${org.name} may ask you for it.`
    }
    setPhotoWarning(photoNote)

    // With an email address the application lands as 'unverified' and stays
    // invisible to the organisation until the applicant confirms the address
    // is theirs. Without one there is nothing to confirm, so it goes straight
    // through and the confirmation screen says so.
    const wantsVerification = !!form.email.trim()
    if (wantsVerification && applicationId) {
      const { error: sendErr } = await supabase.functions.invoke('send-volunteer-verification', {
        body: { application_id: applicationId },
      })
      // The row exists either way; failing to send is worth telling them about
      // so they can retry rather than waiting on an email that never arrives.
      if (sendErr) {
        setSubmitting(false)
        setError("We saved your application but couldn't send the confirmation email. Please try again, or contact the organisation directly.")
        return
      }
    }
    setNeedsVerification(wantsVerification)
    setSubmitting(false)
    setDone(true)
  }

  if (org === undefined) return <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-faint)', fontFamily: 'system-ui' }}>Loading…</div>
  if (org === null) return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'system-ui', textAlign: 'center', padding: 20 }}>
      <div><div style={{ fontSize: 40, marginBottom: 10 }}><Icon name="🔍" /></div><div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text2)' }}>We couldn't find that organisation's volunteer sign-up page.</div></div>
    </div>
  )

  if (done) return (
    <div style={{ minHeight: '100dvh', background: pageBg, fontFamily: 'var(--font)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ ...cardFrame, maxWidth: 460, width: '100%', textAlign: 'center' }}>
        <div aria-hidden="true" style={{ height: 6, background: stripe }} />
        <div style={{ padding: '34px 28px 30px' }}>
          <div aria-hidden="true" style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--org-solid)', color: 'var(--org-on-solid)', display: 'grid', placeItems: 'center', margin: '0 auto 16px', fontSize: 30, boxShadow: '0 0 0 7px var(--org-a10)' }}><Icon name="✓" strokeWidth={2.5} /></div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}>Application received</div>
          <div style={{ fontSize: 14, color: 'var(--text3)', lineHeight: 1.55 }}>
            {needsVerification
              ? <>Thanks {form.first_name} — one last step. We've emailed <strong style={{ color: 'var(--text)' }}>{form.email.trim()}</strong> with a link to confirm it's yours. Your application reaches {org.name} once you've clicked it.</>
              : <>Thanks {form.first_name} — your volunteer application has been sent to {org.name} for review. They'll be in touch soon.</>}
          </div>
          {photoWarning && <div role="status" style={{ marginTop: 14, fontSize: 13, fontWeight: 600, color: 'var(--warn-text)', background: 'var(--warn-bg)', borderRadius: 10, padding: '10px 12px' }}>{photoWarning}</div>}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 22, paddingTop: 18, borderTop: '1px dashed var(--org-a35)', fontSize: 12.5, fontWeight: 700, color: 'var(--org-ink)' }}>
            {org.logo_url && <img src={org.logo_url} alt="" style={{ width: 28, height: 28, borderRadius: 8, objectFit: 'contain', background: 'var(--logo-backdrop)', padding: 3, boxSizing: 'border-box' }} />}
            Volunteering with {org.name}
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div style={{ minHeight: '100dvh', background: pageBg, fontFamily: 'var(--font)' }}>
      <style>{BRAND_CSS}</style>
      <div style={{ background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`, padding: '28px 20px', color: '#fff', textAlign: 'center', borderBottom: `6px solid ${audiencePalette('volunteer').base}` }}>
        {org.logo_url && <img src={org.logo_url} alt="" style={{ width: 52, height: 52, borderRadius: 14, objectFit: 'contain', background: 'var(--logo-backdrop)', padding: 6, boxSizing: 'border-box', marginBottom: 10 }} />}
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 900 }}>{org.name}</div>
        <div style={{ fontSize: 13.5, opacity: 0.85, marginTop: 2 }}>Become a volunteer</div>
        {/* Say plainly who this form is for. It offers no switch to the other
            sign-up forms: a volunteer link (an organisation's "Volunteer here"
            button, the volunteer QR code) should lead to the volunteer form
            and nothing else. */}
        <div style={{ display: 'inline-block', marginTop: 12, padding: '8px 14px', borderRadius: 99, background: audiencePalette('volunteer').base, color: audiencePalette('volunteer').onBase, border: `1px solid ${audiencePalette('volunteer').dark}`, fontSize: 13, fontWeight: 800 }}>
          You're signing up as a volunteer
        </div>
      </div>

      <div style={{ maxWidth: 560, margin: '0 auto', padding: '24px 16px 60px' }}>
        {/* Step indicator */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 18 }}>
          {['About You', 'Contact', 'Skills', vet.scheme, 'Review'].map((s, i) => (
            <div key={s} style={{ flex: 1, textAlign: 'center' }}>
              <div style={{ height: 4, borderRadius: 99, background: step > i ? 'var(--org-primary)' : 'var(--border)', marginBottom: 5 }} />
              <div style={{ fontSize: 10, fontWeight: 700, color: step === i + 1 ? 'var(--org-ink)' : 'var(--text-faint)' }}>{s}</div>
            </div>
          ))}
        </div>

        {step === 1 && (
          <BrandCard org={org} stripe={stripe} step={1} title="About you">
            <Field><label style={label}>First name *</label><input className="pvr-field" style={inp} value={form.first_name} onChange={e => set('first_name', e.target.value)} /></Field>
            <Field><label style={label}>Last name</label><input className="pvr-field" style={inp} value={form.last_name} onChange={e => set('last_name', e.target.value)} /></Field>
            <Field>
              <label style={label}>Date of birth *</label>
              <input type="date" max={today} className="pvr-field" style={inp} value={form.date_of_birth} onChange={e => set('date_of_birth', e.target.value)} />
              <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 4 }}>Volunteers need to be 16 or over. We ask because it decides which checks and supervision apply.</div>
              {age !== null && age < 16 && <div role="alert" style={{ fontSize: 12, color: 'var(--danger-text)', marginTop: 5, fontWeight: 600 }}>You need to be 16 or over to volunteer.</div>}
              {junior && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 5, fontWeight: 600 }}>Under 18 — you'll be flagged to the team as a junior volunteer, so the right supervision is in place.</div>}
            </Field>
            <Field><label style={label}>Phone</label><input type="tel" className="pvr-field" style={inp} value={form.phone} onChange={e => set('phone', e.target.value)} /></Field>
            <Field><label style={label}>Email</label><input type="email" className="pvr-field" style={inp} value={form.email} onChange={e => set('email', e.target.value)} /></Field>
            <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginBottom: 14 }}>Please provide at least a phone number or email so we can reach you.</div>
            <Field><label style={label} htmlFor="vol-address">Home address *</label><textarea id="vol-address" className="pvr-field" autoComplete="street-address" rows={2} style={{ ...inp, resize: 'vertical' }} value={form.address} onChange={e => set('address', e.target.value)} placeholder="House number, street, town" /></Field>
            <Field><label style={label} htmlFor="vol-postcode">Postcode *</label><input id="vol-postcode" className="pvr-field" autoComplete="postal-code" style={{ ...inp, maxWidth: 200, textTransform: 'uppercase' }} value={form.postcode} onChange={e => set('postcode', e.target.value)} /></Field>
            <Field>
              <label style={label}>How did you find us? *</label>
              <div role="radiogroup" aria-label="How did you find us?" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {REFERRAL_OPTIONS.map(o => {
                  const active = form.referral_source === o
                  return (
                    <button key={o} type="button" role="radio" aria-checked={active} onClick={() => set('referral_source', o)}
                      className="pvr-pill" style={pill(active)}>
                      {o}
                    </button>
                  )
                })}
              </div>
            </Field>
            {form.referral_source === 'Other' && (
              <Field><label style={label}>Please tell us how *</label><input className="pvr-field" style={inp} value={form.referral_detail} onChange={e => set('referral_detail', e.target.value)} placeholder="e.g. Through my church, a leaflet at the library" /></Field>
            )}
            <Field>
              <label style={label}>Ethnicity (optional)</label>
              <select aria-label="Ethnicity" className="pvr-field" style={{ ...inp, minHeight: 44 }} value={form.ethnicity} onChange={e => set('ethnicity', e.target.value)}>
                <option value="">Choose…</option>
                {ETHNICITY_GROUPS.map(([group, list]) => (
                  <optgroup key={group} label={group}>{list.map(e => <option key={e} value={e}>{e}</option>)}</optgroup>
                ))}
                <option value="Prefer not to say">Prefer not to say</option>
              </select>
              <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 6, lineHeight: 1.5 }}>
                Optional. Funders ask us for this, and it only ever appears as totals in reports.
              </div>
            </Field>
          </BrandCard>
        )}

        {step === 2 && (
          <BrandCard org={org} stripe={stripe} step={2} title="Emergency contact">
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 16, lineHeight: 1.5 }}>
              Someone we can reach in an emergency — who we'll call if you're hurt or taken ill while volunteering with us. We only use it in an emergency.
            </div>
            <Field><label style={label}>Emergency contact name *</label><input className="pvr-field" style={inp} value={form.emergency_contact_name} onChange={e => set('emergency_contact_name', e.target.value)} /></Field>
            <Field><label style={label}>Emergency contact phone *</label><input type="tel" className="pvr-field" style={inp} value={form.emergency_contact_phone} onChange={e => set('emergency_contact_phone', e.target.value)} /></Field>
          </BrandCard>
        )}

        {step === 3 && (
          <BrandCard org={org} stripe={stripe} step={3} title="Skills & availability">
            <label style={label}>What can you help with?</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
              {SKILL_OPTIONS.map(s => {
                const active = form.skills.includes(s)
                return (
                  <button key={s} type="button" aria-pressed={active} onClick={() => set('skills', toggleInArray(form.skills, s))}
                    className="pvr-pill" style={pill(active)}>
                    {s}
                  </button>
                )
              })}
            </div>
            <label style={label}>When are you generally available?</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {AVAILABILITY_OPTIONS.map(a => {
                const active = form.availability.includes(a)
                return (
                  <button key={a} type="button" aria-pressed={active} onClick={() => set('availability', toggleInArray(form.availability, a))}
                    className="pvr-pill" style={pill(active)}>
                    {a}
                  </button>
                )
              })}
            </div>
          </BrandCard>
        )}

        {step === 4 && (
          <BrandCard org={org} stripe={stripe} step={4} title={vet.check}>
            <Field>
              <div role="radiogroup" aria-label={`Do you have a ${vet.check}?`} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {[['yes', `I have a ${vet.scheme}`, 'safeguarding'], ['no', `I don't have one`, 'close']].map(([k, text, icon]) => {
                  const on = form.has_dbs === k
                  return (
                    <button key={k} type="button" role="radio" aria-checked={on} className="pvr-pill"
                      onClick={() => setForm(f => ({ ...f, has_dbs: k, ...(k === 'no' ? { dbs_number: '', dbs_expiry: '', dbs_file: null } : {}) }))}
                      style={{ ...pill(on), minHeight: 56, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 14 }}>
                      <Icon name={on ? 'check' : icon} /> {text}
                    </button>
                  )
                })}
              </div>
            </Field>
            {form.has_dbs === 'no' && (
              <div style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--text2)', background: 'var(--org-a05)', border: '1px solid var(--org-a20)', borderRadius: 12, padding: '12px 14px', marginBottom: 14 }}>
                No problem. {org.name} will talk to you about getting one before you help at sessions.
              </div>
            )}
            {form.has_dbs === 'yes' && (<>
              <Field>
                <label style={label} htmlFor="pvr-dbs-file">Photo of your certificate</label>
                <label htmlFor="pvr-dbs-file" className="pvr-pill" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px', borderRadius: 14, border: `1.5px dashed ${form.dbs_file ? 'var(--org-solid)' : 'var(--border)'}`, background: form.dbs_file ? 'var(--org-a05)' : 'var(--surface)', cursor: 'pointer' }}>
                  <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--org-a10)', color: 'var(--org-ink)', flexShrink: 0 }}><Icon name={form.dbs_file ? 'check' : '📷'} /></span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{form.dbs_file ? form.dbs_file.name : 'Take or choose a photo'}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)' }}>{form.dbs_file ? 'Tap to change it' : 'A clear photo of the whole certificate, or a PDF. Only ' + org.name + ' can see it.'}</span>
                  </span>
                </label>
                <input id="pvr-dbs-file" type="file" accept="image/*,application/pdf" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
                  onChange={e => set('dbs_file', e.target.files?.[0] || null)} />
                {dbsFileProblem(form.dbs_file) && <div role="alert" style={{ marginTop: 6, color: 'var(--danger-text)', fontSize: 12.5, fontWeight: 600 }}>{dbsFileProblem(form.dbs_file)}</div>}
              </Field>
              <Field><label style={label}>{vet.number}</label><input className="pvr-field" style={inp} value={form.dbs_number} onChange={e => set('dbs_number', e.target.value)} placeholder="The 12-digit number on the certificate" /></Field>
              <Field><label style={label}>{localiseVetting('DBS expiry date', vet)}</label><input type="date" className="pvr-field" style={inp} value={form.dbs_expiry} onChange={e => set('dbs_expiry', e.target.value)} /></Field>
            </>)}
            <Field><label style={label}>Anything else we should know?</label><textarea className="pvr-field" style={{ ...inp, minHeight: 70, resize: 'vertical' }} value={form.notes} onChange={e => set('notes', e.target.value)} /></Field>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, color: 'var(--text2)', marginTop: 6, cursor: 'pointer', lineHeight: 1.4, minHeight: 44 }}>
              <input type="checkbox" checked={form.marketing_consent} onChange={e => set('marketing_consent', e.target.checked)} style={{ marginTop: 2 }} />
              <span>Keep me updated with news and events from {org.name} (optional — this is separate from messages about volunteering)</span>
            </label>
          </BrandCard>
        )}

        {step === 5 && (
          <BrandCard org={org} stripe={stripe} step={5} title="Review before submitting">
            {[
              ['Name', `${form.first_name} ${form.last_name}`.trim()],
              ['Date of birth', form.date_of_birth],
              ['Contact', [form.phone, form.email].filter(Boolean).join(' · ')],
              ['Address', [form.address.trim(), form.postcode.trim().toUpperCase()].filter(Boolean).join(', ')],
              ['Emergency contact', [form.emergency_contact_name, form.emergency_contact_phone].filter(Boolean).join(' · ')],
              ...(junior ? [['Age', 'Under 18 — junior volunteer']] : []),
              ['Skills', form.skills.join(', ') || 'None selected'],
              ['Availability', form.availability.join(', ') || 'None selected'],
              [vet.check, form.has_dbs === 'no' ? "I don't have one yet" : [form.dbs_number, form.dbs_file && 'photo added'].filter(Boolean).join(' · ') || 'Yes'],
              ['How you found us', form.referral_source === 'Other' ? form.referral_detail : form.referral_source],
              ['News and events', form.marketing_consent ? 'Yes, keep me updated' : ''],
            ].map(([k, v]) => v ? (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--border-soft)', fontSize: 13 }}>
                <span style={{ color: 'var(--text3)' }}>{k}</span><span style={{ fontWeight: 700, color: 'var(--text)', textAlign: 'right' }}>{v}</span>
              </div>
            ) : null)}
            {error && <div style={{ marginTop: 14, color: 'var(--danger-text)', fontSize: 12.5, fontWeight: 600 }}>{error}</div>}
          </BrandCard>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          {step > 1 && <button className="pvr-btn" onClick={() => setStep(s => s - 1)} style={{ flex: 1, padding: '13px', borderRadius: 12, border: '1.5px solid var(--org-a35)', background: 'var(--surface)', color: 'var(--org-ink)', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}><Icon name="←" /> Back</button>}
          {step < 5 ? (
            <button className="pvr-btn" onClick={() => canContinue() && setStep(s => s + 1)} disabled={!canContinue()}
              style={{ flex: 2, padding: '13px', borderRadius: 12, border: 'none', background: canContinue() ? 'var(--org-solid)' : 'var(--text-faint)', color: canContinue() ? 'var(--org-on-solid)' : '#fff', fontWeight: 800, fontSize: 14, cursor: canContinue() ? 'pointer' : 'default', fontFamily: 'inherit' }}>
              Continue →
            </button>
          ) : (
            <button className="pvr-btn" onClick={submit} disabled={submitting}
              style={{ flex: 2, padding: '13px', borderRadius: 12, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontWeight: 800, fontSize: 14, cursor: submitting ? 'default' : 'pointer', opacity: submitting ? 0.7 : 1, fontFamily: 'inherit' }}>
              {submitting ? 'Submitting…' : 'Submit application'}
            </button>
          )}
        </div>
        <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text3)', marginTop: 16 }}>
          <a href={privacyUrl(org)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--org-ink)', fontWeight: 700, display: 'inline-block', padding: '6px 8px' }}>How we use your information</a>
        </div>
        <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-faint)', marginTop: 4 }}><Icon name="🔒" /> Your information is sent securely and only visible to {org.name}.</div>
        <div style={{ textAlign: 'center', fontSize: 10.5, color: 'var(--text-faint)', marginTop: 6 }}>Powered by LaunchSession</div>
      </div>
    </div>
  )
}

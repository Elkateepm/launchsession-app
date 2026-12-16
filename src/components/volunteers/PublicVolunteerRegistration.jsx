import React, { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { jurisdictionFor, localiseVetting } from '../../lib/jurisdiction'
import { detailValues } from '../../lib/volunteerDetails'
import Icon from '../../lib/icons'
import { audiencePalette } from '../shared/signupQr'
import { privacyUrl } from '../../lib/privacyLink'
import { ageOn } from '../children/PublicChildRegistration'
import { ETHNICITY_GROUPS } from '../../lib/youngPersonFields'

const ORG_SLUG = window.location.pathname.split('/register-volunteer/')[1]?.split('/').filter(Boolean)[0]

const inp = { width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 14, fontFamily: 'inherit', outline: 'none', background: 'var(--surface)' }
const label = { fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', display: 'block', marginBottom: 5 }
const section = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '20px 22px', marginBottom: 16 }
const sectionTitle = { fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 14 }

const SKILL_OPTIONS = ['Coaching', 'First Aid', 'Driving', 'Mentoring', 'Admin & Office', 'Cooking / Catering', 'Music / Arts', 'Safeguarding Lead']
const REFERRAL_OPTIONS = ['Friend or family', 'Social media', 'Website or search', 'Poster or flyer', 'School or college', 'Volunteer centre', 'Event', 'Other']
const AVAILABILITY_OPTIONS = ['Weekday mornings', 'Weekday afternoons', 'Weekday evenings', 'Weekends', 'School holidays']

function Field({ children }) {
  return <div style={{ marginBottom: 14 }}>{children}</div>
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
  const [form, setForm] = useState({
    first_name: '', last_name: '', date_of_birth: '', email: '', phone: '',
    ...detailValues(),
    emergency_contact_name: '', emergency_contact_phone: '',
    skills: [], availability: [],
    dbs_number: '', dbs_expiry: '', notes: '',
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
      .eq('slug', ORG_SLUG).maybeSingle().then(({ data }) => setOrg(data || null))
  }, [])

  const primary = org?.primary_color || '#1B9AAA'
  const secondary = org?.secondary_color || '#123B30'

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
      p_dbs_number: form.dbs_number.trim() || null, p_dbs_expiry: form.dbs_expiry || null,
      p_referral_source: form.referral_source,
      p_referral_detail: form.referral_source === 'Other' ? form.referral_detail.trim() : null,
      p_marketing_consent: form.marketing_consent,
      p_ethnicity: form.ethnicity || null,
      p_notes: form.notes || null,
      p_address: form.address.trim() || null, p_postcode: form.postcode.trim() || null,
      p_home_town: form.home_town.trim() || null, p_occupation: form.occupation.trim() || null,
      p_volunteer_motivation: form.volunteer_motivation.trim() || null,
    })
    if (err) {
      setSubmitting(false)
      // The function raises readable messages for things the applicant can fix.
      setError(err.message || "Something went wrong submitting this — please try again, or contact the organisation directly.")
      return
    }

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
    <div style={{ minHeight: '100dvh', background: 'var(--surface2)', fontFamily: 'system-ui, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ background: 'var(--surface)', borderRadius: 20, padding: 40, maxWidth: 460, textAlign: 'center', boxShadow: '0 20px 60px rgba(15,23,42,0.08)' }}>
        <div style={{ fontSize: 46, marginBottom: 14 }}><Icon name="✅" /></div>
        <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>Application received</div>
        <div style={{ fontSize: 14, color: 'var(--text3)', lineHeight: 1.5 }}>
          {needsVerification
            ? <>Thanks {form.first_name} — one last step. We've emailed <strong style={{ color: 'var(--text)' }}>{form.email.trim()}</strong> with a link to confirm it's yours. Your application reaches {org.name} once you've clicked it.</>
            : <>Thanks {form.first_name} — your volunteer application has been sent to {org.name} for review. They'll be in touch soon.</>}
        </div>
      </div>
    </div>
  )

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--surface2)', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`, padding: '28px 20px', color: '#fff', textAlign: 'center', borderBottom: `6px solid ${audiencePalette('volunteer').base}` }}>
        {org.logo_url && <img src={org.logo_url} alt="" style={{ width: 52, height: 52, borderRadius: 14, objectFit: 'contain', background: 'var(--logo-backdrop)', padding: 6, boxSizing: 'border-box', marginBottom: 10 }} />}
        <div style={{ fontSize: 20, fontWeight: 900 }}>{org.name}</div>
        <div style={{ fontSize: 13.5, opacity: 0.85, marginTop: 2 }}>Become a volunteer</div>
        {/* Say plainly who this form is for — someone who scanned the wrong
            QR code at a busy session should know within a second, and have
            the other form one tap away. */}
        <div style={{ display: 'inline-block', marginTop: 12, padding: '8px 14px', borderRadius: 99, background: audiencePalette('volunteer').base, color: audiencePalette('volunteer').onBase, border: `1px solid ${audiencePalette('volunteer').dark}`, fontSize: 13, fontWeight: 800 }}>
          You're signing up as a volunteer
        </div>
        <div style={{ marginTop: 8 }}>
          <a href={`/register-child/${org.slug}`} style={{ color: '#fff', fontSize: 13, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3, display: 'inline-block', padding: '4px 6px' }}>
            Registering a young person instead? Switch to that form →
          </a>
          <br />
          <a href={`/register-child/${org.slug}?self=1`} style={{ color: '#fff', fontSize: 13, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3, display: 'inline-block', padding: '4px 6px' }}>
            Signing up yourself as a participant (18 or over)? Switch to the adult participant form →
          </a>
        </div>
      </div>

      <div style={{ maxWidth: 560, margin: '0 auto', padding: '24px 16px 60px' }}>
        {/* Step indicator */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 18 }}>
          {['About You', 'Contact', 'Skills', vet.scheme, 'Review'].map((s, i) => (
            <div key={s} style={{ flex: 1, textAlign: 'center' }}>
              <div style={{ height: 4, borderRadius: 99, background: step > i ? primary : 'var(--border)', marginBottom: 5 }} />
              <div style={{ fontSize: 10, fontWeight: 700, color: step === i + 1 ? 'var(--org-ink)' : 'var(--text-faint)' }}>{s}</div>
            </div>
          ))}
        </div>

        {step === 1 && (
          <div style={section}>
            <div style={sectionTitle}>About you</div>
            <Field><label style={label}>First name *</label><input style={inp} value={form.first_name} onChange={e => set('first_name', e.target.value)} /></Field>
            <Field><label style={label}>Last name</label><input style={inp} value={form.last_name} onChange={e => set('last_name', e.target.value)} /></Field>
            <Field>
              <label style={label}>Date of birth *</label>
              <input type="date" max={today} style={inp} value={form.date_of_birth} onChange={e => set('date_of_birth', e.target.value)} />
              <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 4 }}>Volunteers need to be 16 or over. We ask because it decides which checks and supervision apply.</div>
              {age !== null && age < 16 && <div role="alert" style={{ fontSize: 12, color: 'var(--danger-text)', marginTop: 5, fontWeight: 600 }}>You need to be 16 or over to volunteer.</div>}
              {junior && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 5, fontWeight: 600 }}>Under 18 — you'll be flagged to the team as a junior volunteer, so the right supervision is in place.</div>}
            </Field>
            <Field><label style={label}>Phone</label><input type="tel" style={inp} value={form.phone} onChange={e => set('phone', e.target.value)} /></Field>
            <Field><label style={label}>Email</label><input type="email" style={inp} value={form.email} onChange={e => set('email', e.target.value)} /></Field>
            <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginBottom: 14 }}>Please provide at least a phone number or email so we can reach you.</div>
            <Field><label style={label} htmlFor="vol-address">Home address *</label><textarea id="vol-address" autoComplete="street-address" rows={2} style={{ ...inp, resize: 'vertical' }} value={form.address} onChange={e => set('address', e.target.value)} placeholder="House number, street, town" /></Field>
            <Field><label style={label} htmlFor="vol-town">Town or city (optional)</label><input id="vol-town" autoComplete="address-level2" maxLength={120} style={inp} value={form.home_town} onChange={e => set('home_town', e.target.value)} /></Field>
            <Field><label style={label} htmlFor="vol-postcode">Postcode *</label><input id="vol-postcode" autoComplete="postal-code" style={{ ...inp, maxWidth: 200, textTransform: 'uppercase' }} value={form.postcode} onChange={e => set('postcode', e.target.value)} /></Field>
            <Field>
              <label style={label}>How did you find us? *</label>
              <div role="radiogroup" aria-label="How did you find us?" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {REFERRAL_OPTIONS.map(o => {
                  const active = form.referral_source === o
                  return (
                    <button key={o} type="button" role="radio" aria-checked={active} onClick={() => set('referral_source', o)}
                      style={{ minHeight: 44, padding: '8px 14px', borderRadius: 99, border: `1.5px solid ${active ? primary : 'var(--border)'}`, background: active ? primary : 'var(--surface)', color: active ? '#fff' : 'var(--text2)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                      {o}
                    </button>
                  )
                })}
              </div>
            </Field>
            {form.referral_source === 'Other' && (
              <Field><label style={label}>Please tell us how *</label><input style={inp} value={form.referral_detail} onChange={e => set('referral_detail', e.target.value)} placeholder="e.g. Through my church, a leaflet at the library" /></Field>
            )}
            <Field><label style={label} htmlFor="vol-occupation">Occupation (optional)</label><input id="vol-occupation" autoComplete="organization-title" maxLength={160} style={inp} value={form.occupation} onChange={e => set('occupation', e.target.value)} placeholder="Job, student, retired or other" /></Field>
            <Field><label style={label} htmlFor="vol-motivation">What made you want to volunteer? (optional)</label><textarea id="vol-motivation" rows={3} maxLength={1000} style={{ ...inp, resize: 'vertical' }} value={form.volunteer_motivation} onChange={e => set('volunteer_motivation', e.target.value)} /></Field>
            <Field>
              <label style={label}>Ethnicity (optional)</label>
              <select aria-label="Ethnicity" style={{ ...inp, minHeight: 44 }} value={form.ethnicity} onChange={e => set('ethnicity', e.target.value)}>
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
          </div>
        )}

        {step === 2 && (
          <div style={section}>
            <div style={sectionTitle}>Emergency contact</div>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 16, lineHeight: 1.5 }}>
              Someone we can reach in an emergency — who we'll call if you're hurt or taken ill while volunteering with us. We only use it in an emergency.
            </div>
            <Field><label style={label}>Emergency contact name *</label><input style={inp} value={form.emergency_contact_name} onChange={e => set('emergency_contact_name', e.target.value)} /></Field>
            <Field><label style={label}>Emergency contact phone *</label><input type="tel" style={inp} value={form.emergency_contact_phone} onChange={e => set('emergency_contact_phone', e.target.value)} /></Field>
          </div>
        )}

        {step === 3 && (
          <div style={section}>
            <div style={sectionTitle}>Skills & availability</div>
            <label style={label}>What can you help with?</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
              {SKILL_OPTIONS.map(s => {
                const active = form.skills.includes(s)
                return (
                  <button key={s} type="button" onClick={() => set('skills', toggleInArray(form.skills, s))}
                    style={{ padding: '7px 13px', borderRadius: 99, border: `1.5px solid ${active ? primary : 'var(--border)'}`, background: active ? primary : 'var(--surface)', color: active ? '#fff' : 'var(--text2)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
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
                  <button key={a} type="button" onClick={() => set('availability', toggleInArray(form.availability, a))}
                    style={{ padding: '7px 13px', borderRadius: 99, border: `1.5px solid ${active ? primary : 'var(--border)'}`, background: active ? primary : 'var(--surface)', color: active ? '#fff' : 'var(--text2)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
                    {a}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div style={section}>
            <div style={sectionTitle}>{vet.check} (if you have one)</div>
            <Field><label style={label}>{vet.number}</label><input style={inp} value={form.dbs_number} onChange={e => set('dbs_number', e.target.value)} placeholder="Leave blank if you don't have one yet" /></Field>
            <Field><label style={label}>{localiseVetting('DBS expiry date', vet)}</label><input type="date" style={inp} value={form.dbs_expiry} onChange={e => set('dbs_expiry', e.target.value)} /></Field>
            <Field><label style={label}>Anything else we should know?</label><textarea style={{ ...inp, minHeight: 70, resize: 'vertical' }} value={form.notes} onChange={e => set('notes', e.target.value)} /></Field>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, color: 'var(--text2)', marginTop: 6, cursor: 'pointer', lineHeight: 1.4, minHeight: 44 }}>
              <input type="checkbox" checked={form.marketing_consent} onChange={e => set('marketing_consent', e.target.checked)} style={{ marginTop: 2 }} />
              <span>Keep me updated with news and events from {org.name} (optional — this is separate from messages about volunteering)</span>
            </label>
          </div>
        )}

        {step === 5 && (
          <div style={section}>
            <div style={sectionTitle}>Review before submitting</div>
            {[
              ['Name', `${form.first_name} ${form.last_name}`.trim()],
              ['Date of birth', form.date_of_birth],
              ['Contact', [form.phone, form.email].filter(Boolean).join(' · ')],
              ['Address', [form.address.trim(), form.home_town.trim(), form.postcode.trim().toUpperCase()].filter(Boolean).join(', ')],
              ['Occupation', form.occupation.trim()],
              ['Reason for volunteering', form.volunteer_motivation.trim()],
              ['Emergency contact', [form.emergency_contact_name, form.emergency_contact_phone].filter(Boolean).join(' · ')],
              ...(junior ? [['Age', 'Under 18 — junior volunteer']] : []),
              ['Skills', form.skills.join(', ') || 'None selected'],
              ['Availability', form.availability.join(', ') || 'None selected'],
              [vet.number, form.dbs_number || 'Not provided'],
              ['How you found us', form.referral_source === 'Other' ? form.referral_detail : form.referral_source],
              ['News and events', form.marketing_consent ? 'Yes, keep me updated' : ''],
            ].map(([k, v]) => v ? (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--border-soft)', fontSize: 13 }}>
                <span style={{ color: 'var(--text3)' }}>{k}</span><span style={{ fontWeight: 700, color: 'var(--text)', textAlign: 'right', overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>{v}</span>
              </div>
            ) : null)}
            {error && <div style={{ marginTop: 14, color: 'var(--danger-text)', fontSize: 12.5, fontWeight: 600 }}>{error}</div>}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          {step > 1 && <button onClick={() => setStep(s => s - 1)} style={{ flex: 1, padding: '13px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}><Icon name="←" /> Back</button>}
          {step < 5 ? (
            <button onClick={() => canContinue() && setStep(s => s + 1)} disabled={!canContinue()}
              style={{ flex: 2, padding: '13px', borderRadius: 10, border: 'none', background: canContinue() ? primary : 'var(--text-faint)', color: '#fff', fontWeight: 800, fontSize: 14, cursor: canContinue() ? 'pointer' : 'default' }}>
              Continue →
            </button>
          ) : (
            <button onClick={submit} disabled={submitting}
              style={{ flex: 2, padding: '13px', borderRadius: 10, border: 'none', background: primary, color: '#fff', fontWeight: 800, fontSize: 14, cursor: submitting ? 'default' : 'pointer', opacity: submitting ? 0.7 : 1 }}>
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

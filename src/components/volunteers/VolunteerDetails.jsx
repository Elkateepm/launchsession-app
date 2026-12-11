import React, { useId, useState } from 'react'
import { useModuleAccess } from '../../context/ModuleAccessContext'
import { MapPin, Pencil, Save, UserRound } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { savePrivateDetails } from '../../lib/memberPrivate'
import { changedDetails, detailLimits, detailRows, detailValues } from '../../lib/volunteerDetails'

const sources = [
  'Friend or family', 'Current volunteer or staff member', 'Social media',
  'Online search', 'Organisation website', 'Volunteering website',
  'School, college or university', 'Workplace', 'Community organisation',
  'Event or open day', 'Poster or leaflet', 'Previously took part', 'Other',
]
const label = { display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text2)', marginBottom: 6 }
const input = {
  width: '100%', minWidth: 0, minHeight: 44, boxSizing: 'border-box', borderRadius: 10,
  padding: '10px 12px', font: 'inherit', fontSize: 16, border: '1px solid var(--border)',
  background: 'var(--surface)', color: 'var(--text)', accentColor: 'var(--org-solid)',
}
const button = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44,
  padding: '0 13px', borderRadius: 10, font: 'inherit', fontWeight: 750, fontSize: 13, cursor: 'pointer',
  border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)',
}
const heading = { display: 'flex', alignItems: 'center', gap: 7, fontSize: 15, fontWeight: 800, color: 'var(--text)' }

export function VolunteerDetailFields({ value, set, staff = false, disabled = false }) {
  const id = useId()
  const field = (key, title, options = {}) => {
    const { rows, autoComplete, ...rest } = options
    const Control = rows ? 'textarea' : 'input'
    return (
      <div style={{ minWidth: 0 }}>
        <label style={label} htmlFor={id + key}>{title}</label>
        <Control id={id + key} rows={rows} autoComplete={staff ? 'off' : autoComplete}
          disabled={disabled} maxLength={detailLimits[key]} value={value[key] || ''}
          onChange={e => set(key, e.target.value)}
          style={{ ...input, display: 'block', resize: 'vertical', textTransform: key === 'postcode' ? 'uppercase' : undefined }} {...rest} />
      </div>
    )
  }
  return (
    <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
      <div style={heading}><MapPin size={17} aria-hidden="true" /> Where {staff ? 'they' : 'you'} live</div>
      {field('address', 'Home address', { rows: 2, autoComplete: 'street-address', placeholder: 'Flat or house number and street' })}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(145px, 100%), 1fr))', gap: 12 }}>
        {field('home_town', 'Town or city', { autoComplete: 'address-level2' })}
        {field('postcode', 'Postcode', { autoComplete: 'postal-code' })}
      </div>
      <div style={{ ...heading, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
        <UserRound size={17} aria-hidden="true" /> Background
      </div>
      {field('occupation', 'Occupation', { placeholder: 'Job, student, retired or other', autoComplete: 'organization-title' })}
      <div style={{ minWidth: 0 }}>
        <label style={label} htmlFor={id + 'source'}>{staff ? 'How did they hear about us?' : 'How did you hear about us?'}</label>
        <select style={input} id={id + 'source'} disabled={disabled} value={value.referral_source || ''}
          onChange={e => set('referral_source', e.target.value)}>
          <option value="">Select if known</option>
          {value.referral_source && !sources.includes(value.referral_source) && <option>{value.referral_source}</option>}
          {sources.map(source => <option key={source}>{source}</option>)}
        </select>
      </div>
      {(value.referral_source || value.referral_detail) && field('referral_detail', 'More detail', { placeholder: 'Which website, event or referral?' })}
      {field('volunteer_motivation', staff ? 'Reason for volunteering' : 'What made you want to volunteer?', { rows: 3 })}
    </div>
  )
}

export function VolunteerInviteDetails({ value, onChange, disabled, application }) {
  const { levels } = useModuleAccess()
  const canAdd = levels?.personal_details === 'edit' && levels?.volunteers === 'edit'
  return (
    <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--text2)' }}>
      {application && <p style={{ margin: '0 0 8px' }}>Check the recipient carefully. Their application details will carry over to this account.</p>}
      Volunteers can review their address, occupation and how they heard about us during setup. These details stay out of the email.
      {!application && canAdd && (
        <details style={{ marginTop: 12, padding: '0 14px', border: '1px solid var(--border)', borderRadius: 12 }}>
          <summary style={{ cursor: 'pointer', lineHeight: '44px', fontWeight: 750, color: 'var(--org-ink)' }}>Add known details (optional)</summary>
          <div style={{ paddingBottom: 14 }}>
            <p style={{ color: 'var(--text3)', marginTop: 0 }}>These answers fill gaps on the volunteer’s profile. Existing answers stay in place.</p>
            <VolunteerDetailFields staff disabled={disabled} value={value}
              set={(key, v) => onChange(d => ({ ...d, [key]: v }))} />
          </div>
        </details>
      )}
    </div>
  )
}

export function VolunteerDetailsCard({ org, record, application = false, self = false, editable = false, onSaved }) {
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const rows = detailRows(record, self)
  const save = async () => {
    const changes = changedDetails(record, draft)
    if (!Object.keys(changes).length) { setDraft(null); return }
    setSaving(true)
    setError('')
    try {
      const result = application
        ? await supabase.from('volunteer_applications').update(changes).eq('org_id', org.id)
          .eq('id', record.id).in('status', ['approved', 'pending']).select('id').single()
        : await savePrivateDetails(record.id, changes)
      if (result.error) throw result.error
      setDraft(null)
      onSaved?.(changes)
    } catch {
      setError('Could not save these details. Check your access and connection, then try again.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <section style={{ gridColumn: '1 / -1', minWidth: 0, padding: 16, background: 'var(--surface2)', borderRadius: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={heading}>{self ? 'Your details' : 'Address & background'}</div>
        {editable && !draft && <button type="button" style={button} onClick={() => { setDraft(detailValues(record)); setError('') }}>
          <Pencil size={15} aria-hidden="true" /> Edit details
        </button>}
      </div>
      {draft && editable ? (<>
        <p style={{ fontSize: 13, lineHeight: 1.5, margin: '0 0 18px', color: 'var(--text3)' }}>
          All fields are optional. {self ? 'Your organisation’s authorised team can see these details.' : 'The volunteer can review these details in their portal.'}
        </p>
        <VolunteerDetailFields value={draft} staff={!self} disabled={saving} set={(key, v) => setDraft(d => ({ ...d, [key]: v }))} />
        {error && <p role="alert" style={{ color: 'var(--danger-text)' }}>{error}</p>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
          <button type="button" disabled={saving} onClick={save} style={{ ...button, background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, white)', border: 0 }}>
            <Save size={16} aria-hidden="true" /> {saving ? 'Saving…' : 'Save details'}
          </button>
          <button type="button" disabled={saving} onClick={() => setDraft(null)} style={button}>Cancel</button>
        </div>
      </>) : (
        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '15px 22px', margin: 0 }}>
          {rows.map(([title, value]) => (
            <div key={title} style={{ minWidth: 0 }}>
              <dt style={{ color: 'var(--text3)', fontSize: 12.5 }}>{title}</dt>
              <dd style={{ margin: '4px 0 0', color: value ? 'var(--text)' : 'var(--text3)', fontSize: 14, fontWeight: value ? 700 : 400, lineHeight: 1.45, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
                {value || 'Not recorded'}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

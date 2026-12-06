import React, { useState } from 'react'
import { useTerms } from '../../../context/OrgContext'
import { EmailFormModal } from '../../forms/Forms'
import { WhatsAppFormSheet } from '../../forms/WhatsAppSend'
import { Check, Chip, Field, toggled } from './parts'
import { EVENT_TYPE_KEYS, OUTCOME_AREAS, REQUIREMENTS } from '../../../lib/sessionForm'
import RiskPicker from './RiskPicker'

// Checks are shown where someone is being put on a session, because that is
// when a lapsed DBS matters. The states come from compliance_state_for() in the
// database, so this and the HR screens cannot disagree.
const FLAGS = { expired: ['Checks expired', 'var(--danger-text)'], expiring: ['Checks expiring', 'var(--warn-text)'] }

export function Team({ form, setForm, staff }) {
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const slot = (i, patch) => set('volunteer_slots', form.volunteer_slots.map((s, n) => (n === i ? { ...s, ...patch } : s)))
  return (
    <>
      <div role="group" aria-labelledby="sf-support">
        <span id="sf-support" className="sf-label">Also working</span>
        <div className="sf-list">
          {staff.filter(s => !s.id || s.id !== form.lead_staff_id).map((s, i) => (
            <Check key={s.id || `no-account-${i}`} disabled={!s.assignable} checked={s.assignable && form.supporting_staff_ids.includes(s.id)} onChange={() => set('supporting_staff_ids', toggled(form.supporting_staff_ids, s.id))}>
              <span style={{ flex: 1, minWidth: 0 }}>{s.full_name} {s.job_title && <small>{s.job_title}</small>}</span>
              {FLAGS[s.compliance] && <small style={{ fontWeight: 700, color: FLAGS[s.compliance][1] }}>{FLAGS[s.compliance][0]}</small>}
              {s.on_leave_today && <small style={{ fontWeight: 700, color: 'var(--violet-text)' }}>On leave today</small>}
              {!s.assignable && <small>No account yet</small>}
            </Check>
          ))}
          {staff.length < 2 && <p className="sf-hint" style={{ margin: 0, padding: 10 }}>Nobody else on the team yet.</p>}
        </div>
      </div>
      <div className="sf-row sf-row--pair">
        <Field label="Staff needed" type="number" inputMode="numeric" min="1" value={form.min_staff} onChange={e => set('min_staff', e.target.value)} />
        <Field label="Ratio" value={form.staff_ratio} placeholder="e.g. 1:8" onChange={e => set('staff_ratio', e.target.value)} />
      </div>
      <div role="group" aria-labelledby="sf-vols">
        <span id="sf-vols" className="sf-label">Volunteer roles</span>
        {form.volunteer_slots.map((s, i) => (
          <div key={s.id || i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input className="sf-input" aria-label="Role" value={s.role} placeholder="e.g. General helper" onChange={e => slot(i, { role: e.target.value })} />
            <input className="sf-input" aria-label="How many" type="number" inputMode="numeric" min="1" style={{ width: 76, flexShrink: 0 }} value={s.spaces_required} onChange={e => slot(i, { spaces_required: e.target.value })} />
            <button type="button" className="sf-btn" aria-label={`Remove ${s.role || 'this role'}`} style={{ padding: 0, width: 46, flexShrink: 0 }} onClick={() => set('volunteer_slots', form.volunteer_slots.filter((_, n) => n !== i))}>×</button>
          </div>
        ))}
        <button type="button" className="sf-chip sf-chip--add" onClick={() => set('volunteer_slots', [...form.volunteer_slots, { role: '', spaces_required: '1' }])}>Add a volunteer role</button>
      </div>
    </>
  )
}

export function Safety({ form, setForm, ...risk }) {
  const terms = useTerms()
  return (
    <>
      <p className="sf-hint" style={{ marginTop: 0 }}>Tick what this needs. Each one becomes a check, and anything still missing shows on the {terms.session}’s card and under Before the day.</p>
      {(form.risk_assessment_required || form.pending_risk_assessment_id) && <div><span className="sf-label">Risk assessment</span><RiskPicker form={form} setForm={setForm} {...risk} /></div>}
      {REQUIREMENTS.map(g => (
        <div key={g.group} role="group" aria-label={g.group}>
          <span className="sf-label">{g.group}</span>
          <div className="sf-chips">{g.items.map(i => <Chip key={i.key} on={form[i.key]} onClick={() => setForm(f => ({ ...f, [i.key]: !f[i.key] }))}>{i.label}</Chip>)}</div>
        </div>
      ))}
    </>
  )
}

export function FormsToSend({ form, setForm, orgForms, org, expected, onMake }) {
  const terms = useTerms()
  const [email, setEmail] = useState(null), [whatsapp, setWhatsapp] = useState(null)
  const withEmail = expected.filter(c => c.parent_email).length
  return (
    <>
      <div>
        {orgForms.map(f => {
          const on = form.form_ids.includes(f.id)
          return (
            <div key={f.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 8px', padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
              <div style={{ flex: '1 1 200px', minWidth: 0 }}><Check checked={on} onChange={() => setForm(p => ({ ...p, form_ids: toggled(p.form_ids, f.id) }))}><span>{f.name}</span></Check></div>
              {on && <div className="sf-chips" style={{ paddingLeft: 40 }}>
                <button type="button" className="sf-link" style={{ minHeight: 44 }} onClick={() => setEmail(f)}>Email parents</button>
                {expected.length > 0 && <button type="button" className="sf-link" style={{ minHeight: 44 }} onClick={() => setWhatsapp(f)}>WhatsApp parents</button>}
              </div>}
            </div>
          )
        })}
        {!orgForms.length && <p className="sf-hint" style={{ margin: 0 }}>You have no forms yet.</p>}
        {form.form_ids.length > 0 && expected.length > 0 && <p className="sf-hint">{withEmail} of the {expected.length} {terms.people} coming {withEmail === 1 ? 'has' : 'have'} a parent’s email on file.</p>}
      </div>
      <div><button type="button" className="sf-chip sf-chip--add" onClick={onMake}>Make a new form</button></div>
      {whatsapp && <WhatsAppFormSheet org={org} form={whatsapp} onClose={() => setWhatsapp(null)} recipients={expected.map(c => ({ name: `${c.first_name} ${c.last_name}`, phone: c.parent_phone }))} />}
      {email && <EmailFormModal form={email} primary={org?.primary_color || '#1B9AAA'} onClose={() => setEmail(null)} recipients={expected.map(c => ({ name: `${c.first_name} ${c.last_name}`, email: c.parent_email }))} />}
    </>
  )
}

export function Notes({ form, setForm, canPlan }) {
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  return (
    <>
      <div className="sf-row sf-row--pair">
        <Field id="sf-capacity" label="Limit on numbers" note="optional" type="number" inputMode="numeric" min="1" value={form.max_capacity} placeholder="No limit" onChange={e => set('max_capacity', e.target.value)} />
        <Field label="Ages" value={form.age_range} placeholder="e.g. 8–12" onChange={e => set('age_range', e.target.value)} />
      </div>
      <Field label="Meeting point" value={form.meeting_point} placeholder="e.g. Main entrance" onChange={e => set('meeting_point', e.target.value)} />
      <Field as="textarea" label="What it’s for" value={form.description} placeholder="What you’re planning, and what a good one looks like" onChange={e => set('description', e.target.value)} />
      <div role="group" aria-labelledby="sf-outcomes">
        <span id="sf-outcomes" className="sf-label">What it should help with</span>
        <div className="sf-chips">{OUTCOME_AREAS.map(a => <Chip key={a} on={form.outcome_areas.includes(a)} onClick={() => set('outcome_areas', toggled(form.outcome_areas, a))}>{a}</Chip>)}</div>
        <p className="sf-hint">You’ll be asked about these in the reflection afterwards.</p>
      </div>
      <Field as="textarea" label="Staff notes" note="parents never see these" value={form.internal_notes} onChange={e => set('internal_notes', e.target.value)} />
      {canPlan && EVENT_TYPE_KEYS.includes(form.session_type) && <Check checked={form.still_planning} onChange={() => set('still_planning', !form.still_planning)}><span>Show as still being planned in Events &amp; Trips</span></Check>}
    </>
  )
}

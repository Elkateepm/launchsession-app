import React, { useState } from 'react'
import { supabase } from '../../../lib/supabase'
import Icon from '../../../lib/icons'
import { useTerms } from '../../../context/OrgContext'
import { rankAssessments, riskStateLabel, templateForSession } from '../../../lib/riskMatch'
import { useVetting, localiseDeep } from '../../../lib/jurisdiction'
import { riskRating, riskScore } from '../../riskassessments/ra_shared'
import { Field } from './parts'

export const RISK_COLUMNS = 'id, name, activity_type, location, status, risk_rating, next_review_date, review_date, manager_approved_at, approval_required, archived, is_template, created_at, updated_at'

const TONE = { ready: 'ok', review: 'warn', action: 'danger' }
function StateChip({ ra }) {
  const { state, short } = riskStateLabel(ra)
  const t = TONE[state]
  return <span style={{ flexShrink: 0, padding: '3px 9px', borderRadius: 99, fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', background: t ? `var(--${t}-bg)` : 'var(--surface2)', color: t ? `var(--${t}-text)` : 'var(--text2)', border: `1px solid ${t ? `var(--${t}-border)` : 'var(--border)'}` }}>{short}</span>
}
const about = ra => [ra.activity_type, ra.location].filter(Boolean).join(' · ')
const row = { display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 56, padding: '9px 13px', borderRadius: 12, border: '1px solid var(--border2)', background: 'var(--surface)', color: 'var(--text)', textAlign: 'left' }
const small = { display: 'block', marginTop: 2, fontSize: 12.5, color: 'var(--text3)' }

// Attach the right assessment, or start a real one.
//
// The library is ranked for this session (same kind of activity, same place,
// shared words in the name) with each one's state on show. A new assessment
// starts from the template for this kind of session, so it has real hazards and
// suggested controls to check rather than a blank page.
export default function RiskPicker({ form, setForm, org, assessments, onCreated, userId }) {
  const terms = useTerms()
  const [making, setMaking] = useState(false), [name, setName] = useState(''), [where, setWhere] = useState('')
  const [saving, setSaving] = useState(false), [err, setErr] = useState(''), [search, setSearch] = useState(''), [all, setAll] = useState(false)
  const choose = id => setForm(f => ({ ...f, pending_risk_assessment_id: id }))
  // An archived assessment is not in the library but can still be the one attached.
  const attached = form.pending_risk_assessment_id && (assessments.find(r => r.id === form.pending_risk_assessment_id) || { archived: true, name: 'An archived risk assessment' })
  const vet = useVetting()
  const template = localiseDeep(templateForSession(form.session_type), vet)
  const { list, best } = rankAssessments(assessments, form)
  const q = search.trim().toLowerCase()
  const found = q ? list.filter(r => `${r.name} ${about(r)}`.toLowerCase().includes(q)) : list
  const shown = all || q ? found : found.slice(0, 3)

  const create = async () => {
    setSaving(true); setErr('')
    const top = template.hazards.reduce((m, h) => Math.max(m, riskScore(h.likelihood, h.severity)), 0)
    const { data, error } = await supabase.from('risk_assessments').insert({
      org_id: org.id, name: name.trim(), activity_type: template.activity_type, location: where.trim() || null, summary: template.summary,
      risk_score: top, risk_rating: riskRating(top), status: 'draft', is_template: false, created_by: userId || null, owner_id: userId || null,
    }).select(RISK_COLUMNS).single()
    if (error || !data) { setSaving(false); setErr('The risk assessment could not be created. Please try again.'); return }
    const { error: hazardError } = await supabase.from('risk_assessment_hazards').insert(template.hazards.map((h, i) => ({ ...h, assessment_id: data.id, org_id: org.id, sort_order: i })))
    setSaving(false)
    onCreated(data)
    // Linked when the session itself is saved: linking now would leave the
    // assessment attached to nothing if the form were closed.
    choose(data.id)
    setMaking(false)
    if (hazardError) setErr('It was created, but its starter hazards could not be added. Add them in Risk Assessments.')
  }

  if (attached) {
    const draft = !attached.archived && riskStateLabel(attached).state === 'draft'
    return (
      <div>
        <div style={row}>
          <span style={{ color: 'var(--ok-text)' }}><Icon name="✓" /></span>
          <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}><strong style={{ fontSize: 14 }}>{attached.name}</strong>{about(attached) && <span style={small}>{about(attached)}</span>}</span>
          {!attached.archived && <StateChip ra={attached} />}
          <button type="button" className="sf-link" style={{ minHeight: 44 }} onClick={() => choose(null)}>Change</button>
        </div>
        {draft && <p className="sf-hint">Still a draft. Once the {terms.session} is saved, finish it in Risk Assessments.</p>}
        {err && <p role="alert" className="sf-error">{err}</p>}
      </div>
    )
  }
  if (making) {
    return (
      <div className="sf-fields sf-pop">
        <div className="sf-row">
          <Field label="Name" value={name} onChange={e => setName(e.target.value)} />
          <Field label="Where" value={where} onChange={e => setWhere(e.target.value)} />
        </div>
        <p className="sf-hint" style={{ margin: 0 }}>Starts with {template.hazards.length} common hazards for {template.name.toLowerCase()}, each with suggested controls for you to check: {template.hazards.slice(0, 3).map(h => h.hazard.toLowerCase()).join(', ')}{template.hazards.length > 3 && ' and more'}.</p>
        {err && <p role="alert" className="sf-error" style={{ margin: 0 }}>{err}</p>}
        <div className="sf-chips">
          <button type="button" className="sf-btn sf-btn--main" disabled={!name.trim() || saving} onClick={create}>{saving ? 'Creating…' : 'Create and attach'}</button>
          <button type="button" className="sf-btn sf-btn--plain" onClick={() => setMaking(false)}>Cancel</button>
        </div>
      </div>
    )
  }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {list.length > 3 && <input className="sf-input" type="search" aria-label="Search risk assessments" placeholder="Search your risk assessments" value={search} onChange={e => setSearch(e.target.value)} />}
      {shown.map(ra => (
        <button key={ra.id} type="button" onClick={() => choose(ra.id)} style={{ ...row, cursor: 'pointer' }}>
          <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            <strong style={{ fontSize: 14 }}>{ra.name}</strong>{best?.id === ra.id && <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 700, color: 'var(--org-ink)' }}>Best match</span>}
            {about(ra) && <span style={small}>{about(ra)}</span>}
          </span>
          <StateChip ra={ra} />
        </button>
      ))}
      {q && !found.length && <p className="sf-hint">Nothing matches that.</p>}
      <div className="sf-chips">
        {!q && !all && found.length > 3 && <button type="button" className="sf-btn" onClick={() => setAll(true)}>Show all {found.length}</button>}
        <button type="button" className="sf-btn" onClick={() => { setName(form.title); setWhere(form.location); setErr(''); setMaking(true) }}>Start a new one</button>
      </div>
    </div>
  )
}

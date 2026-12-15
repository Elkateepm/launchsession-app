import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import { readableDbError } from '../../lib/dbErrors'
import Icon from '../../lib/icons'
import OverlayPortal from '../shared/OverlayPortal'
import AskAdminLock from '../shared/AskAdminLock'
import { Avatar } from '../volunteers/vh_shared'
import { lockMessage } from '../../lib/sensitiveFields'
import { contactLabel } from '../../lib/registrationApproval'
import { GENDERS, ETHNICITY_GROUPS, RELIGIONS, LANGUAGES, YEAR_GROUPS, CIRCUMSTANCES, CONSENTS, yearGroupFor } from '../../lib/youngPersonFields'
import { formFromChild, patchFromForm, familyIdFor } from '../../lib/personEdit'
import { inp, Field, Grid, Part, Select, Toggle, Answer } from './AddYoungPeopleModal'

// Every part of a young person's record in one place: the same questions as
// Add young person, plus who may collect them, notes, membership and family.
// Parts the signed-in person cannot see are shown locked and never sent, so
// saving leaves them as stored.

const londonToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
const newId = () => (window.crypto?.randomUUID ? window.crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16) }))
const area = { ...inp, minHeight: 64, resize: 'vertical' }
const smallBtn = { minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }

export default function EditYoungPersonSheet({ child, consentRec = {}, siblings = [], everyone = [], groups = [], orgId, onClose, onSaved }) {
  const terms = useTerms()
  const mobile = useIsMobile()
  const today = useMemo(londonToday, [])
  const [form, setForm] = useState(() => formFromChild(child, consentRec))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [linkId, setLinkId] = useState('')
  const [familyBusy, setFamilyBusy] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const med = !child.medical_hidden
  const det = !child.details_hidden
  const col = !child.collection_hidden
  const label = contactLabel(child)

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !saving) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const setDob = v => setForm(f => ({
    ...f, date_of_birth: v,
    // Follow the date of birth unless someone chose a different year.
    year_group: !f.year_group || f.year_group === yearGroupFor(f.date_of_birth, today) ? (yearGroupFor(v, today) || '') : f.year_group,
  }))

  const save = async () => {
    if (saving) return
    const { patch, consents, error: bad } = patchFromForm(form, child, consentRec)
    if (bad) { setError(bad); return }
    setSaving(true)
    setError('')
    if (Object.keys(patch).length) {
      const { error: e1 } = await supabase.from('children').update(patch).eq('id', child.id)
      if (e1) { setSaving(false); setError(readableDbError(e1, 'Could not save these changes.')); return }
    }
    if (consents.length) {
      const { data: auth } = await supabase.auth.getUser()
      const now = new Date().toISOString()
      const { error: e2 } = await supabase.from('child_consents').upsert(consents.map(([type, on]) => ({
        org_id: orgId, child_id: child.id, consent_type: type, status: on ? 'granted' : 'not_granted',
        granted_by: on ? auth?.user?.id || null : null, granted_at: on ? now : null, updated_at: now,
      })), { onConflict: 'child_id,consent_type' })
      if (e2) { setSaving(false); setError(`Details saved, but the permissions did not: ${readableDbError(e2, 'try again.')}`); onSaved?.({ keepOpen: true }); return }
    }
    setSaving(false)
    onSaved?.()
  }

  // Family links save straight away: they change two records, not this form.
  const linkSibling = async () => {
    const other = everyone.find(c => c.id === linkId)
    if (!other || familyBusy) return
    setFamilyBusy(true)
    setError('')
    const familyId = familyIdFor(child, other, newId)
    const ids = [child.id, other.id].filter((id, i) => (i === 0 ? child.family_id !== familyId : other.family_id !== familyId))
    const { error: e } = await supabase.from('children').update({ family_id: familyId }).in('id', ids)
    setFamilyBusy(false)
    if (e) { setError(readableDbError(e, 'Could not link them.')); return }
    setLinkId('')
    onSaved?.({ keepOpen: true })
  }
  const unlink = async sibling => {
    if (familyBusy) return
    setFamilyBusy(true)
    const { error: e } = await supabase.from('children').update({ family_id: null }).eq('id', sibling.id)
    setFamilyBusy(false)
    if (e) { setError(readableDbError(e, 'Could not change the family.')); return }
    onSaved?.({ keepOpen: true })
  }
  const linkable = everyone.filter(c => c.id !== child.id && (!child.family_id || c.family_id !== child.family_id))
    .sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`, 'en-GB'))

  const contacts = form.collection_contacts
  const setContact = (i, k, v) => set('collection_contacts', contacts.map((c, j) => (j === i ? { ...c, [k]: v } : c)))

  return (
    <OverlayPortal>
    <div onClick={() => !saving && onClose()} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(4px)', zIndex: 10700, display: 'flex', alignItems: mobile ? 'stretch' : 'center', justifyContent: 'center', padding: mobile ? 0 : 20 }}>
      <div role="dialog" aria-modal="true" aria-labelledby="edit-yp-title" onClick={e => e.stopPropagation()}
        style={{ background: 'var(--bg, var(--surface))', width: '100%', maxWidth: 760, maxHeight: mobile ? '100%' : '92vh', height: mobile ? '100%' : undefined, borderRadius: mobile ? 0 : 22, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 24px 60px rgba(15,23,42,0.25)' }}>
        <header style={{ padding: mobile ? '16px 16px 12px' : '20px 24px 14px', background: 'var(--surface)', borderBottom: '1px solid var(--border-soft)', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="edit-yp-title" style={{ margin: 0, fontSize: 19, fontWeight: 900, color: 'var(--text)' }}>Edit {child.first_name}'s details</h2>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 3 }}>Change anything on the record, then Save.</div>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" style={{ width: 44, height: 44, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', cursor: 'pointer', flexShrink: 0 }}><Icon name="✕" /></button>
        </header>

        <div style={{ flex: 1, overflowY: 'auto', padding: mobile ? '6px 14px 20px' : '8px 24px 24px' }}>
          {(!med || !det) && (
            <AskAdminLock title="Some of this record is hidden from you" style={{ marginTop: 14 }}>
              {lockMessage({ medical: !med, details: !det })} Saving here leaves those parts as they are.
            </AskAdminLock>
          )}

          <Part title="The basics">
            <Grid mobile={mobile}>
              <Field label="First name *"><input style={inp} value={form.first_name} onChange={e => set('first_name', e.target.value)} /></Field>
              <Field label="Last name"><input style={inp} value={form.last_name} onChange={e => set('last_name', e.target.value)} /></Field>
              {det && <Field label="Date of birth"><input type="date" max={today} style={inp} value={form.date_of_birth} onChange={e => setDob(e.target.value)} /></Field>}
              <Field label="School year">
                <Select label="School year" value={form.year_group} onChange={v => set('year_group', v)}>
                  <option value="">Choose…</option>
                  {YEAR_GROUPS.map(y => <option key={y} value={y}>{y}</option>)}
                </Select>
              </Field>
              {det && <Field label="School or college"><input style={inp} value={form.school} onChange={e => set('school', e.target.value)} /></Field>}
              <Field label={terms.Group || 'Group'}>
                <input style={inp} list="edit-yp-groups" value={form.group_name} onChange={e => set('group_name', e.target.value)} placeholder={groups.length ? 'Choose or type' : ''} />
                <datalist id="edit-yp-groups">{groups.map(g => <option key={g} value={g} />)}</datalist>
              </Field>
            </Grid>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              <Toggle on={form.is_walk_in} onChange={v => set('is_walk_in', v)}>Walk-in (not a regular member)</Toggle>
            </div>
          </Part>

          {det ? (
            <Part title={label === 'Contact' ? 'Contact details' : `${label} and emergency contact`}>
              <Grid mobile={mobile}>
                <Field label={label === 'Contact' ? 'Contact name' : `${label} name`}>
                  {col ? <input style={inp} value={form.parent_name} onChange={e => set('parent_name', e.target.value)} /> : <AskAdminLock compact />}
                </Field>
                <Field label="Phone"><input style={inp} type="tel" inputMode="tel" value={form.parent_phone} onChange={e => set('parent_phone', e.target.value)} /></Field>
                <Field label="Email" wide hint="Used for “Request updated details” and the yearly check."><input style={inp} type="email" inputMode="email" value={form.parent_email} onChange={e => set('parent_email', e.target.value)} /></Field>
                <Field label="Home address"><input style={inp} value={form.address} onChange={e => set('address', e.target.value)} /></Field>
                <Field label="Postcode"><input style={{ ...inp, textTransform: 'uppercase' }} value={form.postcode} onChange={e => set('postcode', e.target.value)} /></Field>
                <Field label="Emergency contact"><input style={inp} value={form.emergency_contact_name} onChange={e => set('emergency_contact_name', e.target.value)} placeholder="Name and relationship" /></Field>
                <Field label="Emergency contact phone"><input style={inp} type="tel" inputMode="tel" value={form.emergency_contact_phone} onChange={e => set('emergency_contact_phone', e.target.value)} /></Field>
              </Grid>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                <Toggle on={form.sms_opt_out} onChange={v => set('sms_opt_out', v)}>No text messages</Toggle>
              </div>
            </Part>
          ) : <Part title="Contact details"><AskAdminLock compact /></Part>}

          {det && (
            <Part title="About them" note="All optional. Reports only ever show totals.">
              <Grid mobile={mobile}>
                <Field label="Gender">
                  <Select label="Gender" value={form.gender} onChange={v => set('gender', v)}>
                    <option value="">Choose…</option>
                    {[...new Set([...GENDERS, form.gender].filter(Boolean))].map(g => <option key={g} value={g}>{g}</option>)}
                  </Select>
                </Field>
                <Field label="Pronouns"><input style={inp} value={form.pronouns} onChange={e => set('pronouns', e.target.value)} placeholder="e.g. she/her" /></Field>
                <Field label="Ethnicity">
                  <Select label="Ethnicity" value={form.ethnicity} onChange={v => set('ethnicity', v)}>
                    <option value="">Choose…</option>
                    {ETHNICITY_GROUPS.map(([group, list]) => <optgroup key={group} label={group}>{list.map(e => <option key={e} value={e}>{e}</option>)}</optgroup>)}
                    <option value="Prefer not to say">Prefer not to say</option>
                    {form.ethnicity && !ETHNICITY_GROUPS.some(([, l]) => l.includes(form.ethnicity)) && form.ethnicity !== 'Prefer not to say' && <option value={form.ethnicity}>{form.ethnicity}</option>}
                  </Select>
                </Field>
                <Field label="First language"><input style={inp} list="edit-yp-languages" value={form.first_language} onChange={e => set('first_language', e.target.value)} placeholder="Choose or type" /></Field>
                <Field label="Religion or belief">
                  <Select label="Religion or belief" value={form.religion} onChange={v => set('religion', v)}>
                    <option value="">Choose…</option>
                    {[...new Set([...RELIGIONS, form.religion].filter(Boolean))].map(r => <option key={r} value={r}>{r}</option>)}
                  </Select>
                </Field>
              </Grid>
              <div style={{ marginTop: 10 }}>
                {CIRCUMSTANCES.filter(([k]) => med || k !== 'disability').map(([k, l]) => <Answer key={k} label={l} value={form[k]} onChange={v => set(k, v)} />)}
              </div>
              <datalist id="edit-yp-languages">{LANGUAGES.map(l => <option key={l} value={l} />)}</datalist>
            </Part>
          )}

          {med ? (
            <Part title="Health and support">
              <Field label="Allergies"><input style={inp} value={form.allergies} onChange={e => set('allergies', e.target.value)} placeholder="Leave blank if none" /></Field>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                <Toggle on={form.has_asthma} onChange={v => set('has_asthma', v)}>Asthma</Toggle>
                <Toggle on={form.has_diabetes} onChange={v => set('has_diabetes', v)}>Diabetes</Toggle>
                <Toggle on={form.has_epipen} onChange={v => set('has_epipen', v)}>Carries an EpiPen</Toggle>
                <Toggle on={form.takes_medication} onChange={v => set('takes_medication', v)}>Takes medication</Toggle>
                <Toggle on={form.has_behaviour_plan} onChange={v => set('has_behaviour_plan', v)}>Support plan</Toggle>
              </div>
              <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                {form.takes_medication && <Field label="Medication: what, when and how much"><textarea style={area} value={form.medication_details} onChange={e => set('medication_details', e.target.value)} /></Field>}
                {form.has_behaviour_plan && <Field label="Support plan notes"><textarea style={area} value={form.behaviour_plan_notes} onChange={e => set('behaviour_plan_notes', e.target.value)} /></Field>}
                <Field label="Special educational needs (SEN)"><input style={inp} value={form.sen} onChange={e => set('sen', e.target.value)} /></Field>
                {!det && <Answer label="Disability or long-term condition" value={form.disability} onChange={v => set('disability', v)} />}
                <Field label="Other medical notes"><textarea style={area} value={form.medical_notes} onChange={e => set('medical_notes', e.target.value)} /></Field>
              </div>
            </Part>
          ) : <Part title="Health and support"><AskAdminLock compact /></Part>}

          <Part title="Going home" note="Who may collect them, and anything staff must know at the door.">
            {col ? <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <Toggle on={form.travel_consent} onChange={v => set('travel_consent', v)}>Can go home on their own</Toggle>
                <Toggle on={form.collection_restricted} onChange={v => set('collection_restricted', v)}>Collection is restricted</Toggle>
              </div>
              {form.collection_restricted && <div style={{ marginTop: 12 }}><Field label="What staff must know"><textarea style={area} value={form.collection_restriction_note} onChange={e => set('collection_restriction_note', e.target.value)} placeholder="e.g. Not to be collected by …" /></Field></div>}
              <div style={{ marginTop: 14, fontSize: 12.5, fontWeight: 700, color: 'var(--text2)' }}>Who else may collect them</div>
              {contacts.length === 0 && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>Nobody added besides the {label === 'Contact' ? 'contact' : 'parent or carer'}.</div>}
              {contacts.map((c, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr 44px' : 'minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr) 44px', gap: 8, marginTop: 8, alignItems: 'center' }}>
                  <input aria-label="Name" style={inp} value={c.name} onChange={e => setContact(i, 'name', e.target.value)} placeholder="Name" />
                  {mobile && <button type="button" aria-label={`Remove ${c.name || 'this person'}`} onClick={() => set('collection_contacts', contacts.filter((_, j) => j !== i))} style={{ ...smallBtn, padding: 0 }}><Icon name="✕" /></button>}
                  <input aria-label="Relationship" style={{ ...inp, gridColumn: mobile ? '1 / -1' : undefined }} value={c.relationship} onChange={e => setContact(i, 'relationship', e.target.value)} placeholder="Relationship" />
                  <input aria-label="Phone" style={{ ...inp, gridColumn: mobile ? '1 / -1' : undefined }} type="tel" value={c.phone} onChange={e => setContact(i, 'phone', e.target.value)} placeholder="Phone" />
                  {!mobile && <button type="button" aria-label={`Remove ${c.name || 'this person'}`} onClick={() => set('collection_contacts', contacts.filter((_, j) => j !== i))} style={{ ...smallBtn, padding: 0 }}><Icon name="✕" /></button>}
                </div>
              ))}
              <button type="button" onClick={() => set('collection_contacts', [...contacts, { name: '', relationship: '', phone: '' }])} style={{ ...smallBtn, marginTop: 10 }}>+ Add someone who may collect</button>
            </> : <AskAdminLock compact />}
          </Part>

          {det ? (
            <Part title="Permissions" note={`Only tick what the ${label === 'Contact' ? 'person' : 'parent or carer'} has agreed to.`}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {CONSENTS.map(([k, l]) => <Toggle key={k} on={!!form.consents[k]} onChange={v => set('consents', { ...form.consents, [k]: v })}>{l}</Toggle>)}
              </div>
            </Part>
          ) : <Part title="Permissions"><AskAdminLock compact /></Part>}

          {det && (
            <Part title="Notes">
              <textarea aria-label="Notes" style={area} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Likes, worries, who they come with…" />
            </Part>
          )}

          <Part title="Brothers and sisters" note="Linked records share a family: the family's details are asked once on new forms, and each profile shows the others.">
            {siblings.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--text3)' }}>No brothers or sisters linked.</div>}
            <div style={{ display: 'grid', gap: 8 }}>
              {siblings.map(s => (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 6px 6px 10px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)' }}>
                  <Avatar name={`${s.first_name} ${s.last_name}`} photoUrl={s.photo_url} size={30} />
                  <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{s.first_name} {s.last_name}</span>
                  <button type="button" disabled={familyBusy} onClick={() => unlink(s)} style={smallBtn}>Unlink</button>
                </div>
              ))}
            </div>
            {linkable.length > 0 && (
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: mobile ? 'wrap' : 'nowrap' }}>
                <Select label="Link a brother or sister" value={linkId} onChange={setLinkId}>
                  <option value="">Link a brother or sister…</option>
                  {linkable.map(c => <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>)}
                </Select>
                <button type="button" disabled={!linkId || familyBusy} onClick={linkSibling}
                  style={{ ...smallBtn, flexShrink: 0, width: mobile ? '100%' : undefined, opacity: !linkId || familyBusy ? 0.55 : 1 }}>{familyBusy ? 'Linking…' : 'Link'}</button>
              </div>
            )}
          </Part>
        </div>

        <footer style={{ padding: mobile ? '12px 14px calc(12px + env(safe-area-inset-bottom, 0px))' : '14px 24px', background: 'var(--surface)', borderTop: '1px solid var(--border-soft)' }}>
          {error && <div role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 10, padding: '8px 12px', marginBottom: 10 }}>{error}</div>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" onClick={onClose} disabled={saving} style={{ flex: mobile ? 1 : '0 0 auto', minHeight: 48, padding: '0 22px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Cancel</button>
            <button type="button" onClick={save} disabled={saving}
              style={{ flex: 1, minHeight: 48, borderRadius: 12, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 14.5, fontWeight: 800, cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.6 : 1, fontFamily: 'inherit' }}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </footer>
      </div>
    </div>
    </OverlayPortal>
  )
}

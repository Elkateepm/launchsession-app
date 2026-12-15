// Editing a whole young person's record: the form's starting values, and the
// update it turns into. Pure, so the sheet and the tests agree.
//
// Fields the database hid from the signed-in person are never sent: they
// stay as stored (withoutHidden). The children view refuses a change to a
// hidden field anyway; leaving them out keeps a save from failing over them.

import { withoutHidden, CHILD_MASKED_COLUMNS } from './sensitiveFields'
import { CONSENTS, tidyPostcode } from './youngPersonFields'

const TEXT = [
  'first_name', 'last_name', 'group_name', 'school', 'year_group',
  'gender', 'pronouns', 'ethnicity', 'first_language', 'religion',
  'disability', 'free_school_meals', 'young_carer', 'looked_after',
  'parent_name', 'parent_phone', 'parent_email', 'address', 'postcode',
  'emergency_contact_name', 'emergency_contact_phone',
  'allergies', 'medical_notes', 'medication_details', 'sen', 'behaviour_plan_notes',
  'collection_restriction_note', 'notes',
]
const BOOL = [
  'has_asthma', 'has_diabetes', 'has_epipen', 'takes_medication', 'has_behaviour_plan',
  'travel_consent', 'collection_restricted', 'is_walk_in', 'sms_opt_out',
]

/** The form's starting values from a record and its consent rows ({ type: row }). */
export function formFromChild(child, consentRec = {}) {
  const form = { date_of_birth: child?.date_of_birth || '' }
  for (const k of TEXT) form[k] = child?.[k] ?? ''
  for (const k of BOOL) form[k] = child?.[k] === true
  // Older records set only has_medication.
  form.takes_medication = child?.takes_medication === true || child?.has_medication === true
  form.collection_contacts = Array.isArray(child?.collection_contacts)
    ? child.collection_contacts.map(c => ({ name: c?.name || '', relationship: c?.relationship || '', phone: c?.phone || '', ...c }))
    : []
  // Records from before the photo split only have the old 'photo' consent,
  // which was for the organisation's own use: it reads as internal.
  form.consents = Object.fromEntries(CONSENTS.map(([k]) => [k,
    (consentRec?.[k] || (k === 'photo_internal' ? consentRec?.photo : null))?.status === 'granted']))
  return form
}

// Collection contacts compared by what a person sees, so a blank phone added
// by the form is not a change.
const contactKey = list => (Array.isArray(list) ? list : []).map(c => [String(c?.name || '').trim(), String(c?.relationship || '').trim(), String(c?.phone || '').trim()])

const clean = v => (typeof v === 'string' ? v.trim() : v) || null

/**
 * The children update, and the consents that changed, for a saved form.
 * Returns { patch, consents, error }. `consents` lists only the types whose
 * answer moved, as [type, granted].
 */
export function patchFromForm(form, child, consentRec = {}) {
  if (!String(form.first_name || '').trim()) return { error: 'A first name is needed.' }
  if (form.parent_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(form.parent_email).trim())) {
    return { error: 'That email address does not look right.' }
  }
  const patch = {}
  for (const k of TEXT) patch[k] = clean(form[k])
  for (const k of BOOL) patch[k] = form[k] === true
  patch.first_name = String(form.first_name).trim()
  patch.last_name = String(form.last_name || '').trim()
  patch.date_of_birth = form.date_of_birth || null
  patch.parent_email = patch.parent_email ? patch.parent_email.toLowerCase() : null
  patch.postcode = form.postcode ? tidyPostcode(form.postcode) : null
  patch.has_medication = patch.takes_medication
  if (!patch.takes_medication) patch.medication_details = null
  if (!patch.has_behaviour_plan) patch.behaviour_plan_notes = null
  if (!patch.collection_restricted) patch.collection_restriction_note = null
  patch.collection_contacts = (form.collection_contacts || [])
    .map(c => ({ ...c, name: String(c.name || '').trim(), relationship: String(c.relationship || '').trim(), phone: String(c.phone || '').trim() }))
    .filter(c => c.name)
  // Worked out only from what this person can see: hidden, both read as blank.
  if (!child?.details_hidden) patch.profile_incomplete = !patch.date_of_birth || !patch.parent_phone

  // Only what actually changed, so a save never rewrites a field for nothing
  // (and never trips the medical-change alert when medical was untouched).
  const changed = {}
  for (const [k, v] of Object.entries(patch)) {
    const before = child?.[k]
    const same = k === 'collection_contacts'
      ? JSON.stringify(contactKey(before)) === JSON.stringify(contactKey(v))
      : (before ?? null) === (v ?? null) || (typeof v === 'boolean' && (before === true) === v)
    if (!same) changed[k] = v
  }
  const consents = CONSENTS
    .map(([k]) => [k, form.consents?.[k] === true])
    .filter(([k, on]) => on !== ((consentRec?.[k] || (k === 'photo_internal' ? consentRec?.photo : null))?.status === 'granted'))
  return { patch: withoutHidden(changed, child, CHILD_MASKED_COLUMNS), consents: child?.details_hidden ? [] : consents }
}

/**
 * Linking two records as brothers and sisters: the family id both should
 * carry. An existing id wins (theirs, then this record's), so joining one
 * child to a family of three keeps the three together.
 */
export function familyIdFor(child, sibling, makeId) {
  return sibling?.family_id || child?.family_id || makeId()
}

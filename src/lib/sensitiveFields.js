// Sensitive information on people's records, and what the signed-in person
// may see of it.
//
// The database decides (public.children, a view that blanks fields the caller
// has not been given; member_private_details and the consent, registration
// and application tables, closed by policy). This file only helps the screens
// say so: a blank allergy field must read as "ask an admin", never as "none".
//
//   medical_alerts   -- allergies, medication, EpiPen, asthma, diabetes, SEND,
//                       disability and behaviour plans
//   personal_details -- date of birth, address, family and emergency contacts,
//                       demographics, school, consents, registrations,
//                       volunteer applications, colleagues' private details
//   collection       -- who may collect (the list and the parent's name), why
//                       collection is restricted, and
//                       whether they may go home alone: open to Personal
//                       details OR Registers, so whoever runs a register can
//                       sign a young person out safely
//
// Owners and admins always see both; staff only once an admin opens them in
// Settings -> Team access.

export const MEDICAL = 'medical_alerts'
export const PERSONAL = 'personal_details'

export const ASK_ADMIN = 'Ask an admin for access'

/** Which kinds of information the database blanked on this row. */
export function hiddenOn(row) {
  return { medical: !!row?.medical_hidden, details: !!row?.details_hidden, collection: !!row?.collection_hidden }
}

/** True when any row in the list came back with this kind blanked. */
export function anyHidden(rows, kind) {
  const flag = kind === 'medical' ? 'medical_hidden' : 'details_hidden'
  return (rows || []).some(row => !!row?.[flag])
}

/**
 * Whether the signed-in person may see this kind of information, from their
 * module levels (my_module_access()). Admins always may. A level that is
 * missing (an older database, a failed fetch) is read as closed for staff and
 * open for everyone else, the same as the database's standard.
 */
export function canSee(levels, key, role) {
  if (role === 'owner' || role === 'admin') return true
  const level = levels?.[key]
  if (level) return level !== 'none'
  return role !== 'staff'
}

/** Age in whole years: from the date of birth when shown, else the age the database still gives. */
export function ageOf(person, ageFromDob) {
  if (person?.date_of_birth) {
    const fromDob = ageFromDob(person.date_of_birth)
    if (fromDob !== null && fromDob !== undefined) return fromDob
  }
  return Number.isInteger(person?.age_years) ? person.age_years : null
}

/** The sentence under a lock: what is hidden, and who can open it. */
export function lockMessage({ medical = false, details = false } = {}) {
  const parts = []
  if (medical) parts.push('medical information')
  if (details) parts.push('personal details')
  if (!parts.length) return ''
  return `You can't see ${parts.join(' or ')} on this record. ${ASK_ADMIN}: they can open it for you in Settings → Team access.`
}

/** Leave out the fields a record hid, so saving never sends a blank over them. */
export function withoutHidden(patch, row, maskedColumns) {
  const { medical, details, collection } = hiddenOn(row)
  const drop = new Set([
    ...(medical ? maskedColumns.medical : []),
    ...(details ? maskedColumns.details : []),
    ...(collection ? (maskedColumns.collection || []) : []),
  ])
  return Object.fromEntries(Object.entries(patch || {}).filter(([key]) => !drop.has(key)))
}

// Mirrors public.children_masked_columns() in the database (latest definition:
// 20261212130000_signup_form_flags.sql).
export const CHILD_MASKED_COLUMNS = {
  medical: ['allergies', 'medical_notes', 'sen', 'has_epipen', 'has_asthma', 'has_diabetes', 'takes_medication',
    'medication_details', 'has_behaviour_plan', 'has_medication', 'behaviour_plan_notes', 'disability'],
  details: ['date_of_birth', 'emergency_contact_name', 'emergency_contact_phone', 'parent_phone',
    'school', 'notes', 'parent_email', 'young_person_phone', 'young_person_email', 'gender', 'pronouns', 'ethnicity', 'first_language', 'religion', 'address',
    'postcode', 'free_school_meals', 'young_carer', 'looked_after', 'marketing_consent'],
  collection: ['parent_name', 'travel_consent', 'collection_contacts', 'collection_restriction_note', 'parent_relationship', 'authorised_collectors'],
}

// The private details kept off user_profiles (member_private_details).
export const MEMBER_PRIVATE_FIELDS = ['home_town', 'occupation', 'referral_source', 'referral_detail', 'volunteer_motivation',
  'date_of_birth', 'address', 'postcode', 'medical_conditions', 'dietary_requirements',
  'emergency_contact_name', 'emergency_contact_phone', 'emergency_contact_relationship', 'dbs_number', 'application_notes']

/** Merge member_private_details rows onto profiles (by user_id); rows the caller can't read simply aren't there. */
export function withPrivateDetails(profiles, privateRows) {
  const byId = new Map((privateRows || []).map(row => [row.user_id, row]))
  return (profiles || []).map(profile => {
    const extra = byId.get(profile.id)
    if (!extra) return profile
    const merged = { ...profile }
    for (const key of MEMBER_PRIVATE_FIELDS) if (extra[key] !== null && extra[key] !== undefined) merged[key] = extra[key]
    return merged
  })
}

/** Split a profile form's values into the profile row and the private-details row. */
export function splitPrivate(values) {
  const profile = {}
  const privateRow = {}
  for (const [key, value] of Object.entries(values || {})) {
    if (MEMBER_PRIVATE_FIELDS.includes(key)) privateRow[key] = value === '' ? null : value
    else profile[key] = value
  }
  return { profile, privateRow }
}

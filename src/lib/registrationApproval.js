// Approving a parent's sign-up (child_registration_requests): the young
// person's profile, their consents, and the request marked approved. Shared by
// Young People > Registration requests and the live register's
// "Signed up from your invite" list.
//
// A request sent from a session's Invite carries session_id. Approving it puts
// them on that register as Expected, unless the register has been closed or
// they are on it already.

export function childFromRequest(req, orgId) {
  return {
    org_id: orgId, first_name: req.first_name, last_name: req.last_name,
    date_of_birth: req.date_of_birth, group_name: req.group_name, school: req.school, year_group: req.year_group,
    address: req.address, postcode: req.postcode,
    gender: req.gender, pronouns: req.pronouns, ethnicity: req.ethnicity, first_language: req.first_language, religion: req.religion,
    disability: req.disability, free_school_meals: req.free_school_meals, young_carer: req.young_carer, looked_after: req.looked_after,
    sen: req.sen, family_id: req.family_id,
    parent_name: req.parent_name, parent_phone: req.parent_phone, parent_email: req.parent_email,
    parent_relationship: req.parent_relationship || null,
    authorised_collectors: req.authorised_collectors || null,
    marketing_consent: !!req.marketing_consent,
    emergency_contact_name: req.emergency_contact_name, emergency_contact_phone: req.emergency_contact_phone,
    allergies: req.allergies, medical_notes: req.medical_notes, has_asthma: req.has_asthma,
    has_diabetes: req.has_diabetes, takes_medication: req.takes_medication, medication_details: req.medication_details,
    has_epipen: req.has_epipen, has_behaviour_plan: req.has_behaviour_plan, behaviour_plan_notes: req.behaviour_plan_notes,
    travel_consent: req.travel_consent, notes: req.notes, active: true, profile_incomplete: false,
  }
}

export function consentRows(req, orgId, childId, authUserId, nowIso) {
  // Photo consent is split: internal use and public use. Requests from
  // before the split only have the old single consent, which was for the
  // organisation's own use -- it maps to internal, public stays off. The
  // legacy 'photo' row is kept in step with internal for older readers.
  const photoInternal = req.consent_photo_internal ?? req.consent_photo
  return [
    { consent_type: 'photo_internal', status: photoInternal ? 'granted' : 'not_granted' },
    { consent_type: 'photo_public', status: req.consent_photo_public ? 'granted' : 'not_granted' },
    { consent_type: 'photo', status: photoInternal ? 'granted' : 'not_granted' },
    { consent_type: 'trip', status: req.consent_trip ? 'granted' : 'not_granted' },
    { consent_type: 'medical', status: req.consent_medical ? 'granted' : 'not_granted' },
    { consent_type: 'data_sharing', status: req.consent_data_sharing ? 'granted' : 'not_granted' },
  ].map(c => ({ ...c, org_id: orgId, child_id: childId, granted_by: c.status === 'granted' ? authUserId : null, granted_at: c.status === 'granted' ? nowIso : null }))
}

/**
 * Resolves to { child, attendance } (attendance is the Expected row, or null)
 * or throws with the database error when the profile could not be made.
 */
export async function approveRegistration({ supabase, req, orgId, authUserId, now = () => new Date().toISOString() }) {
  const { data: child, error } = await supabase.from('children').insert(childFromRequest(req, orgId)).select().single()
  if (error || !child) throw error || new Error('Could not create the child record.')

  const nowIso = now()
  await supabase.from('child_consents').insert(consentRows(req, orgId, child.id, authUserId, nowIso))
  await supabase.from('child_registration_requests').update({
    status: 'approved', reviewed_by: authUserId, reviewed_at: nowIso, resulting_child_id: child.id,
  }).eq('id', req.id)

  let attendance = null
  if (req.session_id) {
    const { data: session } = await supabase.from('sessions').select('id, closed_at').eq('org_id', orgId).eq('id', req.session_id).maybeSingle()
    if (session && !session.closed_at) {
      const { data } = await supabase.from('attendance')
        .insert({ org_id: orgId, session_id: session.id, child_id: child.id, status: 'expected' }).select().single()
      attendance = data || null
    }
  }
  return { child, attendance }
}

/**
 * Someone 18 or over signed themselves up, or is 18 or over now: the "parent"
 * contact fields hold their own details, so call them "Contact".
 */
export function contactLabel(person, today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())) {
  if (person?.self_registered) return 'Contact'
  const dob = person?.date_of_birth
  if (dob) {
    const [y, m, d] = String(dob).split('-').map(Number)
    const [ty, tm, td] = today.split('-').map(Number)
    if (ty - y - (tm < m || (tm === m && td < d) ? 1 : 0) >= 18) return 'Contact'
  }
  return 'Parent / carer'
}

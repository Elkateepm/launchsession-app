// Shared by registration, invitations and profile edits. Keep this list narrow.
// In particular, application notes can contain staff-only information.
export const detailLimits = {
  address: 500, home_town: 120, postcode: 16, occupation: 160,
  referral_source: 100, referral_detail: 200, volunteer_motivation: 1000,
}

export function detailValues(row = {}) {
  return Object.fromEntries(Object.keys(detailLimits).map(key => [key, row[key] || '']))
}

export function cleanDetails(row) {
  const values = detailValues(row)
  for (const key of Object.keys(values)) values[key] = values[key].trim() || null
  if (values.postcode) values.postcode = values.postcode.toUpperCase()
  return values
}

// Only write edited fields. A volunteer can spend several minutes in setup
// while a coordinator adds more information to the same record.
export function changedDetails(before, after) {
  const original = cleanDetails(before)
  return Object.fromEntries(Object.entries(cleanDetails(after)).filter(([key, value]) => original[key] !== value))
}

export function inviteDetailBody(values) {
  if (!values) return {}
  const details = changedDetails({}, values)
  return Object.keys(details).length ? { volunteer_details: details } : {}
}

export function detailRows(row, self = false) {
  const d = cleanDetails(row)
  return [
    ['Home address', [d.address, d.home_town, d.postcode].filter(Boolean).join(', ')],
    ['Occupation', d.occupation],
    [self ? 'How you found us' : 'How they found us', [d.referral_source, d.referral_detail].filter(Boolean).join(' · ')],
    ['Reason for volunteering', d.volunteer_motivation],
  ]
}

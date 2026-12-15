// Colleagues' and volunteers' private details (date of birth, address,
// medical conditions, dietary needs, emergency contacts, DBS number,
// application notes) live in member_private_details, not on user_profiles.
// Everyone reads their own; anyone else only with Personal details access,
// which the database checks. Rows the caller may not read simply don't come
// back, so a merge leaves those fields empty.
import { supabase as defaultClient } from './supabase'
import { MEMBER_PRIVATE_FIELDS, withPrivateDetails, splitPrivate } from './sensitiveFields'

export { MEMBER_PRIVATE_FIELDS, withPrivateDetails, splitPrivate }

export const isPrivateField = key => MEMBER_PRIVATE_FIELDS.includes(key)

/** Private details for these people, as far as the caller may see them. */
export async function loadPrivateDetails(ids, client = defaultClient) {
  const list = [...new Set((ids || []).filter(Boolean))]
  if (!list.length) return []
  try {
    const { data, error } = await client.from('member_private_details').select('*').in('user_id', list)
    if (error) return []
    return data || []
  } catch (err) {
    // Never let the private half stop the profile itself from showing.
    return []
  }
}

/** A profile with its private details merged in (when the caller may see them). */
export async function withPrivate(profile, client = defaultClient) {
  if (!profile?.id) return profile
  const rows = await loadPrivateDetails([profile.id], client)
  return withPrivateDetails([profile], rows)[0]
}

/** Profiles with their private details merged in. */
export async function listWithPrivate(profiles, client = defaultClient) {
  const rows = await loadPrivateDetails((profiles || []).map(p => p.id), client)
  return withPrivateDetails(profiles, rows)
}

/** Save private fields for one person. Blank clears. */
export async function savePrivateDetails(userId, fields, client = defaultClient) {
  const row = { user_id: userId }
  for (const [key, value] of Object.entries(fields || {})) {
    if (isPrivateField(key)) row[key] = value === '' || value === undefined ? null : value
  }
  if (Object.keys(row).length === 1) return { error: null }
  return client.from('member_private_details').upsert(row, { onConflict: 'user_id' })
}

/**
 * Save a profile form: ordinary fields to user_profiles, private ones to
 * member_private_details. Returns the first error, if any.
 */
export async function saveProfileAndPrivate(userId, values, client = defaultClient) {
  const { profile, privateRow } = splitPrivate(values)
  if (Object.keys(profile).length) {
    const { error } = await client.from('user_profiles').update(profile).eq('id', userId)
    if (error) return { error }
  }
  return savePrivateDetails(userId, privateRow, client)
}

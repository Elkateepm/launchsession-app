import { supabase } from './supabase'
import { parsePostcode } from './peopleMap'

// Data for the map on Insights.
//
// Every query names the organisation as well as relying on RLS: a super admin
// can read every organisation's children, and a map of all of them under one
// organisation's name would be the worst kind of wrong. Names come from their
// own query (loadMapNames), fetched only when someone looks at individuals,
// and never reach the pictures, downloads or reports; nothing here asks for a
// contact detail or a medical note.

const PAGE = 1000 // PostgREST's row cap per request

async function everyRow(build) {
  let out = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1)
    if (error) throw error
    out = out.concat(data || [])
    if (!data || data.length < PAGE) return out
  }
}

/** Everyone on record, with the answers the filters use and nothing else. */
export function loadMapPeople(orgId) {
  return everyRow(() => supabase.from('children')
    .select('id, postcode, gender, ethnicity, date_of_birth, group_name, disability, free_school_meals, young_carer, looked_after, active, created_at')
    .eq('org_id', orgId)
    .order('id'))
}

/**
 * Each person's register marks in the period: the sessions they came to
 * (signed in, as the Insights "reached" figure counts them), every session
 * they were marked for (present or absent, for their attendance rate), and
 * the last day they came. Keyed by child; people never marked are absent.
 */
export async function loadMapVisits({ orgId, from, to, projects = [] }) {
  const rows = await everyRow(() => {
    let q = supabase.from('attendance')
      .select('child_id, session_id, status, sessions!inner(session_date, project_id, cancelled_at)')
      .eq('org_id', orgId)
      .in('status', ['signed_in', 'signed_out', 'absent'])
      .gte('sessions.session_date', from)
      .lte('sessions.session_date', to)
      .is('sessions.cancelled_at', null)
    if (projects.length) q = q.in('sessions.project_id', projects)
    return q.order('id')
  })
  const byChild = new Map()
  rows.forEach(r => {
    if (!byChild.has(r.child_id)) byChild.set(r.child_id, { present: new Set(), marked: new Set(), last: null })
    const v = byChild.get(r.child_id)
    v.marked.add(r.session_id)
    if (r.status === 'absent') return
    v.present.add(r.session_id)
    const day = r.sessions?.session_date
    if (day && (!v.last || day > v.last)) v.last = day
  })
  return byChild
}

/** First and last names, for the map's person cards and area lists only. */
export async function loadMapNames(orgId) {
  const rows = await everyRow(() => supabase.from('children')
    .select('id, first_name, last_name')
    .eq('org_id', orgId)
    .order('id'))
  return new Map(rows.map(r => [r.id, { first: (r.first_name || '').trim(), last: (r.last_name || '').trim() }]))
}

/** The period's sessions with where they ran, and the org's saved venues and locations. */
export async function loadMapSessions({ orgId, from, to, projects = [] }) {
  const [sessions, venues, locations] = await Promise.all([
    everyRow(() => {
      let q = supabase.from('sessions')
        .select('id, location, venue_id, project_id, bubbles')
        .eq('org_id', orgId)
        .gte('session_date', from)
        .lte('session_date', to)
        .is('cancelled_at', null)
      if (projects.length) q = q.in('project_id', projects)
      return q.order('id')
    }),
    // Inside async functions, so a failure is a rejection Promise.all can
    // report rather than a throw that strands the other requests.
    (async () => (await supabase.from('venues').select('id, name, address').eq('org_id', orgId)).data || [])(),
    (async () => (await supabase.from('locations').select('name, address, postcode').eq('org_id', orgId)).data || [])(),
  ])
  return { sessions, venues, locations }
}

// ─────────────────────────────────────────────────────────── postcodes → map

// postcodes.io: free, open source, built on the ONS postcode directory. It is
// sent postcodes only -- never a name or anything else about anyone -- and a
// postcode covers about fifteen addresses. Answers are kept for the page's
// life only, so the list of postcodes looked up is not left on a shared
// office computer.
const LOOKUP_URL = 'https://api.postcodes.io/postcodes'
const BATCH = 100 // the service's limit per request
const found = new Map() // postcode -> { lat, lng, ward, council } | null

export async function geocodePostcodes(postcodes, { fetchImpl = typeof fetch === 'function' ? fetch : null } = {}) {
  const wanted = [...new Set(postcodes.map(p => parsePostcode(p)?.postcode).filter(Boolean))]
  const todo = wanted.filter(p => !found.has(p))
  const batches = []
  for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH))
  // Four at a time is quick for a few thousand people and polite to a free service.
  for (let i = 0; i < batches.length; i += 4) {
    await Promise.all(batches.slice(i, i + 4).map(async (batch) => {
      const res = await fetchImpl(LOOKUP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postcodes: batch }),
      })
      if (!res.ok) throw new Error('The postcode lookup did not answer. Try again in a moment.')
      const json = await res.json()
      ;(json.result || []).forEach(({ query, result }) => {
        const key = parsePostcode(query)?.postcode || query
        found.set(key, result && Number.isFinite(result.latitude)
          ? { lat: result.latitude, lng: result.longitude, ward: result.admin_ward || null, council: result.admin_district || null }
          : null)
      })
    }))
  }
  return new Map(wanted.map(p => [p, found.get(p) ?? null]))
}

/** For tests: forget what has been looked up. */
export const _forgetPostcodes = () => found.clear()

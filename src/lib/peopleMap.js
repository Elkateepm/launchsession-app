import { AGE_BANDS, DOSE_BANDS } from './funderReport'
import { ETHNICITY_GROUPS, GENDERS } from './youngPersonFields'

// The rules behind the map on Insights: where the people an organisation
// works with live, narrowed by who they are, set against where the sessions
// run.
//
// Pure, so the screen and the tests agree. Nothing here sees a name: the map
// works from postcodes and the demographic answers on the Add young person
// form, and draws counts, never individuals' details.

// ─────────────────────────────────────────────────────────── postcodes

// Outward code, then the sector digit and the two-letter unit.
const POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?)(\d)([A-Z]{2})$/
const POSTCODE_IN_TEXT = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i

/**
 * A UK postcode, tidied, with the two coarser areas it sits in: the district
 * ("EH16") and the sector ("EH16 4"). Null when it is not a postcode.
 */
export function parsePostcode(raw) {
  const s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const m = POSTCODE.exec(s)
  if (!m) return null
  return { postcode: `${m[1]} ${m[2]}${m[3]}`, district: m[1], sector: `${m[1]} ${m[2]}` }
}

/** The first postcode written somewhere in a free-text address. */
export function postcodeInText(text) {
  const m = POSTCODE_IN_TEXT.exec(String(text || ''))
  return m ? parsePostcode(m[1] + m[2]) : null
}

// ─────────────────────────────────────────────────────────── who they are

/**
 * Age band on a date, the same bands and the same rule as the Insights
 * breakdown (age at the end of the period), so the two never disagree.
 */
export function ageBandAt(dob, onDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob || '') || !/^\d{4}-\d{2}-\d{2}$/.test(onDate || '')) return 'unknown'
  const [y, m, d] = dob.split('-').map(Number)
  const [ty, tm, td] = onDate.split('-').map(Number)
  const age = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0)
  if (age < 0) return 'unknown'
  if (age < 8) return 'under_8'
  if (age < 12) return 'age_8_11'
  if (age < 16) return 'age_12_15'
  if (age < 19) return 'age_16_18'
  return 'age_19_plus'
}

export const NOT_RECORDED = 'Not recorded'

export function genderOf(value) {
  const t = String(value || '').trim()
  if (!t) return NOT_RECORDED
  const hit = GENDERS.find(g => g.toLowerCase() === t.toLowerCase())
  if (hit) return hit
  if (/^(m|boy|man)$/i.test(t)) return 'Male'
  if (/^(f|girl|woman)$/i.test(t)) return 'Female'
  return 'Other'
}

// The census group names are long for a chip; the short form is what people
// say anyway. The full name stays in the tooltip and the download.
export const ETHNICITY_SHORT = {
  'Asian or Asian British': 'Asian',
  'Black, Black British, Caribbean or African': 'Black',
  'Mixed or multiple ethnic groups': 'Mixed',
  White: 'White',
  'Other ethnic group': 'Other',
}

const ETHNICITY_LOOKUP = new Map(ETHNICITY_GROUPS.flatMap(([group, list]) => list.map(v => [v.toLowerCase(), [group, v]])))

/**
 * The census group and the specific answer. Answers typed before the form
 * offered the census list ("White Scottish", "Black African") are placed in
 * their group by their first word rather than lumped in with "Other".
 */
export function ethnicityOf(value) {
  const t = String(value || '').trim()
  if (!t) return { group: NOT_RECORDED, detail: NOT_RECORDED }
  if (/prefer not/i.test(t)) return { group: 'Prefer not to say', detail: 'Prefer not to say' }
  const hit = ETHNICITY_LOOKUP.get(t.toLowerCase())
  if (hit) return { group: hit[0], detail: hit[1] }
  const word = t.toLowerCase()
  const group = /^white/.test(word) ? 'White'
    : /^black/.test(word) ? 'Black, Black British, Caribbean or African'
      : /^(asian|indian|pakistani|bangladeshi|chinese)/.test(word) ? 'Asian or Asian British'
        : /^mixed/.test(word) ? 'Mixed or multiple ethnic groups'
          : 'Other ethnic group'
  return { group, detail: t }
}

export const CIRCUMSTANCE_OPTIONS = [
  { key: 'free_school_meals', label: 'Free school meals' },
  { key: 'disability', label: 'Disability or condition' },
  { key: 'young_carer', label: 'Young carer' },
  { key: 'looked_after', label: 'Care-experienced' },
]

export function visitBand(n) {
  if (!n || n < 1) return null
  if (n === 1) return 'attended_once'
  if (n < 5) return 'attended_2_4'
  if (n < 10) return 'attended_5_9'
  return 'attended_10_plus'
}

/**
 * One person as the map needs them: where they live and the answers the
 * filters use. `visits` is how many sessions they came to in the period;
 * `geo` is their postcode's place on the map, when it was found.
 */
export function toMapPerson(child, { onDate, visits = 0, geo = null, joinedOn = null }) {
  const pc = parsePostcode(child.postcode)
  const eth = ethnicityOf(child.ethnicity)
  return {
    id: child.id,
    pc,
    geo: pc ? geo : null,
    gender: genderOf(child.gender),
    age: ageBandAt(child.date_of_birth, onDate),
    ethnicity: eth.group,
    ethnicity_detail: eth.detail,
    needs: CIRCUMSTANCE_OPTIONS.filter(o => child[o.key] === 'yes').map(o => o.key),
    visits,
    visit_band: visitBand(visits),
    group: child.group_name || null,
    active: child.active !== false,
    joinedOn,
  }
}

// ─────────────────────────────────────────────────────────── filters

const listed = (list) => list.map(v => ({ value: v, label: v }))

/**
 * The filters, in the order the panel shows them. Within one filter, ticking
 * two options shows people who match either; across filters, all must match.
 */
export const DIMENSIONS = [
  { key: 'gender', label: 'Gender', options: listed([...GENDERS, NOT_RECORDED]), value: p => p.gender },
  { key: 'age', label: 'Age', options: AGE_BANDS.map(b => ({ value: b.key, label: b.label })), value: p => p.age },
  {
    key: 'ethnicity', label: 'Ethnicity',
    options: [...ETHNICITY_GROUPS.map(([g]) => ({ value: g, label: ETHNICITY_SHORT[g] || g, title: g })), ...listed(['Prefer not to say', NOT_RECORDED])],
    value: p => p.ethnicity,
  },
  {
    key: 'ethnicity_detail', label: 'Ethnicity in detail',
    options: [...ETHNICITY_GROUPS.flatMap(([, list]) => listed(list)), ...listed(['Prefer not to say', NOT_RECORDED])],
    value: p => p.ethnicity_detail,
  },
  { key: 'visits', label: 'How often they came', onlyFor: 'came', options: DOSE_BANDS.map(b => ({ value: b.key, label: b.label })), value: p => p.visit_band },
  { key: 'needs', label: 'Circumstances', multi: true, options: CIRCUMSTANCE_OPTIONS.map(o => ({ value: o.key, label: o.label })), value: p => p.needs },
]

export const dimension = (key) => DIMENSIONS.find(d => d.key === key)

export function matches(person, filters, skip = null) {
  for (const d of DIMENSIONS) {
    if (d.key === skip) continue
    const chosen = filters?.[d.key]
    if (!chosen?.length) continue
    const v = d.value(person)
    if (d.multi ? !v.some(x => chosen.includes(x)) : !chosen.includes(v)) return false
  }
  return true
}

/**
 * The options for one filter with how many people each would show, counted
 * among the people the *other* filters leave -- so a count is always what
 * ticking that option gives. Options nobody has are left out unless ticked;
 * answers outside the list (old free text) are added after it.
 */
export function facet(people, filters, key) {
  const d = dimension(key)
  const counts = new Map()
  for (const p of people) {
    if (!matches(p, filters, key)) continue
    const v = d.value(p)
    for (const x of d.multi ? v : [v]) if (x != null) counts.set(x, (counts.get(x) || 0) + 1)
  }
  const chosen = filters?.[key] || []
  const known = new Set(d.options.map(o => o.value))
  const out = d.options
    .map(o => ({ ...o, count: counts.get(o.value) || 0 }))
    .filter(o => o.count > 0 || chosen.includes(o.value))
  const extra = [...counts.entries()].filter(([v]) => !known.has(v))
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .map(([v, n]) => ({ value: v, label: v, count: n }))
  return [...out, ...extra]
}

export const activeFilterCount = (filters) => DIMENSIONS.reduce((n, d) => n + (filters?.[d.key]?.length || 0), 0)

export function withoutOnlyFor(filters, who) {
  const next = { ...filters }
  DIMENSIONS.forEach(d => { if (d.onlyFor && d.onlyFor !== who) delete next[d.key] })
  return next
}

// ─────────────────────────────────────────────────────────── who is shown

export const WHO = [
  { key: 'came', label: 'Came in this period', short: 'Came' },
  { key: 'new', label: 'New in this period', short: 'New' },
  { key: 'all', label: 'Everyone on record', short: 'Everyone' },
]

/**
 * The people a "who" choice covers before any filter. Groups narrow every
 * choice, the same exact-match rule as the Insights figures.
 */
export function whoSet(people, who, { from, to, groups = [] } = {}) {
  return people.filter(p => {
    if (groups.length && !groups.includes(p.group)) return false
    if (who === 'came') return p.visits > 0
    if (who === 'new') return !!p.joinedOn && p.joinedOn >= from && p.joinedOn <= to
    return p.active
  })
}

// ─────────────────────────────────────────────────────────── distance

const RAD = Math.PI / 180
/** Straight-line distance in miles. */
export function milesBetween(a, b) {
  const dLat = (b.lat - a.lat) * RAD
  const dLng = (b.lng - a.lng) * RAD
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function nearest(point, places) {
  let best = null
  for (const pl of places) {
    if (!pl.geo) continue
    const miles = milesBetween(point, pl.geo)
    if (!best || miles < best.miles) best = { place: pl, miles }
  }
  return best
}

export function fmtMiles(m) {
  if (m == null) return '—'
  if (m < 0.1) return 'under 0.1 miles'
  if (m < 10) return `${m.toFixed(1)} miles`
  return `${Math.round(m)} miles`
}

// ─────────────────────────────────────────────────────────── areas

export const LEVELS = [
  { key: 'ward', label: 'Council ward', noun: 'ward' },
  { key: 'district', label: 'Postcode district', noun: 'postcode district' },
  { key: 'sector', label: 'Postcode sector', noun: 'postcode sector' },
]

function areaOf(p, level) {
  if (level === 'ward') {
    if (!p.geo?.ward) return null
    return { key: `${p.geo.ward}|${p.geo.council || ''}`, label: p.geo.ward, sub: p.geo.council || null }
  }
  if (level === 'sector') return { key: p.pc.sector, label: p.pc.sector, sub: p.geo?.council || null }
  return { key: p.pc.district, label: p.pc.district, sub: p.geo?.council || null }
}

/**
 * People on the map grouped into areas, biggest first. An area sits at the
 * middle of the postcodes in it. Each carries its own people so the area card
 * can break them down without a second pass.
 */
export function buildAreas(people, level) {
  const by = new Map()
  for (const p of people) {
    if (!p.geo) continue
    const a = areaOf(p, level)
    if (!a) continue
    if (!by.has(a.key)) by.set(a.key, { ...a, people: [], lat: 0, lng: 0 })
    const row = by.get(a.key)
    row.people.push(p)
    row.lat += p.geo.lat
    row.lng += p.geo.lng
  }
  return [...by.values()].map(a => ({
    ...a, count: a.people.length, lat: a.lat / a.people.length, lng: a.lng / a.people.length,
  })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
}

/** How the people in an area (or on the map) split on one filter's options. */
export function splitBy(people, key) {
  const d = dimension(key)
  const counts = new Map()
  people.forEach(p => {
    const v = d.value(p)
    for (const x of d.multi ? v : [v]) if (x != null) counts.set(x, (counts.get(x) || 0) + 1)
  })
  const labelOf = new Map(d.options.map(o => [o.value, o.label]))
  return [...counts.entries()].map(([value, count]) => ({ value, label: labelOf.get(value) || value, count }))
    .sort((a, b) => b.count - a.count)
}

/**
 * People drawn as dots. Brothers and sisters share a postcode, so dots at
 * the same spot are spread in a small spiral (tens of metres) rather than
 * stacked into what looks like one.
 */
export function dotsFor(people) {
  const seen = new Map()
  return people.filter(p => p.geo).map(p => {
    const i = seen.get(p.pc.postcode) || 0
    seen.set(p.pc.postcode, i + 1)
    const r = i ? 0.00022 * Math.sqrt(i) : 0
    const a = i * 2.39996
    return { id: p.id, lat: p.geo.lat + r * Math.sin(a), lng: p.geo.lng + r * Math.cos(a) * 1.6 }
  })
}

/**
 * Bounds that frame most of the map. One family who moved to Glasgow should
 * not shrink a map of east Edinburgh to a dot: with ten or more points, the
 * tenth furthest from the middle are left outside the frame (still drawn,
 * one zoom out away) and `outside` says how many.
 */
export function focusBounds(points, { keep = 0.9 } = {}) {
  const pts = points.filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng))
  if (!pts.length) return null
  const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }
  const mid = { lat: median(pts.map(p => p.lat)), lng: median(pts.map(p => p.lng)) }
  const kept = pts.length < 10 ? pts
    : [...pts].sort((a, b) => milesBetween(mid, a) - milesBetween(mid, b)).slice(0, Math.ceil(pts.length * keep))
  const lats = kept.map(p => p.lat)
  const lngs = kept.map(p => p.lng)
  return {
    bounds: [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]],
    outside: pts.length - kept.length,
  }
}

// ─────────────────────────────────────────────────────────── places

const placeName = (text) => String(text || '').split(',')[0].trim()

/**
 * Where the sessions ran, one place per postcode. A session's postcode comes
 * from its venue's address, a saved location of the same name, or the
 * location typed on the session. A session typed with only a name
 * ("Sandy's Community Centre") takes the postcode another session at the
 * same name was given. Sessions still without one are counted, not placed.
 */
export function buildPlaces(sessions, { venues = [], locations = [] } = {}) {
  const venueById = new Map(venues.map(v => [v.id, v]))
  const locationByName = new Map(locations.filter(l => l.name).map(l => [l.name.trim().toLowerCase(), l]))
  const resolve = (s) => {
    const v = s.venue_id && venueById.get(s.venue_id)
    if (v) {
      const pc = postcodeInText(v.address) || postcodeInText(v.name)
      if (pc) return { pc, name: v.name || placeName(v.address) }
    }
    const loc = locationByName.get(placeName(s.location).toLowerCase()) || locationByName.get(String(s.location || '').trim().toLowerCase())
    if (loc) {
      const pc = parsePostcode(loc.postcode) || postcodeInText(loc.address)
      if (pc) return { pc, name: loc.name }
    }
    const pc = postcodeInText(s.location)
    return pc ? { pc, name: placeName(s.location) } : null
  }

  const resolved = sessions.map(s => ({ s, r: resolve(s) }))
  const byName = new Map()
  resolved.forEach(({ s, r }) => { if (r) byName.set(placeName(s.location).toLowerCase(), r.pc) })

  const places = new Map()
  let unplaced = 0
  resolved.forEach(({ s, r }) => {
    const pc = r?.pc || byName.get(placeName(s.location).toLowerCase())
    if (!pc) { unplaced += 1; return }
    if (!places.has(pc.postcode)) places.set(pc.postcode, { key: pc.postcode, postcode: pc.postcode, sessions: 0, names: new Map() })
    const pl = places.get(pc.postcode)
    pl.sessions += 1
    const name = r?.name || placeName(s.location)
    if (name) pl.names.set(name, (pl.names.get(name) || 0) + 1)
  })
  const list = [...places.values()].map(pl => {
    // The name most sessions there were given, preferring a fuller one on a tie.
    const name = [...pl.names.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0]?.[0] || pl.postcode
    return { key: pl.key, postcode: pl.postcode, name, sessions: pl.sessions }
  }).sort((a, b) => b.sessions - a.sessions)
  return { places: list, unplaced }
}

/**
 * Sessions the map's places come from: in the period, not cancelled, in the
 * chosen projects, and -- with groups chosen -- planned for those groups or
 * attended by someone in them, the rule the Insights figures use.
 */
export function sessionsInScope(sessions, { groups = [], groupSessionIds = new Set() } = {}) {
  if (!groups.length) return sessions
  return sessions.filter(s => (Array.isArray(s.bubbles) && s.bubbles.some(b => groups.includes(b))) || groupSessionIds.has(s.id))
}

// ─────────────────────────────────────────────────────────── in words

const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0)

/**
 * A few plain sentences about what the map shows, for people who would
 * rather read than squint at bubbles. Counts only.
 */
export function mapFacts({ shown, mapped, areas, places, level, terms }) {
  const facts = []
  const people = terms?.people || 'young people'
  const sessions = terms?.sessions || 'sessions'
  const noun = (LEVELS.find(l => l.key === level) || LEVELS[0]).noun
  if (!mapped.length) return facts

  const top = areas[0]
  if (top) {
    facts.push({ key: 'top', tone: 'neutral', text: `More live in ${top.label} than anywhere else: ${top.count} of ${mapped.length} (${pct(top.count, mapped.length)}%).` })
  }
  if (areas.length > 3) {
    const three = areas.slice(0, 3).reduce((t, a) => t + a.count, 0)
    facts.push({ key: 'spread', tone: 'neutral', text: `They come from ${areas.length} different ${noun}s; the top three account for ${pct(three, mapped.length)}%.` })
  } else if (areas.length > 1) {
    facts.push({ key: 'spread', tone: 'neutral', text: `They come from ${areas.length} ${noun}s.` })
  }

  const placed = places.filter(p => p.geo)
  if (placed.length) {
    const miles = mapped.map(p => nearest(p.geo, placed).miles).sort((a, b) => a - b)
    const within = miles.filter(m => m <= 1).length
    const median = miles[Math.floor((miles.length - 1) / 2)]
    facts.push({ key: 'distance', tone: 'good', text: `${pct(within, miles.length)}% live within a mile of a place you ran ${sessions}. Half live within ${fmtMiles(median)}.` })
  }

  const missing = shown.length - mapped.length
  if (missing > 0) {
    facts.push({ key: 'missing', tone: 'info', text: `${missing} of the ${shown.length} ${people} shown ${missing === 1 ? 'is' : 'are'} not on the map: no postcode recorded, or one that could not be found.` })
  }
  return facts
}

// ─────────────────────────────────────────────────────────── download

/** The areas as CSV blocks for toCsv: counts only, never names. */
export function areasCsvBlocks({ areas, places, level, total, terms, rangeLabel, whoLabel, filterLabels = [] }) {
  const lv = LEVELS.find(l => l.key === level) || LEVELS[0]
  const placed = places.filter(p => p.geo)
  const rows = areas.map(a => {
    const near = placed.length ? a.people.filter(p => nearest(p.geo, placed).miles <= 1).length : null
    return [a.label, a.sub || '', a.count, pct(a.count, total), near == null ? '' : near]
  })
  return [
    { title: `Where ${terms?.people || 'young people'} live: ${whoLabel}, ${rangeLabel}${filterLabels.length ? ` (${filterLabels.join('; ')})` : ''}` },
    {
      columns: [{ label: lv.label }, { label: 'Council' }, { label: terms?.People || 'People' }, { label: 'Share %' }, { label: 'Within a mile of a session place' }],
      rows,
    },
    ...(places.length ? [{
      title: `Where ${terms?.sessions || 'sessions'} ran`,
      columns: [{ label: 'Place' }, { label: 'Postcode' }, { label: terms?.Sessions || 'Sessions' }],
      rows: places.map(p => [p.name, p.postcode, p.sessions]),
    }] : []),
  ]
}

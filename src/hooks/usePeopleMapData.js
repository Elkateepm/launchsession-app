import { useEffect, useMemo, useState } from 'react'
import { buildPlaces, parsePostcode, sessionsInScope, toMapPerson } from '../lib/peopleMap'
import { geocodePostcodes, loadMapPeople, loadMapSessions, loadMapVisits } from '../lib/peopleMapService'
import { dayInLondon } from '../lib/today'

// Everything the map needs for one period, loaded once and shared by the map
// on Insights, the report studio's map sections and the funder report, so all
// three count the same people the same way.
//
// Returns people as map people (no names), the places sessions ran, and the
// period before's visits when `previous` is given, for the comparison.

export function usePeopleMapData({ orgId, from, to, valid = true, projects = [], groups = [], previous = null, enabled = true }) {
  const [people, setPeople] = useState(null)
  const [visits, setVisits] = useState(null)
  const [prevVisits, setPrevVisits] = useState(null)
  const [sess, setSess] = useState(null)
  const [geo, setGeo] = useState(null)
  const [periodLoading, setPeriodLoading] = useState(true)
  const [error, setError] = useState('')
  const [geoError, setGeoError] = useState('')
  const [attempt, setAttempt] = useState(0)
  // Arrays from callers are often rebuilt each render; their contents are
  // what matters.
  const projectsKey = projects.join(',')
  const groupsKey = groups.join('\u0001')
  const groupList = useMemo(() => (groupsKey ? groupsKey.split('\u0001') : []), [groupsKey])
  const prevFrom = previous?.from || null
  const prevTo = previous?.to || null

  useEffect(() => {
    if (!enabled || !orgId) return undefined
    let live = true
    loadMapPeople(orgId)
      .then(rows => { if (live) setPeople(rows) })
      .catch(e => { if (live) setError(e.message || 'Could not load the people on record.') })
    return () => { live = false }
  }, [enabled, orgId, attempt])

  useEffect(() => {
    if (!enabled || !orgId || !valid || !from || !to) return undefined
    let live = true
    const list = projectsKey ? projectsKey.split(',') : []
    setPeriodLoading(true)
    setError('')
    Promise.all([
      loadMapVisits({ orgId, from, to, projects: list }),
      loadMapSessions({ orgId, from, to, projects: list }),
      prevFrom && prevTo ? loadMapVisits({ orgId, from: prevFrom, to: prevTo, projects: list }) : Promise.resolve(null),
    ]).then(([v, s, pv]) => {
      if (!live) return
      setVisits(v); setSess(s); setPrevVisits(pv); setPeriodLoading(false)
    }).catch(e => { if (live) { setError(e.message || 'Could not load the period.'); setPeriodLoading(false) } })
    return () => { live = false }
  }, [enabled, orgId, valid, from, to, projectsKey, prevFrom, prevTo, attempt])

  const groupSessionIds = useMemo(() => {
    const ids = new Set()
    if (!groupList.length || !visits || !people) return ids
    people.forEach(c => { if (groupList.includes(c.group_name)) visits.get(c.id)?.present.forEach(id => ids.add(id)) })
    return ids
  }, [groupList, visits, people])

  const placeInfo = useMemo(() => (sess
    ? buildPlaces(sessionsInScope(sess.sessions, { groups: groupList, groupSessionIds }), sess)
    : { places: [], unplaced: 0 }), [sess, groupList, groupSessionIds])

  useEffect(() => {
    if (!enabled || !people || !sess) return undefined
    let live = true
    setGeoError('')
    geocodePostcodes([...people.map(c => c.postcode), ...placeInfo.places.map(p => p.postcode)])
      .then(m => { if (live) setGeo(m) })
      .catch(e => { if (live) setGeoError(e.message || 'Could not look up the postcodes.') })
    return () => { live = false }
  }, [enabled, people, sess, placeInfo, attempt])

  const mapPeople = useMemo(() => (people || []).map(c => toMapPerson(c, {
    onDate: to,
    visits: visits?.get(c.id)?.present.size || 0,
    marked: visits?.get(c.id)?.marked.size || 0,
    lastCame: visits?.get(c.id)?.last || null,
    prevVisits: prevVisits?.get(c.id)?.present.size || 0,
    geo: geo?.get(parsePostcode(c.postcode)?.postcode) || null,
    joinedOn: dayInLondon(c.created_at),
  })), [people, visits, prevVisits, geo, to])

  const places = useMemo(() => placeInfo.places.map(p => ({ ...p, geo: geo?.get(p.postcode) || null })), [placeInfo, geo])

  const ready = !!people && !!sess && !!geo
  return {
    people: mapPeople,
    places,
    unplaced: placeInfo.unplaced,
    loaded: !!people,
    ready,
    settled: ready && !periodLoading,
    periodLoading,
    locating: !!people && !!sess && !geo && !geoError,
    error,
    geoError,
    retry: () => { setError(''); setGeoError(''); setAttempt(a => a + 1) },
  }
}

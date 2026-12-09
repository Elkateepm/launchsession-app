import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { shiftDay } from '../hub/daySnapshotRules'

// What the header's search looks through on the pages other than Home (Home
// hands over what it has already loaded). Read the first time the box is
// opened, not with every page: most visits never search. Kept for two
// minutes, so moving between pages does not read it again. Only what this
// login may see is asked for: no young people without access to them.

const CHILD_COLS = 'id, first_name, last_name, group_name, year_group, active'
const SESSION_COLS = 'id, title, session_date, end_date, start_time, end_time, location, status, cancelled_at, closed_at, archived_at, session_type'
const FRESH_MS = 2 * 60 * 1000
const EMPTY = []
const cache = new Map()

/** For tests, and for anything that changes who may see what. */
export function clearHeaderSearchCache() { cache.clear() }

export function useHeaderSearchData({ orgId, userId, people = false, sessions = false, today }) {
  const key = `${orgId}|${userId}|${people ? 'p' : ''}${sessions ? 's' : ''}`
  const [data, setData] = useState(() => cache.get(key) || null)
  const [loading, setLoading] = useState(false)
  const latest = useRef(key)
  const busy = useRef(null)
  // Another organisation, login or access level: never show the last one's.
  useEffect(() => {
    latest.current = key
    setData(cache.get(key) || null)
    setLoading(false)
  }, [key])

  const load = useCallback(() => {
    if (!orgId || !today) return
    const hit = cache.get(key)
    if (hit && Date.now() - hit.at < FRESH_MS) { setData(hit); return }
    if (busy.current === key) return
    busy.current = key
    setLoading(true)
    const none = Promise.resolve({ data: EMPTY })
    Promise.all([
      people ? supabase.from('children').select(CHILD_COLS).eq('org_id', orgId).eq('active', true).order('first_name', { ascending: true }) : none,
      sessions ? supabase.from('sessions').select(SESSION_COLS).eq('org_id', orgId)
        .gte('session_date', shiftDay(today, -60)).lte('session_date', shiftDay(today, 180))
        .order('session_date', { ascending: true }) : none,
    ]).then(([kids, sess]) => {
      const next = { at: Date.now(), children: kids?.data || EMPTY, sessions: sess?.data || EMPTY }
      // A refused or failed read is tried again next time the box opens.
      if (!kids?.error && !sess?.error) cache.set(key, next)
      if (latest.current === key) setData(next)
    }).catch(() => { /* offline: the box finds pages and actions only */ })
      .finally(() => {
        if (busy.current === key) busy.current = null
        if (latest.current === key) setLoading(false)
      })
  }, [key, orgId, people, sessions, today])

  return { children: data?.children || EMPTY, sessions: data?.sessions || EMPTY, loading, load }
}

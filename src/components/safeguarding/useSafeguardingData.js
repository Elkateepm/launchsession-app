import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { londonToday } from './sgModel'
import { fetchAllRows } from '../../lib/pagedRows'

// Everything the Safeguarding Hub reads, loaded once for the whole hub.
//
// Every table here was already read by one tab or another (concerns by the
// dashboard, cases by Case Management, injuries by the accident book); loading
// them together is what lets one screen say what is open across all of them.
// Row-level security still decides what comes back: a table someone cannot
// read simply comes back empty, and the hub shows less.
//
// Polled, not subscribed: Realtime crashes iOS WebKit in this app. The poll
// pauses while the app is in the background and catches up on return.

const POLL_MS = 60000
const EMPTY = { concerns: [], cases: [], tasks: [], injuries: [], checks: [], children: [], todaySessions: [] }

export default function useSafeguardingData(org) {
  const orgId = org?.id
  const [data, setData] = useState(EMPTY)
  const [loading, setLoading] = useState(true)
  const [today, setToday] = useState(londonToday)
  const live = useRef(true)

  const load = useCallback(async () => {
    if (!orgId) return
    const day = londonToday()
    // A paged table that fails to load whole leaves its list empty, as
    // every other table here already does on error, rather than breaking
    // the hub -- and never presents a partial set as the complete counts.
    const loadAll = async (fetchPage, errorMessage) => {
      try {
        return { data: await fetchAllRows(fetchPage, { errorMessage }) }
      } catch (error) {
        return { data: [], error }
      }
    }
    const [con, cs, tasks, inj, chk, kids, sess] = await Promise.all([
      supabase.from('cause_for_concern').select('*').eq('org_id', orgId).order('created_at', { ascending: false }),
      supabase.from('cases').select('id, child_id, child_name, category, case_type, summary, status, risk_level, priority, assigned_to, assigned_to_user_id, next_review_date, requires_dsl, immediate_danger, risk_ack_at, archived, resolved_at, created_at, updated_at, source_concern_id').eq('org_id', orgId).order('created_at', { ascending: false }),
      supabase.from('case_tasks').select('id, case_id, title, due_date, completed').eq('org_id', orgId).eq('completed', false),
      // The whole accident book, paged: the hub counts entries still to
      // finish, and a newest-300 cap undercounted exactly the oldest
      // unfinished ones.
      loadAll((from, to) => supabase
        .from('child_injuries')
        .select('id, child_id, child_name, session_id, occurred_at, injury_type, body_part, what_happened, parent_notified, follow_up_needed, sent_to_hospital, created_at', { count: 'exact' })
        .eq('org_id', orgId)
        .order('occurred_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to), 'The full accident book could not be loaded.'),
      // Every wellbeing check, paged the same way: the hub's low-mood
      // counts and each child's check-in history read from this list, and
      // the old newest-300 cap dropped the oldest checks silently once an
      // organisation passed 300. created_at then id is the stable order
      // the pages need; the columns and org scope are unchanged.
      loadAll((from, to) => supabase
        .from('wellbeing_checks')
        .select('id, child_id, mood, note, created_at', { count: 'exact' })
        .eq('org_id', orgId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to), 'The full wellbeing check history could not be loaded.'),
      supabase.from('children').select('*').eq('org_id', orgId).eq('active', true).order('first_name'),
      supabase.from('sessions').select('id, title, session_date, start_time, end_time, location, status').eq('org_id', orgId).eq('session_date', day).order('start_time'),
    ])
    if (!live.current) return
    setData({
      concerns: con.data || [], cases: cs.data || [], tasks: tasks.data || [], injuries: inj.data || [],
      checks: chk.data || [], children: kids.data || [],
      todaySessions: (sess.data || []).filter(s => s.status !== 'cancelled'),
    })
    setToday(day)
    setLoading(false)
  }, [orgId])

  useEffect(() => {
    live.current = true
    load()
    return () => { live.current = false }
  }, [load])

  useEffect(() => {
    const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
    const timer = setInterval(() => { if (visible()) load() }, POLL_MS)
    const onVisible = () => { if (visible()) load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [load])

  return { ...data, today, loading, reload: load }
}

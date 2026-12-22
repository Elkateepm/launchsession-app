import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { createCoalescedReload } from '../../lib/coalescedReload'

// Only the open register is polled. Two tabs can wake each other sooner,
// but they exchange no names, attendance or collection details. Each view
// still has to read its own permitted rows from the server.
export const REGISTER_POLL_MS = 5000
const PAGE = 1000

export async function readAttendance(orgId, sessionId) {
  const rows = []
  for (;;) {
    const query = supabase.from('attendance').select('*').eq('org_id', orgId).eq('session_id', sessionId).order('id')
    const result = await (rows.length ? query.range(rows.length, rows.length + PAGE - 1) : query)
    if (result.error || !result.data) throw result.error || new Error('Missing attendance')
    rows.push(...result.data)
    if (result.data.length < PAGE) return rows
  }
}

async function missingPeople(orgId, rows, people) {
  const known = new Set(people.map(p => p.id))
  const ids = [...new Set(rows.map(row => row.child_id).filter(id => id && !known.has(id)))]
  const found = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('children').select('*').eq('org_id', orgId).in('id', ids.slice(i, i + 100))
    if (error) throw error
    found.push(...(data || []))
  }
  return found
}

export function mergeById(previous, saved) {
  const byId = new Map(previous.map(row => [row.id, row]))
  saved.forEach(row => byId.set(row.id, row))
  return [...byId.values()]
}

export function useRegisterSync({ orgId, session, people, setAttendance, setSession, setStaff, addPeople, enabled, onSnapshot }) {
  const sessionId = session?.id
  const closed = !!session?.closed_at
  const [syncError, setSyncError] = useState(false)
  const [lastRead, setLastRead] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const writeSeq = useRef(0)
  const pending = useRef(new Set())
  const channel = useRef(null)
  const request = useRef(null)
  const refresh = useCallback(() => request.current?.(), [])
  const changed = useCallback(() => {
    writeSeq.current += 1
    try { channel.current?.postMessage('refresh') } catch { /* polling still runs */ }
  }, [])
  const latest = useRef(null)
  latest.current = { people, addPeople, onSnapshot }

  useEffect(() => {
    if (!enabled || !orgId || !sessionId || closed) return
    let active = true
    const poll = createCoalescedReload(async () => {
      if (document.visibilityState === 'hidden') return
      // A conflict or a wake-up can arrive while a write is finishing.
      // Queue a single trailing check instead of losing that request.
      if (pending.current.size) { poll(); return }
      const seq = writeSeq.current
      const stale = () => !active || seq !== writeSeq.current || pending.current.size
      setRefreshing(true)
      try {
        const [rows, current, staff] = await Promise.all([
          readAttendance(orgId, sessionId),
          supabase.from('sessions').select('id, opened_at, opened_by, register_opened_at, closed_at, closed_by, register_status')
            .eq('org_id', orgId).eq('id', sessionId).single(),
          supabase.from('session_staff').select('*').eq('org_id', orgId).eq('session_id', sessionId),
        ])
        if (stale()) return
        if (current.error || current.data?.id !== sessionId || staff.error || !staff.data) throw new Error('Register unavailable')
        const extra = await missingPeople(orgId, rows, latest.current.people)
        if (stale()) return
        if (extra.length) latest.current.addPeople(extra)
        setAttendance(rows)
        setStaff(staff.data)
        setSession(prev => prev.id === sessionId && !prev.closed_at ? { ...prev, ...current.data } : prev)
        latest.current.onSnapshot?.(rows, current.data, extra)
        setLastRead(new Date())
        setSyncError(false)
      } catch {
        if (!stale()) setSyncError(true)
      } finally {
        if (active) {
          setRefreshing(false)
          if (stale()) poll()
        }
      }
    }, 1500)
    request.current = poll
    const offline = () => setSyncError(true)
    const wake = () => { if (document.visibilityState !== 'hidden') poll() }
    if (navigator.onLine === false) offline()
    try {
      if (typeof window.BroadcastChannel === 'function') {
        channel.current = new window.BroadcastChannel(`register:${orgId}:${sessionId}`)
        channel.current.onmessage = event => { if (event.data === 'refresh') wake() }
      }
    } catch { /* some private browsers disable BroadcastChannel */ }
    // Home opens from a cached card. Other entry points just read the register.
    if (latest.current.onSnapshot) wake()
    const timer = setInterval(wake, REGISTER_POLL_MS)
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    window.addEventListener('offline', offline)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      window.removeEventListener('offline', offline)
      channel.current?.close()
      channel.current = null
      request.current = null
      poll.stop()
    }
  }, [orgId, sessionId, closed, enabled, setAttendance, setSession, setStaff])

  return { writeSeq, pending, changed, refresh, syncError, refreshing, lastRead }
}

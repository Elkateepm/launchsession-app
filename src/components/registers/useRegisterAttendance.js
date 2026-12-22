import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import {
  bulkSignOutAllowed, openedSession, registerIsOpen, rowAction,
  startSessionOnFirstSignIn, startsOnSignIn, statusOf, undoPatch,
} from '../../lib/registerOpening'
import { mergeById, useRegisterSync } from './useRegisterSync'

export const timeAtDoor = date => date ? new Date(date).toLocaleTimeString('en-GB', {
  timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit',
}) : ''

export const needsCollection = (org, child) => !bulkSignOutAllowed(org) || !!child.collection_restricted

const clearCollection = { collection_type: null, collected_by_name: null, collection_note: null, identity_checked: false }
const arrival = (now, by) => ({
  status: 'signed_in', signed_in_at: now, signed_in_by: by, signed_out_at: null, signed_out_by: null,
  absence_reason: null, ...clearCollection,
})
const departure = (now, by, form) => ({
  status: 'signed_out', signed_out_at: now, signed_out_by: by, absence_reason: null,
  ...clearCollection, ...form,
})
const conflict = 'This register changed on another device. Check the latest list and try again.'

// Match the actual row the person saw. A different device can take a
// departure while this one still has the collection form or Undo on screen.
function matchOriginal(query, original) {
  let q = query.eq('id', original.id).eq('child_id', original.child_id)
  q = original.status == null ? q.is('status', null) : q.eq('status', original.status)
  if (original.signed_in_at) q = q.eq('signed_in_at', original.signed_in_at)
  if (original.signed_out_at) q = q.eq('signed_out_at', original.signed_out_at)
  return q
}

function sameMark(a, b) {
  return a?.id === b?.id && a?.status === b?.status &&
    a?.signed_in_at === b?.signed_in_at && a?.signed_out_at === b?.signed_out_at
}

// Both register layouts and the self-service kiosk pass through this hook.
// Only confirmed writes move a person, change the counts or offer Undo.
export default function useRegisterAttendance({
  org, session, setSession, userRole, authUserId, people, addPeople, attendance, setAttendance,
  setStaff, enabled = true, canEdit = true, onSnapshot, onMarked, onComplete,
}) {
  const orgId = org.id
  const sessionId = session.id
  const [prompt, setPrompt] = useState(null)
  const [pendingIds, setPendingIds] = useState(() => new Set())
  const [toast, setToast] = useState(null)
  const timer = useRef(null)
  const sync = useRegisterSync({ orgId, session, people, setAttendance, setSession, setStaff, addPeople, enabled, onSnapshot })
  const { writeSeq, pending, changed, refresh, syncError } = sync
  const { attendanceByChild, rows, grouped } = useMemo(() => {
    const attendanceByChild = Object.fromEntries(attendance.map(row => [row.child_id, row]))
    const rows = people.filter(p => attendanceByChild[p.id]).map(child => ({ child, att: attendanceByChild[child.id] }))
    const grouped = { expected: [], signed_in: [], signed_out: [], absent: [] }
    rows.forEach(row => grouped[statusOf(row.att)].push(row))
    return { attendanceByChild, rows, grouped }
  }, [attendance, people])

  function showToast(msg, undo) {
    clearTimeout(timer.current)
    setToast(msg ? { msg, undo } : null)
    if (msg) timer.current = setTimeout(() => setToast(null), undo ? 6000 : 3500)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  const open = registerIsOpen(session)
  const writable = open && canEdit && enabled && !syncError && !!authUserId && !!orgId && !!sessionId &&
    (!session.org_id || session.org_id === orgId)
  const latest = useRef(null)
  latest.current = { writable, attendanceByChild, sessionId }
  const outstanding = prompt && attendanceByChild[prompt.child.id]
  useEffect(() => {
    if (prompt && (!open || !sameMark(outstanding, prompt.original))) {
      setPrompt(null)
      showToast(open ? conflict : 'This register is now closed.')
    }
  }, [prompt, open, outstanding])

  const ready = () => {
    if (latest.current.sessionId !== sessionId || !latest.current.writable || navigator.onLine === false) {
      showToast(navigator.onLine === false ? 'No connection — nothing was saved.' : 'Cannot save. Check the register and try again.')
      return false
    }
    return true
  }
  const busy = (ids, value) => {
    writeSeq.current += 1
    ids.forEach(id => value ? pending.current.add(id) : pending.current.delete(id))
    setPendingIds(new Set(pending.current))
  }
  const accept = (saved, added) => {
    setAttendance(prev => mergeById(prev, saved))
    onMarked?.(saved, added)
    changed()
  }

  async function start(now) {
    if (!startsOnSignIn(session)) return
    setSession(prev => openedSession(prev, now, authUserId))
    const saved = await startSessionOnFirstSignIn({ supabase, session, orgId, userId: authUserId, role: userRole, nowIso: now })
    if (saved?.opened_at) setSession(prev => prev.id === saved.id && !prev.closed_at ? { ...prev, ...saved } : prev)
  }

  async function save(child, patch, original) {
    const id = child.id
    if (pending.current.has(id) || !ready()) return null
    if (!sameMark(latest.current.attendanceByChild[id], original)) { showToast(conflict); refresh(); return null }
    busy([id], true)
    try {
      if (!original) {
        // The directory can be older than the roster on a second device.
        const check = await supabase.from('attendance').select('id').eq('org_id', orgId)
          .eq('session_id', sessionId).eq('child_id', id).limit(1)
        if (check.error) throw check.error
        if (check.data?.length) { showToast(conflict); refresh(); return null }
      }
      const query = original
        ? matchOriginal(supabase.from('attendance').update(patch).eq('org_id', orgId).eq('session_id', sessionId), original)
        : supabase.from('attendance').insert({ org_id: orgId, session_id: sessionId, child_id: id, ...patch })
      const { data, error } = await query.select('*').single()
      if (error || !data) {
        if (error?.code === 'PGRST116' || error?.code === '23505' || !error) {
          showToast(conflict)
          refresh()
          return null
        }
        throw error
      }
      accept([data], original ? null : child)
      return data
    } catch {
      showToast(navigator.onLine === false ? 'No connection — nothing was saved.' : 'Could not save — please try again.')
      return null
    } finally { busy([id], false) }
  }

  async function mark(child, patch, label, original, undoable = true) {
    const saved = await save(child, patch, original)
    if (!saved) return false
    setPrompt(null)
    showToast(label, original && undoable ? async () => {
      showToast(null)
      const back = await save(child, undoPatch(original), saved)
      if (back) showToast(`Undone — ${child.first_name} is back to ${String(back.status).replace('_', ' ')}`)
    } : null)
    onComplete?.(child)
    if (patch.status === 'signed_in') await start(patch.signed_in_at)
    return true
  }

  const signIn = (child, added = false) => {
    const before = attendanceByChild[child.id]
    if (rowAction(before) !== 'sign_in') { showToast(`${child.first_name} is already marked. Check their record.`); return false }
    const now = new Date().toISOString()
    return mark(child, arrival(now, authUserId),
      `${child.first_name}${added ? ' added as a walk-in and' : ''} signed in at ${timeAtDoor(now)}`, before)
  }

  const leave = (child, original, form) => {
    const now = new Date().toISOString()
    return mark(child, departure(now, authUserId, form), `${child.first_name} signed out at ${timeAtDoor(now)}`, original, !form)
  }
  const signOut = child => {
    const original = attendanceByChild[child.id]
    if (original?.status !== 'signed_in' || !ready()) return false
    if (!needsCollection(org, child)) return leave(child, original)
    showToast(null)
    setPrompt({ kind: 'collection', child, original })
    return false
  }
  const absent = child => {
    const original = attendanceByChild[child.id]
    if (!original || rowAction(original) !== 'sign_in' || !ready()) return
    showToast(null)
    setPrompt({ kind: 'absence', child, original })
  }
  const confirm = value => {
    const { child, original, kind } = prompt
    if (kind === 'collection') return leave(child, original, value)
    return mark(child, { status: 'absent', absence_reason: value }, `${child.first_name} marked absent`, original)
  }

  async function bulk(people, action) {
    if (!ready() || (action === 'sign_out' && !bulkSignOutAllowed(org))) return
    const selected = people.filter(child => action === 'sign_in' || !needsCollection(org, child))
      .map(child => attendanceByChild[child.id])
      .filter(row => row && rowAction(row) === action && !pending.current.has(row.child_id))
    if (!selected.length) return
    const ids = selected.map(row => row.child_id)
    busy(ids, true)
    const now = new Date().toISOString()
    const arriving = action === 'sign_in'
    try {
      let query = supabase.from('attendance').update(arriving ? arrival(now, authUserId) : departure(now, authUserId))
        .eq('org_id', orgId).eq('session_id', sessionId).in('id', selected.map(row => row.id))
      if (arriving && selected.some(row => row.status == null)) query = query.or('status.is.null,status.eq.expected')
      else query = query.eq('status', arriving ? 'expected' : 'signed_in')
      const { data, error } = await query.select('*')
      if (error || !data) throw error
      if (data.length) accept(data)
      if (data.length !== ids.length) {
        showToast(`${data.length} of ${ids.length} saved. Check the latest register.`)
        refresh()
      } else showToast(`${data.length} signed ${arriving ? 'in' : 'out'} at ${timeAtDoor(now)}`)
      if (arriving && data.length) await start(now)
    } catch {
      showToast('Could not save the group. Check the register and try again.')
    } finally { busy(ids, false) }
  }

  const pick = ({ child, att }) => {
    if (!open) return false
    const action = rowAction(att)
    if (action === 'sign_in') return signIn(child)
    if (action === 'sign_out') return signOut(child)
    return false
  }

  return {
    rows, grouped, attendanceByChild, signIn, signOut, absent, pick, bulk, accept, writable, pendingIds,
    prompt, confirm, dismiss: () => setPrompt(null), toast, showToast, sync,
  }
}

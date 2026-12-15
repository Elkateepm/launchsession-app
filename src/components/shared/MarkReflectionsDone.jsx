import React, { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { markAllReflectionsDone } from '../../lib/reflectionsDone'

const button = { minHeight: 44, borderRadius: 10, padding: '0 14px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', font: 'inherit', fontSize: 13, fontWeight: 800, cursor: 'pointer' }

// One button that clears every outstanding reflection, after saying plainly
// what it does and does not change. Used on Home (Outstanding reflections)
// and Sessions > Follow-up. Owners and admins only: callers check the role.
export default function MarkReflectionsDone({ orgId, count, onDone, style }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)

  if (done !== null) return <p role="status" style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--ok-text)', ...style }}>Marked {done} reflection{done === 1 ? '' : 's'} as done. Reports are unchanged.</p>
  if (!count) return null

  const confirm = async () => {
    setBusy(true); setError('')
    try {
      const result = await markAllReflectionsDone(supabase, orgId)
      setDone(result.count); setAsking(false)
      onDone?.(result)
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  if (!asking) return <button type="button" onClick={() => setAsking(true)} style={{ ...button, ...style }}>Mark all {count} as done</button>

  return <div role="group" aria-label="Mark all reflections as done" style={{ border: '1px solid var(--warn-border, var(--border))', background: 'var(--warn-bg)', borderRadius: 12, padding: 12, ...style }}>
    <p style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>Mark all {count} as done?</p>
    <p style={{ margin: '0 0 10px', fontSize: 12.5, lineHeight: 1.55, color: 'var(--text2)' }}>
      They leave your to-do lists. Reports don't change: these sessions still count as having no reflection, because none was written. Sessions still to come will ask for one as usual, and you can still write a reflection for any of these later.
    </p>
    {error && <p role="alert" style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--danger-text)' }}>{error}</p>}
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <button type="button" disabled={busy} onClick={confirm} style={{ ...button, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', opacity: busy ? .6 : 1 }}>{busy ? 'Marking…' : `Mark ${count} as done`}</button>
      <button type="button" disabled={busy} onClick={() => { setAsking(false); setError('') }} style={button}>Cancel</button>
    </div>
  </div>
}

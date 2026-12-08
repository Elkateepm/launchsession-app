import React, { useEffect, useRef, useState } from 'react'

// Walk-in in one step: type a name, press Add, and they are signed in. People
// already on file show underneath as you type, so a regular who is not on
// today's list is signed in on their own record instead of a duplicate.
export default function WalkInComposer({ findMatches, onAdd, onPickExisting, onDone, pendingIds, terms, isMobile }) {
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const input = useRef(null)
  useEffect(() => { input.current?.focus() }, [])

  const typed = name.trim()
  const matches = typed.length >= 2 ? findMatches(typed).slice(0, 3) : []

  const submit = async event => {
    event.preventDefault()
    if (!typed || saving) return
    setSaving(true)
    const ok = await onAdd(typed)
    setSaving(false)
    // More walk-ins tend to arrive together: stay open, ready for the next.
    if (ok) { setName(''); input.current?.focus() }
  }

  const btn = { minHeight: 44, borderRadius: 11, fontFamily: 'inherit', fontWeight: 800, cursor: 'pointer', flexShrink: 0 }

  return (
    <form onSubmit={submit} aria-label="Add a walk-in" style={{ marginBottom: 12, padding: 12, borderRadius: 14, background: 'var(--rg-fill, rgba(255,255,255,0.06))', border: '1px solid var(--org-a35, rgba(255,255,255,0.18))' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <label htmlFor="walk-in-name" style={{ fontSize: 13, fontWeight: 800, color: 'var(--rg-text, #fff)' }}>Walk-in</label>
        <button type="button" onClick={onDone} style={{ ...btn, minWidth: 44, padding: '0 10px', margin: '-8px -6px -8px 0', border: 'none', background: 'transparent', color: 'var(--rg-text2, rgba(255,255,255,0.7))', fontSize: 13 }}>Done</button>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input id="walk-in-name" ref={input} value={name} onChange={e => setName(e.target.value)}
          placeholder="First and last name" autoComplete="off" enterKeyHint="done"
          style={{ flex: 1, minWidth: 0, minHeight: 44, boxSizing: 'border-box', padding: '0 12px', borderRadius: 11, border: '1.5px solid var(--rg-line2, rgba(255,255,255,0.24))', background: 'var(--rg-fill, rgba(255,255,255,0.07))', color: 'var(--rg-text, #fff)', fontFamily: 'inherit', fontSize: isMobile ? 16 : 14 }} />
        <button type="submit" disabled={!typed || saving}
          style={{ ...btn, padding: '0 18px', border: 'none', fontSize: 14, background: typed ? 'var(--rg-cta-bg, var(--org-solid, #16A34A))' : 'var(--rg-fill2, rgba(255,255,255,0.1))', color: typed ? 'var(--rg-cta-text, var(--org-on-solid, #fff))' : 'var(--rg-text4, rgba(255,255,255,0.5))', cursor: typed && !saving ? 'pointer' : 'default' }}>
          {saving ? 'Adding…' : 'Add'}
        </button>
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--rg-text3, rgba(255,255,255,0.6))', marginTop: 7, lineHeight: 1.45 }}>
        Signed in straight away. Adding them confirms you have consent for today; contact details can be added later from their profile.
      </div>
      {matches.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--rg-text3, rgba(255,255,255,0.55))', marginBottom: 6 }}>Already one of your {terms.people}?</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {matches.map(row => {
              const { child, att } = row
              const busy = !!pendingIds?.has(child.id)
              const here = att?.status === 'signed_in'
              return (
                <button key={child.id} type="button" disabled={busy || here} onClick={() => onPickExisting(row)}
                  style={{ ...btn, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', padding: '0 12px', border: '1px solid var(--rg-line2, rgba(255,255,255,0.14))', background: 'var(--rg-fill, rgba(255,255,255,0.04))', color: 'var(--rg-text, #fff)', textAlign: 'left', fontSize: 13, fontWeight: 700, cursor: busy || here ? 'default' : 'pointer' }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{child.first_name} {child.last_name}{child.group_name ? <span style={{ color: 'var(--rg-text3, rgba(255,255,255,0.55))', fontWeight: 600 }}> · {child.group_name}</span> : null}</span>
                  <span style={{ flexShrink: 0, fontSize: 12, color: here ? 'var(--rg-ok, #86EFAC)' : 'var(--rg-info, #C4E2FF)' }}>{busy ? 'Saving…' : here ? 'Signed in' : 'Sign in'}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </form>
  )
}

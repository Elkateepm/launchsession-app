import React, { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { enterTarget, statusOf } from '../../lib/registerOpening'

const statuses = { expected: 'Expected', signed_in: 'Signed in', signed_out: 'Signed out', absent: 'Absent' }
const actions = { expected: 'Sign in', signed_in: 'Sign out' }
const button = {
  minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid var(--rg-line2, rgba(255,255,255,.22))',
  background: 'transparent', color: 'var(--rg-text, #fff)', font: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer',
}

export default function RegisterNameSearch({ value, onChange, rosterMatches, findWalkInMatches, onPick, onWalkIn, onClear, pendingIds, closed, isMobile, trailing }) {
  const listId = useId()
  const input = useRef(null)
  const [open, setOpen] = useState(false)
  const [activeId, setActiveId] = useState(null)
  const getMatches = () => findWalkInMatches ? rosterMatches.concat(findWalkInMatches(value)) : rosterMatches
  const matches = open ? getMatches() : []
  const expanded = matches.length > 0
  const active = matches.find(row => row.child.id === activeId)
  const activeOptionId = active ? `${listId}-${activeId}` : undefined

  useEffect(() => {
    if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeOptionId])

  function dismiss() {
    setOpen(false)
    setActiveId(null)
  }

  function pick(row) {
    if (pendingIds?.has(row.child.id)) return
    dismiss()
    onPick(row)
  }

  function openWalkIn() {
    dismiss()
    onWalkIn()
  }

  function handleKeyDown(event) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      dismiss()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const rows = open ? matches : getMatches()
      if (!rows.length) return
      event.preventDefault()
      const index = rows.findIndex(row => row.child.id === activeId)
      const next = event.key === 'ArrowDown' ? Math.min(index + 1, rows.length - 1) : (index < 0 ? rows.length - 1 : Math.max(index - 1, 0))
      setOpen(true)
      setActiveId(rows[next].child.id)
      return
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (event.repeat) return
    if (active) { pick(active); return }
    if (closed || !value.trim()) return
    // A walk-in is added at once now, so Enter only adds one when nobody on
    // file matches at all -- otherwise it would make a duplicate of someone
    // who is simply not on today's list.
    if (!getMatches().length && onWalkIn) { openWalkIn(); return }
    // Keep quick Enter for a roster match. If someone's name also matches a
    // walk-in, consider both before choosing whom to mark.
    const target = enterTarget(open ? matches : getMatches(), value)
    if (target?.att) pick(target)
    else setOpen(true)
  }

  return <div style={{ marginBottom: 10 }} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) dismiss()
  }}>
    <div style={{ display: 'flex', gap: 8 }}>
      <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
        <input ref={input} type="text" role="combobox" value={value} autoComplete="off" enterKeyHint="go"
          aria-label="Find someone to sign in or out" aria-autocomplete="list" aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined} aria-activedescendant={activeOptionId}
          placeholder={isMobile ? 'Find a name' : 'Search or choose a name'}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={handleKeyDown}
          onChange={event => { onChange(event.target.value); setActiveId(null); setOpen(true) }}
          style={{ width: '100%', minHeight: 44, boxSizing: 'border-box', padding: '0 36px 0 12px', borderRadius: 11, border: '1.5px solid var(--rg-line2, rgba(255,255,255,.24))', background: 'var(--rg-fill, rgba(255,255,255,.07))', color: 'var(--rg-text, #fff)', fontFamily: 'inherit', fontSize: isMobile ? 16 : 14 }} />
        <ChevronDown size={17} aria-hidden="true" style={{ position: 'absolute', right: 12, top: 14, pointerEvents: 'none', color: 'var(--rg-text2, #CBD5E1)', transform: expanded ? 'rotate(180deg)' : undefined }} />
      </div>
      {onClear && <button type="button" style={button} onClick={() => { onClear(); setActiveId(null); input.current?.focus(); setOpen(true) }}>Clear</button>}
      {trailing}
    </div>
    {expanded && <div id={listId} role="listbox" aria-label="Matching people"
      style={{ marginTop: 5, maxHeight: 'min(240px, 35dvh)', overflowY: 'auto', overscrollBehavior: 'contain', padding: 4, borderRadius: 11, border: '1px solid var(--rg-line2, rgba(255,255,255,.22))', background: 'var(--rg-menu, #172338)' }}>
      {matches.map(({ child, att }) => {
        const status = statusOf(att)
        const label = att ? statuses[status] : 'Not on register'
        const action = closed ? 'View' : att ? actions[status] || 'View' : 'Add & sign in'
        const selected = activeId === child.id
        const busy = pendingIds?.has(child.id)
        return <button key={child.id} id={`${listId}-${child.id}`} role="option" type="button" tabIndex={-1}
          aria-selected={selected} disabled={busy} onMouseDown={event => event.preventDefault()} onClick={() => pick({ child, att })}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', minHeight: 48, padding: '6px 10px', border: 0, borderRadius: 7, color: 'var(--rg-text, #fff)', textAlign: 'left', fontFamily: 'inherit', background: selected ? 'var(--rg-menu-on, #32465F)' : 'transparent', cursor: busy ? 'wait' : 'pointer' }}>
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <strong style={{ display: 'block', fontSize: 14 }}>{child.first_name} {child.last_name}</strong>
            <span style={{ color: 'var(--rg-text2, #CBD5E1)', fontSize: 12 }}>{[child.group_name, label].filter(Boolean).join(' · ')}</span>
          </span>
          <span style={{ flexShrink: 0, fontSize: 12, color: 'var(--rg-info, #C4E2FF)', fontWeight: 700 }}>{busy ? 'Saving…' : action}</span>
        </button>
      })}
    </div>}
    {value.trim() && onWalkIn && <button type="button" onClick={openWalkIn}
      style={{ ...button, marginTop: 8, maxWidth: '100%', overflowWrap: 'anywhere' }}>+ Add “{value.trim()}” as a walk-in</button>}
  </div>
}

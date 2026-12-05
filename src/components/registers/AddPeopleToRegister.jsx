import React, { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useIsMobile } from '../../hooks/useIsMobile'
import { searchRegister } from '../../lib/registerOpening'

// A page of its own for adding the people you expect to a register: search,
// narrow by group, tick, add. They go on as Expected (the same attendance row
// a planned session writes), so the register then works as usual. Opened from
// the register itself, so nobody has to leave a session to go and edit it.
export default function AddPeopleToRegister({ people, onRegisterIds, groupOf, sessionTitle, terms, onClose, onAdd }) {
  const isMobile = useIsMobile()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('all')
  const [picked, setPicked] = useState(() => new Set())
  const [saving, setSaving] = useState(false)

  const available = useMemo(() => people.filter(p => !onRegisterIds.has(p.id)), [people, onRegisterIds])
  const groups = useMemo(() => [...new Set(available.map(groupOf).filter(Boolean))].sort(), [available, groupOf])
  const shown = useMemo(() => {
    const inGroup = available.filter(p => group === 'all' || groupOf(p) === group)
    return searchRegister(inGroup.map(child => ({ child, att: null })), query).map(r => r.child)
  }, [available, group, groupOf, query])

  const toggle = id => setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const allShownPicked = shown.length > 0 && shown.every(p => picked.has(p.id))
  const toggleShown = () => setPicked(prev => {
    const n = new Set(prev)
    shown.forEach(p => allShownPicked ? n.delete(p.id) : n.add(p.id))
    return n
  })

  const add = async () => {
    if (!picked.size || saving) return
    setSaving(true)
    const ok = await onAdd([...picked])
    setSaving(false)
    if (ok) onClose()
  }

  const btn = { minHeight: 44, borderRadius: 11, fontFamily: 'inherit', fontWeight: 800, cursor: 'pointer', flexShrink: 0 }
  const chip = on => ({ ...btn, padding: '0 14px', fontSize: 13, whiteSpace: 'nowrap', border: `1px solid ${on ? 'transparent' : 'rgba(255,255,255,0.2)'}`, background: on ? 'var(--org-solid, #2563EB)' : 'transparent', color: on ? 'var(--org-on-solid, #fff)' : '#fff' })

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Add ${terms.people}`} style={{
      // Above the register (10100) and with its other windows (10200+).
      position: 'fixed', inset: 0, zIndex: 10300, display: 'flex', flexDirection: 'column',
      background: isMobile ? '#0B1023' : 'rgba(8,11,23,0.75)', alignItems: 'center', justifyContent: 'center',
      padding: isMobile ? 0 : 24, boxSizing: 'border-box',
    }}>
      <div style={{ width: '100%', maxWidth: isMobile ? 'none' : 640, height: isMobile ? '100%' : 'min(760px, 90vh)', display: 'flex', flexDirection: 'column', background: '#0F1729', borderRadius: isMobile ? 0 : 22, border: isMobile ? 'none' : '1px solid rgba(255,255,255,0.1)', overflow: 'hidden', color: '#fff' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: isMobile ? 'calc(14px + env(safe-area-inset-top, 0px)) 14px 12px 16px' : '20px 20px 14px 22px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: isMobile ? 19 : 21, fontWeight: 900, fontFamily: 'var(--font-display, sans-serif)' }}>Add {terms.people}</h2>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.68)', marginTop: 3, overflowWrap: 'anywhere' }}>To {sessionTitle}, as expected</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Back to the register"
            style={{ ...btn, width: 44, padding: 0, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 16 }}>✕</button>
        </div>

        <div style={{ padding: isMobile ? '12px 14px 0' : '14px 22px 0' }}>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} aria-label={`Search ${terms.people}`}
            placeholder="Search by name" autoComplete="off"
            style={{ width: '100%', minHeight: 44, boxSizing: 'border-box', padding: '0 12px', borderRadius: 11, border: '1.5px solid rgba(255,255,255,0.24)', background: 'rgba(255,255,255,0.07)', color: '#fff', fontFamily: 'inherit', fontSize: isMobile ? 16 : 14 }} />
          {groups.length > 0 && (
            <div role="group" aria-label={`Filter by ${terms.group}`} style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '10px 0 2px' }}>
              <button type="button" aria-pressed={group === 'all'} onClick={() => setGroup('all')} style={chip(group === 'all')}>Everyone</button>
              {groups.map(g => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} style={chip(group === g)}>{g}</button>)}
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 0 6px' }}>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', fontWeight: 700 }}>{shown.length} not on this register</span>
            {shown.length > 1 && (
              <button type="button" onClick={toggleShown} style={{ ...btn, padding: '0 10px', border: 'none', background: 'transparent', color: '#C4E2FF', fontSize: 13 }}>
                {allShownPicked ? 'Clear these' : `Select all ${shown.length}`}
              </button>
            )}
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: isMobile ? '0 14px 12px' : '0 22px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {shown.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '28px 12px', color: 'rgba(255,255,255,0.6)', fontSize: 13, lineHeight: 1.5 }}>
              {available.length === 0 ? `Every one of your ${terms.people} is already on this register.` : 'Nobody matches.'}
            </div>
          ) : shown.map(p => {
            const on = picked.has(p.id)
            return (
              <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 52, padding: '6px 12px', borderRadius: 12, cursor: 'pointer', background: on ? 'rgba(74,222,128,0.12)' : 'rgba(255,255,255,0.05)', border: `1px solid ${on ? 'rgba(74,222,128,0.5)' : 'rgba(255,255,255,0.08)'}` }}>
                <input type="checkbox" checked={on} onChange={() => toggle(p.id)} style={{ width: 22, height: 22, flexShrink: 0, accentColor: '#4ADE80' }} />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 800, overflowWrap: 'anywhere' }}>{p.first_name} {p.last_name}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>{groupOf(p) || 'Ungrouped'}</span>
                </span>
              </label>
            )
          })}
        </div>

        <div style={{ padding: isMobile ? '12px 14px calc(14px + env(safe-area-inset-bottom, 0px))' : '14px 22px 20px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <button type="button" onClick={add} disabled={!picked.size || saving}
            style={{ ...btn, width: '100%', minHeight: 50, border: 'none', fontSize: 15, background: picked.size ? 'var(--org-solid, #16A34A)' : 'rgba(255,255,255,0.1)', color: picked.size ? 'var(--org-on-solid, #fff)' : 'rgba(255,255,255,0.5)', cursor: picked.size && !saving ? 'pointer' : 'default' }}>
            {saving ? 'Adding…' : picked.size ? `Add ${picked.size} to the register` : `Choose ${terms.people} to add`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

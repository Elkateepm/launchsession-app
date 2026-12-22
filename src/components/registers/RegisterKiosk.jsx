import React, { useEffect, useRef, useState } from 'react'
import { LockKeyhole, Search, X } from 'lucide-react'
import { OrgLogo, orgBrand } from '../shared/OrgPageHero'
import { needsCollection } from './useRegisterAttendance'
import { AttendanceActions, SyncStatus } from './AttendanceControls'

const button = {
  display: 'inline-flex', gap: 7, alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
  minWidth: 44, minHeight: 44, color: 'inherit', background: 'transparent', border: 0, font: 'inherit', fontSize: 13, fontWeight: 700,
}

export default function RegisterKiosk({ org, session, register, search, setSearch, onExit, children }) {
  const dialog = useRef(null)
  const input = useRef(null)
  const [focused, setFocused] = useState(false)
  const { grouped, rows, pendingIds, sync, toast, writable } = register
  const { base } = orgBrand(org)
  // A modal dialog takes the staff controls behind the kiosk out of the
  // keyboard focus order, including the register's own close button.
  useEffect(() => {
    const node = dialog.current
    if (node.showModal) node.showModal()
    else node.setAttribute('open', '')
    return () => node.close?.()
  }, [])
  useEffect(() => {
    if (!search) return
    const reset = setTimeout(() => setSearch(''), 30000)
    return () => clearTimeout(reset)
  }, [search, setSearch])
  const query = search.trim().toLowerCase()
  // A public tablet never searches parents or shows the whole directory.
  const matches = query.length < 2 ? [] : rows.filter(({ child }) =>
    `${child.first_name} ${child.last_name || ''} ${child.preferred_name || ''}`.toLowerCase().includes(query))
  return <dialog ref={dialog} aria-label="Self-service register" onCancel={e => e.preventDefault()}
    style={{ position: 'fixed', inset: 0, zIndex: 10500, width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none',
      margin: 0, border: 'none', padding: 0, overflowY: 'auto', boxSizing: 'border-box', color: '#fff',
      background: `radial-gradient(ellipse at 50% -18%, ${base}, transparent 80%), #0B1528` }}>
    <div inert={!!children} style={{ maxWidth: 620, padding: 'max(12px, env(safe-area-inset-top)) 20px 40px', margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        {!session.closed_at && <SyncStatus sync={sync} kiosk />}
        <button type="button" style={{ ...button, marginLeft: 'auto' }} onClick={onExit}><LockKeyhole size={16} /> Staff exit</button>
      </div>
      <div style={{ textAlign: 'center', margin: 'clamp(12px, 5vh, 62px) 0 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}><OrgLogo org={org} height={58} maxWidth={140} /></div>
        <h1 style={{ fontSize: 'clamp(23px, 4vw, 32px)', margin: '16px 0 6px', lineHeight: 1.15, overflowWrap: 'anywhere' }}>{session.title}</h1>
        {session.closed_at ? <p role="status">Register closed. Please see a member of staff.</p> : <>
          <p style={{ fontSize: 16, color: '#E2E8F0', margin: '12px 0' }}>Find your name to sign in or out</p>
          <span style={{ fontSize: 13, fontWeight: 750, color: '#BBF7D0' }}>{grouped.signed_in.length} on site</span>
        </>}
      </div>
      {!session.closed_at && <>
        <div style={{ display: 'flex', alignItems: 'center', background: '#fff', borderRadius: 16, color: '#475569', padding: '0 8px 0 17px', gap: 12, outline: focused ? '3px solid #93C5FD' : undefined, outlineOffset: 4 }}>
          <Search size={22} aria-hidden />
          <input ref={input} aria-label="Find your name" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Type your name" onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} autoComplete="off" autoCapitalize="words" spellCheck={false}
            style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', minHeight: 60, fontFamily: 'inherit', fontSize: 18, color: '#0F172A' }} />
          {query && <button type="button" aria-label="Clear name" style={button} onClick={() => { setSearch(''); input.current?.focus() }}><X size={20} /></button>}
        </div>
        {toast && <div role="status" style={{ marginTop: 16, borderRadius: 14, padding: 15, textAlign: 'center', fontWeight: 750, background: '#ffffff1f' }}>{toast.msg}</div>}
        {query && !matches.length && <p style={{ textAlign: 'center', color: '#CBD5E1' }}>{query.length < 2 ? 'Type at least two letters.' : 'No match. Please ask a member of staff.'}</p>}
        {matches.map(({ child, att }) => <div key={child.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
          marginTop: 12, border: '1px solid #ffffff30', background: '#ffffff0e', borderRadius: 14, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 100, flex: 1, overflowWrap: 'anywhere', fontSize: 16, fontWeight: 750 }}>
            {child.first_name} {child.last_name}
            <div style={{ fontSize: 13, fontWeight: 500, color: '#CBD5E1', marginTop: 3 }}>{child.group_name}</div>
          </div>
          {!writable || att.status === 'absent' ? <span>Ask staff for help</span>
            : att.status === 'signed_out' ? <span>Signed out</span>
            : att.status === 'signed_in' && needsCollection(org, child) ? <span>Ask staff to sign you out</span>
            : <AttendanceActions child={child} att={att} busy={pendingIds.has(child.id)} onSignIn={register.signIn} onSignOut={register.signOut} />}
        </div>)}
      </>}
    </div>
    {children}
  </dialog>
}

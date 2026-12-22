import React, { useState } from 'react'
import { Check, RefreshCw, WifiOff } from 'lucide-react'
import { collectorCheck, rowAction } from '../../lib/registerOpening'
import SessionSheet, { flowButton, flowInput } from '../sessions/SessionSheet'
import OverlayPortal from '../shared/OverlayPortal'

const reasons = ['Absent', 'Cancelled', 'Ill', 'Parent notified', 'No reason provided']
const collectionTypes = [
  ['approved_adult', 'Approved adult'], ['parent_guardian', 'Parent or guardian'],
  ['independent', 'Leaving independently'], ['staff_transport', 'Staff transport'], ['other', 'Other'],
]

export function AttendanceActions({ child, att, busy, onSignIn, onSignOut, onAbsent, onCorrect }) {
  const action = rowAction(att)
  const entering = action === 'sign_in'
  const button = {
    font: 'inherit', fontWeight: 750, fontSize: 13, minHeight: 44, padding: '0 11px', borderRadius: 11,
    border: '1px solid var(--rg-line2, var(--border))', color: 'var(--rg-text2, var(--text2))',
    background: 'transparent', cursor: busy ? 'wait' : 'pointer', whiteSpace: 'nowrap',
  }
  return <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
    {entering && onAbsent && <button type="button" disabled={busy} onClick={() => onAbsent(child)}
      aria-label={`Mark ${child.first_name} absent`} style={button}>Absent</button>}
    {!entering && onCorrect && <button type="button" disabled={busy} onClick={onCorrect} style={button}>Correct</button>}
    {action && <button key={action} type="button" disabled={busy} onClick={() => (entering ? onSignIn : onSignOut)(child)}
      style={{ ...button, minWidth: 82, border: 0, color: '#fff', background: entering ? 'var(--rg-in-bg, #15803D)' : 'var(--rg-out-bg, #4F46E5)' }}>
      {busy ? 'Saving…' : entering ? 'Sign in' : 'Sign out'}
    </button>}
  </div>
}

export function SyncStatus({ sync, kiosk = false }) {
  const { refresh, syncError, lastRead, refreshing } = sync
  const time = lastRead?.toLocaleTimeString('en-GB', { timeZone: 'Europe/London' })
  const colour = syncError ? (kiosk ? '#FDE68A' : 'var(--rg-danger, var(--danger-text))')
    : kiosk ? '#CBD5E1' : 'var(--rg-text3, var(--text3))'
  const Symbol = syncError ? WifiOff : RefreshCw
  return <div role={syncError ? 'alert' : undefined} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, color: colour, fontSize: 12, fontWeight: 650 }}>
    {syncError && <span>Updates paused. Check your connection.</span>}
    <button type="button" onClick={refresh} disabled={refreshing} title="Check for changes" aria-label={syncError ? 'Retry register sync' : 'Refresh register'}
      style={{ background: 'none', border: 0, cursor: 'pointer', color: 'inherit', padding: '0 6px', minHeight: 44, font: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <Symbol aria-hidden size={14} />{syncError ? 'Retry' : time ? `Checked ${time}` : 'Auto-refresh on'}
    </button>
  </div>
}

export function AttendanceFeedback({ register, org }) {
  const { prompt, confirm, dismiss, pendingIds, toast, writable } = register
  const busy = prompt && pendingIds.has(prompt.child.id)
  return <>
    {prompt && (prompt.kind === 'collection'
      ? <CollectionSheet key={prompt.child.id} child={prompt.child} busy={busy} identityRequired={org.identity_check_required === true}
          onClose={dismiss} onConfirm={confirm} writable={writable} />
      : <SessionSheet modal width={400} title={`Mark ${prompt.child.first_name} as...`} onClose={dismiss} busy={busy}>
          <div style={{ display: 'grid', gap: 8 }}>
            {reasons.map(reason => <button key={reason} type="button" disabled={busy || !writable} onClick={() => confirm(reason)}
              style={{ ...flowButton, textAlign: 'left' }}>{reason}</button>)}
          </div>
        </SessionSheet>)}
    {toast && <OverlayPortal>
      <div role="status" aria-live="polite" style={{
        position: 'fixed', bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))', left: 16, right: 16,
        zIndex: 10900, maxWidth: 440, margin: '0 auto', background: '#111827', color: '#fff', borderRadius: 16,
        padding: '10px 12px 10px 16px', minHeight: 44, boxSizing: 'border-box', display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', gap: 10, boxShadow: '0 12px 30px #0002', fontSize: 14, fontWeight: 700,
        pointerEvents: toast.undo && !prompt ? 'auto' : 'none',
      }}>
        <span>{toast.msg}</span>
        {toast.undo && writable && !prompt && <button type="button" onClick={toast.undo}
          style={{ ...flowButton, color: 'white', borderColor: '#ffffff44', background: '#ffffff20' }}>Undo</button>}
      </div>
    </OverlayPortal>}
  </>
}

function CollectionSheet({ child, identityRequired, writable, busy, onConfirm, onClose }) {
  const [type, setType] = useState('')
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [checked, setChecked] = useState(false)
  const independent = type === 'independent'
  const contacts = (child.collection_contacts || []).filter(contact => contact?.name?.trim())
  const check = collectorCheck(child, type, name)
  const disabled = !writable || busy || !type || (!independent && !name.trim()) || (identityRequired && !checked)
  const choose = (next, person = '') => {
    setType(next)
    setName(person)
    setChecked(false)
  }
  const choice = selected => ({
    ...flowButton, display: 'inline-flex', gap: 6, alignItems: 'center', fontFamily: 'inherit',
    padding: '8px 12px', fontSize: 13, overflowWrap: 'anywhere', textAlign: 'left',
    ...(selected ? { color: 'var(--org-ink)', borderColor: 'var(--org-ink)', background: 'var(--org-a10)' } : {}),
  })
  const confirm = () => {
    if (!disabled) onConfirm({
      collection_type: type, collected_by_name: independent ? null : name.trim(),
      collection_note: note.trim() || null, identity_checked: checked,
    })
  }
  const wrap = { display: 'flex', flexWrap: 'wrap', gap: 8 }
  const label = { fontSize: 13, color: 'var(--text2)', fontWeight: 750, display: 'grid', gap: 7 }
  const warning = { fontSize: 13, lineHeight: 1.45, fontWeight: 700, padding: 12, borderRadius: 12 }
  return <SessionSheet modal width={510} title={`Who is ${child.first_name} leaving with?`} onClose={onClose} busy={busy}
    subtitle={[child.first_name, child.last_name, child.group_name && `· ${child.group_name}`].filter(Boolean).join(' ')}
    footer={<button type="button" disabled={disabled} onClick={confirm} style={{ ...flowButton, width: '100%', minHeight: 48,
      background: disabled ? 'var(--surface2)' : 'var(--org-solid, #16697A)', border: 'none',
      color: disabled ? 'var(--text3)' : 'var(--org-on-solid, #fff)', cursor: disabled ? 'default' : 'pointer' }}>
      {busy ? 'Saving…' : 'Confirm Sign Out'}
    </button>}>
    <div style={{ display: 'grid', gap: 14 }}>
      {child.collection_restricted && <div role="alert" style={{ ...warning, color: 'var(--danger-text)', background: 'var(--danger-bg)' }}>
        Collection restricted. {child.collection_restriction_note || 'Check with an admin before they leave.'}
      </div>}
      {child.travel_consent === true && <div style={{ ...label, color: 'var(--ok-text)' }}>Can travel home alone</div>}
      {!!contacts.length && <div style={label}>Choose a listed contact
        <div style={wrap}>{contacts.map((c, i) => {
          const person = [c.name, c.relationship].filter(Boolean).join(' · ')
          const selected = type === 'approved_adult' && name === person
          return <button type="button" key={i} aria-pressed={selected} onClick={() => choose('approved_adult', person)}
            style={choice(selected)}>{selected && <Check size={15} aria-hidden />}{person}</button>
        })}</div>
      </div>}
      <div style={label}>{contacts.length ? 'Or choose how they’re leaving' : 'How are they leaving?'}
        <div style={wrap}>{collectionTypes.map(([key, text]) => <button type="button" key={key}
          aria-pressed={type === key} onClick={() => choose(key)} style={choice(type === key)}>{text}</button>)}</div>
      </div>
      {type && !independent && <label style={label}>Name of person collecting
        <input value={name} autoComplete="off" onChange={e => { setName(e.target.value); setChecked(false) }}
          placeholder="Name of person collecting" style={flowInput} />
      </label>}
      {check === 'approved' && <div role="status" style={{ ...label, color: 'var(--ok-text)' }}>On {child.first_name}’s collection list</div>}
      {(check === 'not_listed' || check === 'no_list') && <div role="alert" style={{ ...warning, color: 'var(--warn-text)', background: 'var(--warn-bg)' }}>
        {check === 'no_list' ? 'No collection list available.' : `Not on ${child.first_name}’s collection list.`} Check their ID before {child.first_name} leaves.
      </div>}
      <label style={label}>Collection note (optional)
        <textarea value={note} rows={2} onChange={e => setNote(e.target.value)} style={{ ...flowInput, fontFamily: 'inherit' }} />
      </label>
      <label style={{ ...label, display: 'flex', gap: 10, minHeight: 44, alignItems: 'center' }}>
        <input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} style={{ width: 21, height: 21 }} />
        Identity checked{identityRequired && ' (required)'}
      </label>
      {!writable && <div role="alert">Updates paused. Check your connection before confirming.</div>}
    </div>
  </SessionSheet>
}

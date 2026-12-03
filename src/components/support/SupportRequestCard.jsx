import React, { useState } from 'react'
import { decideSupport, endSupport, untilLabel, timeLeft, supportError } from '../../lib/supportAccess'

const btnBase = { minHeight: 44, padding: '10px 18px', borderRadius: 10, fontSize: 14, fontWeight: 750, cursor: 'pointer', fontFamily: 'inherit' }
export const solidBtn = { ...btnBase, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)' }
export const plainBtn = { ...btnBase, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }

// The request (approve / decline) or the live grant (end it), for one of the
// organisation's own owners or admins. Everything is checked again in the
// database; this only asks.
export default function SupportRequestCard({ open, onChanged, compact = false }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [confirmEnd, setConfirmEnd] = useState(false)
  if (!open) return null

  const run = async (key, fn) => {
    setBusy(key); setError('')
    try { await fn(); onChanged && onChanged() } catch (e) { setError(supportError(e)) }
    setBusy('')
  }

  const pending = open.status === 'pending'
  const who = open.requested_by_name || 'LaunchSession support'

  return (
    <section aria-label="LaunchSession support access" style={{
      background: 'var(--surface)', border: '1.5px solid var(--warn-border, #F5C26B)', borderRadius: 16,
      padding: compact ? 16 : 20, boxShadow: '0 3px 16px rgba(15,23,42,.04)', minWidth: 0,
    }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, flexShrink: 0, display: 'grid', placeItems: 'center', background: 'var(--warn-bg, #FFF5E0)', fontSize: 20 }}>🛟</div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', lineHeight: 1.35 }}>
            {pending ? 'LaunchSession support is asking to open your account'
              : open.inside ? 'LaunchSession support is in your account now'
              : 'LaunchSession support can open your account'}
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--text2)', marginTop: 6, lineHeight: 1.6 }}>
            {pending
              ? <><strong>{who}</strong> asks for 24 hours of admin access: “{open.reason}”</>
              : <>Approved by {open.decided_by_name || 'your team'}. Ends by itself at <strong>{untilLabel(open.expires_at)}</strong> ({timeLeft(open.expires_at)}).</>}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 6, lineHeight: 1.6 }}>
            {pending
              ? 'If you approve, they can see and change everything an admin can, for 24 hours. Every page they open and every change they make is recorded in Settings, LaunchSession support. You can end it at any time.'
              : 'Everything they open or change is recorded in Settings, LaunchSession support.'}
          </div>
          {error && <div role="alert" style={{ marginTop: 10, fontSize: 13, fontWeight: 650, color: 'var(--danger-text, #B42318)' }}>{error}</div>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
            {pending ? <>
              <button type="button" style={solidBtn} disabled={!!busy} onClick={() => run('approve', () => decideSupport(open.id, true))}>
                {busy === 'approve' ? 'Approving…' : 'Approve for 24 hours'}
              </button>
              <button type="button" style={plainBtn} disabled={!!busy} onClick={() => run('decline', () => decideSupport(open.id, false))}>
                {busy === 'decline' ? 'Declining…' : 'Decline'}
              </button>
            </> : confirmEnd ? <>
              <button type="button" style={{ ...solidBtn, background: 'var(--danger-text, #B42318)', color: '#fff' }} disabled={!!busy} onClick={() => run('end', () => endSupport(open.id))}>
                {busy === 'end' ? 'Ending…' : 'Yes, end access now'}
              </button>
              <button type="button" style={plainBtn} disabled={!!busy} onClick={() => setConfirmEnd(false)}>Keep it</button>
            </> : (
              <button type="button" style={solidBtn} onClick={() => setConfirmEnd(true)}>End access</button>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

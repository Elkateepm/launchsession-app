import React, { useCallback, useEffect, useState } from 'react'
import { readSupportLog, logLine, whenLabel } from '../../lib/supportAccess'
import useSupportAccess from './useSupportAccess'
import SupportRequestCard from './SupportRequestCard'

const KIND_DOT = { support: '#6D4AFF', organisation: 'var(--ok-text, #12805C)', system: 'var(--text3)' }

// Settings → LaunchSession support: the request or live grant, and every
// step, page and change in the access log. Owners and admins only (the
// database returns nothing to anyone else).
export default function SupportSection() {
  const { access, refresh } = useSupportAccess(true)
  const [log, setLog] = useState(null)
  const [error, setError] = useState('')
  const loadLog = useCallback(() => readSupportLog(200).then(setLog).catch(e => { setError('The access log could not be loaded.'); setLog([]) }), [])
  useEffect(() => { loadLog() }, [loadLog])
  const changed = () => { refresh(); loadLog() }
  const open = access?.can_decide ? access.open : null

  return (
    <div style={{ display: 'grid', gap: 20, minWidth: 0 }}>
      <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: 20, minWidth: 0 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 750, color: 'var(--text)' }}>LaunchSession support access</h2>
        <p style={{ margin: '6px 0 0', fontSize: 13.5, lineHeight: 1.65, color: 'var(--text3)' }}>
          LaunchSession can only open your account when one of your owners or admins approves it. Access lasts 24 hours, then ends by itself, and you can end it sooner. While it lasts, a banner shows on every page and everything they open or change is listed below.
        </p>
        <div style={{ marginTop: 16 }}>
          {open
            ? <SupportRequestCard open={open} onChanged={changed} />
            : <div style={{ fontSize: 13.5, color: 'var(--text2)', padding: '12px 14px', borderRadius: 12, background: 'var(--surface2)' }}>
                {access?.inside ? 'You are in this account as LaunchSession support.' : 'No request or access right now.'}
              </div>}
        </div>
      </section>

      <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: 20, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 750, color: 'var(--text)' }}>Access log</h2>
          <button type="button" onClick={changed} style={{ minHeight: 44, minWidth: 44, padding: '8px 14px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>Refresh</button>
        </div>
        {error && <div role="alert" style={{ marginTop: 10, fontSize: 13, color: 'var(--danger-text, #B42318)' }}>{error}</div>}
        {log === null ? <div style={{ marginTop: 14, fontSize: 13, color: 'var(--text3)' }}>Loading…</div>
          : log.length === 0 ? <div style={{ marginTop: 14, fontSize: 13.5, color: 'var(--text3)' }}>LaunchSession has never asked for access.</div>
          : <ol style={{ listStyle: 'none', margin: '14px 0 0', padding: 0, display: 'grid', gap: 0 }}>
              {log.map(entry => (
                <li key={entry.id} style={{ display: 'flex', gap: 12, padding: '10px 0', borderTop: '1px solid var(--border-soft, var(--border))', alignItems: 'baseline', minWidth: 0 }}>
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: KIND_DOT[entry.actor_kind] || 'var(--text3)', flexShrink: 0, transform: 'translateY(-1px)' }} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, color: 'var(--text)', overflowWrap: 'anywhere', lineHeight: 1.5 }}>{logLine(entry)}</span>
                  <time dateTime={entry.at} style={{ fontSize: 12, color: 'var(--text3)', whiteSpace: 'nowrap' }}>{whenLabel(entry.at)}</time>
                </li>
              ))}
            </ol>}
      </section>
    </div>
  )
}

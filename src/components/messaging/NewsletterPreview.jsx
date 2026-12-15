import React, { useMemo, useRef, useState, useEffect } from 'react'
import { renderEmailPreview } from '../../lib/newsletterRender'

// The email exactly as the send route renders it, inside an iframe so the
// app's own styles (dark mode included) cannot leak into it. Phone width is
// 375px, the narrowest common inbox; desktop is the 600px email column.

const DEVICES = [
  { key: 'phone', label: 'Phone', icon: '📱', width: 375 },
  { key: 'desktop', label: 'Desktop', icon: '🖥️', width: 620 },
]

export default function NewsletterPreview({ subject, preheader, blocks, design, org, device: forced, compact }) {
  const [device, setDevice] = useState(forced || 'phone')
  const [height, setHeight] = useState(600)
  const frame = useRef(null)
  const html = useMemo(
    () => renderEmailPreview({ subject, preheader, blocks, design, org, baseUrl: window.location.origin }),
    [subject, preheader, blocks, design, org],
  )
  const dev = DEVICES.find(d => d.key === device) || DEVICES[0]
  const senderName = org?.branding_enabled ? (org?.email_sender_name || org?.name) : `${org?.name || 'Your organisation'} via LaunchSession`

  // Same-origin srcdoc, so the frame can be measured and sized to its
  // content: a scrolling box inside a scrolling page is miserable on a phone.
  useEffect(() => {
    const el = frame.current
    if (!el) return undefined
    const measure = () => {
      try {
        const h = el.contentDocument?.documentElement?.scrollHeight
        if (h) setHeight(h + 4)
      } catch { /* cross-origin never happens with srcdoc, but stay quiet */ }
    }
    el.addEventListener('load', measure)
    const t = setTimeout(measure, 300)
    return () => { el.removeEventListener('load', measure); clearTimeout(t) }
  }, [html, device])

  return (
    <div style={{
      background: 'linear-gradient(160deg, var(--org-soft, rgba(59,130,246,0.1)), var(--surface2, #F1F5F9))',
      borderRadius: 20, padding: compact ? 12 : 16, border: '1px solid var(--border)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.6, flex: 1 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#22C55E', boxShadow: '0 0 0 3px rgba(34,197,94,0.2)' }} />
          Live preview
        </span>
        {!forced && (
          <div role="tablist" aria-label="Preview size" style={{ display: 'flex', background: 'var(--surface)', borderRadius: 99, padding: 3, border: '1px solid var(--border)' }}>
            {DEVICES.map(d => {
              const on = d.key === device
              return (
                <button key={d.key} role="tab" aria-selected={on} type="button" onClick={() => setDevice(d.key)} style={{
                  minHeight: 36, padding: '6px 13px', borderRadius: 99, border: 'none', cursor: 'pointer',
                  fontFamily: 'inherit', fontSize: 12.5, fontWeight: 800,
                  background: on ? 'var(--org-primary, #3B82F6)' : 'transparent',
                  color: on ? 'var(--org-on-primary, #fff)' : 'var(--text3)',
                }}><span aria-hidden="true">{d.icon}</span> {d.label}</button>
              )
            })}
          </div>
        )}
      </div>

      {/* Inbox line: what people see before they open it. */}
      <div style={{
        background: 'var(--surface)', borderRadius: 14, padding: '11px 14px', marginBottom: 12,
        border: '1px solid var(--border)', maxWidth: dev.width, marginLeft: 'auto', marginRight: 'auto',
      }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span aria-hidden="true" style={{
            width: 34, height: 34, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: org?.primary_color || '#3B82F6', color: '#fff', fontWeight: 900, fontSize: 14,
          }}>{(org?.name || '?').slice(0, 1)}</span>
          <span style={{ minWidth: 0, flex: 1 }}>
            <span style={{ display: 'block', fontSize: 13, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{senderName}</span>
            <span style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{subject || 'No subject yet'}</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{preheader || 'Add an inbox preview line to say more here'}</span>
          </span>
        </div>
      </div>

      <div style={{
        maxWidth: dev.width, margin: '0 auto', borderRadius: device === 'phone' ? 30 : 12,
        border: device === 'phone' ? '9px solid #0F172A' : '1px solid var(--border)',
        overflow: 'hidden', background: '#f4f6f9', boxShadow: '0 12px 30px rgba(15,23,42,0.15)',
      }}>
        <iframe
          ref={frame}
          title="Newsletter preview"
          srcDoc={html}
          sandbox="allow-same-origin"
          style={{ width: '100%', height, border: 'none', display: 'block', background: '#f4f6f9' }}
        />
      </div>
      <div style={{ textAlign: 'center', fontSize: 11.5, color: 'var(--text3)', marginTop: 10 }}>
        First names are shown as “Sam”. Links work in the real email.
      </div>
    </div>
  )
}

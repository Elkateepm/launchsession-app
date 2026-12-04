import React, { useState } from 'react'
import Icon from '../../lib/icons'

// A short tip where people tend to get stuck: what a page is for, or what
// happens next. "Got it" hides it on this device for good. Nothing is stored
// anywhere else, and when the browser refuses storage (private mode, a locked
// down tablet) the tip simply shows again next time, which is the safe way to
// fail for a hint.
const KEY = 'ls_hints_dismissed'

const readDismissed = () => {
  try { const list = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(list) ? list : [] } catch { return [] }
}

export const hintDismissed = id => readDismissed().includes(id)

export default function Hint({ id, title, children, action, onAction, style }) {
  const [hidden, setHidden] = useState(() => (id ? hintDismissed(id) : false))
  if (hidden) return null
  const dismiss = () => {
    setHidden(true)
    try { localStorage.setItem(KEY, JSON.stringify([...new Set([...readDismissed(), id])])) } catch { /* private mode: shows again next time */ }
  }
  return (
    <aside role="note" aria-label={title || 'Tip'} style={{
      display: 'flex', gap: 11, alignItems: 'flex-start', padding: '12px 10px 12px 13px', borderRadius: 14,
      background: 'var(--org-a05, var(--surface))', border: '1px solid var(--org-a20, var(--border))', boxSizing: 'border-box', ...style,
    }}>
      <span aria-hidden="true" style={{ width: 30, height: 30, borderRadius: 9, flexShrink: 0, display: 'grid', placeItems: 'center', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 15 }}>
        <Icon name="💡" />
      </span>
      <div style={{ flex: 1, minWidth: 0, paddingTop: title ? 0 : 5 }}>
        {title && <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', marginBottom: 3 }}>{title}</div>}
        <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--text2, var(--text3))' }}>{children}</div>
        {action && onAction && (
          <button type="button" onClick={onAction} style={{ marginTop: 8, minHeight: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--org-a20, var(--border))', background: 'var(--surface)', color: 'var(--org-ink, var(--text))', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
            {action}
          </button>
        )}
      </div>
      {id && (
        <button type="button" onClick={dismiss} aria-label={`Hide the tip${title ? `: ${title}` : ''}`} style={{ minWidth: 44, minHeight: 40, padding: '0 8px', marginTop: -4, border: 'none', borderRadius: 10, background: 'transparent', color: 'var(--text3)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }}>
          Got it
        </button>
      )}
    </aside>
  )
}

import React from 'react'
import Icon from '../../lib/icons'
import { categoryMeta } from '../../lib/resourceHelpers'

// Shared looks for the Resource Centre. Buttons and highlights follow the
// organisation's colours (--org-solid and friends), not a fixed purple.

export const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20, padding: 18, boxSizing: 'border-box', minWidth: 0 }

const btnBase = { minHeight: 40, padding: '0 16px', borderRadius: 11, fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, boxSizing: 'border-box' }
export const brandBtn = { ...btnBase, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)' }
export const quietBtn = { ...btnBase, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }
export const softBtn = { ...btnBase, border: '1px solid var(--org-border, var(--border))', background: 'var(--org-tint, var(--surface2))', color: 'var(--org-strong, var(--text))' }
export const dangerBtn = { ...btnBase, border: '1px solid var(--danger-border)', background: 'var(--danger-bg)', color: 'var(--danger-text)' }
export const smallBtn = { minHeight: 34, padding: '0 12px', fontSize: 12.5, borderRadius: 10 }

export const field = { width: '100%', boxSizing: 'border-box', minHeight: 42, padding: '9px 12px', borderRadius: 11, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontFamily: 'inherit' }

export const TONES = {
  ok: { color: 'var(--ok-text)', bg: 'var(--ok-bg)', dot: 'var(--ok-text)' },
  info: { color: 'var(--info-text)', bg: 'var(--info-bg)', dot: 'var(--info-text)' },
  out: { color: 'var(--violet-text)', bg: 'var(--violet-bg)', dot: 'var(--violet-text)' },
  warn: { color: 'var(--warn-text)', bg: 'var(--warn-bg)', dot: 'var(--warn-text)' },
  danger: { color: 'var(--danger-text)', bg: 'var(--danger-bg)', dot: 'var(--danger-text)' },
  muted: { color: 'var(--text3)', bg: 'var(--surface2)', dot: 'var(--text-faint)' },
}

export function Pill({ tone = 'muted', children, style }) {
  const t = TONES[tone] || TONES.muted
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 800, color: t.color, background: t.bg, borderRadius: 99, padding: '3px 10px', whiteSpace: 'nowrap', ...style }}>
    <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: t.dot, flexShrink: 0 }} />{children}
  </span>
}

export function SectionHead({ id, title, count, action }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12, minHeight: 32 }}>
      <h2 id={id} style={{ margin: 0, fontSize: 16, fontWeight: 900, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
        {title}
        {count != null && <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text3)', background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 99, padding: '1px 9px' }}>{count}</span>}
      </h2>
      {action}
    </div>
  )
}

// The resource's picture, or its category icon on a tile in the org's tint.
export function ResourceThumb({ resource, size = 44 }) {
  const cat = categoryMeta(resource?.category)
  if (resource?.image_url) {
    return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), background: `url(${resource.image_url}) center/cover`, flexShrink: 0, display: 'inline-block' }} />
  }
  return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), background: 'var(--org-tint, var(--surface2))', color: 'var(--org-strong, var(--text2))', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
    <Icon name={cat.icon} size={Math.round(size * 0.48)} />
  </span>
}

// A small "⋯" menu. Closes on any choice, on Escape and when focus leaves.
export function MoreMenu({ label, items, align = 'right' }) {
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef(null)
  React.useEffect(() => {
    if (!open) return
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const esc = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  const shown = items.filter(Boolean)
  if (!shown.length) return null
  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }} onClick={e => e.stopPropagation()}>
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}
        style={{ width: 36, height: 36, borderRadius: 10, border: '1px solid transparent', background: open ? 'var(--surface2)' : 'transparent', color: 'var(--text3)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="⋯" size={18} />
      </button>
      {open && (
        <div role="menu" style={{ position: 'absolute', top: 'calc(100% + 4px)', [align]: 0, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, boxShadow: '0 12px 30px #00000024', zIndex: 30, minWidth: 190, padding: 4 }}>
          {shown.map(it => (
            <button key={it.label} role="menuitem" type="button" onClick={() => { setOpen(false); it.onClick() }}
              style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', minHeight: 38, padding: '0 12px', border: 'none', borderRadius: 8, background: 'none', fontSize: 13, fontWeight: 650, color: it.danger ? 'var(--danger-text)' : 'var(--text2)', cursor: 'pointer', fontFamily: 'inherit' }}>
              {it.icon && <Icon name={it.icon} size={15} />}{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

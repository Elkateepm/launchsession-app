import React, { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useIsMobile } from '../../hooks/useIsMobile'
export const flowButton = { minHeight: 44, padding: '10px 16px', borderRadius: 10, border: '1px solid var(--border2)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 14, fontWeight: 700, cursor: 'pointer' }
export const flowInput = { width: '100%', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border2)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, boxSizing: 'border-box' }
// A portal avoids clipping inside the dashboard's animated tab container.
// `modal` shows it as a pop-up in the middle of the screen (a sheet from the
// bottom on phones) instead of a panel down the right-hand side.
export default function SessionSheet({ title, subtitle, onClose, children, footer, width = 600, busy = false, headerStyle = {}, bodyStyle = {}, modal = false }) {
  const mobile = useIsMobile(), panel = useRef(null), close = useRef(onClose), busyRef = useRef(busy), titleId = useId()
  close.current = onClose
  busyRef.current = busy
  useEffect(() => {
    const previous = document.activeElement, overflow = document.body.style.overflow, node = panel.current
    document.body.style.overflow = 'hidden'
    node.focus()
    const key = e => {
      if (e.key === 'Escape' && !busyRef.current) { e.preventDefault(); close.current() }
      if (e.key !== 'Tab') return
      const items = [...node.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex="0"]')].filter(el => !el.disabled && el.getClientRects().length)
      const first = items[0], last = items[items.length - 1]
      if (!first) { e.preventDefault(); return }
      if (e.shiftKey && (document.activeElement === first || document.activeElement === node)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === node)) { e.preventDefault(); first.focus() }
    }
    node.addEventListener('keydown', key)
    return () => { node.removeEventListener('keydown', key); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus() }
  }, [])
  return createPortal(<div onClick={() => !busy && onClose()} style={{ position: 'fixed', inset: 0, zIndex: 10800, background: 'rgba(15,23,42,.42)', display: 'flex', ...(modal ? { justifyContent: 'center', alignItems: mobile ? 'flex-end' : 'center', padding: mobile ? 0 : 24 } : { justifyContent: 'flex-end' }) }}>
    <section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={e => e.stopPropagation()} style={{ width: mobile ? '100%' : width, maxWidth: '100%', minWidth: 0, boxSizing: 'border-box', background: 'var(--surface)', color: 'var(--text)', display: 'flex', flexDirection: 'column', outline: 'none',
      ...(modal
        ? { maxHeight: mobile ? '94dvh' : 'min(860px, calc(100dvh - 48px))', borderRadius: mobile ? '20px 20px 0 0' : 20, overflow: 'hidden', boxShadow: '0 30px 80px #0F172A40' }
        : { height: '100dvh', boxShadow: '-12px 0 50px #0F172A25' }) }}>
      <header style={{ padding: '16px 20px', paddingTop: modal ? 16 : 'max(16px, env(safe-area-inset-top))', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'flex-start', gap: 12, ...headerStyle }}><div style={{ minWidth: 0, flex: 1 }}><h2 id={titleId} style={{ fontSize: 20, margin: '4px 0', letterSpacing: '-.4px', overflowWrap: 'anywhere' }}>{title}</h2>{subtitle && <p style={{ margin: '6px 0 0', color: 'var(--text3)', fontSize: 13, lineHeight: 1.5 }}>{subtitle}</p>}</div><button disabled={busy} aria-label="Close panel" onClick={onClose} style={{ ...flowButton, width: 44, flexShrink: 0, padding: 0, fontSize: 22 }}>×</button></header>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: mobile ? 16 : 24, ...bodyStyle }}>{children}</div>
      {footer && <footer style={{ borderTop: '1px solid var(--border)', padding: '14px 20px calc(14px + env(safe-area-inset-bottom, 0px))', flexShrink: 0 }}>{footer}</footer>}
    </section></div>, document.body)
}

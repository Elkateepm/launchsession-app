import React from 'react'
import { createPortal } from 'react-dom'
import Icon from '../../lib/icons'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import { registerTheme } from './registerTheme'

// The window the live register opens in, over whatever page you are on. Home's
// session cards and RegisterSheet (every other "Open register") share it, so
// the register looks the same wherever it was opened from.
export default function RegisterFrame({ org, isMobile, onClose, children }) {
  const dark = useIsDarkTheme()
  const theme = registerTheme(org, { dark })
  const fade = { position: 'absolute', pointerEvents: 'none', zIndex: 2 }
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Register" data-register-branded={theme.branded ? 'true' : 'false'} style={{
      ...theme.vars,
      // Over the phone's bottom bar (9999), which otherwise covered Notes and
      // Close register at the foot of the register; under the register's own
      // windows (10200 and up).
      position: 'fixed', inset: 0, zIndex: 10100, display: 'flex', flexDirection: 'column',
      background: isMobile ? theme.solid : 'rgba(8,11,23,0.7)',
      alignItems: isMobile ? 'stretch' : 'center', justifyContent: isMobile ? 'flex-start' : 'center',
      padding: isMobile ? 0 : 24, boxSizing: 'border-box',
    }}>
      <div style={{
        position: 'relative', width: '100%', maxWidth: isMobile ? 'none' : 720, maxHeight: isMobile ? 'none' : '90vh',
        display: 'flex', flexDirection: 'column', overflow: 'hidden', borderRadius: isMobile ? 0 : 26, flex: isMobile ? 1 : undefined,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, padding: '14px 14px 0', background: theme.solid }}>
          <button type="button" onClick={onClose} aria-label="Leave the register (it stays open)" style={{
            width: 44, height: 44, borderRadius: '50%', border: '1px solid var(--rg-line2)',
            background: 'var(--rg-fill2)', color: 'var(--rg-text)', fontSize: 18, fontWeight: 700,
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          }}><Icon name="✕" /></button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: isMobile ? '10px 14px 24px' : '10px 20px 24px', background: theme.solid }}>
          {children}
        </div>
        {/* Content scrolls out under soft edges in the frame's own colour. */}
        <div aria-hidden="true" style={{ ...fade, top: 0, left: 0, right: 0, height: 44, background: `linear-gradient(to bottom, ${theme.solid}, transparent)` }} />
        <div aria-hidden="true" style={{ ...fade, bottom: 0, left: 0, right: 0, height: 44, background: `linear-gradient(to top, ${theme.solid}, transparent)` }} />
        <div aria-hidden="true" style={{ ...fade, top: 0, bottom: 0, left: 0, width: 32, background: `linear-gradient(to right, ${theme.solid}, transparent)` }} />
        <div aria-hidden="true" style={{ ...fade, top: 0, bottom: 0, right: 0, width: 32, background: `linear-gradient(to left, ${theme.solid}, transparent)` }} />
      </div>
    </div>,
    document.body
  )
}

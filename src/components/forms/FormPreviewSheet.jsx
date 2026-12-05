import React, { useEffect, useRef } from 'react'
import { useIsMobile } from '../../hooks/useIsMobile'
import Icon from '../../lib/icons'
import OverlayPortal from '../shared/OverlayPortal'

// A form as the people filling it in see it, opened over the app with a Close
// button. Preview used to open the public link in a new window; in the
// installed app on a phone that window has no browser controls and the public
// form has no way out of its own, so there was nothing to press to get back.
//
// The page inside is the real public form, so what staff see is exactly what
// is sent, with ?preview=1: it says so at the top and never sends a reply.
export const previewLink = url => `${url}${url.includes('?') ? '&' : '?'}preview=1`

export default function FormPreviewSheet({ url, title, onClose }) {
  const isMobile = useIsMobile()
  const closeRef = useRef(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close.current() } }
    document.addEventListener('keydown', onKey, true)
    closeRef.current?.focus()
    return () => document.removeEventListener('keydown', onKey, true)
  }, [])
  return (
    <OverlayPortal>
      {/* Above the sheets it opens from (10700) and the Quick review's full-screen code (10800). */}
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 10850, background: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: isMobile ? 'stretch' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 24 }}>
        <div role="dialog" aria-modal="true" aria-label={`Preview of ${title || 'the form'}`} onClick={e => e.stopPropagation()}
          style={{ width: '100%', maxWidth: isMobile ? 'none' : 520, height: isMobile ? '100%' : 'min(860px, 92vh)', display: 'flex', flexDirection: 'column', background: 'var(--surface)', borderRadius: isMobile ? 0 : 20, overflow: 'hidden', boxShadow: '0 30px 80px -20px rgba(15,23,42,0.5)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: isMobile ? 'calc(10px + env(safe-area-inset-top, 0px)) 12px 10px 16px' : '12px 12px 12px 18px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15.5, fontWeight: 900, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Preview{title ? `: ${title}` : ''}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 1 }}>What people see. Nothing you enter is sent.</div>
            </div>
            {!isMobile && (
              <a href={url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--org-ink, var(--text))', padding: '0 6px', whiteSpace: 'nowrap' }}>Open the real link</a>
            )}
            <button ref={closeRef} type="button" onClick={onClose} style={{ minHeight: 44, padding: '0 16px', borderRadius: 12, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <Icon name="✕" /> Close
            </button>
          </div>
          <iframe title={`Preview of ${title || 'the form'}`} src={previewLink(url)} style={{ flex: 1, width: '100%', border: 0, background: 'var(--surface2, #F8FAFC)' }} />
        </div>
      </div>
    </OverlayPortal>
  )
}

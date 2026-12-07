import React, { useEffect, useRef, useState } from 'react'
import Icon from '../../lib/icons'
import OverlayPortal from '../shared/OverlayPortal'
import { WeatherStrip } from './WeatherStrip'
import { useIsMobile } from '../../hooks/useIsMobile'

// The forecast, opened from Home's Weather shortcut. It shows the same card
// as the weather strip lower down Home, so the two never disagree. A sheet
// from the bottom on a phone, a centred dialog on a wide screen.
export default function WeatherSheet({ weather, weatherError, primary, onSetup, onClose }) {
  const mobile = useIsMobile()
  const closeRef = useRef(null)
  // Home re-renders every minute, handing us a new onClose each time. Keep
  // the latest in a ref so focus is set once and Escape always works.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = e => { if (e.key === 'Escape') onCloseRef.current() }
    // Capture phase: OverlayPortal stops key events bubbling out of the
    // portal, so a plain window listener never hears Escape.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Slide down to close, on a phone. The drag only starts when the sheet is
  // scrolled to the top, so scrolling the forecast still works. A long pull,
  // or a short quick flick, closes it; anything less springs back.
  const drag = useRef(null)
  const [pull, setPull] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const onTouchStart = e => {
    if (!mobile || leaving || e.currentTarget.scrollTop > 0) return
    drag.current = { y: e.touches[0].clientY, t: Date.now() }
  }
  const onTouchMove = e => {
    if (!drag.current) return
    const d = e.touches[0].clientY - drag.current.y
    if (d < -6 && !dragging) { drag.current = null; return } // scrolling up: let it scroll
    if (d > 0) { if (!dragging) setDragging(true); setPull(d) }
  }
  const onTouchEnd = () => {
    if (!drag.current) return
    const speed = pull / Math.max(1, Date.now() - drag.current.t)
    drag.current = null
    setDragging(false)
    if (pull > 110 || (pull > 40 && speed > 0.6)) {
      setLeaving(true)
      setTimeout(() => onCloseRef.current(), 220)
    } else setPull(0)
  }
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const loading = !weather && !weatherError
  return (
    <OverlayPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: `rgba(15,23,42,${leaving ? 0 : 0.55 * (1 - Math.min(pull / 500, 0.7))})`, transition: dragging || still ? 'none' : 'background .22s ease', zIndex: 10700, display: 'flex', alignItems: mobile ? 'flex-end' : 'center', justifyContent: 'center', padding: mobile ? 0 : 20 }}>
        <div role="dialog" aria-modal="true" aria-labelledby="weather-sheet-title" onClick={e => e.stopPropagation()}
          onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
          style={{ transform: mobile ? `translateY(${leaving ? '100%' : `${pull}px`})` : undefined, transition: dragging || still ? 'none' : 'transform .22s ease', overscrollBehavior: 'contain', width: '100%', maxWidth: 820, maxHeight: mobile ? '92dvh' : '90vh', overflowY: 'auto', background: 'var(--bg, var(--surface))', borderRadius: mobile ? '22px 22px 0 0' : 22, padding: mobile ? '14px 14px calc(16px + env(safe-area-inset-bottom, 0px))' : 20, boxShadow: '0 24px 60px rgba(15,23,42,0.25)', boxSizing: 'border-box' }}>
          {mobile && <div aria-hidden="true" title="Slide down to close" style={{ width: 44, height: 5, borderRadius: 99, background: 'var(--text-faint, var(--border))', opacity: 0.5, margin: '0 auto 12px' }} />}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 11, display: 'grid', placeItems: 'center', background: 'var(--info-bg, #E0F2FE)', color: 'var(--info-text, #0369A1)', flexShrink: 0 }}><Icon name="weather" /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 id="weather-sheet-title" style={{ margin: 0, fontSize: 17, fontWeight: 900, color: 'var(--text)' }}>Weather</h2>
              {weather && <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 1 }}>{weather.city} · tap a day to see its forecast</div>}
            </div>
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" style={{ width: 44, height: 44, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', cursor: 'pointer', flexShrink: 0 }}><Icon name="✕" /></button>
          </div>
          {loading
            ? <div role="status" style={{ padding: '40px 16px', textAlign: 'center', fontSize: 13.5, color: 'var(--text3)', border: '1px solid var(--border)', borderRadius: 18, background: 'var(--surface)' }}>Getting the forecast…</div>
            : weatherError && !onSetup
              ? <div style={{ padding: '32px 16px', textAlign: 'center', fontSize: 13.5, color: 'var(--text3)', border: '1px solid var(--border)', borderRadius: 18, background: 'var(--surface)' }}>The forecast isn't set up for your organisation yet. Ask an admin to add your town in Settings.</div>
              : <WeatherStrip weather={weather} weatherError={weatherError} primary={primary} onSetup={onSetup ? () => { onClose(); onSetup() } : null} />}
        </div>
      </div>
    </OverlayPortal>
  )
}

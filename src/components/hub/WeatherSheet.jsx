import React, { useEffect, useRef } from 'react'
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

  const loading = !weather && !weatherError
  return (
    <OverlayPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 10700, display: 'flex', alignItems: mobile ? 'flex-end' : 'center', justifyContent: 'center', padding: mobile ? 0 : 20 }}>
        <div role="dialog" aria-modal="true" aria-labelledby="weather-sheet-title" onClick={e => e.stopPropagation()}
          style={{ width: '100%', maxWidth: 820, maxHeight: mobile ? '92dvh' : '90vh', overflowY: 'auto', background: 'var(--bg, var(--surface))', borderRadius: mobile ? '22px 22px 0 0' : 22, padding: mobile ? '14px 14px calc(16px + env(safe-area-inset-bottom, 0px))' : 20, boxShadow: '0 24px 60px rgba(15,23,42,0.25)', boxSizing: 'border-box' }}>
          {mobile && <div aria-hidden="true" style={{ width: 40, height: 4, borderRadius: 99, background: 'var(--border)', margin: '0 auto 12px' }} />}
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

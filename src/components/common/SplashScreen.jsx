import React, { useEffect, useRef, useState } from 'react'

// Let the rocket complete its flight on the first open of each browser session.
// Subsequent loads and reduced motion use the same badge in its resting pose.

const KEYFRAMES = `
@keyframes ls-splash-breathe {
  0%, 100% { transform: scale(1); opacity: 0.96; }
  50%      { transform: scale(1.018); opacity: 1; }
}
@keyframes ls-splash-in {
  from { transform: scale(0.975); opacity: 0; }
  to   { transform: scale(1); opacity: 1; }
}
@keyframes ls-splash-out {
  from { opacity: 1; }
  to   { opacity: 0; }
}
`

const EXIT_MS = 420
const REDUCED_EXIT_MS = 140

// The film runs 2.5s. The cap is a little over, so a slow decode still reaches
// the end, and a video that never fires 'ended' can never strand the app.
const FILM_CAP_MS = 2900
const FILM_SRC = '/assets/splash.mp4?v=ls-orbit-2'
const FILM_MASK = 'radial-gradient(closest-side, #000 80%, transparent 100%)'
// Keep the launch frame, film and resting frame aligned in both orientations.
const ARTWORK_STYLE = {
  position: 'relative',
  width: 'min(110vmin, 600px)',
  height: 'auto',
  flexShrink: 0,
  aspectRatio: '1 / 1',
  objectFit: 'contain',
  display: 'block',
  WebkitMaskImage: FILM_MASK,
  maskImage: FILM_MASK,
}
const NIGHT_SKY = 'radial-gradient(ellipse at center, #211349, #0f0b32 42%, #080722 90%)'
const PLAYED_KEY = 'ls_splash_film_played'

// Read at mount rather than in an effect: an effect resolves after the first
// paint, which would start the film and then take it away again.
const prefersReducedMotion = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch (e) { return false }
}

export default function SplashScreen({ ready, onExited, minDurationMs = 500 }) {
  const [phase, setPhase] = useState('showing')   // showing | exiting | gone
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion)
  const mountedAt = useRef(Date.now())

  // Decided once, on mount: flipping mid-splash would swap the artwork under
  // the viewer. sessionStorage rather than localStorage so it returns the next
  // time the app is genuinely opened, not once ever.
  const [showFilm, setShowFilm] = useState(() => {
    // Two and a half seconds of animation is the thing reduced motion exists
    // to decline, so that preference skips the film entirely rather than
    // merely stilling it.
    if (prefersReducedMotion()) return false
    try { return sessionStorage.getItem(PLAYED_KEY) !== '1' } catch (e) { return true }
  })
  const [filmDone, setFilmDone] = useState(false)

  useEffect(() => {
    if (!showFilm) return
    try { sessionStorage.setItem(PLAYED_KEY, '1') } catch (e) { /* private mode */ }
  }, [showFilm])

  // A film that cannot play must not hold the app: the cap releases the splash
  // even if 'ended' never fires (autoplay refused, decode stalled, tab hidden).
  useEffect(() => {
    if (!showFilm || filmDone) return undefined
    const t = setTimeout(() => setFilmDone(true), FILM_CAP_MS)
    return () => clearTimeout(t)
  }, [showFilm, filmDone])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => {
      setReducedMotion(mq.matches)
      if (mq.matches) { setShowFilm(false); setFilmDone(true) }
    }
    apply()
    mq.addEventListener ? mq.addEventListener('change', apply) : mq.addListener(apply)
    return () => {
      mq.removeEventListener ? mq.removeEventListener('change', apply) : mq.removeListener(apply)
    }
  }, [])

  useEffect(() => {
    if (!ready || phase !== 'showing') return
    // The film is allowed to finish before the splash leaves; without this a
    // fast load would cut it off a third of the way through, which reads as a
    // glitch rather than as speed.
    if (showFilm && !filmDone) return
    // A minimum hold, or a fast load makes the screen flash rather than appear.
    const hold = showFilm ? 0 : minDurationMs
    const wait = Math.max(0, hold - (Date.now() - mountedAt.current))
    const exitMs = reducedMotion ? REDUCED_EXIT_MS : EXIT_MS
    const t1 = setTimeout(() => {
      setPhase('exiting')
      const t2 = setTimeout(() => { setPhase('gone'); if (onExited) onExited() }, exitMs)
      return () => clearTimeout(t2)
    }, wait)
    return () => clearTimeout(t1)
  }, [ready, phase, minDurationMs, onExited, reducedMotion, showFilm, filmDone])

  if (phase === 'gone') return null

  const exiting = phase === 'exiting'
  const exitMs = reducedMotion ? REDUCED_EXIT_MS : EXIT_MS

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        background: NIGHT_SKY,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        animation: exiting ? `ls-splash-out ${exitMs}ms ease forwards` : 'none',
        pointerEvents: exiting ? 'none' : 'auto',
      }}
    >
      <style>{KEYFRAMES}</style>
      <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <pattern id="ls-splash-stars" width="431" height="403" patternUnits="userSpaceOnUse">
            <g stroke="#d5ceff" strokeLinecap="round">
              <path opacity=".45" strokeWidth="2" d="M76 83h.1 M302 57h.1 M156 336h.1 M392 206h.1 M281 291h.1 M44 247h.1" />
              <path opacity=".3" strokeWidth="1.5" d="M8 31h.1 M159 120h.1 M205 65h.1 M369 33h.1 M346 155h.1 M290 120h.1 M73 194h.1 M187 234h.1 M384 364h.1 M99 300h.1 M258 396h.1 M18 315h.1" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#ls-splash-stars)" />
      </svg>
      {showFilm ? (
        <video
          poster="/assets/splash-first.webp"
          src={FILM_SRC}
          autoPlay
          muted
          playsInline
          // Autoplay is refused without muted+playsInline on iOS, and this
          // screen is inside a Capacitor WebView as well as a browser.
          preload="auto"
          onEnded={() => setFilmDone(true)}
          // Any failure falls back to the mark rather than to a blank field.
          onError={() => { setShowFilm(false); setFilmDone(true) }}
          style={ARTWORK_STYLE}
        />
      ) : (
        <img
          src="/assets/splash-still.webp"
          alt=""
          fetchPriority="high"
          decoding="sync"
          width="1152"
          height="1152"
          style={{
            ...ARTWORK_STYLE,
            animation: reducedMotion
              ? 'none'
              : 'ls-splash-in 380ms cubic-bezier(.2,.7,.3,1) both, ls-splash-breathe 3.4s ease-in-out 380ms infinite',
          }}
        />
      )}
    </div>
  )
}

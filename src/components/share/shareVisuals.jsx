import React, { useCallback, useEffect, useRef, useState } from 'react'
import { orgBrand } from '../shared/OrgPageHero'
import { withAlpha } from '../../lib/withAlpha'

// ─── SHARE CARD LANGUAGE ─────────────────────────────────────────────────────
// The pieces Share today (Home) and Share session (Sessions) both draw with,
// so a session looks the same on either card and the day-of handover from one
// to the other is seamless: the brand header with its drifting glow, the
// countdown chip, and the confetti that greets a share.
//
// Motion is decoration only. With prefers-reduced-motion everything renders
// in its final state and the confetti does not fire.

export function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)'
  const get = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  const [reduced, setReduced] = useState(get)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const mq = window.matchMedia(query)
    const on = () => setReduced(mq.matches)
    if (mq.addEventListener) mq.addEventListener('change', on); else if (mq.addListener) mq.addListener(on)
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', on); else if (mq.removeListener) mq.removeListener(on) }
  }, [])
  return reduced
}

// Keyframes cannot be inline styles, so the few the cards need are declared
// once here. Names are prefixed so nothing else in the app can collide.
export function ShareKeyframes() {
  return <style>{`
@keyframes lsShareRise { from { opacity: 0; transform: translateY(18px) scale(.97) rotateX(8deg) } to { opacity: 1; transform: none } }
@keyframes lsShareFade { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
@keyframes lsShareDrift { 0% { transform: translate(0,0) scale(1) } 50% { transform: translate(-22px,14px) scale(1.12) } 100% { transform: translate(0,0) scale(1) } }
@keyframes lsShareDrift2 { 0% { transform: translate(0,0) scale(1) } 50% { transform: translate(18px,-10px) scale(.9) } 100% { transform: translate(0,0) scale(1) } }
@keyframes lsShareStripe { from { background-position: 0% 50% } to { background-position: 200% 50% } }
@keyframes lsSharePulse { 0% { box-shadow: 0 0 0 0 currentColor } 70% { box-shadow: 0 0 0 7px transparent } 100% { box-shadow: 0 0 0 0 transparent } }
@keyframes lsShareTwinkle { 0%,100% { opacity: .25; transform: scale(.7) rotate(0deg) } 50% { opacity: 1; transform: scale(1.1) rotate(25deg) } }
@keyframes lsShareConfetti { 0% { opacity: 1; transform: translate(0,0) rotate(0deg) } 100% { opacity: 0; transform: translate(var(--dx), var(--dy)) rotate(var(--rot)) } }
`}</style>
}

/** Entrance animation for an element, staggered by `step`. */
export const rise = (reduced, step = 0) => (reduced ? {} : { animation: `lsShareFade .45s ${0.12 + step * 0.07}s cubic-bezier(.2,.8,.2,1) both` })

/**
 * The brand header: the organisation's hero gradient, two soft glows in its
 * primary and secondary colours drifting behind the text, a couple of
 * twinkles, and a moving stripe along the bottom edge.
 */
export function AuroraHeader({ org, reduced, children, compact = false }) {
  const brand = orgBrand(org)
  const glow = (c, a) => withAlpha(c, a)
  return (
    <div style={{ position: 'relative', overflow: 'hidden', background: brand.base, backgroundImage: brand.hero, color: '#fff', padding: compact ? '16px 18px 18px' : '20px 20px 22px' }}>
      <div aria-hidden="true" style={{ position: 'absolute', right: -60, top: -80, width: 220, height: 220, borderRadius: '50%', background: `radial-gradient(circle, ${glow(brand.secondary, '99')} 0%, transparent 70%)`, ...(reduced ? {} : { animation: 'lsShareDrift 9s ease-in-out infinite' }) }} />
      <div aria-hidden="true" style={{ position: 'absolute', left: -50, bottom: -90, width: 200, height: 200, borderRadius: '50%', background: `radial-gradient(circle, ${glow(brand.primary, '80')} 0%, transparent 70%)`, ...(reduced ? {} : { animation: 'lsShareDrift2 11s ease-in-out infinite' }) }} />
      {[[18, 22, 0], [72, 14, 0.8], [86, 64, 1.6]].map(([x, y, d], i) => (
        <span key={i} aria-hidden="true" style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, fontSize: i === 1 ? 14 : 10, color: '#fff', opacity: 0.7, ...(reduced ? {} : { animation: `lsShareTwinkle 2.8s ${d}s ease-in-out infinite` }) }}>✦</span>
      ))}
      <div style={{ position: 'relative' }}>{children}</div>
      <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 5, backgroundImage: `linear-gradient(90deg, ${brand.primary}, ${brand.secondary}, ${brand.accent}, ${brand.primary})`, backgroundSize: '200% 100%', ...(reduced ? {} : { animation: 'lsShareStripe 4s linear infinite' }) }} />
    </div>
  )
}

const CHIP_TONES = {
  live: { color: 'var(--ok-text)', bg: 'var(--ok-bg)', border: 'var(--ok-border)' },
  soon: { color: 'var(--warn-text)', bg: 'var(--warn-bg)', border: 'var(--warn-border)' },
  next: { color: 'var(--org-ink)', bg: 'var(--org-a10)', border: 'var(--org-border)' },
  muted: { color: 'var(--text3)', bg: 'var(--surface2)', border: 'var(--border)' },
}

/** "On now", "Starts in 3 hours", "In 2 days", with a beating dot when it is close. */
export function CountdownChip({ countdown, reduced, size = 'md' }) {
  if (!countdown) return null
  const t = CHIP_TONES[countdown.tone] || CHIP_TONES.next
  const small = size === 'sm'
  return (
    <span role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', fontSize: small ? 11.5 : 12.5, fontWeight: 850, color: t.color, background: t.bg, border: `1px solid ${t.border}`, borderRadius: 99, padding: small ? '3px 10px' : '5px 12px' }}>
      <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: 'currentColor', color: t.color, ...(countdown.pulse && !reduced ? { animation: 'lsSharePulse 1.6s ease-out infinite' } : {}) }} />
      {countdown.label}
    </span>
  )
}

/** A clock that re-renders the countdown every 30 seconds. */
export function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => { if (typeof document === 'undefined' || !document.hidden) setNow(new Date()) }, intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

/**
 * Confetti in the organisation's colours. `burst()` throws a handful of
 * pieces from the middle of the card; they fall away and are removed.
 */
export function useConfetti(org, reduced) {
  const [pieces, setPieces] = useState([])
  const timer = useRef(null)
  const burst = useCallback(() => {
    if (reduced) return
    const brand = orgBrand(org)
    const colours = [brand.primary, brand.secondary, brand.accent, '#FBBF24', '#F472B6', '#34D399']
    const made = Array.from({ length: 26 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 26 + Math.random() * 0.4
      const dist = 90 + Math.random() * 110
      return {
        id: `${Date.now()}-${i}`,
        colour: colours[i % colours.length],
        dx: Math.round(Math.cos(angle) * dist),
        dy: Math.round(Math.sin(angle) * dist * 0.8 + 60),
        rot: Math.round(Math.random() * 720 - 360),
        w: 6 + Math.round(Math.random() * 5),
        round: i % 3 === 0,
        delay: Math.random() * 0.08,
      }
    })
    setPieces(made)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setPieces([]), 1400)
  }, [org, reduced])
  useEffect(() => () => clearTimeout(timer.current), [])
  const layer = pieces.length ? (
    <div aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '42%', width: 0, height: 0, pointerEvents: 'none', zIndex: 3 }}>
      {pieces.map(p => (
        <span key={p.id} style={{
          position: 'absolute', width: p.w, height: p.round ? p.w : p.w * 1.6, borderRadius: p.round ? '50%' : 2, background: p.colour,
          '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--rot': `${p.rot}deg`,
          animation: `lsShareConfetti 1.1s ${p.delay}s cubic-bezier(.15,.7,.3,1) forwards`,
        }} />
      ))}
    </div>
  ) : null
  return { burst, layer }
}

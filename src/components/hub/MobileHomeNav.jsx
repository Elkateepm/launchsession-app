import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// Mobile Home navigation: a sticky shortcuts bar, scroll-reveal wrappers and
// a back-to-top pill. Everything here is mobile-only in effect — Hub renders
// the bar and pill only on phones, and Reveal passes children straight
// through when disabled, so the desktop Home is untouched.
//
// Content must never depend on animation to become visible: Reveal starts
// hidden only when an IntersectionObserver will actually run, and reduced
// motion (or no observer, as in tests) shows everything immediately.

// One place that answers "should motion happen at all", kept live so a
// mid-session change to the OS setting is honoured.
export function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(query)
    const onChange = (e) => setReduced(e.matches)
    setReduced(mq.matches)
    if (mq.addEventListener) mq.addEventListener('change', onChange)
    else if (mq.addListener) mq.addListener(onChange)
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange)
      else if (mq.removeListener) mq.removeListener(onChange)
    }
  }, [])
  return reduced
}

// True once the element has been seen, then never false again: reveals,
// ring sweeps and count-ups are one-shot per mount, so scrolling away and
// back does not replay them. With no IntersectionObserver (older webviews,
// tests) it reports seen at once rather than leaving content waiting on an
// observer that will never fire.
export function useInViewOnce(ref, { threshold = 0.12 } = {}) {
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') { setInView(true); return }
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) { setInView(true); io.disconnect() }
    }, { threshold })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, threshold])
  return inView
}

// Fades and rises its children in the first time they reach the screen.
// Disabled (desktop) it is a fragment, so desktop layout and DOM are
// exactly as before. `delay` staggers siblings; callers pass index * 60.
export function Reveal({ enabled = true, delay = 0, children }) {
  const reduced = usePrefersReducedMotion()
  const ref = useRef(null)
  const inView = useInViewOnce(ref)
  if (!enabled) return <>{children}</>
  const shown = reduced || inView
  return (
    <div ref={ref} style={{
      minWidth: 0,
      opacity: shown ? 1 : 0,
      transform: shown ? 'none' : 'translateY(14px)',
      transition: reduced ? 'none' : `opacity .5s cubic-bezier(0.22,0.8,0.3,1) ${delay}ms, transform .5s cubic-bezier(0.22,0.8,0.3,1) ${delay}ms`,
    }}>{children}</div>
  )
}

// The sticky chip bar. It sits in flow after the intro card, scrolls up
// with the page, then sticks to the top of the Home scroll region; once
// stuck (`pinned`) it picks up a blurred background and shadow so content
// sliding underneath stays readable. The active chip is kept centred in
// the row so the current section is always on screen.
export const MobileShortcutsBar = React.forwardRef(function MobileShortcutsBar(
  { sections, activeId, pinned, onJump, pad = 16 }, ref) {
  const reduced = usePrefersReducedMotion()
  const rowRef = useRef(null)

  useEffect(() => {
    const row = rowRef.current
    if (!row || !activeId) return
    const chip = row.querySelector(`[data-target="${activeId}"]`)
    if (chip && typeof row.scrollTo === 'function') {
      row.scrollTo({
        left: chip.offsetLeft - row.clientWidth / 2 + chip.clientWidth / 2,
        behavior: reduced ? 'auto' : 'smooth',
      })
    }
  }, [activeId, reduced])

  return (
    <nav ref={ref} aria-label="Jump to a section" style={{
      position: 'sticky', top: 0, zIndex: 40, marginTop: 12,
      padding: `8px ${pad}px`,
      background: pinned ? 'var(--bg)' : 'transparent',
      backdropFilter: pinned ? 'blur(10px) saturate(1.4)' : 'none',
      WebkitBackdropFilter: pinned ? 'blur(10px) saturate(1.4)' : 'none',
      boxShadow: pinned ? '0 10px 18px -12px rgba(15,23,42,0.35)' : 'none',
      borderBottom: `1px solid ${pinned ? 'var(--border)' : 'transparent'}`,
      transition: reduced ? 'none' : 'background .25s ease, box-shadow .25s ease, border-color .25s ease',
    }}>
      {/* Inline styles cannot hide a scrollbar in WebKit; the row still
          swipes sideways, it just does not show a track. */}
      <style>{'.ls-shortcut-row::-webkit-scrollbar{display:none}'}</style>
      <div ref={rowRef} className="ls-shortcut-row" style={{
        display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none',
        padding: '2px 2px 4px',
      }}>
        {sections.map(s => {
          const active = s.id === activeId
          return (
            <button
              key={s.id}
              type="button"
              data-target={s.id}
              aria-current={active ? 'true' : undefined}
              onClick={() => onJump(s.id)}
              style={{
                flex: '0 0 auto', minHeight: 44, padding: '9px 15px', borderRadius: 999,
                border: `1.5px solid ${active ? 'transparent' : 'var(--border)'}`,
                background: active ? 'var(--org-solid, var(--org-primary))' : 'var(--surface)',
                color: active ? 'var(--org-on-solid, #fff)' : 'var(--text)',
                fontSize: 13.5, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
                display: 'inline-flex', alignItems: 'center', gap: 7,
                boxShadow: '0 2px 5px rgba(15,23,42,0.06)',
                transition: reduced ? 'none' : 'background .2s ease, color .2s ease, border-color .2s ease',
              }}>
              {s.label}
              {s.badge > 0 && (
                <span style={{
                  background: '#DC2626', color: '#fff', fontSize: 11, fontWeight: 800,
                  minWidth: 20, height: 20, borderRadius: 999, padding: '0 5px',
                  display: 'inline-grid', placeItems: 'center', lineHeight: 1,
                }}>{s.badge}</span>
              )}
            </button>
          )
        })}
      </div>
    </nav>
  )
})

// Appears once the page has scrolled a good way down, and takes the user
// back to the top in one tap. Rendered through a portal: ancestors of
// Home animate transforms on tab change, and a transformed ancestor would
// trap position:fixed inside the scrolling content instead of the screen.
export function BackToTopPill({ visible, onClick }) {
  const reduced = usePrefersReducedMotion()
  if (typeof document === 'undefined') return null
  return createPortal(
    <button
      type="button"
      aria-label="Back to top"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      onClick={onClick}
      style={{
        position: 'fixed', right: 16,
        // Clear of the 76px mobile bottom nav and the home indicator.
        bottom: 'calc(88px + env(safe-area-inset-bottom, 0px))',
        zIndex: 900, minHeight: 44, padding: '10px 16px', borderRadius: 999,
        border: 'none', background: 'var(--text)', color: 'var(--bg)',
        fontSize: 13.5, fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer',
        boxShadow: '0 10px 22px rgba(15,23,42,0.35)',
        opacity: visible ? 1 : 0,
        transform: visible ? 'none' : 'translateY(8px)',
        pointerEvents: visible ? 'auto' : 'none',
        transition: reduced ? 'none' : 'opacity .25s ease, transform .25s ease',
      }}>
      <span aria-hidden="true">↑</span> Top
    </button>,
    document.body,
  )
}

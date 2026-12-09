import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Share2 } from 'lucide-react'
import { useTerms } from '../../../context/OrgContext'
import { orgBrand } from '../../shared/OrgPageHero'
import { initialOptions, sessionCard } from './sessionCard'
import { LOOP_MS, paintCard } from './cardCanvas'

export function useCardLogo(url) {
  const [loaded, setLoaded] = useState(null)
  useEffect(() => {
    if (!url) return
    const image = new Image()
    // Only use images that the browser permits in downloadable canvases.
    image.crossOrigin = 'anonymous'
    image.onload = () => setLoaded({ url, image })
    image.src = url
    return () => {
      image.onload = null
    }
  }, [url])
  return loaded?.url === url ? loaded?.image : null
}

// The list and the sharing panel draw the same artwork. Only the panel encodes files.
export function useCardCanvas(model, width, animated, playing) {
  const canvas = useRef(null)
  const phase = useRef(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!model) return
    let frame
    try {
      const draw = paintCard(canvas.current, model, width)
      setFailed(false)
      if (!animated) return
      draw(phase.current)
      if (!playing) return
      const start = performance.now() - phase.current * LOOP_MS
      let last = -Infinity
      const tick = (now) => {
        if (now - last >= 1000 / 30) {
          phase.current = (Math.max(0, now - start) % LOOP_MS) / LOOP_MS
          draw(phase.current)
          last = now
        }
        frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    } catch {
      setFailed(true)
    }
    return () => cancelAnimationFrame(frame)
  }, [model, width, animated, playing])
  return { canvas, failed }
}

export default function SessionCardPreview({ org, logo, session, phase, compact, onShare }) {
  const terms = useTerms()
  const button = useRef(null)
  const [nearby, setNearby] = useState(() => typeof IntersectionObserver === 'undefined')
  const [active, setActive] = useState(false)

  // A long history can contain hundreds of cards. Release offscreen canvases
  // and reserve the same space so the list stays still as people scroll.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setNearby(entry.isIntersecting), { rootMargin: '300px' })
    observer.observe(button.current)
    return () => observer.disconnect()
  }, [])

  const model = useMemo(() => nearby ? {
    card: sessionCard(org, session, phase, initialOptions(session, phase), terms.Session),
    brand: orgBrand(org),
    logo,
  } : null, [nearby, org, session, phase, terms.Session, logo])
  const animate = active && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  const { canvas, failed } = useCardCanvas(model, compact ? 240 : 480, animate, animate)
  const label = `Preview and share ${terms.session} · ${session.title}`

  return (
    <button
      ref={button}
      type="button"
      aria-label={label}
      title={label}
      aria-haspopup="dialog"
      onClick={() => onShare(session.id)}
      onMouseEnter={() => setActive(true)}
      onMouseLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', alignSelf: 'center',
        width: compact ? 'clamp(76px, 22vw, 112px)' : 'clamp(156px, 17vw, 224px)',
        aspectRatio: '4 / 5', flexShrink: 0, padding: 0, border: 0, borderRadius: 10,
        background: 'transparent', color: 'var(--org-ink)', cursor: 'pointer', outlineOffset: 4,
      }}
    >
      {nearby && <canvas
        ref={canvas}
        aria-hidden="true"
        hidden={failed}
        style={{
          maxWidth: '100%', maxHeight: '100%', borderRadius: compact ? 6 : 12,
          boxShadow: '0 0 0 1px var(--border), 0 6px 18px -6px #0F172A40',
        }}
      />}
      {failed && <Share2 aria-hidden="true" size={22} />}
    </button>
  )
}

import React, { useEffect, useRef, useState } from 'react'
import OrbitIcon from '../orbit/OrbitIcon'
import Orbit, { orbitShown } from '../orbit/Orbit'
import { useOrg } from '../../context/OrgContext'

// Orbit beside the Home greeting, and a little Orbit flying round the
// hero's ring. Home is the friendliest screen, so here he is fully alive:
// he swoops in, floats, waves every so often, now and then does a hop and a
// spin, and sparkles twinkle round him. Tap him and he jumps, spins, bursts
// into sparkles and says hello in a speech bubble.
//
// Same rules as every Orbit: nothing at all when the organisation has
// turned him off, and no motion under reduced motion (he just sits there,
// and a tap still shows the bubble). He is decoration: the greeting reads
// the same without him.

const keyframes = `
@keyframes lsHeroOrbitIn{0%{opacity:0;transform:translate(60px,-40px) rotate(40deg) scale(.4)}55%{opacity:1;transform:translate(-4px,4px) rotate(-10deg) scale(1.12)}75%{transform:translate(2px,-2px) rotate(4deg) scale(.97)}100%{opacity:1;transform:none}}
@keyframes lsHeroOrbitFloat{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-6px) rotate(3deg)}}
@keyframes lsHeroOrbitWave{0%,100%{transform:rotate(0)}15%{transform:rotate(-14deg)}30%{transform:rotate(12deg)}45%{transform:rotate(-12deg)}60%{transform:rotate(10deg)}75%{transform:rotate(-6deg)}}
@keyframes lsHeroOrbitHop{0%,100%{transform:translateY(0) rotate(0) scale(1,1)}20%{transform:translateY(2px) scale(1.08,.9)}45%{transform:translateY(-22px) rotate(180deg) scale(.95,1.05)}70%{transform:translateY(0) rotate(360deg) scale(1.08,.92)}85%{transform:translateY(-4px) rotate(360deg) scale(1,1)}}
@keyframes lsHeroOrbitJump{0%{transform:translateY(0) rotate(0) scale(1)}35%{transform:translateY(-30px) rotate(200deg) scale(1.18)}70%{transform:translateY(0) rotate(360deg) scale(.94,1.06)}100%{transform:translateY(0) rotate(360deg) scale(1)}}
@keyframes lsHeroOrbitTwinkle{0%,100%{opacity:0;transform:scale(.3) rotate(0)}50%{opacity:1;transform:scale(1) rotate(45deg)}}
@keyframes lsHeroOrbitBurst{0%{opacity:0;transform:translate(0,0) scale(.3)}30%{opacity:1}100%{opacity:0;transform:translate(var(--bx),var(--by)) scale(1.1) rotate(160deg)}}
@keyframes lsHeroOrbitBubble{0%{opacity:0;transform:translate(var(--bub-x),6px) scale(.7)}12%{opacity:1;transform:translate(var(--bub-x),0) scale(1.05)}20%{transform:translate(var(--bub-x),0) scale(1)}85%{opacity:1;transform:translate(var(--bub-x),0) scale(1)}100%{opacity:0;transform:translate(var(--bub-x),-6px) scale(.95)}}
@keyframes lsHeroOrbitLap{from{transform:rotate(0deg)}to{transform:rotate(-360deg)}}
@keyframes lsHeroOrbitTrail{0%,100%{opacity:.25;transform:scaleX(.7)}50%{opacity:.7;transform:scaleX(1)}}
.ls-hero-orbit-in{animation:lsHeroOrbitIn .9s cubic-bezier(.22,1,.36,1) both}
.ls-hero-orbit-float{animation:lsHeroOrbitFloat 3.2s ease-in-out infinite .9s}
.ls-hero-orbit-pivot{transform-origin:50% 85%}
.ls-hero-orbit-wave{animation:lsHeroOrbitWave 1.3s ease-in-out both}
.ls-hero-orbit-hop{animation:lsHeroOrbitHop 1.1s cubic-bezier(.34,1.3,.64,1) both}
.ls-hero-orbit-jump{animation:lsHeroOrbitJump .8s cubic-bezier(.34,1.56,.64,1) both}
.ls-hero-orbit-twinkle{animation:lsHeroOrbitTwinkle 2.4s ease-in-out infinite}
.ls-hero-orbit-burst{animation:lsHeroOrbitBurst .8s cubic-bezier(.22,1,.36,1) both}
.ls-hero-orbit-bubble{animation:lsHeroOrbitBubble 2.6s ease-out both}
.ls-hero-orbit-lap{animation:lsHeroOrbitLap 46s linear infinite}
.ls-hero-orbit-trail{animation:lsHeroOrbitTrail 1.2s ease-in-out infinite;transform-origin:100% 50%}
.ls-hero-orbit-btn:hover .ls-hero-orbit-lean{transform:rotate(-8deg) scale(1.08)}
.ls-hero-orbit-lean{transition:transform .25s cubic-bezier(.34,1.56,.64,1)}
@media (prefers-reduced-motion:reduce){.ls-hero-orbit-in,.ls-hero-orbit-float,.ls-hero-orbit-wave,.ls-hero-orbit-hop,.ls-hero-orbit-jump,.ls-hero-orbit-twinkle,.ls-hero-orbit-burst,.ls-hero-orbit-bubble,.ls-hero-orbit-lap,.ls-hero-orbit-trail{animation:none!important}.ls-hero-orbit-lean{transition:none!important}}
`

const GOLD = '#FFD166', PINK = '#FF7AB6', LILAC = '#C7A2FF', WHITE = '#FFFFFF'
const star = s => `M0 ${-s} L${s * 0.28} ${-s * 0.28} L${s} 0 L${s * 0.28} ${s * 0.28} L0 ${s} L${-s * 0.28} ${s * 0.28} L${-s} 0 L${-s * 0.28} ${-s * 0.28} Z`

// Where the idle sparkles sit, as a share of Orbit's size from his centre.
const TWINKLES = [
  { x: -0.62, y: -0.5, s: 0.13, c: GOLD, d: 0 },
  { x: 0.66, y: -0.38, s: 0.1, c: WHITE, d: 0.8 },
  { x: 0.58, y: 0.52, s: 0.09, c: PINK, d: 1.6 },
  { x: -0.7, y: 0.36, s: 0.08, c: LILAC, d: 2.0 },
]
const BURST = [[0, -1], [0.71, -0.71], [1, 0], [0.71, 0.71], [0, 1], [-0.71, 0.71], [-1, 0], [-0.71, -0.71]]
const BURST_COLOURS = [GOLD, PINK, WHITE, LILAC]

// Where the speech bubble sits, and where its tail points from, so the tail
// always lands over Orbit. The bubble animation sets translateX, so the
// centred bubble uses --bub-x for its -50%.
const BUBBLE_SIDE = {
  centre: { left: '50%', '--bub-x': '-50%' },
  left: { left: -4, '--bub-x': '0px' },
  right: { right: -4, '--bub-x': '0px' },
}
const TAIL_SIDE = size => ({
  centre: { left: 'calc(50% - 5px)' },
  left: { left: size / 2 - 1 },
  right: { right: size / 2 - 1 },
})

/** What Orbit says when tapped, in turn. */
export function heroOrbitLines(firstName, christmas) {
  const hi = firstName ? `Hi ${firstName}!` : 'Hi there!'
  return christmas
    ? ['Ho ho ho! 🎄', hi, 'Nice list, obviously ✨', 'Mince pie break? 🥧', 'Jingle all the way! 🔔']
    : [hi, 'You’ve got this! 🚀', 'High five! ✋', 'Great work today ✨', 'Orbit, reporting for duty!']
}

function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const mq = window.matchMedia(query)
    const on = e => setReduced(e.matches)
    if (mq.addEventListener) mq.addEventListener('change', on); else if (mq.addListener) mq.addListener(on)
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', on); else if (mq.removeListener) mq.removeListener(on) }
  }, [])
  return reduced
}

/** Every so often: a wave, or now and then a hop and a spin. Pauses while the tab is hidden. */
function useIdleTricks(active) {
  const [trick, setTrick] = useState(null)
  useEffect(() => {
    if (!active) { setTrick(null); return undefined }
    let timer, done, cancelled = false, count = 0
    const schedule = ms => { timer = setTimeout(fire, ms) }
    const fire = () => {
      if (cancelled) return
      if (typeof document !== 'undefined' && document.hidden) { schedule(3000); return }
      count += 1
      const next = count % 3 === 0 ? 'hop' : 'wave'
      setTrick(next)
      done = setTimeout(() => { if (!cancelled) { setTrick(null); schedule(5000 + Math.random() * 4000) } }, next === 'hop' ? 1150 : 1350)
    }
    schedule(1600)
    return () => { cancelled = true; clearTimeout(timer); clearTimeout(done) }
  }, [active])
  return trick
}

/**
 * The greeting's Orbit. `icon` is the Orbit icon to show (the Christmas one
 * in December), `firstName` personalises his hello.
 */
export default function HeroOrbit({ icon = 'waving', size = 46, firstName = '', christmas = false, style }) {
  const orgCtx = useOrg()
  const reduced = usePrefersReducedMotion()
  const trick = useIdleTricks(!reduced)
  const [tap, setTap] = useState(0)
  const [bubble, setBubble] = useState(null)
  const lines = heroOrbitLines(firstName, christmas)
  const lineIx = useRef(0)
  const timers = useRef([])
  const wrap = useRef(null)
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  if (!orbitShown(orgCtx?.org)) return null

  const onTap = () => {
    setTap(n => n + 1)
    // The bubble centres over him, unless he sits near an edge (on a phone
    // the greeting wraps and he can start a line): then it grows inwards.
    const r = wrap.current?.getBoundingClientRect()
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024
    const side = r && r.left < 110 ? 'left' : r && vw - r.right < 110 ? 'right' : 'centre'
    setBubble({ text: lines[lineIx.current % lines.length], key: Date.now(), side })
    lineIx.current += 1
    timers.current.forEach(clearTimeout)
    timers.current = [setTimeout(() => setBubble(null), 2600)]
  }

  const action = tap && !reduced ? 'ls-hero-orbit-jump' : trick === 'hop' ? 'ls-hero-orbit-hop' : trick === 'wave' ? 'ls-hero-orbit-wave' : ''
  const half = size / 2
  return (
    <span ref={wrap} style={{ position: 'relative', display: 'inline-block', width: size, height: size, verticalAlign: 'middle', marginLeft: 6, ...style }}>
      <style>{keyframes}</style>
      <button type="button" className="ls-hero-orbit-btn" onClick={onTap} aria-label="Say hello to Orbit"
        style={{ all: 'unset', cursor: 'pointer', display: 'block', width: size, height: size, position: 'relative', borderRadius: '50%' }}>
        {/* Keeps the tap area at least 44px when he is drawn smaller, on phones. */}
        <span aria-hidden="true" style={{ position: 'absolute', inset: Math.min(0, (size - 44) / 2), borderRadius: '50%' }} />
        {/* Sparkles round him, on their own so they don't spin with him. */}
        <svg aria-hidden="true" focusable="false" width={size * 2} height={size * 2} viewBox={`${-size} ${-size} ${size * 2} ${size * 2}`}
          style={{ position: 'absolute', left: -half, top: -half, pointerEvents: 'none', overflow: 'visible' }}>
          {TWINKLES.map((t, i) => (
            <path key={i} className="ls-hero-orbit-twinkle" d={star(t.s * size)} fill={t.c}
              transform={`translate(${t.x * size} ${t.y * size})`}
              style={{ animationDelay: `${t.d}s`, transformBox: 'fill-box', transformOrigin: 'center', opacity: reduced ? 0.8 : undefined }} />
          ))}
          {tap > 0 && !reduced && BURST.map(([x, y], i) => (
            <path key={`${tap}-${i}`} className="ls-hero-orbit-burst" d={star(size * 0.11)} fill={BURST_COLOURS[i % BURST_COLOURS.length]}
              style={{ '--bx': `${x * size * 0.95}px`, '--by': `${y * size * 0.95}px`, animationDelay: `${(i % 3) * 0.04}s`, transformBox: 'fill-box', transformOrigin: 'center' }} />
          ))}
        </svg>
        <span className="ls-hero-orbit-in" style={{ display: 'block', width: '100%', height: '100%' }}>
          <span className="ls-hero-orbit-float" style={{ display: 'block', width: '100%', height: '100%' }}>
            <span className="ls-hero-orbit-lean ls-hero-orbit-pivot" style={{ display: 'block', width: '100%', height: '100%' }}>
              <span key={`${trick}-${tap}`} className={`ls-hero-orbit-pivot ${action}`} style={{ display: 'block', width: '100%', height: '100%' }}>
                <OrbitIcon name={icon} size={size} fallback={<Orbit mood="happy" size={size} interactive={false} />} />
              </span>
            </span>
          </span>
        </span>
      </button>
      {bubble && (
        <span key={bubble.key} role="status" className="ls-hero-orbit-bubble"
          style={{ position: 'absolute', bottom: 'calc(100% + 10px)', ...BUBBLE_SIDE[bubble.side], transform: 'translateX(var(--bub-x))', whiteSpace: 'nowrap', padding: '7px 12px', borderRadius: 14, background: '#fff', color: '#29134E', fontSize: 13, fontWeight: 800, letterSpacing: 0, lineHeight: 1.2, boxShadow: '0 10px 24px rgba(15,23,42,.28)', pointerEvents: 'none', zIndex: 5, fontFamily: 'inherit' }}>
          {bubble.text}
          <span aria-hidden="true" style={{ position: 'absolute', ...TAIL_SIDE(size)[bubble.side], bottom: -5, width: 10, height: 10, background: '#fff', transform: 'rotate(45deg)', borderRadius: 2 }} />
        </span>
      )}
    </span>
  )
}

/**
 * A small Orbit on his rocket, lapping the hero's ring anticlockwise. `ring`
 * is the ring's own box, so he flies along its line. He starts at the bottom
 * of the ring, the part that shows inside the hero, heading right; turning
 * with the lap keeps the rocket pointing the way he flies.
 */
export function HeroOrbitSatellite({ ring, size = 40 }) {
  const orgCtx = useOrg()
  const reduced = usePrefersReducedMotion()
  if (!orbitShown(orgCtx?.org) || reduced) return null
  return (
    <div aria-hidden="true" className="ls-hero-orbit-lap" data-testid="hero-orbit-satellite"
      style={{ position: 'absolute', ...ring, pointerEvents: 'none', zIndex: 1 }}>
      <style>{keyframes}</style>
      <span style={{ position: 'absolute', left: `calc(50% - ${size / 2}px)`, top: `calc(100% - ${size / 2}px)`, width: size, height: size, display: 'block' }}>
        <span className="ls-hero-orbit-trail" style={{ position: 'absolute', right: size * 0.82, top: size * 0.5, width: size * 1.1, height: size * 0.12, borderRadius: 99, background: 'linear-gradient(90deg, transparent, rgba(255,209,102,.85))' }} />
        <OrbitIcon name="launching" size={size} fallback={null} />
      </span>
    </div>
  )
}

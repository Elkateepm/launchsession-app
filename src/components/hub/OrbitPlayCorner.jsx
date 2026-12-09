import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Copy, Heart, Laugh, Pause, Play, RotateCcw, Scale, Shuffle, Timer } from 'lucide-react'
import Orbit, { orbitShown } from '../orbit/Orbit'
import { useOrg, useTerms } from '../../context/OrgContext'
import { useIsMobile } from '../../hooks/useIsMobile'
import { usePrefersReducedMotion } from './MobileHomeNav'
import {
  CHALLENGES, COMPLIMENTS, JOKES, ORBIT_LINES, SEASON_THEME, WOULD_YOU_RATHER,
  daysToChristmas, nextIndex, seasonForDate, seasonalChip, splitFor, vibeFor,
} from './orbitPlayContent'

// Orbit's Play Corner: the fun end of Home. Four tiny games Orbit hosts —
// jokes, would-you-rather, a 60-second challenge and a compliment cannon —
// dressed for the season. It is pure client-side play: no queries, no
// writes, nothing to save. The only state that outlives a tab switch is
// today's smashed-challenge count, kept in sessionStorage.
//
// Orbit belongs on friendly screens and this is the friendliest corner of
// Home; he is decoration here, never the only carrier of a message, so the
// corner still reads fine for organisations that turn him off.

const SMASHED_KEY = 'ls-orbit-play-smashed'

const keyframes = `
@keyframes lsPlayFall{0%{transform:translate3d(0,-6%,0) rotate(0deg);opacity:0}8%{opacity:.9}92%{opacity:.9}100%{transform:translate3d(var(--sway,10px),340px,0) rotate(var(--spin,140deg));opacity:0}}
@keyframes lsPlayTwinkle{0%,100%{opacity:.35;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}
@keyframes lsPlayFloat{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-8px) rotate(5deg)}}
@keyframes lsPlaySpin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
@keyframes lsPlayPop{0%{transform:scale(.6) rotate(-6deg);opacity:0}60%{transform:scale(1.12) rotate(3deg);opacity:1}100%{transform:scale(1) rotate(0deg);opacity:1}}
.ls-play-fall{animation:lsPlayFall linear infinite}
.ls-play-twinkle{animation:lsPlayTwinkle 1.8s ease-in-out infinite}
.ls-play-float{animation:lsPlayFloat 4.5s ease-in-out infinite}
.ls-play-spin-slow{animation:lsPlaySpin 24s linear infinite}
.ls-play-pop{animation:lsPlayPop .45s cubic-bezier(.22,1,.36,1) both}
@media (prefers-reduced-motion:reduce){.ls-play-fall,.ls-play-twinkle,.ls-play-float,.ls-play-spin-slow,.ls-play-pop{animation:none!important}}
`

const row = { display: 'flex', alignItems: 'center', gap: 8 }
const btn = {
  ...row, justifyContent: 'center', minHeight: 44, minWidth: 44, padding: '0 14px', borderRadius: 12,
  border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer',
  fontFamily: 'inherit', fontSize: 13.5, fontWeight: 750, lineHeight: 1.25,
}
const btnPrimary = { ...btn, color: 'var(--org-on-solid, #fff)', background: 'var(--org-solid, var(--org-primary))', borderColor: 'transparent' }
const small = { fontSize: 13, lineHeight: 1.5, color: 'var(--text2)' }
const chip = {
  display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 999,
  background: 'var(--surface)', border: '1px solid var(--border)', fontSize: 12, fontWeight: 750, color: 'var(--text2)',
}
const srOnly = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }

const GROAN_LABELS = ['', 'Barely a groan', 'Mild groan', 'Solid groan', 'Serious groan', 'Groan emergency']
const GROAN_COLOURS = ['#22C55E', '#84CC16', '#F59E0B', '#F97316', '#DC2626']

// Deterministic pseudo-random from an index, so decorations keep their
// places across re-renders instead of teleporting whenever state changes.
const seeded = (i, salt = 0) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
  return x - Math.floor(x)
}

function readSmashed(today) {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(SMASHED_KEY))
    return raw && raw.date === today && Number.isFinite(raw.count) ? raw.count : 0
  } catch { return 0 }
}
function writeSmashed(today, count) {
  try { window.sessionStorage.setItem(SMASHED_KEY, JSON.stringify({ date: today, count })) } catch { /* private mode: the count just will not persist */ }
}

// Where Orbit's head sits in each mood's artwork, measured from the
// public/orbit cut-outs in the rendered 0-100 box (objectFit: contain).
// The close-up moods share one big head; celebrating-face and celebrating
// are smaller/full-body, so one fixed spot cannot fit every mood. cx/y/w/
// tilt seat a hat; fx/fy/fs seat the spring flower; lx/rx/ey/gw/gh seat
// the sunglasses over the glowing eyes.
const HEAD = {
  closeup: { cx: 42, y: 17, w: 66, tilt: -7, fx: 62, fy: 13, fs: 0.62, lx: 43, rx: 70, ey: 50, gw: 27, gh: 18 },
  thinking: { cx: 45, y: 16, w: 66, tilt: -7, fx: 65, fy: 12, fs: 0.62, lx: 52, rx: 82, ey: 50, gw: 26, gh: 18 },
  'celebrating-face': { cx: 44, y: 19, w: 54, tilt: -6, fx: 58, fy: 17, fs: 0.5, lx: 37, rx: 58, ey: 41, gw: 21, gh: 14 },
  celebrating: { cx: 52, y: 18, w: 46, tilt: -6, fx: 66, fy: 17, fs: 0.42, lx: 47, rx: 64, ey: 33, gw: 17, gh: 12 },
  placeholder: { cx: 50, y: 31, w: 60, tilt: -6, fx: 66, fy: 28, fs: 0.55, lx: 40, rx: 60, ey: 51, gw: 20, gh: 14 },
}
export function accessoryPlacement(mood, placeholder = false) {
  if (placeholder) return HEAD.placeholder
  return HEAD[mood] || HEAD.closeup
}

// Seasonal dressing Orbit wears, drawn as one SVG inside Orbit's own
// transformed layers (passed through Orbit's accessory prop) so the hat
// rides his entrance, idle, glances, hops and tap reactions instead of
// floating pasted-on above them. Placement glides between moods with the
// same timing as Orbit's mood melt. Shading and a soft contact shadow
// where each piece meets the head keep it seated on the 3D artwork; the
// winter scarf was dropped because the close-up art shows almost no neck
// for it to wrap. Calm mode only stops the glide -- the dressing itself
// stays, sitting still.
export function OrbitAccessory({ season, mood, placeholder, animate }) {
  const uid = useId().replace(/:/g, '')
  const head = accessoryPlacement(mood, placeholder)
  const glide = animate ? 'transform .32s cubic-bezier(.22,1,.36,1)' : undefined
  const seat = (x, y, rotate, scale) => ({
    transform: `translate(${x}px, ${y}px) rotate(${rotate}deg) scale(${scale})`,
    transformOrigin: '0 0', transition: glide,
  })
  const defs = (
    <defs>
      <linearGradient id={`${uid}-crown`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#F04452" /><stop offset=".45" stopColor="#D92332" /><stop offset="1" stopColor="#A31621" />
      </linearGradient>
      <linearGradient id={`${uid}-brim`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#E4DEF4" />
      </linearGradient>
      <radialGradient id={`${uid}-pom`} cx=".35" cy=".3" r=".9">
        <stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#DCD4EE" />
      </radialGradient>
      <radialGradient id={`${uid}-shadow`} cx=".5" cy=".5" r=".5">
        <stop offset="0" stopColor="#1E1036" stopOpacity=".38" /><stop offset="1" stopColor="#1E1036" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${uid}-pumpkin`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FB923C" /><stop offset=".6" stopColor="#EA580C" /><stop offset="1" stopColor="#C2410C" />
      </linearGradient>
      <radialGradient id={`${uid}-petal`} cx=".5" cy=".2" r=".9">
        <stop offset="0" stopColor="#F9A8D4" /><stop offset="1" stopColor="#DB2777" />
      </radialGradient>
      <radialGradient id={`${uid}-fcentre`} cx=".4" cy=".35" r=".9">
        <stop offset="0" stopColor="#FDE68A" /><stop offset="1" stopColor="#F59E0B" />
      </radialGradient>
      <linearGradient id={`${uid}-lens`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#4C2A85" /><stop offset=".5" stopColor="#241040" /><stop offset="1" stopColor="#12082B" />
      </linearGradient>
    </defs>
  )

  let piece = null
  if (season === 'winter') {
    piece = (
      <g style={seat(head.cx, head.y, head.tilt, head.w / 100)}>
        <ellipse cx="0" cy="9" rx="47" ry="7.5" fill={`url(#${uid}-shadow)`} />
        <path d="M-47,-2 C-46,-18 -36,-33 -18,-39 C-2,-41 16,-39 27,-32 C38,-26 44,-16 43,-7 C42,-3 38,-1 33,-1 L28,-2 C16,-8 -32,-8 -47,-2 Z" fill={`url(#${uid}-crown)`} />
        <path d="M27,-32 C36,-26 42,-17 43,-7 C42,-3 38,-1 33,-1 L28,-2 C30,-12 29,-23 27,-32 Z" fill="#8F1220" opacity=".45" />
        <path d="M-8,-39 C6,-36 18,-31 25,-23" fill="none" stroke="#7F1D1D" strokeWidth="2" opacity=".35" strokeLinecap="round" />
        <ellipse cx="-22" cy="-24" rx="15" ry="7.5" fill="#FFFFFF" opacity=".16" transform="rotate(-22 -22 -24)" />
        <path d="M-52,-8 Q0,2 52,-8 L52,2 Q0,12 -52,2 Z" fill={`url(#${uid}-brim)`} />
        {Array.from({ length: 14 }, (_, i) => -45 + i * 7).map(x => (
          <circle key={x} cx={x} cy="5" r="6.4" fill={`url(#${uid}-brim)`} />
        ))}
        <path d="M-52,3 Q0,13 52,3 L52,6 Q0,16 -52,6 Z" fill="#1E1036" opacity=".10" />
        <ellipse cx="45" cy="10" rx="8" ry="2.6" fill="#1E1036" opacity=".16" />
        <circle cx="45" cy="0" r="8.6" fill={`url(#${uid}-pom)`} />
        <circle cx="38.5" cy="-4" r="5.2" fill={`url(#${uid}-pom)`} />
        <circle cx="50.5" cy="-5" r="5.2" fill={`url(#${uid}-pom)`} />
        <circle cx="42" cy="5" r="5.2" fill={`url(#${uid}-pom)`} />
        <circle cx="49" cy="4" r="4.6" fill={`url(#${uid}-pom)`} />
      </g>
    )
  } else if (season === 'autumn') {
    const body = 'M-49,6 C-51,-18 -29,-38 0,-38 C29,-38 51,-18 49,6 Q42,11 33,8 Q24,12 16,9 Q8,12 0,10 Q-8,12 -16,9 Q-24,12 -33,8 Q-42,11 -49,6 Z'
    piece = (
      <g style={seat(head.cx, head.y + 3, head.tilt, head.w / 100)}>
        <ellipse cx="0" cy="10" rx="45" ry="7" fill={`url(#${uid}-shadow)`} />
        <clipPath id={`${uid}-pumpclip`}><path d={body} /></clipPath>
        <path d={body} fill={`url(#${uid}-pumpkin)`} />
        <g clipPath={`url(#${uid}-pumpclip)`}>
          {[-25, -8, 8, 25].map(x => (
            <path key={`r${x}`} d={`M${x},-35 Q${x * 1.2},-14 ${x},5`} fill="none" stroke="#FDBA74" strokeWidth="3.4" opacity=".5" strokeLinecap="round" />
          ))}
          {[-33, -17, 0, 17, 33].map(x => (
            <path key={`g${x}`} d={`M${x},-36 Q${x * 1.22},-14 ${x},6`} fill="none" stroke="#9A3412" strokeWidth="3" opacity=".45" strokeLinecap="round" />
          ))}
        </g>
        <ellipse cx="-17" cy="-24" rx="14" ry="6.5" fill="#FFFFFF" opacity=".2" transform="rotate(-18 -17 -24)" />
        <path d="M-49,6 Q-42,11 -33,8 Q-24,12 -16,9 Q-8,12 0,10 Q8,12 16,9 Q24,12 33,8 Q42,11 49,6 L49,9 Q42,14 33,11 Q24,15 16,12 Q8,15 0,13 Q-8,15 -16,12 Q-24,15 -33,11 Q-42,14 -49,9 Z" fill="#7C2D12" opacity=".3" />
        <path d="M-4,-37 C-3,-45 2,-50 8,-50 C4,-47 3,-42 4,-37 Z" fill="#65A30D" />
        <path d="M8,-49 C15,-53 23,-50 24,-43 C18,-42 11,-44 8,-49 Z" fill="#84CC16" />
        <path d="M8,-49 C15,-53 23,-50 24,-43" fill="none" stroke="#3F6212" strokeWidth="1.4" opacity=".6" />
      </g>
    )
  } else if (season === 'spring') {
    piece = (
      <g style={seat(head.fx, head.fy, 12, head.fs)}>
        <ellipse cx="1" cy="13" rx="13" ry="3.4" fill="#1E1036" opacity=".18" />
        <path d="M-2,8 C-10,14 -16,13 -19,8 C-14,4 -7,4 -2,8 Z" fill="#16A34A" />
        <path d="M3,9 C9,15 15,15 18,11 C13,6 7,6 3,9 Z" fill="#22C55E" />
        {[0, 60, 120, 180, 240, 300].map(a => (
          <ellipse key={`b${a}`} cx="0" cy="-9" rx="5.4" ry="9" fill="#BE185D" opacity=".5" transform={`rotate(${a + 30})`} />
        ))}
        {[0, 60, 120, 180, 240, 300].map(a => (
          <ellipse key={`p${a}`} cx="0" cy="-9" rx="5.4" ry="9" fill={`url(#${uid}-petal)`} transform={`rotate(${a})`} />
        ))}
        <circle r="5.2" fill={`url(#${uid}-fcentre)`} />
        <circle cx="-1.5" cy="-1.5" r="1.6" fill="#FFF7D6" opacity=".8" />
      </g>
    )
  } else {
    const { lx, rx, ey, gw: w, gh: h } = head
    const mid = (lx + rx) / 2
    const half = (rx - lx) / 2
    const lens = (cx, cy) => (
      <>
        <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={h * 0.42} fill={`url(#${uid}-lens)`} stroke="#8035D5" strokeWidth="2.6" />
        <path d={`M${cx - w * 0.28},${cy + h * 0.28} L${cx - w * 0.02},${cy - h * 0.3}`} stroke="#BAE6FD" strokeWidth="2.6" strokeLinecap="round" opacity=".55" />
        <path d={`M${cx + w * 0.08},${cy + h * 0.3} L${cx + w * 0.26},${cy - h * 0.28}`} stroke="#BAE6FD" strokeWidth="1.8" strokeLinecap="round" opacity=".35" />
      </>
    )
    piece = (
      <g style={seat(mid, ey, 0, 1)}>
        <ellipse cx="0" cy={h * 0.62} rx={half + w * 0.4} ry="3" fill="#1E1036" opacity=".22" />
        <path d={`M${-half - w / 2},-2 L${-half - w / 2 - 13},3`} stroke="#5B21A6" strokeWidth="3.4" strokeLinecap="round" />
        <path d={`M${half + w / 2},-3 L${half + w / 2 + 5},0`} stroke="#5B21A6" strokeWidth="3.4" strokeLinecap="round" />
        {lens(-half, 0)}
        {lens(half, -2)}
        <path d={`M${-half + w / 2},-3 Q0,-8 ${half - w / 2},-5`} fill="none" stroke="#5B21A6" strokeWidth="3.4" strokeLinecap="round" />
      </g>
    )
  }

  return (
    <svg aria-hidden="true" data-testid="orbit-accessory" data-season={season} viewBox="0 0 100 100"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible' }}>
      {defs}
      {piece}
    </svg>
  )
}

// Falling / floating seasonal dressing inside the card. Pure decoration:
// aria-hidden, no pointer events, and hidden entirely in calm mode.
function Decorations({ season, theme }) {
  const pieces = useMemo(() => Array.from({ length: 16 }, (_, i) => ({
    left: `${seeded(i, 1) * 96}%`,
    size: 5 + seeded(i, 2) * 7,
    duration: 7 + seeded(i, 3) * 7,
    delay: -seeded(i, 4) * 12,
    sway: `${(seeded(i, 5) - 0.5) * 44}px`,
    spin: `${120 + seeded(i, 6) * 220}deg`,
  })), [])
  const lights = useMemo(() => Array.from({ length: 14 }, (_, i) => ({
    left: `${3 + i * 7.1}%`,
    colour: theme.confetti[i % theme.confetti.length],
    delay: `${seeded(i, 7) * 1.6}s`,
  })), [theme])
  const shape = season === 'spring'
    ? { borderRadius: '70% 0 70% 0', background: '#F9A8D4' }
    : season === 'autumn'
      ? { borderRadius: '0 70% 0 70%', background: '#F59E0B' }
      : { borderRadius: '50%', background: '#FFFFFF', boxShadow: '0 0 6px rgba(255,255,255,.9)' }
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      {season === 'winter' && lights.map((l, i) => (
        <span key={i} className="ls-play-twinkle" style={{
          position: 'absolute', top: 7, left: l.left, width: 7, height: 7, borderRadius: '50%',
          background: l.colour, boxShadow: `0 0 8px ${l.colour}`, animationDelay: l.delay,
        }} />
      ))}
      {season === 'summer' ? (
        <>
          <svg className="ls-play-spin-slow" viewBox="0 0 100 100" style={{ position: 'absolute', top: -26, right: -26, width: 110, height: 110, opacity: 0.5 }}>
            {Array.from({ length: 8 }, (_, i) => (
              <path key={i} d="M50 50 L44 6 L56 6Z" fill="#F59E0B" transform={`rotate(${i * 45} 50 50)`} />
            ))}
            <circle cx="50" cy="50" r="17" fill="#FBBF24" />
          </svg>
          {pieces.slice(0, 5).map((p, i) => (
            <span key={i} className="ls-play-float" style={{
              position: 'absolute', top: `${18 + seeded(i, 8) * 55}%`, left: p.left, width: 16 + p.size, height: 16 + p.size,
              borderRadius: '50%', opacity: 0.5, animationDelay: `${i * 0.7}s`,
              background: `conic-gradient(${theme.confetti[0]} 0 25%, #fff 25% 50%, ${theme.confetti[1]} 50% 75%, #fff 75% 100%)`,
            }} />
          ))}
        </>
      ) : pieces.map((p, i) => (
        <span key={i} className="ls-play-fall" style={{
          position: 'absolute', top: -14, left: p.left, width: p.size, height: p.size, opacity: 0.85,
          animationDuration: `${p.duration}s`, animationDelay: `${p.delay}s`,
          '--sway': p.sway, '--spin': p.spin, ...shape,
        }} />
      ))}
    </div>
  )
}

const TABS = [
  { id: 'joke', label: 'Joke Machine', Icon: Laugh },
  { id: 'wyr', label: 'Would You Rather', Icon: Scale },
  { id: 'challenge', label: '60-Second Challenge', Icon: Timer },
  { id: 'compliment', label: 'Compliment Cannon', Icon: Heart },
]

export default function OrbitPlayCorner({ today, sessionsToday = 0, birthdaysThisWeek = 0 }) {
  const terms = useTerms()
  const orgCtx = useOrg()
  const isMobile = useIsMobile()
  const reduced = usePrefersReducedMotion()
  const [calm, setCalm] = useState(false)
  const calmMode = calm || reduced

  const season = seasonForDate(today)
  const theme = SEASON_THEME[season]
  const daysToXmas = daysToChristmas(today)
  const verdict = vibeFor({ season, sessionsToday, birthdays: birthdaysThisWeek, daysToXmas })
  const seasonChipText = seasonalChip({ season, today, daysToXmas })
  const showOrbit = orbitShown(orgCtx?.org)

  const [tab, setTab] = useState('joke')
  const [mood, setMood] = useState('happy')
  const moodTimer = useRef(0)
  const [lineIdx, setLineIdx] = useState(0)
  const [bubbleEvent, setBubbleEvent] = useState('')

  const [jokeIdx, setJokeIdx] = useState(0)
  const [revealed, setRevealed] = useState(false)

  const [wyrIdx, setWyrIdx] = useState(0)
  const [voted, setVoted] = useState(null)
  const [score, setScore] = useState({ agree: 0, total: 0 })

  const [chIdx, setChIdx] = useState(0)
  const [phase, setPhase] = useState('ready')
  const [remaining, setRemaining] = useState(60)
  const [smashed, setSmashed] = useState(() => readSmashed(today))
  const endAtRef = useRef(0)
  const phaseRef = useRef(phase)
  phaseRef.current = phase

  const [compIdx, setCompIdx] = useState(null)
  const [copied, setCopied] = useState(false)

  const canvasRef = useRef(null)
  const rafRef = useRef(0)

  const setMoodFor = useCallback((next, ms = 2600) => {
    setMood(next)
    window.clearTimeout(moodTimer.current)
    moodTimer.current = window.setTimeout(() => setMood(phaseRef.current === 'running' ? 'thinking' : 'happy'), ms)
  }, [])
  useEffect(() => () => window.clearTimeout(moodTimer.current), [])

  const sayEvent = useCallback((line) => {
    setBubbleEvent(line)
    window.setTimeout(() => setBubbleEvent(''), 3200)
  }, [])

  // Orbit's idle chatter rotates; event lines interrupt it briefly.
  useEffect(() => {
    const id = window.setInterval(() => setLineIdx(i => (i + 1) % ORBIT_LINES[season].length), 9000)
    return () => window.clearInterval(id)
  }, [season])
  const bubble = bubbleEvent || ORBIT_LINES[season][lineIdx % ORBIT_LINES[season].length]

  // Hand-rolled confetti: one canvas over the card, seasonal colours,
  // gravity and a fade. Skipped entirely in calm mode.
  const burst = useCallback(() => {
    if (calmMode) return
    const canvas = canvasRef.current
    const parent = canvas?.parentElement
    if (!canvas || !parent) return
    const w = parent.clientWidth
    const h = parent.clientHeight
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let pieces = Array.from({ length: 90 }, (_, i) => ({
      x: w / 2 + (Math.random() - 0.5) * w * 0.55,
      y: h * 0.3,
      vx: (Math.random() - 0.5) * 7,
      vy: -(3.5 + Math.random() * 6),
      size: 5 + Math.random() * 6,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      colour: theme.confetti[i % theme.confetti.length],
    }))
    window.cancelAnimationFrame(rafRef.current)
    const tick = () => {
      ctx.clearRect(0, 0, w, h)
      pieces = pieces.filter(p => p.y < h + 16)
      for (const p of pieces) {
        p.vy += 0.16; p.x += p.vx; p.y += p.vy; p.rot += p.vr
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.colour
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66)
        ctx.restore()
      }
      if (pieces.length) rafRef.current = window.requestAnimationFrame(tick)
      else ctx.clearRect(0, 0, w, h)
    }
    rafRef.current = window.requestAnimationFrame(tick)
  }, [calmMode, theme])
  useEffect(() => () => window.cancelAnimationFrame(rafRef.current), [])

  // Challenge countdown: an end timestamp rather than counting ticks, so a
  // backgrounded tab cannot stretch the minute.
  useEffect(() => {
    if (phase !== 'running') return undefined
    const id = window.setInterval(() => {
      const left = Math.max(0, (endAtRef.current - Date.now()) / 1000)
      setRemaining(left)
      if (left <= 0) {
        setPhase('done')
        setMoodFor('celebrating', 3400)
        sayEvent('Time! Did you smash it?')
        burst()
      }
    }, 100)
    return () => window.clearInterval(id)
  }, [phase, burst, setMoodFor, sayEvent])

  const startChallenge = () => {
    endAtRef.current = Date.now() + remaining * 1000
    setPhase('running')
    setMood('thinking')
  }
  const pauseChallenge = () => { setPhase('paused'); setMood('happy') }
  const resetChallenge = () => { setPhase('ready'); setRemaining(60); setMood('happy') }
  const nextChallenge = () => {
    setChIdx(i => nextIndex(CHALLENGES[season].length, i))
    resetChallenge()
  }
  const smashIt = () => {
    const next = smashed + 1
    setSmashed(next)
    writeSmashed(today, next)
    setMoodFor('celebrating', 3000)
    sayEvent('Smashed it!')
    burst()
    setPhase('ready')
    setRemaining(60)
  }

  const joke = JOKES[season][jokeIdx % JOKES[season].length]
  const revealPunchline = () => {
    setRevealed(true)
    setMoodFor('excited')
    sayEvent('Ba-dum tss!')
    if (joke.groan >= 4) burst()
  }
  const anotherJoke = () => {
    setJokeIdx(i => nextIndex(JOKES[season].length, i))
    setRevealed(false)
    setMoodFor('wink', 1600)
  }

  const wyr = WOULD_YOU_RATHER[season][wyrIdx % WOULD_YOU_RATHER[season].length]
  const split = splitFor(wyr)
  const vote = (side) => {
    if (voted) return
    setVoted(side)
    const winner = split.a >= split.b ? 'a' : 'b'
    setScore(s => ({ agree: s.agree + (side === winner ? 1 : 0), total: s.total + 1 }))
    setMoodFor(side === winner ? 'excited' : 'surprised')
    sayEvent('The club has spoken!')
  }
  const nextWyr = () => {
    setWyrIdx(i => nextIndex(WOULD_YOU_RATHER[season].length, i))
    setVoted(null)
  }

  const fireCompliment = () => {
    setCompIdx(i => nextIndex(COMPLIMENTS[season].length, i ?? -1))
    setCopied(false)
    setMoodFor('love', 3000)
    sayEvent('Cannon fired. Direct hit.')
    burst()
  }
  const copyCompliment = async () => {
    const text = COMPLIMENTS[season][compIdx]
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 2000) }
    catch { window.prompt('Copy this compliment:', text) }
  }

  const challenge = CHALLENGES[season][chIdx % CHALLENGES[season].length]
  const ringR = 34
  const ringC = 2 * Math.PI * ringR
  const seconds = Math.ceil(remaining)

  const panelMotion = calmMode
    ? { initial: false, animate: { opacity: 1, y: 0 }, exit: { opacity: 1, y: 0 }, transition: { duration: 0 } }
    : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.22, ease: 'easeOut' } }

  return (
    <section aria-label="Orbit’s Play Corner" style={{
      position: 'relative', border: '1px solid var(--border)', borderRadius: 20, overflow: 'hidden',
      backgroundColor: 'var(--surface)', backgroundImage: theme.tint, minWidth: 0,
      boxShadow: '0 1px 0 rgba(255,255,255,0.7) inset, 0 4px 16px -12px rgba(15,23,42,0.18)',
    }}>
      <style>{keyframes}</style>
      {!calmMode && <Decorations season={season} theme={theme} />}
      <canvas ref={canvasRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 3 }} />

      <div style={{ position: 'relative', zIndex: 2, padding: isMobile ? '18px 16px 16px' : '20px 22px 18px', minWidth: 0 }}>
        <div style={{ ...row, justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: 'var(--text)', letterSpacing: '-.01em' }}>
            Orbit’s Play Corner
          </h3>
          <button type="button" aria-pressed={calm} onClick={() => setCalm(c => !c)} style={{ ...btn, minHeight: 44, fontSize: 12.5 }}>
            {calm ? 'Calm mode on' : 'Calm mode'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', marginTop: 12, minWidth: 0 }}>
          {showOrbit && (
            <div style={{ position: 'relative', width: isMobile ? 76 : 96, height: isMobile ? 76 : 96, flexShrink: 0 }}>
              <Orbit mood={mood} size={isMobile ? 76 : 96}
                accessory={(m, placeholder) => (
                  <OrbitAccessory season={season} mood={m} placeholder={placeholder} animate={!calmMode} />
                )} />
            </div>
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{
              position: 'relative', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14,
              padding: '10px 12px', fontSize: 13.5, lineHeight: 1.5, color: 'var(--text)', fontWeight: 650,
            }}>
              {bubble}
            </div>
            <div style={{ ...row, flexWrap: 'wrap', marginTop: 10 }}>
              <span style={chip}>{sessionsToday} {sessionsToday === 1 ? terms.session : terms.sessions} today</span>
              {birthdaysThisWeek > 0 && <span style={chip}>{birthdaysThisWeek} {birthdaysThisWeek === 1 ? 'birthday' : 'birthdays'} this week</span>}
              <span style={{ ...chip, background: theme.accentSoft, borderColor: 'transparent', color: theme.accent }}>{seasonChipText}</span>
            </div>
            <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text2)', fontWeight: 700 }}>
              Today’s vibe: <span style={{ color: 'var(--text)' }}>{verdict}</span>
            </p>
          </div>
        </div>

        <div role="tablist" aria-label="Play Corner games" style={{ display: 'flex', gap: 8, marginTop: 16, overflowX: 'auto', paddingBottom: 4, minWidth: 0, scrollbarWidth: 'none' }}>
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              style={{
                ...btn, flex: '0 0 auto', whiteSpace: 'nowrap',
                ...(tab === id ? { background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', borderColor: 'transparent' } : null),
              }}>
              <Icon size={16} aria-hidden="true" />{label}
            </button>
          ))}
        </div>

        <AnimatePresence mode="wait">
          {tab === 'joke' && (
            <motion.div key="joke" role="tabpanel" {...panelMotion} style={{ marginTop: 14, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: isMobile ? 17 : 19, fontWeight: 850, color: 'var(--text)', lineHeight: 1.35 }}>{joke.setup}</p>
              <div aria-live="polite">
                {revealed
                  ? <p className={calmMode ? undefined : 'ls-play-pop'} style={{ margin: '10px 0 0', fontSize: isMobile ? 17 : 19, fontWeight: 900, color: theme.accent, lineHeight: 1.35 }}>{joke.punchline}</p>
                  : <p style={{ ...small, margin: '10px 0 0' }}>Read it out loud, then tap for the punchline.</p>}
              </div>
              <div style={{ marginTop: 14 }}>
                <div style={{ ...row, justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: '.05em', textTransform: 'uppercase', color: 'var(--text3)' }}>Groan-o-meter</span>
                  <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text2)' }}>{revealed ? GROAN_LABELS[joke.groan] : 'Untested'}</span>
                </div>
                <div aria-hidden="true" style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                  {GROAN_COLOURS.map((colour, i) => (
                    <motion.span key={colour}
                      initial={false}
                      animate={{ opacity: revealed && i < joke.groan ? 1 : 0.18, scaleY: revealed && i < joke.groan ? 1 : 0.55 }}
                      transition={calmMode ? { duration: 0 } : { delay: i * 0.09, duration: 0.25 }}
                      style={{ flex: 1, height: 10, borderRadius: 99, background: colour, transformOrigin: 'bottom' }} />
                  ))}
                </div>
              </div>
              <div style={{ ...row, flexWrap: 'wrap', marginTop: 14 }}>
                {!revealed
                  ? <button type="button" onClick={revealPunchline} style={{ ...btnPrimary, flex: isMobile ? 1 : undefined }}>Tap for the punchline</button>
                  : <button type="button" onClick={anotherJoke} style={{ ...btnPrimary, flex: isMobile ? 1 : undefined }}><Shuffle size={16} aria-hidden="true" />Another one</button>}
              </div>
            </motion.div>
          )}

          {tab === 'wyr' && (
            <motion.div key="wyr" role="tabpanel" {...panelMotion} style={{ marginTop: 14, minWidth: 0 }}>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 10 }}>
                {['a', 'b'].map(side => {
                  const pct = side === 'a' ? split.a : split.b
                  const winner = voted && pct >= (side === 'a' ? split.b : split.a)
                  return (
                    <button key={side} type="button" aria-pressed={voted === side} onClick={() => vote(side)}
                      style={{
                        ...btn, minHeight: 58, padding: '10px 14px', fontSize: 15, fontWeight: 850, textAlign: 'center',
                        flexDirection: 'column', gap: 6,
                        ...(voted === side ? { borderColor: theme.accent, background: theme.accentSoft } : null),
                      }}>
                      <span>{wyr[side]}{winner ? ' 👑' : ''}</span>
                      {voted && (
                        <span aria-hidden="true" style={{ display: 'block', width: '100%', height: 8, borderRadius: 99, background: 'var(--surface2)', overflow: 'hidden' }}>
                          <motion.span initial={{ width: 0 }} animate={{ width: `${pct}%` }}
                            transition={calmMode ? { duration: 0 } : { duration: 0.6, ease: 'easeOut' }}
                            style={{ display: 'block', height: '100%', borderRadius: 99, background: side === 'a' ? theme.accent : theme.gold }} />
                        </span>
                      )}
                      {voted && <span style={{ fontSize: 13, fontWeight: 900, color: 'var(--text2)' }}>{pct}%</span>}
                    </button>
                  )
                })}
              </div>
              <div aria-live="polite">
                {voted
                  ? <p style={{ margin: '12px 0 0', fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>
                      The club has spoken: “{split.a >= split.b ? wyr.a : wyr.b}” wins {Math.max(split.a, split.b)}% to {Math.min(split.a, split.b)}%.
                    </p>
                  : <p style={{ ...small, margin: '12px 0 0' }}>Pick one — Orbit has already polled the club (in his imagination).</p>}
              </div>
              <div style={{ ...row, flexWrap: 'wrap', marginTop: 12 }}>
                <button type="button" onClick={nextWyr} style={{ ...btnPrimary, flex: isMobile ? 1 : undefined }}><Shuffle size={16} aria-hidden="true" />Next one</button>
                {score.total > 0 && <span style={chip}>You agree with the club {score.agree} of {score.total}</span>}
              </div>
            </motion.div>
          )}

          {tab === 'challenge' && (
            <motion.div key="challenge" role="tabpanel" {...panelMotion} style={{ marginTop: 14, minWidth: 0 }}>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 }}>
                <div style={{ position: 'relative', width: 92, height: 92, flexShrink: 0 }}>
                  <svg viewBox="0 0 84 84" width="92" height="92" aria-hidden="true">
                    <circle cx="42" cy="42" r={ringR} fill="none" stroke="var(--border)" strokeWidth="8" />
                    <circle cx="42" cy="42" r={ringR} fill="none"
                      stroke={phase === 'done' ? '#16A34A' : theme.accent} strokeWidth="8" strokeLinecap="round"
                      strokeDasharray={ringC} strokeDashoffset={ringC * (1 - remaining / 60)}
                      transform="rotate(-90 42 42)" style={{ transition: calmMode ? 'none' : 'stroke-dashoffset .12s linear' }} />
                  </svg>
                  <span aria-hidden="true" style={{
                    position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
                    fontSize: 24, fontWeight: 900, color: 'var(--text)',
                  }}>{seconds}</span>
                </div>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <p style={{ margin: 0, fontSize: 17, fontWeight: 900, color: 'var(--text)' }}>{challenge.title}</p>
                  <p style={{ ...small, margin: '4px 0 0' }}>{challenge.how}</p>
                  <p style={{ margin: '8px 0 0', fontSize: 12.5, fontWeight: 800, color: 'var(--text2)' }}>
                    Challenges smashed today: {smashed}
                  </p>
                </div>
              </div>
              <span style={srOnly} role="status">{phase === 'done' ? 'Time is up.' : phase === 'running' ? 'Challenge running.' : ''}</span>
              <div style={{ ...row, flexWrap: 'wrap', marginTop: 14 }}>
                {phase === 'running'
                  ? <button type="button" onClick={pauseChallenge} style={{ ...btnPrimary, flex: isMobile ? 1 : undefined }}><Pause size={16} aria-hidden="true" />Pause</button>
                  : <button type="button" onClick={startChallenge} style={{ ...btnPrimary, flex: isMobile ? 1 : undefined }}>
                      <Play size={16} aria-hidden="true" />{phase === 'paused' ? 'Keep going' : phase === 'done' ? 'Go again' : 'Start the minute'}
                    </button>}
                <button type="button" onClick={resetChallenge} style={btn}><RotateCcw size={16} aria-hidden="true" />Reset</button>
                <button type="button" onClick={nextChallenge} style={btn}><Shuffle size={16} aria-hidden="true" />Different challenge</button>
                <button type="button" onClick={smashIt} style={{ ...btn, borderColor: '#16A34A', color: '#15803D', background: 'rgba(22,163,74,.08)' }}>
                  <Check size={16} aria-hidden="true" />We did it!
                </button>
              </div>
            </motion.div>
          )}

          {tab === 'compliment' && (
            <motion.div key="compliment" role="tabpanel" {...panelMotion} style={{ marginTop: 14, minWidth: 0 }}>
              <div aria-live="polite">
                {compIdx == null
                  ? <p style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--text)', lineHeight: 1.4 }}>
                      The cannon is loaded with compliments for the team. Fire at will.
                    </p>
                  : <p className={calmMode ? undefined : 'ls-play-pop'} style={{ margin: 0, fontSize: isMobile ? 17 : 19, fontWeight: 900, color: theme.accent, lineHeight: 1.4 }}>
                      {COMPLIMENTS[season][compIdx]}
                    </p>}
              </div>
              <div style={{ ...row, flexWrap: 'wrap', marginTop: 14 }}>
                <button type="button" onClick={fireCompliment} style={{ ...btnPrimary, flex: isMobile ? 1 : undefined, minHeight: 48 }}>
                  <Heart size={16} aria-hidden="true" />{compIdx == null ? 'Fire the cannon' : 'Fire another'}
                </button>
                {compIdx != null && (
                  <button type="button" onClick={copyCompliment} style={btn}>
                    {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                    {copied ? 'Copied' : 'Copy for the team chat'}
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  )
}

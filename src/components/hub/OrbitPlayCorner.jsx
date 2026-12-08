import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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

// Seasonal dressing drawn over the Orbit art. Kept to simple shapes that
// still read at 72px: a hat, a flower, sunglasses, a pumpkin.
function OrbitAccessory({ season }) {
  const common = { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }
  if (season === 'winter') return (
    <svg aria-hidden="true" viewBox="0 0 100 100" style={common}>
      <path d="M30 24 L52 4 Q58 0 62 6 L70 20 Q74 26 66 26 L36 26 Q28 26 30 24Z" fill="#DC2626" />
      <circle cx="63" cy="7" r="5.5" fill="#fff" />
      <rect x="27" y="23" width="46" height="8" rx="4" fill="#fff" />
      <rect x="30" y="84" width="40" height="8" rx="4" fill="#16A34A" />
      <rect x="60" y="88" width="9" height="12" rx="3" fill="#15803D" />
    </svg>
  )
  if (season === 'spring') return (
    <svg aria-hidden="true" viewBox="0 0 100 100" style={common}>
      <g transform="translate(70 16)">
        {[0, 72, 144, 216, 288].map(a => <ellipse key={a} cx="0" cy="-6" rx="4" ry="6.5" fill="#EC4899" transform={`rotate(${a})`} />)}
        <circle r="3.6" fill="#F59E0B" />
      </g>
    </svg>
  )
  if (season === 'summer') return (
    <svg aria-hidden="true" viewBox="0 0 100 100" style={common}>
      <rect x="24" y="34" width="22" height="14" rx="6" fill="#1E1036" />
      <rect x="54" y="34" width="22" height="14" rx="6" fill="#1E1036" />
      <path d="M46 39 Q50 36 54 39" stroke="#1E1036" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      <path d="M28 38 l6 6 M58 38 l6 6" stroke="#7DD3FC" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" style={common}>
      <path d="M28 26 Q30 10 50 10 Q70 10 72 26 Q60 31 50 31 Q40 31 28 26Z" fill="#EA580C" />
      <path d="M38 13 Q40 21 38 29 M50 11 Q51 20 50 30 M62 13 Q60 21 62 29" stroke="#C2410C" strokeWidth="2" fill="none" />
      <path d="M50 10 Q52 4 57 3" stroke="#16A34A" strokeWidth="3.4" fill="none" strokeLinecap="round" />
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
              <Orbit mood={mood} size={isMobile ? 76 : 96} />
              <OrbitAccessory season={season} />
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

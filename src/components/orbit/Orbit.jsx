import React, { useState } from 'react'
import { ORBIT_ART } from './orbitArt'
import { useOrg } from '../../context/OrgContext'

// Orbit, LaunchSession's companion. One component so every appearance is the
// same size rules, the same motion and the same art, wherever he turns up.
//
// Where Orbit belongs: moments LaunchSession owns -- welcome, getting started,
// the weather, celebrations, help, empty states. Never on safeguarding,
// concerns, medical alerts, the accident book or one child's record: those
// screens must feel calm and serious, and a grinning robot beside a
// disclosure is the wrong tone.
//
// The artwork lives in public/orbit/ and is listed in orbitArt.js. A mood with
// no file yet draws a simple SVG placeholder, so new moods can be used first
// and drawn later. If an image fails to load, the placeholder shows instead.
//
// An organisation can turn Orbit off (Settings > Display, organisations.show_orbit).
// Then he renders nothing at all, so every place that uses him must read fine
// without him: he is decoration, never the only carrier of a message.

export const ORBIT_MOODS = [
  'happy', 'excited', 'wink', 'thinking', 'love',
  'focused', 'surprised', 'celebrating', 'helpful', 'sleepy',
  'weather', 'working', 'learning', 'onboarding', 'celebrating-face', 'hero',
]

// Brand colours from the Orbit sheet. Fixed rather than org colours: Orbit is
// LaunchSession's, so he looks the same in every organisation, light or dark.
const C = { shell: '#F7F4FD', rim: '#E3DAF5', ink: '#29134E', visor: '#1E1036', purple: '#8035D5', deep: '#5B21A6', glow: '#C7A2FF', pink: '#FF398D', gold: '#FFB52D' }

// Every appearance is alive: an entrance pop, then a gentle idle motion
// tuned to the mood, so Orbit never freezes mid-screen after arriving.
// Motion is transform-only, starts once the entrance has settled, and the
// bob prop still adds its two stronger floats on top for hero moments.
const keyframes = `
@keyframes lsOrbitIn{0%{opacity:0;transform:translateY(8px) scale(.9)}60%{opacity:1;transform:translateY(-2px) scale(1.04)}100%{opacity:1;transform:none}}
@keyframes lsOrbitBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes lsOrbitFloat{0%,100%{transform:translateY(0) rotate(-1.4deg)}50%{transform:translateY(-4px) rotate(1.4deg)}}
@keyframes lsOrbitBounce{0%,100%{transform:translateY(0) scale(1,1)}30%{transform:translateY(-7px) scale(.98,1.03)}55%{transform:translateY(0) scale(1.04,.94)}75%{transform:translateY(-3px) scale(1,1.01)}}
@keyframes lsOrbitSway{0%,100%{transform:rotate(-3deg) translateY(0)}50%{transform:rotate(3deg) translateY(-2px)}}
@keyframes lsOrbitDrift{0%,100%{transform:translateY(0) rotate(-1.6deg) scale(1)}50%{transform:translateY(-2.5px) rotate(1.6deg) scale(1.015)}}
@keyframes lsOrbitPulse{0%,100%{transform:scale(1)}18%{transform:scale(1.07)}32%{transform:scale(1)}46%{transform:scale(1.04)}60%{transform:scale(1)}}
@keyframes lsOrbitSteady{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}
@keyframes lsOrbitBlink{0%,91%,100%{transform:scaleY(1)}94%{transform:scaleY(.12)}97%{transform:scaleY(1)}}
@keyframes lsOrbitQ{0%,100%{transform:translateY(0) rotate(-6deg)}50%{transform:translateY(-2px) rotate(8deg)}}
@keyframes lsOrbitZz{0%,100%{transform:translateY(0);opacity:.55}50%{transform:translateY(-4px);opacity:1}}
@keyframes lsOrbitConfetti{0%,100%{transform:scale(.8) rotate(-10deg)}50%{transform:scale(1.15) rotate(14deg)}}
@keyframes lsOrbitStar{0%,100%{transform:rotate(-16deg)}50%{transform:rotate(16deg)}}
@keyframes lsOrbitDrop{0%{transform:translateY(0);opacity:1}80%{transform:translateY(7px);opacity:0}100%{transform:translateY(0);opacity:0}}
@keyframes lsOrbitHeart{0%,100%{transform:scale(1)}20%{transform:scale(1.18)}40%{transform:scale(1)}55%{transform:scale(1.1)}70%{transform:scale(1)}}
.ls-orbit{animation:lsOrbitIn .5s cubic-bezier(.22,1,.36,1) both}
.ls-orbit-idle{transform-origin:50% 88%}
.ls-orbit-float{animation:lsOrbitFloat 3.4s ease-in-out infinite .55s}
.ls-orbit-bounce{animation:lsOrbitBounce 1.7s ease-in-out infinite .55s}
.ls-orbit-sway{animation:lsOrbitSway 4.4s ease-in-out infinite .55s}
.ls-orbit-drift{animation:lsOrbitDrift 6s ease-in-out infinite .55s}
.ls-orbit-pulse{animation:lsOrbitPulse 2.6s ease-in-out infinite .55s}
.ls-orbit-steady{animation:lsOrbitSteady 3s ease-in-out infinite .55s}
.ls-orbit-bob{animation:lsOrbitBob 2.6s ease-in-out 2 .5s}
.ls-orbit-eye{transform-box:fill-box;transform-origin:center;animation:lsOrbitBlink 5.2s ease-in-out infinite}
.ls-orbit-q{transform-box:fill-box;transform-origin:center;animation:lsOrbitQ 2.8s ease-in-out infinite}
.ls-orbit-zz{transform-box:fill-box;transform-origin:center;animation:lsOrbitZz 3.6s ease-in-out infinite}
.ls-orbit-confetti{transform-box:fill-box;transform-origin:center;animation:lsOrbitConfetti 2.2s ease-in-out infinite}
.ls-orbit-star{transform-box:fill-box;transform-origin:center;animation:lsOrbitStar 3s ease-in-out infinite}
.ls-orbit-drop{transform-box:fill-box;transform-origin:center;animation:lsOrbitDrop 1.9s ease-in infinite}
.ls-orbit-heart{transform-box:fill-box;transform-origin:center;animation:lsOrbitHeart 2.6s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.ls-orbit,.ls-orbit-bob,.ls-orbit-idle,.ls-orbit-eye,.ls-orbit-q,.ls-orbit-zz,.ls-orbit-confetti,.ls-orbit-star,.ls-orbit-drop,.ls-orbit-heart{animation:none!important}}
`

// Which idle motion each mood gets. Calm moods barely move; the cheerful
// ones bounce. An unknown mood floats, matching the happy placeholder.
const IDLE = {
  happy: 'ls-orbit-float', helpful: 'ls-orbit-float', learning: 'ls-orbit-float',
  onboarding: 'ls-orbit-float', hero: 'ls-orbit-float', wink: 'ls-orbit-float',
  excited: 'ls-orbit-bounce', celebrating: 'ls-orbit-bounce', 'celebrating-face': 'ls-orbit-bounce',
  thinking: 'ls-orbit-sway', surprised: 'ls-orbit-sway', weather: 'ls-orbit-sway',
  sleepy: 'ls-orbit-drift',
  love: 'ls-orbit-pulse',
  focused: 'ls-orbit-steady', working: 'ls-orbit-steady',
}

const eye = (d, key) => (
  <g key={key} className="ls-orbit-eye">
    <path d={d} fill="none" stroke={C.glow} strokeOpacity=".35" strokeWidth="7" strokeLinecap="round" />
    <path d={d} fill="none" stroke={C.glow} strokeWidth="3.6" strokeLinecap="round" />
  </g>
)
const smile = [eye('M41 64 Q47 55 53 64', 'l'), eye('M67 64 Q73 55 79 64', 'r')]
const heart = (x, key) => <path key={key} d={`M${x} 66 l-6 -6 a3.6 3.6 0 0 1 6 -4 a3.6 3.6 0 0 1 6 4 z`} fill={C.pink} />

function Face({ mood }) {
  switch (mood) {
    case 'excited': return <>{smile}<path d="M53 70 Q60 79 67 70 Z" fill={C.pink} /></>
    case 'wink': return <>{eye('M41 64 Q47 55 53 64', 'l')}{eye('M67 61 Q73 65 79 61', 'r')}</>
    case 'thinking': return <>{eye('M45 60 h4', 'l')}{eye('M71 60 h4', 'r')}{eye('M54 72 h10', 'm')}</>
    case 'love': return <>{heart(47, 'l')}{heart(73, 'r')}</>
    case 'focused': return <>{eye('M41 60 L53 63', 'l')}{eye('M67 63 L79 60', 'r')}</>
    case 'surprised': return <>
      <circle cx="47" cy="61" r="5" fill="none" stroke={C.glow} strokeWidth="3.4" />
      <circle cx="73" cy="61" r="5" fill="none" stroke={C.glow} strokeWidth="3.4" />
      <circle cx="60" cy="73" r="2.6" fill={C.glow} />
    </>
    case 'sleepy': return <>{eye('M41 60 Q47 66 53 60', 'l')}{eye('M67 60 Q73 66 79 60', 'r')}</>
    case 'learning': return <>{smile}
      <circle cx="47" cy="61" r="10" fill="none" stroke={C.purple} strokeWidth="3" />
      <circle cx="73" cy="61" r="10" fill="none" stroke={C.purple} strokeWidth="3" />
      <path d="M57 61 h6" stroke={C.purple} strokeWidth="3" />
    </>
    default: return smile
  }
}

// Props around the head: what Orbit is doing.
function Extra({ mood }) {
  switch (mood) {
    case 'thinking': return <text className="ls-orbit-q" x="104" y="22" fontSize="30" fontWeight="900" fill={C.gold} fontFamily="system-ui, sans-serif">?</text>
    case 'sleepy': return <text className="ls-orbit-zz" x="96" y="22" fontSize="17" fontWeight="900" fill={C.purple} fontFamily="system-ui, sans-serif">z<tspan fontSize="12" dy="-8">z</tspan></text>
    case 'helpful': return <path d="M21 74 Q24 92 46 92" fill="none" stroke={C.ink} strokeWidth="3" strokeLinecap="round" />
    case 'celebrating': return <>
      <rect className="ls-orbit-confetti" x="4" y="10" width="7" height="7" rx="1.5" fill={C.pink} />
      <rect className="ls-orbit-confetti" style={{ animationDelay: '.5s' }} x="104" y="6" width="7" height="7" rx="1.5" fill={C.gold} />
      <circle className="ls-orbit-confetti" style={{ animationDelay: '1s' }} cx="114" cy="30" r="3.5" fill={C.purple} />
      <circle className="ls-orbit-confetti" style={{ animationDelay: '1.5s' }} cx="0" cy="34" r="3" fill={C.gold} />
      <path className="ls-orbit-star" d="M96 0 l3 7 l7 1 l-5 5 l1 7 l-6 -3 l-6 3 l1 -7 l-5 -5 l7 -1 z" fill={C.gold} />
    </>
    case 'weather': return <>
      <path d="M22 18 Q60 -14 98 18 Z" fill={C.purple} />
      <path d="M22 18 Q32 11 41 18 Q51 11 60 18 Q69 11 79 18 Q88 11 98 18" fill={C.deep} />
      <path d="M60 2 V24" stroke={C.ink} strokeWidth="2.4" strokeLinecap="round" />
      <path className="ls-orbit-drop" d="M108 30 l-3 6 a3.4 3.4 0 1 0 6 0 z" fill="#38BDF8" />
    </>
    case 'working': return <>
      <rect x="88" y="74" width="26" height="32" rx="4" fill="#fff" stroke={C.purple} strokeWidth="3" />
      <rect x="95" y="70" width="12" height="7" rx="2" fill={C.purple} />
      <path d="M94 86 l3 3 l5 -6 M94 97 l3 3 l5 -6" fill="none" stroke="#16A34A" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </>
    case 'love': return <path className="ls-orbit-heart" d="M106 20 l-5 -5 a3 3 0 0 1 5 -3.4 a3 3 0 0 1 5 3.4 z" fill={C.pink} />
    default: return null
  }
}

function Placeholder({ mood }) {
  return (
    <svg viewBox="-8 -10 136 136" width="100%" height="100%" aria-hidden="true" focusable="false" style={{ display: 'block', overflow: 'visible' }}>
      <Extra mood={mood} />
      {/* headband and ear cups */}
      <path d="M20 58 Q20 16 60 16 Q100 16 100 58" fill="none" stroke={C.purple} strokeWidth="7" strokeLinecap="round" />
      <ellipse cx="60" cy="64" rx="41" ry="38" fill={C.shell} stroke={C.rim} strokeWidth="2" />
      <circle cx="19" cy="66" r="14" fill={C.purple} />
      <circle cx="19" cy="66" r="7" fill={C.deep} />
      <circle cx="101" cy="66" r="14" fill={C.purple} />
      <circle cx="101" cy="66" r="7" fill={C.deep} />
      {/* visor */}
      <rect x="31" y="42" width="58" height="42" rx="21" fill={C.visor} />
      <path d="M38 50 Q46 45 56 46" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth="3" strokeLinecap="round" />
      <Face mood={mood} />
      {mood === 'helpful' && <circle cx="47" cy="92" r="4" fill={C.ink} />}
    </svg>
  )
}

// Only an explicit false hides him, so an org row without the column (or no
// org at all, as on the sign-in screens) keeps the default.
export const orbitShown = (org) => org?.show_orbit !== false

/**
 * @param mood   one of ORBIT_MOODS
 * @param size   px, square
 * @param label  read out to screen readers; leave empty when Orbit is decoration
 * @param bob    two stronger floats after he appears, on top of the idle motion
 */
export default function Orbit({ mood = 'happy', size = 72, label = '', bob = false, style }) {
  const [failed, setFailed] = useState(false)
  const orgCtx = useOrg()
  if (!orbitShown(orgCtx?.org)) return null
  const art = failed ? null : ORBIT_ART[mood]
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true }
  return (
    <span {...a11y} className="ls-orbit" data-orbit={mood} style={{ display: 'inline-block', width: size, height: size, flexShrink: 0, ...style }}>
      <style>{keyframes}</style>
      {/* Nested so the transforms compose: entrance outside, the mood's
          idle motion in the middle, the optional bob nearest the art. */}
      <span className={`ls-orbit-idle ${IDLE[mood] || 'ls-orbit-float'}`} style={{ display: 'block', width: '100%', height: '100%' }}>
        <span className={bob ? 'ls-orbit-bob' : undefined} style={{ display: 'block', width: '100%', height: '100%' }}>
          {art
            ? <img src={art} alt="" width={size} height={size} decoding="async" onError={() => setFailed(true)} style={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain' }} />
            : <Placeholder mood={ORBIT_MOODS.includes(mood) ? mood : 'happy'} />}
        </span>
      </span>
    </span>
  )
}

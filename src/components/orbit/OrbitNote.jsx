import React from 'react'
import Orbit from './Orbit'

// Orbit with a short line in LaunchSession's voice: a helpful colleague,
// simple and positive, one clear next step at most. Used for reminders,
// celebrations and empty pages so they all look and read the same.
//
// Keep `title` short ("Your next session is ready for launch!") and `text`
// to one sentence. Never use it on safeguarding, incident, medical or HR
// records (see orbitPlacement.test.js).
// The note slides in beside Orbit, then its words settle a beat later, so
// the pair reads as Orbit arriving with something to say rather than a
// block of text appearing at once.
const noteKeyframes = `
@keyframes lsOrbitNoteIn{from{opacity:0;transform:translateX(-10px) scale(.97)}to{opacity:1;transform:none}}
@keyframes lsOrbitNoteTextIn{0%{opacity:0;transform:translateY(5px) rotate(-.8deg)}60%{opacity:1;transform:translateY(0) rotate(.4deg)}100%{opacity:1;transform:none}}
@keyframes lsOrbitNoteTada{0%{transform:none}35%{transform:translateY(-9%) scale(.97,1.04)}60%{transform:translateY(0) scale(1.04,.95)}100%{transform:none}}
.ls-orbit-note{animation:lsOrbitNoteIn .5s cubic-bezier(.34,1.35,.64,1) both}
.ls-orbit-note-text{transform-origin:0 50%;animation:lsOrbitNoteTextIn .55s cubic-bezier(.34,1.35,.64,1) .12s both}
.ls-orbit-note-tada{transform-origin:50% 88%;animation:lsOrbitNoteTada .65s cubic-bezier(.34,1.56,.64,1) .3s both}
@media (prefers-reduced-motion:reduce){.ls-orbit-note,.ls-orbit-note-text,.ls-orbit-note-tada{animation:none!important}}
`

export default function OrbitNote({ mood = 'happy', title, text, action, onAction, size = 56, center = false, compact = false, style }) {
  // On a wide row the button sits at the end, so the note stays one line tall.
  const sideAction = !center && !compact
  const button = action && onAction && (
    <button type="button" onClick={onAction} style={{
      marginTop: sideAction ? 0 : 10, flexShrink: 0, minHeight: 44, padding: '0 16px', borderRadius: 12, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
      fontSize: 13.5, fontWeight: 800, background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)',
    }}>{action}</button>
  )
  return (
    <div className="ls-orbit-note" style={{
      display: 'flex', alignItems: 'center', gap: compact ? 10 : 14, minWidth: 0,
      flexDirection: center ? 'column' : 'row', textAlign: center ? 'center' : 'left',
      ...style,
    }}>
      <style>{noteKeyframes}</style>
      {/* The ta-da hop lands as the words settle, like Orbit presenting them. */}
      <span className="ls-orbit-note-tada" style={{ display: 'inline-flex', flexShrink: 0 }}>
        <Orbit mood={mood} size={size} bob />
      </span>
      <div className="ls-orbit-note-text" style={{ flex: center ? undefined : 1, minWidth: 0 }}>
        {title && <div style={{ fontSize: compact ? 14 : 15.5, fontWeight: 850, color: 'var(--text)', lineHeight: 1.3 }}>{title}</div>}
        {text && <div style={{ fontSize: compact ? 12.5 : 13, color: 'var(--text3)', lineHeight: 1.5, marginTop: title ? 2 : 0 }}>{text}</div>}
        {!sideAction && button}
      </div>
      {sideAction && button}
    </div>
  )
}

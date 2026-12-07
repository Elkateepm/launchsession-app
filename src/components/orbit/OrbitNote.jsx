import React from 'react'
import Orbit from './Orbit'

// Orbit with a short line in LaunchSession's voice: a helpful colleague,
// simple and positive, one clear next step at most. Used for reminders,
// celebrations and empty pages so they all look and read the same.
//
// Keep `title` short ("Your next session is ready for launch!") and `text`
// to one sentence. Never use it on safeguarding, incident, medical or HR
// records (see orbitPlacement.test.js).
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
    <div style={{
      display: 'flex', alignItems: 'center', gap: compact ? 10 : 14, minWidth: 0,
      flexDirection: center ? 'column' : 'row', textAlign: center ? 'center' : 'left',
      ...style,
    }}>
      <Orbit mood={mood} size={size} bob />
      <div style={{ flex: center ? undefined : 1, minWidth: 0 }}>
        {title && <div style={{ fontSize: compact ? 14 : 15.5, fontWeight: 850, color: 'var(--text)', lineHeight: 1.3 }}>{title}</div>}
        {text && <div style={{ fontSize: compact ? 12.5 : 13, color: 'var(--text3)', lineHeight: 1.5, marginTop: title ? 2 : 0 }}>{text}</div>}
        {!sideAction && button}
      </div>
      {sideAction && button}
    </div>
  )
}

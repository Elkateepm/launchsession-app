import React from 'react'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'

// The labels on a post-session review (see reviewChips in reviewRules.js),
// spelled out in words so a session's state reads without knowing what a
// colour or an icon stands for.
const TONE = {
  ok: { background: 'var(--ok-bg)', color: 'var(--ok-text)' },
  warn: { background: 'var(--warn-bg)', color: 'var(--warn-text)' },
  muted: { background: 'var(--surface-hover)', color: 'var(--text2, var(--text3))' },
}

export default function ReviewChips({ chips, style }) {
  if (!chips.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, ...style }}>
      {chips.map(c => (
        <span key={c.key} style={{
          display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 800, padding: '4px 9px', borderRadius: 99, whiteSpace: 'nowrap',
          ...(c.tone === 'mood' ? { background: withAlpha(c.color, '1F'), color: 'var(--text)' } : TONE[c.tone] || TONE.muted),
        }}>
          {c.tone === 'mood'
            ? <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: c.color }} />
            : <span aria-hidden="true" style={{ display: 'inline-flex' }}><Icon name={c.icon} /></span>}
          {c.text}
        </span>
      ))}
    </div>
  )
}

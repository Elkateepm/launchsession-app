import React from 'react'
import { LEVELS, LEVEL_SHORT, LEVEL_LABEL } from '../../../lib/accessModel'

// None / View / Full as three buttons rather than a dropdown: the current
// level is readable at a glance down a long list, and one tap changes it.
const TONE = {
  none: { bg: 'var(--danger-bg)', fg: 'var(--danger-text)', border: 'var(--danger-border)' },
  view: { bg: 'var(--warn-bg)', fg: 'var(--warn-text)', border: 'var(--warn-border)' },
  edit: { bg: 'var(--org-solid)', fg: 'var(--org-on-solid)', border: 'var(--org-solid)' },
}

export default function LevelPicker({ value, onChange, disabled, label, stretch = false }) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: stretch ? 'flex' : 'inline-flex', border: '1px solid var(--border)', borderRadius: 11, padding: 3, background: 'var(--surface2)', gap: 3, flexShrink: 0 }}>
      {LEVELS.map(level => {
        const on = value === level
        const tone = TONE[level]
        return (
          <button key={level} type="button" role="radio" aria-checked={on} aria-label={`${label}: ${LEVEL_LABEL[level]}`}
            disabled={disabled} onClick={() => !on && onChange(level)}
            style={{
              flex: stretch ? 1 : undefined, minHeight: 44, minWidth: 58, padding: '0 10px', borderRadius: 8, fontSize: 12.5, fontWeight: 800, fontFamily: 'inherit',
              cursor: disabled ? 'not-allowed' : on ? 'default' : 'pointer',
              border: `1px solid ${on ? tone.border : 'transparent'}`,
              background: on ? tone.bg : 'transparent', color: on ? tone.fg : 'var(--text3)',
              opacity: disabled && !on ? 0.55 : 1,
            }}>
            {LEVEL_SHORT[level]}
          </button>
        )
      })}
    </div>
  )
}

import React, { useId } from 'react'
import Icon from '../../../lib/icons'

/** A labelled box. `error` is announced with the field it belongs to. */
export function Field({ id, label, note, error, hint, as: Tag = 'input', className = '', children, ...rest }) {
  const auto = useId(), fieldId = id || auto, help = error || hint
  return (
    <div>
      <label className="sf-label" htmlFor={fieldId}>{label}{note && <> <small>({note})</small></>}</label>
      <Tag id={fieldId} className={`sf-input ${className}`} aria-invalid={!!error || undefined} aria-describedby={help ? `${fieldId}-help` : undefined} {...rest}>{children}</Tag>
      {help && <p id={`${fieldId}-help`} className={error ? 'sf-error' : 'sf-hint'}>{help}</p>}
    </div>
  )
}

export function Chip({ on, onClick, children, className = '', ...rest }) {
  return <button type="button" className={`sf-chip ${className}`} aria-pressed={on} onClick={onClick} {...rest}>{children}</button>
}

export function Check({ checked, disabled, onChange, children }) {
  return <label className="sf-check" data-off={disabled || undefined}><input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} />{children}</label>
}

/** A part of the plan that stays shut, saying what is in it, until it is wanted. */
export function Fold({ id, icon, title, summary, badge, open, onToggle, children }) {
  return (
    <section id={`sf-${id}`} className="sf-card sf-fold">
      <h2><button type="button" className="sf-fold-head" aria-expanded={open} aria-controls={`sf-${id}-body`} onClick={onToggle}>
        <span className="sf-fold-icon"><Icon name={icon} /></span>
        <span className="sf-fold-text"><strong>{title}</strong><span>{summary}</span></span>
        {badge && <span className={`sf-badge ${badge.urgent ? 'sf-badge--urgent' : ''}`}>{badge.text}</span>}
        <span className="sf-chev" aria-hidden="true"><Icon name="▾" /></span>
      </button></h2>
      {open && <div id={`sf-${id}-body`} className="sf-fold-body sf-fields">{children}</div>}
    </section>
  )
}

export const toggled = (list, value) => (list.includes(value) ? list.filter(x => x !== value) : [...list, value])

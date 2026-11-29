import React from 'react'
import Icon from '../../lib/icons'

export default function ResourceEmptyState({ icon = '📦', title, description, actionLabel, onAction }) {
  return (
    <div style={{ textAlign: 'center', padding: '48px 24px', background: 'var(--surface2)', borderRadius: 16, border: '1px dashed var(--border)' }}>
      <div style={{ fontSize: 40, marginBottom: 14, color: 'var(--org-strong, var(--text3))' }}><Icon name={icon} size={40} /></div>
      <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', marginBottom: 6 }}>{title}</div>
      {description && <div style={{ fontSize: 13, color: 'var(--text3)', maxWidth: 380, margin: '0 auto 18px', lineHeight: 1.6 }}>{description}</div>}
      {actionLabel && (
        <button onClick={onAction} style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>
          {actionLabel}
        </button>
      )}
    </div>
  )
}

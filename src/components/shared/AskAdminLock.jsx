import React from 'react'
import Icon from '../../lib/icons'
import { ASK_ADMIN } from '../../lib/sensitiveFields'

// What someone sees in place of information an admin hasn't opened for them.
// Calm, not an error: nothing is broken, it is just not theirs to see yet.
export default function AskAdminLock({ title = 'Hidden', children, compact = false, style }) {
  if (compact) {
    return (
      <span role="note" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: 'var(--text3)', ...style }}>
        <Icon name="🔒" />{children || ASK_ADMIN}
      </span>
    )
  }
  return (
    <div role="note" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, background: 'var(--surface2, #F4F6FA)', border: '1px dashed var(--border)', color: 'var(--text2)', ...style }}>
      <span aria-hidden="true" style={{ fontSize: 16, lineHeight: '20px' }}><Icon name="🔒" /></span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text)' }}>{title}</div>
        <div style={{ fontSize: 12, lineHeight: 1.45, marginTop: 2 }}>{children || `${ASK_ADMIN}: they can open it for you in Settings → Team access.`}</div>
      </div>
    </div>
  )
}

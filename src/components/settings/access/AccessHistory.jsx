import React from 'react'
import { groupHistory, describeGroup } from '../../../lib/accessModel'

// History tab: every change to one person's access, newest first, from
// module_access_audit (written by the database trigger, so nothing is missed).

const when = iso => {
  const d = new Date(iso)
  if (isNaN(d)) return ''
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Europe/London' })
}

export default function AccessHistory({ history, names }) {
  if (!history.length) {
    return <div style={{ border: '1px dashed var(--border)', borderRadius: 14, padding: 24, textAlign: 'center', fontSize: 13, color: 'var(--text3)' }}>No changes to anyone's access yet.</div>
  }
  return (
    <ol aria-label="Access changes" style={{ listStyle: 'none', margin: 0, padding: 0, border: '1px solid var(--border)', borderRadius: 14, background: 'var(--surface)', overflow: 'hidden' }}>
      {groupHistory(history).map((group, i) => (
        <li key={group.key} style={{ display: 'flex', gap: 12, justifyContent: 'space-between', flexWrap: 'wrap', padding: '12px 14px', borderTop: i ? '1px solid var(--border-soft, var(--border))' : 'none' }}>
          <span style={{ fontSize: 13, color: 'var(--text)', minWidth: 0 }}>{describeGroup(group, names)}</span>
          <span style={{ fontSize: 12, color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{when(group.rows[0].created_at)}</span>
        </li>
      ))}
    </ol>
  )
}

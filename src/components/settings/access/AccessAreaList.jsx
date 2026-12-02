import React from 'react'
import Icon from '../../../lib/icons'
import LevelPicker from './LevelPicker'
import { ACCESS_GROUPS, MODULES_BY_KEY } from '../../../lib/accessModel'

// The areas of the organisation, grouped, each with its level, where that
// level comes from, and a way back to the inherited one. Shared by the person
// editor and the role editor so both read the same.
export default function AccessAreaList({ rowFor, onChange, onReset, disabled, isMobile, skip = [] }) {
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {ACCESS_GROUPS.map(group => {
        const keys = group.modules.filter(k => !skip.includes(k))
        if (!keys.length) return null
        return (
          <section key={group.key} aria-label={group.label}>
            <h4 style={{ margin: '0 0 8px', fontSize: 11, fontWeight: 900, letterSpacing: 1, textTransform: 'uppercase', color: group.sensitive ? 'var(--danger-text)' : 'var(--text-faint)' }}>
              {group.sensitive && <span aria-hidden="true">🔒 </span>}{group.label}
            </h4>
            {group.note && <div style={{ fontSize: 12, color: 'var(--text3)', lineHeight: 1.5, margin: '-2px 0 8px' }}>{group.note}</div>}
            <div style={{ border: `1px solid ${group.sensitive ? 'var(--danger-border)' : 'var(--border)'}`, borderRadius: 14, background: 'var(--surface)', overflow: 'hidden' }}>
              {keys.map((key, i) => {
                const m = MODULES_BY_KEY[key]
                const row = rowFor(key)
                return (
                  <div key={key} style={{
                    display: 'flex', alignItems: isMobile ? 'stretch' : 'center', flexDirection: isMobile ? 'column' : 'row', gap: isMobile ? 8 : 14,
                    padding: '12px 14px', borderTop: i ? '1px solid var(--border-soft, var(--border))' : 'none',
                  }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
                      <span aria-hidden="true" style={{ fontSize: 16, lineHeight: '20px' }}><Icon name={m.icon} /></span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{m.label}</div>
                        {m.hint && <div style={{ fontSize: 11.5, color: 'var(--text-faint)', lineHeight: 1.45 }}>{m.hint}</div>}
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: row.chipTone === 'own' ? 'var(--org-ink)' : row.chipTone === 'warn' ? 'var(--warn-text)' : 'var(--text3)' }}>{row.chip}</span>
                          {row.canReset && (
                            <button type="button" onClick={() => onReset(key)} disabled={disabled}
                              style={{ border: 'none', background: 'none', padding: '0 2px', minHeight: 44, display: 'inline-flex', alignItems: 'center', color: 'var(--org-ink)', fontSize: 11.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>
                              {row.resetLabel}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <LevelPicker value={row.level} onChange={level => onChange(key, level)} disabled={disabled || row.locked} label={m.label} stretch={isMobile} />
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

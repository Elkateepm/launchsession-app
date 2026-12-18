import React from 'react'
import { motion } from 'framer-motion'
import Icon from '../../lib/icons'

// The top of the Volunteers overview: the things that need someone, most
// urgent first, each with the one button that fixes it. The list comes from
// volunteerToDo (volunteerAttention.js), so the rules are tested apart from
// the screen.

const TONE = {
  urgent: { ink: 'var(--danger-text)', dot: '#DC2626', label: 'Now' },
  soon: { ink: 'var(--warn-text)', dot: '#D97706', label: 'Soon' },
  info: { ink: 'var(--text3)', dot: 'var(--org-solid)', label: 'When you can' },
}

export default function VolunteersNeedsYou({ items = [], onGo, mobile = false, limit = 6 }) {
  const [showAll, setShowAll] = React.useState(false)
  const shown = showAll ? items : items.slice(0, limit)
  const urgent = items.filter(i => i.tone === 'urgent').length

  return (
    <section aria-label="Needs you" style={{ background: 'var(--surface)', border: '1px solid var(--border-soft, var(--border))', borderRadius: 20, padding: mobile ? 14 : 18, marginBottom: 20, position: 'relative', overflow: 'hidden' }}>
      <div aria-hidden style={{ position: 'absolute', inset: '0 auto 0 0', width: 4, background: urgent ? '#DC2626' : 'var(--org-solid)' }} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: items.length ? 10 : 0 }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: 'var(--text)' }}>Needs you</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>
            {items.length === 0
              ? 'Nothing waiting. Every session with a target is covered.'
              : urgent
                ? `${urgent} to sort today, ${items.length - urgent} more after that`
                : `${items.length} thing${items.length === 1 ? '' : 's'} to look at`}
          </div>
        </div>
        {items.length > 0 && (
          <span style={{ flexShrink: 0, minWidth: 30, height: 30, padding: '0 9px', borderRadius: 99, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 900, background: urgent ? '#DC2626' : 'var(--org-solid)', color: urgent ? '#fff' : 'var(--org-on-solid)' }}>{items.length}</span>
        )}
      </div>

      {items.length === 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, padding: '12px 14px', borderRadius: 14, background: 'var(--org-a10, var(--surface2))' }}>
          <span style={{ fontSize: 20 }}><Icon name="✅" /></span>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>You're all caught up.</span>
        </div>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {shown.map((item, i) => {
            const tone = TONE[item.tone] || TONE.info
            return (
              <motion.li key={item.key} data-testid={`todo-${item.key}`} data-tone={item.tone}
                initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}
                style={{ display: 'flex', alignItems: mobile ? 'stretch' : 'center', flexDirection: mobile ? 'column' : 'row', gap: mobile ? 8 : 12, padding: '10px 12px', borderRadius: 14, background: 'var(--surface2)', border: '1px solid var(--border-soft, var(--border))' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 0 }}>
                  <span aria-hidden style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, background: 'var(--surface)' }}><Icon name={item.icon} /></span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{item.title}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, fontWeight: 800, color: tone.ink, textTransform: 'uppercase', letterSpacing: 0.4 }}>
                        <span aria-hidden style={{ width: 6, height: 6, borderRadius: 99, background: tone.dot }} />{tone.label}
                      </span>
                    </div>
                    {item.detail && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2, overflowWrap: 'anywhere' }}>{item.detail}</div>}
                  </div>
                </div>
                <button onClick={() => onGo?.(item.go, item)} style={{ flexShrink: 0, minHeight: 44, padding: '0 16px', borderRadius: 11, border: item.tone === 'urgent' ? 'none' : '1.5px solid var(--border)', background: item.tone === 'urgent' ? 'var(--org-solid)' : 'var(--surface)', color: item.tone === 'urgent' ? 'var(--org-on-solid)' : 'var(--text)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', width: mobile ? '100%' : undefined }}>
                  {item.action}
                </button>
              </motion.li>
            )
          })}
        </ul>
      )}

      {items.length > limit && (
        <button onClick={() => setShowAll(v => !v)} style={{ marginTop: 8, minHeight: 44, width: '100%', borderRadius: 11, border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
          {showAll ? 'Show fewer' : `Show ${items.length - limit} more`}
        </button>
      )}
    </section>
  )
}

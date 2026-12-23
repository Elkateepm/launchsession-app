import React, { useEffect, useState } from 'react'
import Icon from '../../lib/icons'
import Orbit from '../orbit/Orbit'

// "Needs attention" on Home: a compact triage list.
//
// One row per thing, most urgent first. The whole row is the action, so
// there is no wall of full-width buttons; putting something aside is a
// quiet clock icon with an undo, not a second button competing with the
// action. Counts are framed by what is due now (the caller supplies the
// wording) rather than a raw backlog total. Anything safety-critical is
// never snoozable -- the caller marks it snoozable:false and it stays.

export const URGENCY = {
  urgent: { label: 'Urgent', rank: 0, bg: 'var(--danger-bg, #FEE2E2)', fg: 'var(--danger-text, #B91C1C)', icon: { bg: '#FFE4E6', fg: '#BE123C' } },
  soon: { label: 'This week', rank: 1, bg: 'var(--warn-bg, #FEF3C7)', fg: 'var(--warn-text, #92400E)', icon: { bg: '#FEF3C7', fg: '#B45309' } },
  later: { label: 'When you can', rank: 2, bg: 'var(--info-bg, #E0F2FE)', fg: 'var(--info-text, #075985)', icon: { bg: '#E0F2FE', fg: '#0369A1' } },
}

/** Most urgent first; the order items were given breaks ties. */
export function sortAttention(items) {
  return items.map((item, i) => ({ item, i }))
    .sort((a, b) => (URGENCY[a.item.urgency]?.rank ?? 9) - (URGENCY[b.item.urgency]?.rank ?? 9) || a.i - b.i)
    .map(x => x.item)
}

/** The one line at the top: how much there is, and whether any of it is urgent. */
export function attentionSummary(items) {
  const urgent = items.filter(i => i.urgency === 'urgent').length
  const rest = items.length - urgent
  if (!items.length) return ''
  if (urgent && rest) return `${urgent} urgent ${urgent === 1 ? 'thing' : 'things'} first, then ${rest} more when you can.`
  if (urgent) return `${urgent} urgent ${urgent === 1 ? 'thing' : 'things'} to deal with.`
  return `Nothing urgent. ${rest} ${rest === 1 ? 'thing' : 'things'} when you have a moment.`
}

function readSnoozed(key) {
  try { return JSON.parse(localStorage.getItem(key)) || {} } catch (e) { return {} }
}

export default function AttentionList({ items, today, storageKey, isMobile }) {
  const [snoozed, setSnoozed] = useState(() => readSnoozed(storageKey))
  const [showHidden, setShowHidden] = useState(false)
  const [lastHidden, setLastHidden] = useState(null)
  const [expanded, setExpanded] = useState({})
  useEffect(() => { setSnoozed(readSnoozed(storageKey)) }, [storageKey])

  const isHidden = (item) => item.snoozable !== false && snoozed[item.key] && snoozed[item.key] >= today
  const sorted = sortAttention(items)
  const visible = sorted.filter(i => showHidden || !isHidden(i))
  const hiddenCount = sorted.filter(isHidden).length
  const summary = attentionSummary(sorted.filter(i => !isHidden(i)))

  const persist = (next) => {
    setSnoozed(next)
    try {
      if (Object.keys(next).length) localStorage.setItem(storageKey, JSON.stringify(next))
      else localStorage.removeItem(storageKey)
    } catch (e) { /* storage blocked: it stays visible */ }
  }
  const hide = (item) => {
    // Until the end of today: it comes back tomorrow whatever happens.
    persist({ ...snoozed, [item.key]: today })
    setLastHidden(item)
  }
  const undoHide = () => {
    if (!lastHidden) return
    const next = { ...snoozed }
    delete next[lastHidden.key]
    persist(next)
    setLastHidden(null)
  }
  const unhideAll = () => { persist({}); setShowHidden(false); setLastHidden(null) }

  return (
    <section aria-label="Needs attention" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, padding: isMobile ? 12 : 14, boxShadow: '0 1px 2px rgba(20,26,46,.04), 0 8px 24px -14px rgba(20,26,46,.2)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: visible.length ? 8 : 0 }}>
        <Orbit mood="helpful" size={30} />
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 850, color: 'var(--text)', fontFamily: 'var(--font-display, inherit)' }}>Needs attention</h2>
        <span style={{ fontSize: 12.5, color: 'var(--text2)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{summary || 'All clear.'}</span>
        {visible.length > 0 && <span aria-hidden="true" style={{ fontSize: 11.5, fontWeight: 850, padding: '2px 8px', borderRadius: 99, background: 'var(--org-a10, var(--info-bg, #E0F2FE))', color: 'var(--org-ink, var(--text))', flexShrink: 0 }}>{visible.length}</span>}
      </div>

      {visible.length === 0 && (
        <div className="ls-rise" style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, padding: '10px 12px', borderRadius: 14, background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', color: 'var(--ok-text)', fontSize: 13, fontWeight: 700 }}>
          <Orbit mood="happy" size={36} />
          {hiddenCount ? 'Nothing else needs you today.' : 'All clear — nothing needs you.'}
        </div>
      )}

      <div style={{ display: 'grid', gap: 6 }}>
        {visible.map((item, i) => {
          const u = URGENCY[item.urgency] || URGENCY.later
          const hidden = isHidden(item)
          const urgent = item.urgency === 'urgent'
          const open = !!expanded[item.key]
          return (
            <article key={item.key} className="ls-rise" aria-label={item.title}
              style={{ animationDelay: `${60 + i * 40}ms`, borderRadius: 14, border: `1px solid ${urgent ? 'var(--danger-border, #FECDD3)' : 'var(--border)'}`, borderLeft: urgent ? '4px solid #BE123C' : undefined, background: urgent ? 'var(--danger-bg, #FFF1F2)' : 'var(--surface)', opacity: hidden ? .6 : 1, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 8px 8px 10px' }}>
                <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', fontSize: 16, background: u.icon.bg, color: u.icon.fg, flexShrink: 0 }}><Icon name={item.icon} /></span>
                <button type="button" onClick={item.onAction} aria-label={`${item.action}: ${item.title}`}
                  style={{ flex: 1, minWidth: 0, minHeight: 44, padding: 0, border: 'none', background: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    <span style={{ fontSize: 14, fontWeight: 850, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.title}</span>
                    <span style={{ fontSize: 10.5, fontWeight: 800, padding: '1px 7px', borderRadius: 99, background: u.bg, color: u.fg, whiteSpace: 'nowrap', flexShrink: 0 }}>{u.label}</span>
                  </span>
                  <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', fontSize: 12.5, color: 'var(--text2)', marginTop: 2, lineHeight: 1.4 }}>{item.detail}</span>
                  {item.queue?.length > 0 && (
                    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 }}>
                      {item.queue.map((q, qi) => <span key={qi} style={{ fontSize: 10.5, fontWeight: 750, padding: '1px 7px', borderRadius: 99, background: 'var(--surface-hover, #F1F5F9)', color: 'var(--text2)' }}>{q}</span>)}
                    </span>
                  )}
                </button>
                <span aria-hidden="true" style={{ fontSize: 12.5, fontWeight: 850, whiteSpace: 'nowrap', flexShrink: 0, padding: '7px 10px', borderRadius: 99, background: urgent ? '#BE123C' : 'var(--org-solid, var(--org-primary))', color: urgent ? '#fff' : 'var(--org-on-solid, #fff)' }}>{item.action}</span>
                {item.snoozable !== false && !hidden && (
                  <button type="button" onClick={() => hide(item)} aria-label={`Hide "${item.title}" until tomorrow`} title="Later — hide until tomorrow"
                    style={{ width: 44, height: 44, margin: -6, border: 'none', background: 'none', color: 'var(--text3)', cursor: 'pointer', display: 'grid', placeItems: 'center', flexShrink: 0 }}><Icon name="clock" /></button>
                )}
              </div>
              {(item.secondary || item.breakdown?.length > 0) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '0 12px 4px 54px' }}>
                  {item.secondary && <button type="button" onClick={item.secondary.onClick}
                    style={{ minHeight: 36, padding: 0, border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>{item.secondary.label}</button>}
                  {item.breakdown?.length > 0 && <button type="button" aria-expanded={open} onClick={() => setExpanded(e => ({ ...e, [item.key]: !open }))}
                    style={{ minHeight: 36, padding: 0, border: 'none', background: 'none', color: 'var(--text2)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>{open ? 'Hide breakdown' : 'Breakdown'}</button>}
                </div>
              )}
              {open && item.breakdown?.length > 0 && (
                <ul style={{ margin: 0, padding: '2px 12px 10px 54px', listStyle: 'none', display: 'grid', gap: 3 }}>
                  {item.breakdown.map((line, li) => <li key={li} style={{ fontSize: 12.5, color: 'var(--text2)' }}>{line}</li>)}
                </ul>
              )}
            </article>
          )
        })}
      </div>

      {lastHidden && hiddenCount > 0 && !showHidden && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, padding: '6px 10px', borderRadius: 12, background: 'var(--surface-hover, #F1F5F9)', fontSize: 12.5, color: 'var(--text2)' }}>
          <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Hidden until tomorrow: {lastHidden.title}</span>
          <button type="button" onClick={undoHide} style={{ minHeight: 44, padding: '0 6px', border: 'none', background: 'none', color: 'var(--org-ink)', fontWeight: 850, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>Undo</button>
        </div>
      )}

      {hiddenCount > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6, fontSize: 12.5, color: 'var(--text3)' }}>
          <Icon name="clock" />
          <span>{hiddenCount} hidden until tomorrow.</span>
          <button type="button" onClick={() => showHidden ? unhideAll() : setShowHidden(true)} style={{ minHeight: 44, padding: '0 4px', border: 'none', background: 'none', color: 'var(--org-ink)', fontWeight: 800, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>{showHidden ? 'Bring them back' : 'Show them'}</button>
        </div>
      )}
    </section>
  )
}

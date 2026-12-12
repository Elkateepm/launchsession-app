import React, { useId, useLayoutEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import { getOfficeBranding } from './officeBranding'
import Icon from '../../lib/icons'

// ─── OFFICE ──────────────────────────────────────────────────
// One sidebar row holding the desk jobs: HR, payments, resource booking,
// templates and the parent portal. Grouped by when they are used rather than by
// what they are -- an administrator does these between sessions, and none of
// them is opened on a phone during delivery.
//
// A shell, deliberately. Every module behind it keeps the guards it already had
// -- module gating, role restriction, the locked and coming-soon panels -- by
// staying where it was in Dashboard and being handed in as children. Moving
// five guarded routes in here to save a prop would have been five chances to
// get a permission check subtly wrong.
//
// The scroller is here, on the container, because the last hub built this way
// left its children to scroll themselves and none of them did: the case list
// was clipped at the fold for months.

export default function Office({ org, tabs, subTab, onSelect, badges = {}, children }) {
  const isMobile = useIsMobile()
  const dark = useIsDarkTheme()
  const brand = getOfficeBranding(org, dark)
  const reduced = useReducedMotion()
  const id = useId()
  const activeTab = useRef(null)
  const content = useRef(null)
  const strip = useRef(null)
  const [overflow, setOverflow] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const items = [{ id: '__overview', label: 'Overview', icon: 'operations', tab: 'office' }, ...tabs]

  // Measure against the whole bar, including the space taken by the expander.
  // Watching the tabs also covers a badge appearing or a brand font loading.
  useLayoutEffect(() => {
    if (expanded) return
    const el = strip.current
    const measure = () => setOverflow(el.scrollWidth > el.parentElement.clientWidth + 1)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el.parentElement)
    Array.from(el.children).forEach(tab => observer.observe(tab))
    return () => observer.disconnect()
  }, [expanded, tabs])

  // The shared scroller must start the new module at its own top, including
  // when navigating from a shortcut well down the overview.
  useLayoutEffect(() => {
    content.current.scrollTop = 0
    setExpanded(false)
  }, [subTab])

  useLayoutEffect(() => {
    if (!expanded) activeTab.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [subTab, expanded, overflow])

  // Manual activation keeps arrowing past a tab from loading its whole module.
  function moveFocus(event, index) {
    if (event.key === 'Escape' && expanded) {
      setExpanded(false)
      activeTab.current?.focus()
      return
    }
    const last = items.length - 1
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key]
    if (next == null) return
    event.preventDefault()
    event.currentTarget.parentElement.children[next].focus()
  }

  return (
    <div style={{ ...brand.style, flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'radial-gradient(ellipse at 100% 0%, var(--office-glow), transparent 48%), var(--bg)' }}>
      <div style={{ display: 'flex', flexShrink: 0, minHeight: 0, maxHeight: expanded ? '45%' : undefined, background: 'var(--surface)', borderBottom: '1px solid var(--border)' }}>
        <motion.div ref={strip} layoutScroll role="tablist" id={`${id}-tabs`} aria-label="Office" className="ls-hide-scrollbar" style={{
          display: 'flex', flex: 1, minWidth: 0, gap: isMobile ? 0 : 4, padding: isMobile ? '0 6px' : '0 16px',
          flexWrap: expanded ? 'wrap' : 'nowrap', overflowX: expanded ? 'hidden' : 'auto',
          overflowY: expanded ? 'auto' : 'hidden', WebkitOverflowScrolling: 'touch',
        }}>
          {items.map((t, index) => {
            const active = subTab === t.tab
            return (
              <button
                key={t.id}
                ref={active ? activeTab : null}
                id={`${id}-${t.tab}`}
                type="button"
                role="tab"
                aria-controls={`${id}-panel`}
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onKeyDown={event => moveFocus(event, index)}
                onClick={() => { setExpanded(false); onSelect(t.tab) }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap', position: 'relative',
                  padding: '0 12px', minHeight: isMobile ? 48 : 52, outlineOffset: -3, flexShrink: 0,
                  fontSize: 13, fontWeight: active ? 750 : 600, fontFamily: 'inherit', border: 0,
                  background: active ? 'linear-gradient(transparent, var(--office-tint))' : 'transparent',
                  color: active ? 'var(--office-ink)' : 'var(--text3)',
                  transition: reduced ? 'none' : 'color .15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.color = 'var(--office-ink)' }}
                onMouseLeave={e => { e.currentTarget.style.color = active ? 'var(--office-ink)' : 'var(--text3)' }}
              >
                <Icon name={t.icon} size={16} aria-hidden="true" />
                {t.label}
                {t.badgeKey && badges[t.badgeKey] > 0 && (
                  <span style={{
                    minWidth: 18, height: 18, borderRadius: 99, padding: '0 5px',
                    background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 11, fontWeight: 800,
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  }}>{badges[t.badgeKey]}</span>
                )}
                {active && <motion.span aria-hidden="true" layoutId={reduced ? undefined : id}
                  transition={{ duration: .22, ease: [.2, .8, .2, 1] }}
                  style={{ position: 'absolute', inset: 'auto 4px 0', height: 3, borderRadius: '4px 4px 0 0', background: 'currentColor' }} />}
              </button>
            )
          })}
        </motion.div>
        {overflow && (
          <button type="button" aria-controls={`${id}-tabs`} aria-expanded={expanded}
            aria-label={expanded ? 'Collapse Office tabs' : 'Show all Office tabs'}
            onClick={() => setExpanded(open => !open)}
            style={{ width: 44, minHeight: 44, flexShrink: 0, alignSelf: 'stretch', border: 0, borderLeft: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--office-ink)', outlineOffset: -3 }}>
            <Icon name="chevron" size={18} style={{ transform: `rotate(${expanded ? -90 : 90}deg)`, transition: reduced ? 'none' : 'transform .2s' }} />
          </button>
        )}
      </div>

      <div ref={content} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${subTab}`}
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', display: 'flex', flexDirection: 'column' }}>
        {children}
      </div>
    </div>
  )
}

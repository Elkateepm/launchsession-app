// The phone's More sheet: the organisation's own space, not an index.
//
// Moe's direction: "Keep it org orientated and easy to use, use org
// colours too." So the sheet opens with the organisation -- its logo,
// its name, its colours carrying the header, the Needs-you strip, the
// icon tiles and the pins, over the navy base the bar already uses --
// and then answers three questions in order:
//
//   1. What needs me?      the Needs-you strip, from the same counts
//                          that badge the bottom bar
//   2. Where do I always go?  four editable pins, stored on the person
//   3. Where is everything?   search, then every area as a compact
//                          grouped row carrying live state where a real
//                          count exists, a plain-English hint where not
//
// Destinations and permission gates are not decided here: `sections`
// arrives from mobileNav.js, derived from the sidebar's own nav data and
// the same access filtering, so this sheet can never offer an area the
// viewer cannot open. Search and pins only ever see that filtered list.

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useDragControls, useReducedMotion } from 'framer-motion'
import Icon from '../../../lib/icons'
import { withAlpha } from '../../../lib/withAlpha'
import { itemLabel, badgeCount } from './mobileNav'
import {
  MAX_PINS, searchSections, resolvePins, togglePin, needsYou, sheetBrand, areaSubLine, allAreas,
} from './moreSheetModel'

// Per-row delay for the reveal. Small enough that the whole sheet has
// landed well inside 400ms even when every module is enabled -- a
// stagger you have to wait for is just latency wearing a costume.
const STAGGER = 0.022

const NAVY = '#0F2036'

function Badge({ count, tone = 'red' }) {
  if (!count) return null
  return (
    <span
      aria-label={`${count} waiting`}
      style={{
        background: tone === 'green' ? '#16A34A' : '#EF4444',
        color: '#fff', fontSize: 10.5, fontWeight: 900, borderRadius: 99,
        minWidth: 18, height: 18, display: 'inline-flex', alignItems: 'center',
        justifyContent: 'center', padding: '0 5px', flexShrink: 0,
      }}
    >
      {count > 9 ? '9+' : count}
    </span>
  )
}

export default function MoreSheet({
  org,
  terms = {},
  sections = [],
  badges = {},
  attention = 0,
  registerJobs = 0,
  liveCount = 0,
  stateLines = {},
  savedPins = null,
  onPinsChange,
  currentTab = null,
  roleLabel = null,
  onSelect,
  onClose,
}) {
  const brand = useMemo(() => sheetBrand(org), [org])
  const orgName = org?.name || 'Your organisation'
  const [query, setQuery] = useState('')
  const [editingPins, setEditingPins] = useState(false)
  const [pinNote, setPinNote] = useState('')
  const searchRef = useRef(null)
  const dragControls = useDragControls()
  const prefersReducedMotion = useReducedMotion()

  const pins = useMemo(() => resolvePins(savedPins, sections), [savedPins, sections])
  const areasById = useMemo(
    () => Object.fromEntries(allAreas(sections).map(i => [i.id, i])),
    [sections],
  )
  const pinnedAreas = pins.map(id => areasById[id]).filter(Boolean)
  const strip = useMemo(
    () => needsYou({ attention, registerJobs, badges, liveCount, sections, terms }),
    [attention, registerJobs, badges, liveCount, sections, terms],
  )
  const searching = query.trim().length > 0
  const { sections: shownSections, count: matchCount } = useMemo(
    () => searchSections(sections, query, terms),
    [sections, query, terms],
  )

  // Escape closes, same as the scrim and the close button. Focus starts
  // on the sheet itself, not the search box: opening the keyboard
  // unasked would cover the pins most people came for.
  const sheetRef = useRef(null)
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose && onClose() }
    window.addEventListener('keydown', onKey)
    if (sheetRef.current) sheetRef.current.focus({ preventScroll: true })
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (!pinNote) return undefined
    const t = setTimeout(() => setPinNote(''), 2600)
    return () => clearTimeout(t)
  }, [pinNote])

  const pick = item => { if (onSelect) onSelect(item) }

  const onTogglePin = item => {
    const result = togglePin(pins, item.id)
    if (result.full) {
      setPinNote(`${MAX_PINS} pins max — unpin one first`)
      return
    }
    if (result.changed && onPinsChange) onPinsChange(result.pins)
    setPinNote(result.pins.includes(item.id)
      ? `Pinned ${itemLabel(item, terms)}`
      : `Unpinned ${itemLabel(item, terms)}`)
  }

  let revealIndex = 0
  const reveal = () => (prefersReducedMotion
    ? { initial: false, animate: { opacity: 1, y: 0 } }
    : {
      initial: { opacity: 0, y: 10 },
      animate: { opacity: 1, y: 0 },
      transition: { delay: 0.02 + (revealIndex++) * STAGGER, duration: 0.26, ease: [0.22, 1, 0.36, 1] },
    })

  const rowButton = {
    display: 'flex', alignItems: 'center', gap: 12, width: '100%',
    minHeight: 56, padding: '9px 12px', background: 'transparent',
    border: 'none', textAlign: 'left', cursor: 'pointer',
    font: 'inherit', color: 'var(--text)', boxSizing: 'border-box',
  }

  const iconTile = (item, filled) => (
    <span
      aria-hidden="true"
      style={{
        width: 38, height: 38, borderRadius: 12, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: filled ? brand.base : withAlpha(brand.primary, '1F'),
        color: filled ? '#fff' : brand.ink,
      }}
    >
      <Icon name={item.icon} size={20} />
    </span>
  )

  const renderRow = (item, { last = false } = {}) => {
    const badge = badgeCount(item, badges)
    const isCurrent = currentTab && (item.tab === currentTab || (item.matchTabs || []).includes(currentTab))
    const isPinned = pins.includes(item.id)
    const sub = areaSubLine(item, { terms, stateLines })
    return (
      <motion.div key={item.id} {...reveal()}>
        <div style={{
          display: 'flex', alignItems: 'stretch',
          background: isCurrent ? withAlpha(brand.primary, '14') : 'transparent',
          borderBottom: last ? 'none' : '1px solid var(--border)',
        }}
        >
          <button
            type="button"
            onClick={() => (editingPins ? onTogglePin(item) : pick(item))}
            aria-label={editingPins
              ? `${isPinned ? 'Unpin' : 'Pin'} ${itemLabel(item, terms)}`
              : itemLabel(item, terms)}
            style={{ ...rowButton, flex: 1, minWidth: 0 }}
          >
            {iconTile(item, isCurrent)}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{
                display: 'flex', alignItems: 'center', gap: 8,
                fontSize: 15.5, fontWeight: 800, lineHeight: 1.25,
              }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {itemLabel(item, terms)}
                </span>
                {isCurrent && (
                  <span style={{
                    fontSize: 10, fontWeight: 900, letterSpacing: 0.4, textTransform: 'uppercase',
                    color: brand.ink, background: withAlpha(brand.primary, '24'),
                    borderRadius: 99, padding: '2px 7px', flexShrink: 0,
                  }}
                  >
                    You are here
                  </span>
                )}
              </span>
              {sub && (
                <span style={{
                  display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--text3)',
                  marginTop: 1, lineHeight: 1.35, overflow: 'hidden',
                  textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}
                >
                  {sub}
                </span>
              )}
            </span>
            <Badge count={badge} />
            {!editingPins && (
              <span aria-hidden="true" style={{ color: 'var(--text3)', display: 'flex', flexShrink: 0 }}>
                <Icon name="chevron" size={18} />
              </span>
            )}
          </button>
          {editingPins && (
            <button
              type="button"
              onClick={() => onTogglePin(item)}
              aria-label={`${isPinned ? 'Unpin' : 'Pin'} ${itemLabel(item, terms)}`}
              aria-pressed={isPinned}
              style={{
                width: 52, minHeight: 56, border: 'none', background: 'transparent',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: isPinned ? '#fff' : brand.ink, flexShrink: 0,
              }}
            >
              <span style={{
                width: 34, height: 34, borderRadius: '50%', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
                background: isPinned ? brand.base : withAlpha(brand.primary, '1F'),
              }}
              >
                <Icon name="pin" size={17} />
              </span>
            </button>
          )}
        </div>
      </motion.div>
    )
  }

  const stripRow = (row, tone) => (
    <button
      key={row.id}
      type="button"
      onClick={() => pick(row.target)}
      style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%',
        minHeight: 48, padding: '8px 4px', background: 'transparent', border: 'none',
        textAlign: 'left', cursor: 'pointer', font: 'inherit', color: '#fff',
        boxSizing: 'border-box',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 9, height: 9, borderRadius: '50%', flexShrink: 0,
          background: tone === 'green' ? '#22C55E' : '#EF4444',
          boxShadow: `0 0 0 4px ${tone === 'green' ? 'rgba(34,197,94,0.22)' : 'rgba(239,68,68,0.22)'}`,
        }}
      />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, lineHeight: 1.3 }}>{row.title}</span>
        <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.72)', lineHeight: 1.35 }}>
          {row.sub}
        </span>
      </span>
      <span aria-hidden="true" style={{ color: 'rgba(255,255,255,0.6)', display: 'flex', flexShrink: 0 }}>
        <Icon name="chevron" size={17} />
      </span>
    </button>
  )

  return (
    <motion.div
      key="more-overlay"
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)',
        zIndex: 10050, display: 'flex', alignItems: 'flex-end',
      }}
    >
      <motion.div
        ref={sheetRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`More at ${orgName}`}
        onClick={e => e.stopPropagation()}
        drag="y"
        dragListener={false}
        dragControls={dragControls}
        dragConstraints={{ top: 0, bottom: 400 }}
        dragElastic={{ top: 0.05, bottom: 0.6 }}
        onDragEnd={(e, info) => {
          if (info.offset.y > 90 || info.velocity.y > 500) onClose && onClose()
        }}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={prefersReducedMotion
          ? { duration: 0.15 }
          : { type: 'spring', damping: 32, stiffness: 320 }}
        style={{
          width: '100%', background: 'var(--surface)',
          borderRadius: '24px 24px 0 0', padding: '10px 0 0',
          boxShadow: '0 -20px 60px rgba(15,23,42,0.25)',
          maxHeight: '88dvh', display: 'flex', flexDirection: 'column',
          minHeight: 0, outline: 'none',
        }}
      >
        {/* The organisation's header. Drag starts here only: the sheet is
            taller than the screen and has to scroll, and a drag listener
            on the whole sheet would swallow every vertical swipe. */}
        <div
          onPointerDown={e => dragControls.start(e)}
          style={{ padding: '2px 16px 0', flexShrink: 0, touchAction: 'none', cursor: 'grab' }}
        >
          <div style={{ width: 42, height: 5, borderRadius: 99, background: 'var(--border)', margin: '0 auto 12px' }} />
          <div style={{
            background: brand.base, borderRadius: 18, padding: '14px 16px',
            display: 'flex', alignItems: 'center', gap: 12, color: '#fff',
          }}
          >
            <span style={{
              width: 48, height: 48, borderRadius: 14, background: '#fff', flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              overflow: 'hidden', padding: 5, boxSizing: 'border-box',
            }}
            >
              {org?.logo_url
                ? <img src={org.logo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                : (
                  <span aria-hidden="true" style={{ color: brand.ink, display: 'flex' }}>
                    <Icon name="add" size={22} />
                  </span>
                )}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{
                display: 'block', fontSize: 17, fontWeight: 900, lineHeight: 1.2,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}
              >
                {orgName}
              </span>
              <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'rgba(255,255,255,0.78)', marginTop: 2 }}>
                {roleLabel ? `More · ${roleLabel}` : 'More'}
              </span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close More"
              onPointerDown={e => e.stopPropagation()}
              style={{
                width: 44, height: 44, borderRadius: '50%', border: 'none', flexShrink: 0,
                background: 'rgba(255,255,255,0.16)', color: '#fff', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Icon name="close" size={19} />
            </button>
          </div>
        </div>

        <div style={{
          flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-y', overscrollBehavior: 'contain',
          padding: '14px 16px calc(96px + env(safe-area-inset-bottom, 0px))',
        }}
        >
          {/* Search: areas only, synonyms included. 16px type so iOS
              does not zoom the sheet when the box takes focus. */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 9,
            border: `1.5px solid ${searching ? brand.ink : 'var(--border)'}`,
            background: 'var(--surface2)', borderRadius: 14, padding: '0 6px 0 13px',
            minHeight: 50, boxSizing: 'border-box',
          }}
          >
            <span aria-hidden="true" style={{ color: brand.ink, display: 'flex', flexShrink: 0 }}>
              <Icon name="search" size={19} />
            </span>
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Find anything — try “gift aid”"
              aria-label="Find an area"
              autoComplete="off"
              style={{
                flex: 1, minWidth: 0, border: 'none', background: 'transparent',
                outline: 'none', fontSize: 16, fontWeight: 600, color: 'var(--text)',
                font: 'inherit', padding: '12px 0',
              }}
            />
            {searching && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => { setQuery(''); if (searchRef.current) searchRef.current.focus() }}
                style={{
                  width: 44, height: 44, border: 'none', background: 'transparent',
                  cursor: 'pointer', color: 'var(--text3)', display: 'flex',
                  alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}
              >
                <Icon name="close" size={18} />
              </button>
            )}
          </div>

          {searching ? (
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text3)', margin: '12px 2px 4px' }}>
              {matchCount === 1 ? '1 area matching' : `${matchCount} areas matching`}
            </div>
          ) : (
            <>
              {/* Needs you: navy base, org-colour edge, red jobs and the
                  green live summary. Collapses to a quiet line when
                  there is nothing -- an empty strip shouting is worse
                  than no strip. */}
              <motion.div {...reveal()} style={{ marginTop: 14 }}>
                <div style={{
                  background: NAVY, borderRadius: 18, padding: '13px 16px 9px',
                  borderLeft: `5px solid ${brand.primary}`, color: '#fff',
                }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <span style={{ fontSize: 15, fontWeight: 900, flex: 1 }}>Needs you</span>
                    <Badge count={strip.total} />
                  </div>
                  {strip.jobs.length === 0 && !strip.live ? (
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: 'rgba(255,255,255,0.78)', padding: '7px 0 9px', lineHeight: 1.45 }}>
                      All caught up. Nothing needs you right now.
                    </div>
                  ) : (
                    <div style={{ marginTop: 4 }}>
                      {strip.jobs.map(job => stripRow(job, 'red'))}
                      {strip.live && stripRow(strip.live, 'green')}
                    </div>
                  )}
                </div>
              </motion.div>

              {/* Pins: the person's own four, in the org's colours. */}
              <motion.div {...reveal()} style={{ marginTop: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 9 }}>
                  <span style={{
                    fontSize: 11, fontWeight: 800, letterSpacing: 0.7,
                    textTransform: 'uppercase', color: brand.ink, flex: 1,
                  }}
                  >
                    Pinned for you
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingPins(v => !v)}
                    aria-pressed={editingPins}
                    style={{
                      minHeight: 44, padding: '0 14px', borderRadius: 99,
                      border: `1.5px solid ${withAlpha(brand.primary, '55')}`,
                      background: editingPins ? brand.base : 'transparent',
                      color: editingPins ? '#fff' : brand.ink,
                      fontSize: 13, fontWeight: 800, cursor: 'pointer', font: 'inherit',
                    }}
                  >
                    {editingPins ? 'Done' : 'Edit pins'}
                  </button>
                </div>
                {editingPins && (
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text3)', marginBottom: 9, lineHeight: 1.45 }}>
                    Tap the pin on any area below. {MAX_PINS} pins max — they stay on your account.
                  </div>
                )}
                {pinNote && (
                  <div role="status" style={{ fontSize: 12.5, fontWeight: 700, color: brand.ink, marginBottom: 9 }}>
                    {pinNote}
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 9 }}>
                  {pinnedAreas.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => (editingPins ? onTogglePin(item) : pick(item))}
                      aria-label={editingPins
                        ? `Unpin ${itemLabel(item, terms)}`
                        : itemLabel(item, terms)}
                      style={{
                        minHeight: 82, borderRadius: 16, cursor: 'pointer', font: 'inherit',
                        border: `1.5px solid ${withAlpha(brand.primary, '40')}`,
                        background: withAlpha(brand.primary, '12'),
                        display: 'flex', flexDirection: 'column', alignItems: 'center',
                        justifyContent: 'center', gap: 7, padding: '10px 4px',
                        color: 'var(--text)', position: 'relative', boxSizing: 'border-box',
                      }}
                    >
                      {iconTile(item, true)}
                      <span style={{
                        fontSize: 11.5, fontWeight: 800, lineHeight: 1.2, textAlign: 'center',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        maxWidth: '100%',
                      }}
                      >
                        {itemLabel(item, terms)}
                      </span>
                      {badgeCount(item, badges) > 0 && (
                        <span style={{ position: 'absolute', top: 7, right: 7 }}>
                          <Badge count={badgeCount(item, badges)} />
                        </span>
                      )}
                    </button>
                  ))}
                  {Array.from({ length: Math.max(0, MAX_PINS - pinnedAreas.length) }).map((_, i) => (
                    <div
                      key={`empty-${i}`}
                      aria-hidden="true"
                      style={{
                        minHeight: 82, borderRadius: 16, boxSizing: 'border-box',
                        border: '1.5px dashed var(--border)',
                        display: 'flex', flexDirection: 'column', alignItems: 'center',
                        justifyContent: 'center', gap: 7, padding: '10px 4px',
                        color: 'var(--text3)',
                      }}
                    >
                      <Icon name="pin" size={19} />
                      <span style={{ fontSize: 11, fontWeight: 700, textAlign: 'center', lineHeight: 1.25 }}>
                        Empty pin slot
                      </span>
                    </div>
                  ))}
                </div>
              </motion.div>
            </>
          )}

          {/* Every area, grouped as the sidebar groups them. */}
          {shownSections.map(section => (
            <div key={section.id} style={{ marginTop: 20 }}>
              <motion.div
                {...reveal()}
                style={{
                  fontSize: 11, fontWeight: 800, letterSpacing: 0.7,
                  textTransform: 'uppercase', color: brand.ink, margin: '0 2px 8px',
                }}
              >
                {section.label}
              </motion.div>
              <div style={{
                border: '1px solid var(--border)', borderRadius: 18,
                overflow: 'hidden', background: 'var(--surface)',
              }}
              >
                {section.items.map((item, i) => renderRow(item, { last: i === section.items.length - 1 }))}
              </div>
            </div>
          ))}

          {searching && matchCount === 0 && (
            <div style={{ textAlign: 'center', padding: '28px 18px 10px' }}>
              <div style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--text)' }}>
                Nothing matches “{query.trim()}”
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text3)', marginTop: 5, lineHeight: 1.5 }}>
                Try “money”, “rota”, “qr” or “safety”.
              </div>
              <button
                type="button"
                onClick={() => { setQuery(''); if (searchRef.current) searchRef.current.focus() }}
                style={{
                  marginTop: 14, minHeight: 44, padding: '0 18px', borderRadius: 99,
                  border: 'none', background: brand.base, color: '#fff',
                  fontSize: 13.5, fontWeight: 800, cursor: 'pointer', font: 'inherit',
                }}
              >
                Show everything
              </button>
            </div>
          )}

          {!searching && (
            <div style={{
              fontSize: 12, fontWeight: 600, color: 'var(--text3)',
              textAlign: 'center', marginTop: 20, lineHeight: 1.5,
            }}
            >
              Every area at {orgName}, one thumb-scroll.
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  )
}

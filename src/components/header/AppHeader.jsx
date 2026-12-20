import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import Icon from '../../lib/icons'
import OverlayPortal from '../shared/OverlayPortal'
import { OrgLogo } from '../shared/OrgPageHero'
import { withAlpha } from '../../lib/withAlpha'
import { searchApp, suggestions, flatten, pushRecent, resolveRecent, highlight, clockParts, placeholderHints } from './headerSearch'

// The header on every page but a register: the organisation's own colours,
// moving gently; where you are; a clock in London time; and one search box
// that finds young people, sessions, pages and actions, leading with what
// the page is about. ⌘K (Ctrl+K) or "/" puts you in it from anywhere.
// Everything that moves stops for prefers-reduced-motion.

const CSS = `
@keyframes lsHdrDriftA{0%{transform:translate(0,0) scale(1)}50%{transform:translate(60px,14px) scale(1.12)}100%{transform:translate(-30px,-8px) scale(.95)}}
@keyframes lsHdrDriftB{0%{transform:translate(0,0) scale(1)}50%{transform:translate(-70px,10px) scale(1.08)}100%{transform:translate(40px,-6px) scale(1)}}
@keyframes lsHdrSheen{0%{background-position:0% 50%}100%{background-position:200% 50%}}
@keyframes lsHdrIn{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@keyframes lsHdrPop{0%{opacity:0;transform:scale(.85)}70%{opacity:1;transform:scale(1.04)}100%{transform:none}}
@keyframes lsHdrBlink{0%,49%{opacity:1}50%,100%{opacity:.25}}
@keyframes lsHdrFlip{from{opacity:0;transform:translateY(-55%)}to{opacity:1;transform:none}}
@keyframes lsHdrHint{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes lsHdrRow{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes lsHdrLive{0%,100%{box-shadow:0 0 0 0 rgba(220,38,38,.5)}70%{box-shadow:0 0 0 6px rgba(220,38,38,0)}}
.ls-hdr-a,.ls-hdr-b{position:absolute;border-radius:50%;filter:blur(36px);pointer-events:none}
.ls-hdr-a{animation:lsHdrDriftA 18s ease-in-out infinite alternate}
.ls-hdr-b{animation:lsHdrDriftB 22s ease-in-out infinite alternate}
.ls-hdr-sheen{background-size:200% 100%;animation:lsHdrSheen 9s linear infinite}
.ls-hdr-in{animation:lsHdrIn .5s cubic-bezier(.2,.8,.2,1) both}
.ls-hdr-pop{animation:lsHdrPop .6s cubic-bezier(.2,.8,.2,1) both}
.ls-hdr-colon{animation:lsHdrBlink 1s steps(1) infinite}
.ls-hdr-flip{display:inline-block;animation:lsHdrFlip .35s cubic-bezier(.2,.8,.2,1) both}
.ls-hdr-hint{animation:lsHdrHint .35s ease both}
.ls-hdr-row{animation:lsHdrRow .28s ease both}
.ls-hdr-live{animation:lsHdrLive 1.8s ease-out infinite}
.ls-hdr-opt[aria-selected="true"]{background:var(--org-a10)}
.ls-hdr-opt:hover{background:var(--org-a05)}
.ls-hdr-input::placeholder{color:transparent}
.ls-hdr-btn:focus-visible,.ls-hdr-opt:focus-visible{outline:3px solid var(--org-primary,#1B9AAA);outline-offset:2px}
@media (prefers-reduced-motion: reduce){.ls-hdr-a,.ls-hdr-b,.ls-hdr-sheen,.ls-hdr-in,.ls-hdr-pop,.ls-hdr-colon,.ls-hdr-flip,.ls-hdr-hint,.ls-hdr-row,.ls-hdr-live{animation:none!important}}
`

// ── Clock ────────────────────────────────────────────────────────────────────
function useMinuteClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let t
    const schedule = () => { t = setTimeout(() => { setNow(new Date()); schedule() }, 60000 - (Date.now() % 60000) + 50) }
    schedule()
    return () => clearTimeout(t)
  }, [])
  return now
}

export function HeaderClock({ compact = false }) {
  const c = clockParts(useMinuteClock())
  return (
    <div role="timer" aria-live="off" aria-label={`London time ${c.label}`} title="London time"
      style={{ display: 'flex', flexDirection: 'column', alignItems: compact ? 'center' : 'flex-end', lineHeight: 1, padding: compact ? 0 : '4px 2px', whiteSpace: 'nowrap' }}>
      <span aria-hidden="true" style={{ fontSize: compact ? 17 : 24, fontWeight: 900, letterSpacing: '-.5px', color: 'var(--text)', fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-display, inherit)' }}>
        <span key={`h${c.hh}`} className="ls-hdr-flip">{c.hh}</span>
        <span className="ls-hdr-colon" style={{ color: 'var(--org-ink)', margin: '0 1px' }}>:</span>
        <span key={`m${c.mm}`} className="ls-hdr-flip">{c.mm}</span>
      </span>
      {!compact && <span aria-hidden="true" style={{ fontSize: 11.5, fontWeight: 750, color: 'var(--org-ink)', marginTop: 4, letterSpacing: .2 }}>{c.day}</span>}
    </div>
  )
}

// ── Results ──────────────────────────────────────────────────────────────────
const TONE = { live: { color: '#fff', bg: '#DC2626' }, upcoming: { color: 'var(--org-ink)', bg: 'var(--org-a10)' }, completed: { color: 'var(--text3)', bg: 'var(--surface2)' }, cancelled: { color: 'var(--text3)', bg: 'var(--surface2)' } }
const KIND_ICON = { page: '→', action: '⚡' }

function Marked({ text, ranges }) {
  return highlight(text, ranges).map((p, i) => p.hit
    ? <mark key={i} style={{ background: 'var(--org-a20)', color: 'inherit', borderRadius: 3, padding: '0 1px' }}>{p.text}</mark>
    : <React.Fragment key={i}>{p.text}</React.Fragment>)
}

function ResultIcon({ item }) {
  const box = { width: 34, height: 34, borderRadius: 10, flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 15 }
  if (item.kind === 'child') return <span aria-hidden="true" style={{ ...box, fontSize: 12, fontWeight: 900, color: '#fff', background: 'linear-gradient(135deg, var(--org-solid, var(--org-primary)), var(--org-ink))' }}>{item.initials || '?'}</span>
  return <span aria-hidden="true" style={{ ...box, background: 'var(--org-a10)', color: 'var(--org-ink)' }}><Icon name={item.icon || KIND_ICON[item.kind] || '🔍'} /></span>
}

function Results({ groups, activeId, listId, onPick, onHover, still, empty }) {
  if (!groups.length) return <div role="status" style={{ padding: '22px 16px', textAlign: 'center', fontSize: 13.5, color: 'var(--text3)' }}>{empty}</div>
  let n = 0
  return (
    <div id={listId} role="listbox" aria-label="Search results">
      {groups.map(g => (
        <div key={g.key} role="group" aria-label={g.label}>
          <div aria-hidden="true" style={{ fontSize: 10.5, fontWeight: 850, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 1, padding: '12px 16px 4px' }}>{g.label}</div>
          {g.items.map(item => {
            const i = n++
            const tone = item.phase && TONE[item.phase]
            return (
              <div key={item.id} id={`${listId}-${item.id}`} role="option" aria-selected={item.id === activeId} aria-label={[item.title, item.sub, item.phaseLabel].filter(Boolean).join(', ')} className={`ls-hdr-opt${still ? '' : ' ls-hdr-row'}`}
                onMouseDown={e => e.preventDefault()} onClick={() => onPick(item)} onMouseMove={() => onHover(item.id)}
                style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '8px 14px', margin: '0 6px', borderRadius: 12, cursor: 'pointer', animationDelay: still ? undefined : `${Math.min(i, 10) * 25}ms` }}>
                <ResultIcon item={item} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 750, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><Marked text={item.title} ranges={item.ranges} /></span>
                  {item.sub && <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 1 }}>{item.sub}</span>}
                </span>
                {tone && <span style={{ fontSize: 10.5, fontWeight: 850, padding: '3px 8px', borderRadius: 99, color: tone.color, background: tone.bg, flexShrink: 0 }}>{item.phaseLabel}</span>}
                {item.id === activeId && <span aria-hidden="true" style={{ fontSize: 11, color: 'var(--text3)', flexShrink: 0 }}>↵</span>}
              </div>
            )
          })}
          {g.more > 0 && <div aria-hidden="true" style={{ fontSize: 11.5, color: 'var(--text3)', padding: '2px 20px 6px 61px' }}>+{g.more} more, keep typing to narrow it down</div>}
        </div>
      ))}
    </div>
  )
}

// ── Search ───────────────────────────────────────────────────────────────────
// Recent picks, per organisation and per login: a shared computer must not
// hand one person's searches to the next. Only references are kept.
const recentKey = (orgId, userId) => `ls_search_recent_${orgId || 'x'}_${userId || 'x'}`
const readRecent = key => {
  try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}

function useSearch({ storeKey, data, onPick }) {
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState(() => readRecent(storeKey))
  const [activeId, setActiveId] = useState(null)
  const now = useMinuteClock()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    setRecent(readRecent(storeKey))
  }, [storeKey])
  const recentItems = useMemo(() => resolveRecent(recent, { ...data, now }), [recent, data, now])
  const groups = useMemo(() => query.trim()
    ? searchApp({ ...data, query, now, prefer: data.focus === 'home' ? null : data.focus })
    : suggestions({ ...data, now, recent: recentItems }),
  [query, data, now, recentItems])
  const flat = useMemo(() => flatten(groups), [groups])
  // The best result is the one Enter opens, also when more arrive (the
  // page's data loading, the clock): only moving to another with the arrow
  // keys or the mouse keeps that one, until the query changes.
  const lastQuery = useRef(query)
  const moved = useRef(false)
  useEffect(() => {
    if (lastQuery.current !== query) moved.current = false
    lastQuery.current = query
    setActiveId(id => (moved.current && flat.some(x => x.id === id) ? id : flat[0]?.id || null))
  }, [flat, query])
  const hover = id => { moved.current = true; setActiveId(id) }
  const pick = item => {
    const next = pushRecent(recent, item)
    setRecent(next)
    try { localStorage.setItem(storeKey, JSON.stringify(next)) } catch { /* private mode */ }
    setQuery('')
    onPick(item)
  }
  const move = by => {
    if (!flat.length) return
    const i = flat.findIndex(x => x.id === activeId)
    hover(flat[(i + by + flat.length) % flat.length].id)
  }
  const onKeyDown = (e, close) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
    else if (e.key === 'Enter') { const it = flat.find(x => x.id === activeId); if (it) { e.preventDefault(); pick(it); close() } }
    else if (e.key === 'Escape') { e.preventDefault(); if (query) setQuery(''); else close() }
  }
  return { query, setQuery, groups, activeId, setActiveId: hover, pick, onKeyDown }
}

function RotatingHint({ hints, still }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (still || hints.length < 2) return undefined
    const t = setInterval(() => setI(n => (n + 1) % hints.length), 3600)
    return () => clearInterval(t)
  }, [still, hints.length])
  const text = hints[i % hints.length] || 'Search'
  return <span key={text} aria-hidden="true" className="ls-hdr-hint" style={{ position: 'absolute', left: 42, right: 70, top: '50%', marginTop: -9, lineHeight: '18px', fontSize: 13.5, color: 'var(--text3)', pointerEvents: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</span>
}

const kbd = { fontSize: 11, fontWeight: 800, color: 'var(--text3)', border: '1px solid var(--border)', borderBottomWidth: 2, borderRadius: 6, padding: '1px 6px', background: 'var(--surface)', fontFamily: 'inherit' }
const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '')

function emptyText(s, loading) {
  if (loading) return `Looking for “${s.query}”…`
  return `Nothing matches “${s.query}”. Try a first name, a session or a day like “saturday”.`
}

function DesktopSearch({ s, hints, still, inputRef, listId, label, loading, onOpen }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const away = e => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  const close = () => { setOpen(false); inputRef.current?.blur() }
  return (
    <div ref={wrap} onPointerEnter={onOpen} style={{ position: 'relative', width: '100%', maxWidth: open ? 560 : 460, transition: still ? 'none' : 'max-width .3s cubic-bezier(.2,.8,.2,1)' }}>
      <div style={{ position: 'relative', borderRadius: 16, padding: 1.5, background: open ? 'linear-gradient(120deg, var(--org-solid, var(--org-primary)), var(--org-ink))' : 'var(--org-a20)', boxShadow: open ? '0 10px 30px -12px var(--org-a35)' : '0 2px 10px -6px var(--org-a20)', transition: still ? 'none' : 'box-shadow .25s ease, background .25s ease' }}>
        <span aria-hidden="true" style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'var(--org-ink)', display: 'flex', zIndex: 1 }}><Icon name="🔍" size={16} /></span>
        <input ref={inputRef} className="ls-hdr-input" role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={open && s.activeId ? `${listId}-${s.activeId}` : undefined}
          aria-label={label} placeholder="Search" value={s.query}
          onChange={e => { s.setQuery(e.target.value); setOpen(true) }}
          onFocus={() => { onOpen?.(); setOpen(true) }}
          onBlur={e => { if (!wrap.current?.contains(e.relatedTarget)) setOpen(false) }}
          onKeyDown={e => s.onKeyDown(e, close)}
          style={{ width: '100%', boxSizing: 'border-box', height: 46, padding: '0 70px 0 42px', borderRadius: 14.5, border: 'none', background: 'var(--surface)', fontSize: 14, color: 'var(--text)', outline: 'none', fontFamily: 'inherit' }} />
        {!s.query && !open && <RotatingHint hints={hints} still={still} />}
        <span aria-hidden="true" style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', display: 'flex', gap: 3 }}>
          {s.query ? <button type="button" className="ls-hdr-btn" aria-label="Clear search" onClick={() => { s.setQuery(''); inputRef.current?.focus() }} style={{ ...kbd, cursor: 'pointer' }}>Clear</button>
            : <><kbd style={kbd}>{isMac() ? '⌘' : 'Ctrl'}</kbd><kbd style={kbd}>K</kbd></>}
        </span>
      </div>
      {open && (
        <div className={still ? undefined : 'ls-hdr-in'} style={{ position: 'absolute', top: 'calc(100% + 8px)', left: 0, right: 0, zIndex: 200, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, boxShadow: '0 24px 60px -18px rgba(15,23,42,.35)', overflow: 'hidden' }}>
          <div style={{ maxHeight: 'min(60vh, 460px)', overflowY: 'auto', padding: '2px 0 8px' }}>
            <Results groups={s.groups} activeId={s.activeId} listId={listId} still={still} onHover={s.setActiveId}
              onPick={item => { s.pick(item); close() }} empty={emptyText(s, loading)} />
          </div>
          <div aria-hidden="true" style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '9px 16px', borderTop: '1px solid var(--border)', fontSize: 11.5, color: 'var(--text3)', background: 'var(--surface2)' }}>
            <span><kbd style={kbd}>↑</kbd> <kbd style={kbd}>↓</kbd> move</span><span><kbd style={kbd}>↵</kbd> open</span><span><kbd style={kbd}>esc</kbd> close</span>
          </div>
        </div>
      )}
    </div>
  )
}

function SearchOverlay({ s, hints, onClose, listId, label, loading, onOpen, floating = false, still }) {
  const input = useRef(null)
  useEffect(() => {
    onOpen?.()
    input.current?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = overflow }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <OverlayPortal>
      {floating && <div aria-hidden="true" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 10749, background: 'rgba(15,23,42,.45)' }} />}
      <div role="dialog" aria-modal="true" aria-label="Search" data-ls-search="" className={still ? undefined : 'ls-hdr-in'}
        style={floating
          ? { position: 'fixed', top: '10vh', left: '50%', width: 'min(620px, calc(100vw - 32px))', marginLeft: 'calc(min(620px, calc(100vw - 32px)) / -2)', maxHeight: '76vh', zIndex: 10750, background: 'var(--surface)', borderRadius: 20, boxShadow: '0 30px 80px -20px rgba(15,23,42,.5)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }
          : { position: 'fixed', inset: 0, zIndex: 10750, background: 'var(--bg, var(--surface))', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 12px 10px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <span aria-hidden="true" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--org-ink)', display: 'flex' }}><Icon name="🔍" size={16} /></span>
            <input ref={input} role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
              aria-activedescendant={s.activeId ? `${listId}-${s.activeId}` : undefined}
              aria-label={label} placeholder={hints[0]} value={s.query}
              onChange={e => s.setQuery(e.target.value)} onKeyDown={e => s.onKeyDown(e, onClose)}
              style={{ width: '100%', boxSizing: 'border-box', height: 46, padding: '0 14px 0 40px', borderRadius: 14, border: '1.5px solid var(--org-a35)', background: 'var(--surface)', fontSize: 16, color: 'var(--text)', outline: 'none', fontFamily: 'inherit' }} />
          </div>
          <button type="button" className="ls-hdr-btn" onClick={onClose} style={{ minHeight: 44, padding: '0 10px', border: 'none', background: 'none', color: 'var(--org-ink)', fontWeight: 800, fontSize: 14.5, cursor: 'pointer', fontFamily: 'inherit' }}>{floating ? 'Close' : 'Cancel'}</button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
          <Results groups={s.groups} activeId={s.activeId} listId={listId} onHover={s.setActiveId} still={still}
            onPick={item => { s.pick(item); onClose() }} empty={emptyText(s, loading)} />
        </div>
      </div>
    </OverlayPortal>
  )
}

// ── Header ───────────────────────────────────────────────────────────────────
const EMPTY = []
const NONE = {}
const chip = { fontSize: 9.5, fontWeight: 850, letterSpacing: '.07em', textTransform: 'uppercase', borderRadius: 99, padding: '3px 9px', whiteSpace: 'nowrap' }

function LiveChip({ onLive, liveTitle }) {
  const inner = <><span className="ls-hdr-live" aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: '#fff' }} />Live now</>
  const style = { ...chip, color: '#fff', background: '#DC2626', display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }
  if (!onLive) return <span style={style}>{inner}</span>
  return (
    <button type="button" className="ls-hdr-btn" onClick={onLive} title={liveTitle ? `Open the register for ${liveTitle}` : 'Open the live register'}
      aria-label={liveTitle ? `Live now: open the register for ${liveTitle}` : 'Live now: open the register'}
      style={{ ...style, border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>{inner}</button>
  )
}

/**
 * @param page    { tab, title, icon } for every page but Home; Home passes
 *                nothing and shows the organisation, its slogan and plan.
 * @param search  { children, sessions, pages, actions, today, terms, focus,
 *                nearby, nearbyLabel, loading, onOpen } — what the box looks
 *                through; onPick(item) runs the chosen result.
 * @param bell    the notification bell, rendered as it is
 * @param onLive  opens today's live register from the Live now chip
 */
export default function AppHeader({ org, brand, orgName, page = null, planText, trialDaysLeft = null, live, onLive, liveTitle, isMobile, still, userId, userProfile, userName, avatar, onAvatarClick, bell, search, onPick, pad = 22 }) {
  const listId = `ls-hdr-${useId().replace(/:/g, '')}`
  const inputRef = useRef(null)
  const headerRef = useRef(null)
  const [overlayOpen, setOverlayOpen] = useState(false)
  // The header's own width decides how much fits, not the window's: the
  // side bar takes a different share on every screen.
  const [width, setWidth] = useState(1200)
  useEffect(() => {
    const el = headerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const roomy = width >= 1100
  // Too narrow for a useful box: a search button opens the same search in
  // a floating panel instead (a full screen one on phones).
  const boxed = !isMobile && width >= 860
  // iPad widths (and a desktop window with the side bar open at 1024) leave
  // the header under ~1000px: the clock and your name give way so the page's
  // own title is never the thing cut short.
  const showClock = !isMobile && width >= 1000
  const showName = !isMobile && width >= 860
  const terms = search.terms || NONE
  const onPage = !!page
  const data = useMemo(() => ({
    children: search.children || EMPTY, sessions: search.sessions || EMPTY, pages: search.pages || EMPTY, actions: search.actions || EMPTY,
    today: search.today, terms, focus: search.focus || (onPage ? null : 'home'), nearby: search.nearby || EMPTY, nearbyLabel: search.nearbyLabel,
  }), [search.children, search.sessions, search.pages, search.actions, search.today, terms, search.focus, onPage, search.nearby, search.nearbyLabel])
  const s = useSearch({ storeKey: recentKey(org?.id, userId), data, onPick })
  const hints = useMemo(() => placeholderHints({ ...data, terms }), [data, terms])
  const label = `Search ${String(terms.people || 'young people').toLowerCase()}, ${String(terms.sessions || 'sessions').toLowerCase()}, pages and actions`

  // ⌘K / Ctrl+K anywhere, or "/" when not already typing. The box takes
  // the focus at once, so nothing typed straight after is lost; a page with
  // its own ⌘K search (Funding) takes it back in the same key press, and
  // the box closes as it loses it. An open dialog owns the keyboard.
  const keyCtx = useRef({})
  keyCtx.current = { boxed, onOpen: search.onOpen }
  useEffect(() => {
    const onKey = e => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '') || e.target?.isContentEditable
      const cmdK = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'k'
      const slash = e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey
      if (!cmdK && !slash) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]:not([data-ls-search])')) return
      e.preventDefault()
      keyCtx.current.onOpen?.()
      if (keyCtx.current.boxed) { inputRef.current?.focus(); return }
      // The floating (or full-screen) search opens after the other handlers
      // of this key press, and not if one of them took the focus.
      const before = document.activeElement
      setTimeout(() => {
        const now = document.activeElement
        if (now && now !== before && /^(INPUT|TEXTAREA)$/.test(now.tagName)) return
        setOverlayOpen(true)
      }, 0)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const first = (userName || '').split(' ')[0]
  const trialLow = trialDaysLeft !== null && trialDaysLeft <= 3

  return (
    <header ref={headerRef} aria-label={page ? `${orgName}, ${page.title}` : `${orgName} header`} style={{ position: 'relative', padding: `0 ${pad}px`, flexShrink: 0, overflow: 'visible', zIndex: 50,
      background: `linear-gradient(115deg, var(--org-a10) 0%, ${withAlpha(brand.secondary, '14')} 48%, ${withAlpha(brand.accent, '0f')} 100%), var(--surface)`,
      borderBottom: '1px solid var(--org-a10)' }}>
      <style>{CSS}</style>
      {/* The organisation's colours, drifting slowly behind everything. */}
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
        <div className="ls-hdr-a" style={{ width: 280, height: 150, left: '8%', top: -70, background: withAlpha(brand.primary, '30') }} />
        <div className="ls-hdr-b" style={{ width: 300, height: 160, right: '12%', top: -60, background: withAlpha(brand.secondary, '33') }} />
        <div className="ls-hdr-a" style={{ width: 200, height: 120, right: '40%', bottom: -90, background: withAlpha(brand.accent, '26'), animationDelay: '-6s' }} />
      </div>
      <div aria-hidden="true" className="ls-hdr-sheen" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 4, backgroundImage: `linear-gradient(90deg, ${brand.primary}, ${brand.secondary}, ${brand.accent}, ${brand.primary})` }} />

      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: isMobile ? 10 : 18, padding: isMobile ? '14px 0 12px' : '18px 0 16px' }}>
        {/* Who we are, and where you are */}
        <div className={still ? undefined : 'ls-hdr-in'} style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 10 : 14, minWidth: 0, flexShrink: isMobile || page ? 1 : 0 }}>
          <span className={still ? undefined : 'ls-hdr-pop'} style={{ display: 'flex', padding: 4, borderRadius: 16, background: 'var(--surface)', boxShadow: '0 6px 18px -10px var(--org-a35)', border: '1px solid var(--org-a10)', flexShrink: 0 }}>
            <OrgLogo org={org} height={isMobile ? (page ? 28 : 34) : page ? 40 : 46} maxWidth={isMobile ? (page ? 60 : 84) : page ? (showName ? 140 : 104) : 180} />
          </span>
          {page ? (
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10.5, fontWeight: 850, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--org-ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: isMobile ? 160 : 280 }}>{orgName}</div>
              <div key={page.tab} className={still ? undefined : 'ls-hdr-in'} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, minWidth: 0 }}>
                {page.icon && !isMobile && (
                  <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 9, display: 'grid', placeItems: 'center', flexShrink: 0, color: '#fff', background: 'linear-gradient(135deg, var(--org-solid, var(--org-primary)), var(--org-ink))', boxShadow: '0 6px 14px -8px var(--org-a35)' }}>
                    <Icon name={page.icon} size={15} />
                  </span>
                )}
                <span style={{ fontSize: isMobile ? 16 : 20, fontWeight: 900, color: 'var(--text)', fontFamily: 'var(--font-display, inherit)', letterSpacing: '-.3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{page.title}</span>
                {live && <LiveChip onLive={onLive} liveTitle={liveTitle} />}
              </div>
            </div>
          ) : (
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: isMobile ? 15 : 17, fontWeight: 900, color: 'var(--text)', fontFamily: 'var(--font-display, inherit)', letterSpacing: '-.2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: isMobile ? 150 : roomy ? 260 : 190 }}>{orgName}</div>
              {roomy && org?.slogan && <div style={{ fontSize: 12, color: 'var(--text3)', fontStyle: 'italic', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 260 }}>“{org.slogan}”</div>}
              <div style={{ display: 'flex', gap: 6, marginTop: 5, alignItems: 'center' }}>
                {live
                  ? <LiveChip onLive={onLive} liveTitle={liveTitle} />
                  : !isMobile && planText && <span style={{ ...chip, color: '#fff', background: brand.ink }}>{planText}</span>}
                {trialDaysLeft !== null && trialDaysLeft > 0 && (
                  <span style={{ ...chip, color: trialLow ? 'var(--danger-text, #B91C1C)' : 'var(--warn-text)', background: trialLow ? 'var(--danger-bg)' : 'var(--warn-bg)' }}>{trialDaysLeft}d left</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Search */}
        {boxed && (
          <div style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'center' }}>
            <DesktopSearch s={s} hints={hints} still={still} inputRef={inputRef} listId={listId} label={label} loading={search.loading} onOpen={search.onOpen} />
          </div>
        )}

        {/* Time, alerts, you */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 12, marginLeft: 'auto', flexShrink: 0 }}>
          {!boxed && (
            <button type="button" className="ls-hdr-btn" aria-label="Search" onClick={() => setOverlayOpen(true)} onPointerEnter={search.onOpen}
              style={{ height: 44, minWidth: 44, padding: isMobile ? 0 : '0 14px', gap: 8, borderRadius: 14, border: '1.5px solid var(--org-a20)', background: 'var(--surface)', color: 'var(--org-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 800 }}>
              <Icon name="🔍" size={17} />{!isMobile && <span>Search</span>}{showName && <kbd aria-hidden="true" style={kbd}>{isMac() ? '⌘K' : 'Ctrl K'}</kbd>}
            </button>
          )}
          {showClock && <HeaderClock />}
          {showClock && <span aria-hidden="true" style={{ width: 1, height: 34, background: 'var(--org-a20)' }} />}
          {bell}
          <div role="button" tabIndex={0} className="ls-hdr-btn" aria-label="Your profile, settings and sign out" onClick={onAvatarClick}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAvatarClick?.() } }}
            style={{ display: 'flex', alignItems: 'center', gap: 9, cursor: 'pointer', padding: showName ? '4px 12px 4px 4px' : 3, borderRadius: 99, background: 'var(--surface)', border: '1px solid var(--org-a20)', boxShadow: '0 4px 14px -10px var(--org-a35)' }}>
            <span style={{ width: isMobile ? 36 : 34, height: isMobile ? 36 : 34, borderRadius: '50%', padding: 2, background: `conic-gradient(${brand.primary}, ${brand.secondary}, ${brand.accent}, ${brand.primary})`, flexShrink: 0 }}>
              <span style={{ width: '100%', height: '100%', borderRadius: '50%', display: 'grid', placeItems: 'center', overflow: 'hidden', background: brand.ink, color: '#fff', fontSize: 12.5, fontWeight: 900, border: '2px solid var(--surface)', boxSizing: 'border-box' }}>
                {avatar || (first[0] || '?').toUpperCase()}
              </span>
            </span>
            {showName && (
              <span style={{ lineHeight: 1.15 }}>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{first}</span>
                {userProfile?.role && <span style={{ display: 'block', fontSize: 10.5, fontWeight: 750, color: 'var(--org-ink)', textTransform: 'capitalize' }}>{userProfile.role}</span>}
              </span>
            )}
          </div>
        </div>
      </div>
      {!boxed && overlayOpen && <SearchOverlay s={s} hints={hints} listId={listId} label={label} loading={search.loading} onOpen={search.onOpen} floating={!isMobile} still={still} onClose={() => { s.setQuery(''); setOverlayOpen(false) }} />}
    </header>
  )
}

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { loadHeadcounts } from '../../lib/headcount'
import { loadRegisterRows } from '../../lib/sessionCounts'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useNow } from '../../hooks/useNow'
import Icon from '../../lib/icons'
import OverlayPortal from '../shared/OverlayPortal'
import { orgBrand } from '../shared/OrgPageHero'
import { withAlpha } from '../../lib/withAlpha'
import Orbit from '../orbit/Orbit'
import { SessionPeopleSheet } from '../sessions/SessionPeople'
import { usePrefersReducedMotion } from './MobileHomeNav'
import { daySessions, snapshotRows, daySummary, shiftDay, longDay, relativeDay } from './daySnapshotRules'

// Home's day snapshot. Tapping a day in "This week" opens a card with every
// session that day: what, when, where, its status, how many people, and the
// one thing to do next. A bottom sheet on phones, a centred card on wider
// screens; the rows arrive one after another unless the device asks for
// reduced motion. Esc, × or a tap outside closes it; ← and → move a day.

const KEYFRAMES = `
@keyframes lsSnapFade{from{opacity:0}to{opacity:1}}
@keyframes lsSnapPop{from{opacity:0;transform:translateY(14px) scale(.95)}to{opacity:1;transform:none}}
@keyframes lsSnapUp{from{transform:translateY(100%)}to{transform:none}}
@keyframes lsSnapRow{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes lsSnapLive{0%,100%{box-shadow:0 0 0 0 rgba(220,38,38,.55)}70%{box-shadow:0 0 0 7px rgba(220,38,38,0)}}
@keyframes lsSnapShimmer{0%{background-position:-120px 0}100%{background-position:120px 0}}
.ls-snap-row{animation:lsSnapRow .42s cubic-bezier(.2,.8,.2,1) both}
.ls-snap-live-dot{animation:lsSnapLive 1.8s ease-out infinite}
.ls-snap-wait{background:linear-gradient(90deg,var(--surface2) 0,var(--border) 60px,var(--surface2) 120px);background-size:240px 100%;animation:lsSnapShimmer 1.2s linear infinite}
.ls-snap-act:focus-visible,.ls-snap-btn:focus-visible{outline:3px solid var(--org-primary,#1B9AAA);outline-offset:2px}
@media (prefers-reduced-motion: reduce){.ls-snap-row,.ls-snap-live-dot,.ls-snap-wait{animation:none!important}}
`

const TONES = {
  upcoming: { color: 'var(--org-ink)', bg: 'var(--org-a10)' },
  live: { color: '#fff', bg: '#DC2626' },
  completed: { color: 'var(--ok-text, #166534)', bg: 'var(--ok-bg, #DCFCE7)' },
  cancelled: { color: 'var(--text3)', bg: 'var(--surface2)' },
}

const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex="0"]'

/** Read the people numbers for one day's sessions. */
async function loadDayPeople(orgId, ids) {
  if (!ids.length) return { attendance: [], staff: [], heads: {} }
  const [att, staff, heads] = await Promise.all([
    loadRegisterRows(supabase, null, ids, 'session_id, status'),
    supabase.from('session_staff').select('session_id, user_id, volunteer_id, role').in('session_id', ids),
    loadHeadcounts(orgId, ids),
  ])
  return { attendance: att?.data || [], staff: staff?.data || [], heads: heads || {} }
}

function Stat({ value, label, icon, waiting }) {
  return (
    <div style={{ flex: '1 1 0', minWidth: 0, padding: '8px 10px', borderRadius: 12, background: 'var(--surface2)', border: '1px solid var(--border-soft, var(--border))' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 18, fontWeight: 900, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
        <Icon name={icon} size={15} aria-hidden="true" style={{ color: 'var(--org-ink)', flexShrink: 0 }} />
        {waiting ? <span className="ls-snap-wait" aria-hidden="true" style={{ display: 'inline-block', width: 26, height: 16, borderRadius: 6 }} /> : value}
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 2, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{label}</div>
    </div>
  )
}

function SnapshotRow({ row, index, terms, waiting, still, onAction }) {
  const tone = TONES[row.phase]
  const cancelled = row.phase === 'cancelled'
  const people = `${row.young.value} ${row.young.label}, ${row.staff} staff, ${row.volunteers} ${row.volunteers === 1 ? 'volunteer' : 'volunteers'}`
  return (
    <li className={still ? undefined : 'ls-snap-row'} style={{ listStyle: 'none', animationDelay: still ? undefined : `${140 + index * 70}ms` }}>
      <article aria-label={`${row.title}, ${row.time}, ${row.phaseLabel}`} style={{ position: 'relative', padding: 14, borderRadius: 16, background: 'var(--surface)', border: `1px solid ${row.phase === 'live' ? '#FCA5A5' : 'var(--border)'}`, opacity: cancelled ? 0.72 : 1, boxShadow: '0 1px 2px rgba(15,23,42,.04)' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center', fontSize: 22, flexShrink: 0, background: 'var(--org-a10)', color: 'var(--org-ink)' }}><Icon name={row.icon} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 850, color: 'var(--text)', textDecoration: cancelled ? 'line-through' : 'none', overflowWrap: 'anywhere' }}>{row.title}</h3>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 850, padding: '3px 8px', borderRadius: 99, color: tone.color, background: tone.bg }}>
                {row.phase === 'live' && <span className="ls-snap-live-dot" aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: '#fff' }} />}
                {row.phaseLabel}
              </span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: '2px 12px' }}>
              <span><Icon name="🕐" aria-hidden="true" /> {row.time}</span>
              {row.location && <span style={{ overflowWrap: 'anywhere' }}><Icon name="📍" aria-hidden="true" /> {row.location}</span>}
              {row.dayNote && <span>{row.dayNote}</span>}
            </div>
          </div>
        </div>
        {!cancelled && (
          <div aria-label={waiting ? 'Counting people' : people} role="group" style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <Stat icon="👥" value={row.young.value} label={row.young.label} waiting={waiting} />
            <Stat icon="🧑‍💼" value={row.staff} label="staff" waiting={waiting} />
            <Stat icon="🤝" value={row.volunteers} label={row.volunteers === 1 ? 'volunteer' : 'volunteers'} waiting={waiting} />
          </div>
        )}
        {row.actions.length > 0 && (
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            {row.actions.map((a, i) => (
              <button key={a.kind} type="button" className="ls-snap-act" onClick={() => onAction(a.kind, row)}
                aria-label={`${a.label}: ${row.title}`}
                style={{ flex: i === 0 ? '1 1 auto' : '0 1 auto', minHeight: 44, padding: '10px 14px', borderRadius: 12, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
                  border: i === 0 ? 'none' : '1px solid var(--border2, var(--border))',
                  background: i === 0 ? 'var(--org-solid, var(--org-primary, #1B9AAA))' : 'var(--surface)',
                  color: i === 0 ? '#fff' : 'var(--text2)' }}>
                {a.label}{i === 0 ? ' →' : ''}
              </button>
            ))}
          </div>
        )}
      </article>
    </li>
  )
}

/**
 * @param date      the day tapped, YYYY-MM-DD
 * @param sessions  every session Home has loaded
 * @param can       { registers, report, people } – which next steps exist
 * @param canPlan   whether "Plan a session" shows on an empty day
 */
export default function DaySnapshot({ org, date, today, sessions, terms, can = {}, canPlan = false, peopleAccess, onOpenRegister, onReport, onPlan, onCalendar, onClose }) {
  const mobile = useIsMobile()
  const still = usePrefersReducedMotion()
  const now = useNow(true, 30000)
  const brand = orgBrand(org)
  const [day, setDay] = useState(date)
  const [people, setPeople] = useState({ day: null, attendance: [], staff: [], heads: {} })
  const [peopleFor, setPeopleFor] = useState(null)
  const [reload, setReload] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const panelRef = useRef(null)
  const closeRef = useRef(null)

  const entries = useMemo(() => daySessions(sessions, day), [sessions, day])
  const idKey = entries.map(e => e.id).join(',')
  useEffect(() => {
    let live = true
    loadDayPeople(org?.id, idKey ? idKey.split(',') : []).then(r => { if (live) setPeople({ day, ...r }) })
    return () => { live = false }
  }, [org?.id, day, idKey, reload]) // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = people.day !== day
  const rows = useMemo(() => snapshotRows(entries, { ...(waiting ? {} : people), now, terms, can }),
    [entries, people, waiting, now, terms, can])

  // Home re-renders every minute with new callbacks; keep the latest.
  const latest = useRef({})
  latest.current = { onClose, peopleFor, still, leaving }
  const close = () => {
    if (latest.current.leaving) return
    if (latest.current.still) { latest.current.onClose(); return }
    setLeaving(true)
    setTimeout(() => latest.current.onClose(), 200)
  }
  const closeRefFn = useRef(close)
  closeRefFn.current = close

  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()
    const onKey = e => {
      // Who's coming has its own keys while it is open.
      if (latest.current.peopleFor) return
      if (e.key === 'Escape') { e.preventDefault(); closeRefFn.current(); return }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.metaKey && !e.ctrlKey) {
        e.preventDefault(); setDay(d => shiftDay(d, e.key === 'ArrowLeft' ? -1 : 1)); return
      }
      if (e.key !== 'Tab' || !panelRef.current) return
      const items = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter(el => el.getClientRects().length)
      if (!items.length) return
      const first = items[0], last = items[items.length - 1]
      const inside = panelRef.current.contains(document.activeElement)
      if (e.shiftKey && (!inside || document.activeElement === first)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus() }
    }
    // Capture phase: OverlayPortal stops key events bubbling out.
    window.addEventListener('keydown', onKey, true)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = overflow
      if (previous?.isConnected) previous.focus()
    }
  }, [])

  // Slide down to close on a phone, as the weather sheet does.
  const drag = useRef(null)
  const [pull, setPull] = useState(0)
  const [dragging, setDragging] = useState(false)
  const onTouchStart = e => { if (mobile && !leaving && e.currentTarget.scrollTop <= 0) drag.current = { y: e.touches[0].clientY, t: Date.now() } }
  const onTouchMove = e => {
    if (!drag.current) return
    const d = e.touches[0].clientY - drag.current.y
    if (d < -6 && !dragging) { drag.current = null; return }
    if (d > 0) { if (!dragging) setDragging(true); setPull(d) }
  }
  const onTouchEnd = () => {
    if (!drag.current) return
    const speed = pull / Math.max(1, Date.now() - drag.current.t)
    drag.current = null
    setDragging(false)
    if (pull > 110 || (pull > 40 && speed > 0.6)) close()
    else setPull(0)
  }

  const act = (kind, row) => {
    if (kind === 'people') { setPeopleFor(row.session); return }
    onClose()
    if (kind === 'register') onOpenRegister(row.session)
    else if (kind === 'report') onReport(row.session)
  }

  const rel = relativeDay(day, today)
  const summary = waiting && !entries.length ? daySummary([], terms) : daySummary(rows, terms)
  const isPast = day < today
  const titleId = 'ls-day-snapshot-title'
  const animIn = still ? 'none' : mobile ? 'lsSnapUp .34s cubic-bezier(.2,.8,.2,1) both' : 'lsSnapPop .32s cubic-bezier(.2,.8,.2,1) both'
  const sheetTransform = mobile ? (leaving ? 'translateY(100%)' : pull ? `translateY(${pull}px)` : undefined) : (leaving ? 'translateY(10px) scale(.97)' : undefined)
  const navBtn = { width: 40, height: 40, borderRadius: 12, border: '1px solid rgba(255,255,255,.35)', background: 'rgba(255,255,255,.14)', color: '#fff', cursor: 'pointer', display: 'grid', placeItems: 'center', fontSize: 18, flexShrink: 0, fontFamily: 'inherit' }

  return (
    <>
      <OverlayPortal>
        <style>{KEYFRAMES}</style>
        <div data-testid="day-snapshot-backdrop" onClick={close}
          style={{ position: 'fixed', inset: 0, zIndex: 10700, display: 'flex', alignItems: mobile ? 'flex-end' : 'center', justifyContent: 'center', padding: mobile ? 0 : 20,
            background: `rgba(15,23,42,${leaving ? 0 : 0.5 * (1 - Math.min(pull / 500, 0.7))})`,
            animation: still ? 'none' : 'lsSnapFade .24s ease both', transition: dragging || still ? 'none' : 'background .2s ease' }}>
          <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby="ls-day-snapshot-summary"
            onClick={e => e.stopPropagation()} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
            style={{ width: '100%', maxWidth: 600, maxHeight: mobile ? '92dvh' : '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxSizing: 'border-box',
              background: 'var(--bg, var(--surface))', borderRadius: mobile ? '24px 24px 0 0' : 24, boxShadow: '0 30px 70px rgba(15,23,42,.32)',
              animation: animIn, transform: sheetTransform, opacity: leaving && !mobile ? 0 : 1,
              transition: dragging || still ? 'none' : 'transform .2s ease, opacity .2s ease' }}>
            <header style={{ position: 'relative', background: brand.hero, color: '#fff', padding: mobile ? '10px 16px 16px' : '18px 20px', flexShrink: 0, overflow: 'hidden' }}>
              <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                <div style={{ position: 'absolute', width: 200, height: 200, right: -60, top: -110, borderRadius: '50%', border: `2px solid ${withAlpha(brand.secondary, '66')}` }} />
                <div style={{ position: 'absolute', width: 140, height: 140, right: 70, bottom: -100, borderRadius: '50%', border: `2px solid ${withAlpha(brand.accent, '66')}` }} />
              </div>
              {mobile && <div aria-hidden="true" style={{ width: 44, height: 5, borderRadius: 99, background: 'rgba(255,255,255,.55)', margin: '0 auto 10px' }} />}
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 11, fontWeight: 850, letterSpacing: 1.2, textTransform: 'uppercase', color: 'rgba(255,255,255,.82)' }}>{rel ? `${rel} · snapshot` : 'Day snapshot'}</div>
                  <h2 id={titleId} style={{ margin: '3px 0 0', fontSize: mobile ? 20 : 23, fontWeight: 900, letterSpacing: '-.3px' }}>{longDay(day)}</h2>
                  <div id="ls-day-snapshot-summary" aria-live="polite" style={{ fontSize: 13, color: 'rgba(255,255,255,.9)', marginTop: 3 }}>{summary}</div>
                </div>
                <button type="button" className="ls-snap-btn" onClick={() => setDay(d => shiftDay(d, -1))} aria-label={`Previous day, ${longDay(shiftDay(day, -1))}`} style={navBtn}><Icon name="←" /></button>
                <button type="button" className="ls-snap-btn" onClick={() => setDay(d => shiftDay(d, 1))} aria-label={`Next day, ${longDay(shiftDay(day, 1))}`} style={navBtn}><Icon name="→" /></button>
                <button ref={closeRef} type="button" className="ls-snap-btn" onClick={close} aria-label="Close snapshot" style={{ ...navBtn, width: 44, height: 44, background: 'rgba(255,255,255,.95)', color: brand.ink, border: 'none' }}><Icon name="✕" /></button>
              </div>
            </header>

            <div key={day} aria-busy={waiting} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: mobile ? '14px 14px calc(14px + env(safe-area-inset-bottom, 0px))' : 18 }}>
              {entries.length === 0 ? (
                <div className={still ? undefined : 'ls-snap-row'} style={{ textAlign: 'center', padding: '22px 12px 10px', animationDelay: still ? undefined : '120ms' }}>
                  <Orbit mood={isPast ? 'sleepy' : 'thinking'} size={72} style={{ margin: '0 auto 6px', display: 'block' }} />
                  <h3 style={{ margin: '4px 0 0', fontSize: 17, fontWeight: 900, color: 'var(--text)' }}>{isPast ? 'Nothing ran this day' : 'A free day'}</h3>
                  <p style={{ margin: '6px auto 0', maxWidth: 340, fontSize: 13.5, lineHeight: 1.5, color: 'var(--text3)' }}>
                    {isPast ? `No ${terms.sessions} were on ${longDay(day)}.` : `Nothing is planned for ${longDay(day)} yet. Plan a ${terms.session} and it shows up here.`}
                  </p>
                  {canPlan && !isPast && (
                    <button type="button" className="ls-snap-act" onClick={() => { onClose(); onPlan(day) }}
                      style={{ marginTop: 16, minHeight: 46, padding: '12px 22px', borderRadius: 12, border: 'none', background: 'var(--org-solid, var(--org-primary, #1B9AAA))', color: '#fff', fontSize: 14.5, fontWeight: 850, cursor: 'pointer', fontFamily: 'inherit' }}>
                      Plan a {terms.session} →
                    </button>
                  )}
                </div>
              ) : (
                <ul aria-label={`${terms.sessions} on ${longDay(day)}`} style={{ margin: 0, padding: 0, display: 'grid', gap: 10 }}>
                  {rows.map((r, i) => <SnapshotRow key={r.id} row={r} index={i} terms={terms} waiting={waiting} still={still} onAction={act} />)}
                </ul>
              )}
              {onCalendar && (
                <div style={{ textAlign: 'center', marginTop: 14 }}>
                  <button type="button" className="ls-snap-btn" onClick={() => { onClose(); onCalendar(day) }}
                    style={{ minHeight: 44, padding: '8px 14px', border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: 13.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                    <Icon name="📅" aria-hidden="true" /> Open this day in the calendar
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </OverlayPortal>
      {/* Outside the portal above, so clicks inside it never reach the backdrop. */}
      {peopleFor && (
        <SessionPeopleSheet org={org} session={peopleFor} access={peopleAccess || {}}
          past={!!peopleFor.closed_at || ['completed'].includes(rows.find(r => r.id === peopleFor.id)?.phase)}
          onClose={() => setPeopleFor(null)} onChanged={() => setReload(n => n + 1)} />
      )}
    </>
  )
}

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, MapPin, Plus, Users, X } from 'lucide-react'
import { KINDS } from '../../lib/calendarItems'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import OverlayPortal from '../shared/OverlayPortal'

const dateLabel = (iso, options) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'Europe/London' })
const row = { display: 'flex', alignItems: 'center', gap: 8 }
const button = {
  ...row, justifyContent: 'center', minHeight: 44, borderRadius: 12, border: '1px solid var(--border)',
  background: 'var(--surface)', color: 'var(--text)', font: 'inherit', fontSize: 14, fontWeight: 750, cursor: 'pointer',
}
const square = { ...button, width: 44, flexShrink: 0 }
const accent = { background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, white)', border: 0 }
const meta = { ...row, gap: 5, color: 'var(--text3)', fontSize: 12.5, lineHeight: 1.45, fontWeight: 550 }
const motion = `
.ls-week-entry { background:transparent; cursor:pointer }
.ls-week-dialog::backdrop { background:rgba(8,23,44,.43); backdrop-filter:blur(3px) }
.ls-week-dialog button:focus-visible { outline:3px solid var(--org-ink); outline-offset:1px }
@media (hover:hover) { .ls-week-entry:hover { background:var(--org-a05) } }
@keyframes lsWeekOpen { from { opacity:0; transform:translateY(18px) scale(.97) } }
@keyframes lsWeekFade { from { opacity:0 } }
@keyframes lsWeekItem { from { opacity:0; transform:translateY(6px) } }
@media (prefers-reduced-motion:no-preference) {
  .ls-week-dialog[open] { animation:lsWeekOpen .24s cubic-bezier(.2,.9,.25,1.12) }
  .ls-week-dialog::backdrop { animation:lsWeekFade .18s ease-out }
  .ls-week-detail { animation:lsWeekItem .2s ease-out both }
}
`

// A capped Home response can omit entire rosters. In that case ask for just
// the count of each visible plan, and leave it out if the count is unavailable.
function Bookings({ orgId, entry, booked }) {
  const [exact, setExact] = useState(null)
  const needsCount = booked == null
  useEffect(() => {
    if (!needsCount || !orgId) return
    let active = true
    supabase.from('attendance').select('session_id', { count: 'exact', head: true })
      .eq('org_id', orgId).eq('session_id', entry.id)
      .then(({ count, error }) => { if (active && !error) setExact(count) })
      .catch(() => { if (active) setExact(null) })
    return () => { active = false }
  }, [needsCount, orgId, entry.id])
  const count = needsCount ? exact : booked[entry.id] || 0
  if (count == null) return null
  const capacity = entry.session.max_capacity
  return <span style={meta}><Users size={14} aria-hidden="true" />{count}{capacity > 0 ? ` of ${capacity}` : ''} booked</span>
}

function AgendaItem({ entry, terms, orgId, booked, onOpen, order }) {
  const colour = KINDS[entry.kind].color
  const type = entry.typeLabel === 'Session' ? terms.Session : entry.typeLabel
  const Tag = onOpen ? 'button' : 'div'
  return <Tag {...(onOpen ? { type: 'button', onClick: onOpen, className: 'ls-week-entry ls-week-detail' } : { className: 'ls-week-detail' })}
    style={{ ...row, gap: 12, width: '100%', minHeight: 56, padding: '15px 10px', border: 0, borderRadius: 12,
      textAlign: 'left', color: 'var(--text)', fontFamily: 'inherit', animationDelay: `${Math.min(order, 4) * 35}ms` }}>
    <span aria-hidden="true" style={{ display: 'grid', placeItems: 'center', width: 39, height: 39, flexShrink: 0,
      alignSelf: 'flex-start', borderRadius: 13, background: withAlpha(colour, '19'), color: entry.kind === 'session' ? 'var(--org-ink)' : colour, fontSize: 20 }}>
      <Icon name={entry.icon} />
    </span>
    <span style={{ display: 'grid', gap: 4, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
      <span style={{ ...row, flexWrap: 'wrap', gap: '3px 7px', fontSize: 12.5, lineHeight: 1.35 }}>
        <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{entry.time || 'Time to be confirmed'}</strong>
        <span style={{ color: 'var(--text3)' }}>{type}{entry.dayCount > 1 && ` · Day ${entry.dayIndex} of ${entry.dayCount}`}</span>
      </span>
      <strong style={{ fontFamily: 'var(--font-display)', fontSize: 16, lineHeight: 1.35 }}>{entry.session.title || type}</strong>
      <span style={{ ...row, flexWrap: 'wrap', gap: '4px 14px' }}>
        {entry.location && <span style={meta}><MapPin size={14} style={{ flexShrink: 0 }} aria-hidden="true" />{entry.location}</span>}
        <Bookings orgId={orgId} entry={entry} booked={booked} />
      </span>
    </span>
    {onOpen && <ChevronRight size={17} color="var(--text3)" aria-hidden="true" />}
  </Tag>
}

export default function WeekDayDialog({ days, index, terms, mobile, orgId, booked, onChange, onClose, onCalendar, onPlan, onViewPlan }) {
  const ref = useRef(null)
  const day = days[index]
  const fullDate = dateLabel(day.iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  useLayoutEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])

  const open = (action, value) => { onClose(); action(value) }
  const step = (offset, label, arrow) => {
    const target = days[index + offset]
    return <button type="button" aria-label={label} disabled={!target} onClick={() => onChange(target.iso)}
      style={{ ...square, opacity: target ? 1 : .35, cursor: target ? 'pointer' : 'default' }}>{arrow}</button>
  }

  return <OverlayPortal>
    <style>{motion}</style>
    <dialog ref={ref} className="ls-week-dialog" aria-label={fullDate} aria-modal="true"
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}
      style={{
        position: 'fixed', inset: 0, margin: mobile ? 'auto auto 0' : 'auto', padding: 0, border: 0,
        width: mobile ? '100%' : 'min(460px, 94vw)', maxWidth: '100%', maxHeight: '92dvh', overflow: 'hidden',
        background: 'var(--surface)', color: 'var(--text)', borderRadius: mobile ? '24px 24px 0 0' : 22,
        boxShadow: '0 24px 80px #09162938', overscrollBehavior: 'contain',
      }}>
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '92dvh' }}>
        <header style={{ ...row, gap: 14, padding: '19px 16px 19px 21px', flexShrink: 0,
          background: 'linear-gradient(120deg, var(--org-a10), var(--surface))', borderBottom: '1px solid var(--border)' }}>
          <span aria-hidden="true" style={{ width: 53, flexShrink: 0, borderRadius: 12, textAlign: 'center', overflow: 'hidden',
            background: 'var(--surface)', boxShadow: '0 2px 7px #1527421c' }}>
            <span style={{ ...accent, display: 'block', padding: '4px 0', fontSize: 10, letterSpacing: 1.2, fontWeight: 850, textTransform: 'uppercase' }}>
              {dateLabel(day.iso, { month: 'short' })}
            </span>
            <strong style={{ display: 'block', fontSize: 23, lineHeight: '33px' }}>{day.day}</strong>
          </span>
          <div aria-live="polite" aria-atomic="true" style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ fontFamily: 'var(--font-display)', margin: 0, fontSize: 22, letterSpacing: '-.035em' }}>{dateLabel(day.iso, { weekday: 'long' })}</h2>
            <div style={{ color: 'var(--text2)', fontSize: 13, marginTop: 4 }}>
              {day.isToday && 'Today · '}{day.count ? `${day.count} ${day.count === 1 ? terms.session : terms.sessions}` : dateLabel(day.iso, { day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </div>
          <button type="button" aria-label="Close day details" onClick={onClose} style={{ ...square, borderRadius: '50%' }}><X size={20} /></button>
        </header>

        <div key={day.iso} style={{ overflowY: 'auto', overscrollBehavior: 'contain', padding: '6px 11px', minHeight: 0 }}>
          {day.holiday && <p style={{ margin: '9px 10px', color: 'var(--text3)', fontSize: 13 }}>{day.holiday} (approx.)</p>}
          {day.entries.map((entry, i) => <div key={entry.key} style={{ borderTop: i ? '1px solid var(--border-soft)' : undefined }}>
            <AgendaItem entry={entry} order={i} terms={terms} orgId={orgId} booked={booked}
              onOpen={onViewPlan ? () => open(onViewPlan, entry.id) : undefined} />
          </div>)}
          {!day.count && <div className="ls-week-detail" style={{ padding: '24px 12px', textAlign: 'center' }}>
            <CalendarDays size={28} color="var(--org-ink)" aria-hidden="true" />
            <p style={{ margin: '9px 0 0', fontSize: 15, fontWeight: 700 }}>No {terms.sessions} scheduled for this day.</p>
            {!day.isPast && onPlan && <button type="button" onClick={() => open(onPlan, day.iso)}
              style={{ ...button, margin: '14px auto 0', padding: '0 15px', color: 'var(--org-ink)' }}><Plus size={17} />Plan a {terms.session}</button>}
          </div>}
        </div>

        <footer style={{ ...row, flexShrink: 0, borderTop: '1px solid var(--border)', padding: '14px 18px calc(14px + env(safe-area-inset-bottom, 0px))' }}>
          {step(-1, 'Previous day', <ChevronLeft size={19} />)}
          {step(1, 'Next day', <ChevronRight size={19} />)}
          {onCalendar && <button type="button" onClick={() => open(onCalendar, day.iso)}
            style={{ ...button, ...accent, marginLeft: 'auto', padding: '0 16px' }}>Open in Calendar <ArrowUpRight size={17} /></button>}
        </footer>
      </div>
    </dialog>
  </OverlayPortal>
}

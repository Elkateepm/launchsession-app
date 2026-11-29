import React, { useEffect, useMemo, useRef } from 'react'
import Icon from '../../lib/icons'
import { categoryMeta } from '../../lib/resourceHelpers'
import { clock, dayLanes, dayLabel, dayWindow, isBookable, localDate, nowFraction, slotAt, weekStrip } from '../../lib/resourceBoard'
import { card, SectionHead, ResourceThumb } from './resourceUi'

const LANE_H = 52

/**
 * The day at a glance: one lane per resource across the day, bookings drawn
 * where they sit. A gap is a free slot; clicking it starts a booking there.
 */
export default function DayBoard({ resources, bookings, date, onDate, onSlot, onBooking, isMobile }) {
  const today = localDate(new Date())
  const days = useMemo(() => weekStrip(bookings, today, 7), [bookings, today])
  const win = useMemo(() => dayWindow(bookings, date), [bookings, date])
  const lanes = useMemo(() => dayLanes(resources, bookings, date, win), [resources, bookings, date, win])
  const now = nowFraction(date, win)
  const hours = []
  for (let h = win.start; h <= win.end; h += (win.end - win.start > 14 ? 3 : 2)) hours.push(h)
  const nameW = isMobile ? 120 : 190
  const trackMin = isMobile ? 560 : 0
  const booked = lanes.reduce((n, l) => n + l.blocks.length, 0)
  const scroller = useRef(null)

  // On a phone the board scrolls sideways and would open at 07:00. Bring the
  // part that matters into view: now on today, the first booking on other days.
  const firstBlock = lanes.reduce((m, l) => l.blocks.reduce((mm, b) => Math.min(mm, b.left), m), 1)
  const focus = now != null ? now : (booked ? firstBlock : null)
  useEffect(() => {
    const el = scroller.current
    if (!el || el.scrollWidth <= el.clientWidth) return
    if (focus == null) { el.scrollLeft = 0; return }
    const track = el.scrollWidth - nameW
    el.scrollLeft = Math.max(0, nameW + focus * track - nameW - (el.clientWidth - nameW) / 3)
  }, [date, focus, nameW])

  const clickLane = (e, resource) => {
    if (!isBookable(resource)) return
    const rect = e.currentTarget.getBoundingClientRect()
    const { start, end } = slotAt((e.clientX - rect.left) / rect.width, win)
    onSlot(resource, date, start, end)
  }

  return (
    <section aria-labelledby="rc-board" style={card}>
      <SectionHead id="rc-board" title="Day board" action={<span style={{ fontSize: 12.5, color: 'var(--text3)', fontWeight: 600 }}>{booked ? `${booked} booked` : 'Nothing booked'} · tap a gap to book</span>} />

      <div role="group" aria-label="Choose a day" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, marginBottom: 14 }}>
        {days.map(d => {
          const on = d.date === date
          return (
            <button key={d.date} type="button" aria-pressed={on} onClick={() => onDate(d.date)}
              style={{ flex: isMobile ? '0 0 64px' : '1 1 0', minHeight: 64, borderRadius: 16, cursor: 'pointer', fontFamily: 'inherit', padding: '8px 6px',
                border: on ? '2px solid var(--org-solid)' : '1.5px solid var(--border)', background: on ? 'var(--org-solid)' : 'var(--surface)', color: on ? 'var(--org-on-solid)' : 'var(--text)' }}>
              <span style={{ display: 'block', fontSize: 11.5, fontWeight: 700, opacity: 0.85 }}>{d.isToday ? 'Today' : d.dow}</span>
              <span style={{ display: 'block', fontSize: 19, fontWeight: 900, lineHeight: 1.15 }}>{d.num}</span>
              <span style={{ display: 'block', fontSize: 10.5, fontWeight: 700, opacity: d.count ? 0.9 : 0.55 }}>{d.count ? `${d.count} booked` : 'free'}</span>
            </button>
          )
        })}
      </div>

      {date !== today && !days.some(d => d.date === date) && (
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text2)', marginBottom: 10 }}>{dayLabel(date, today)}</div>
      )}

      <div ref={scroller} style={{ overflowX: 'auto', margin: '0 -4px', padding: '0 4px' }}>
        <div style={{ minWidth: trackMin ? trackMin + nameW : undefined }}>
          <div aria-hidden="true" style={{ display: 'flex', marginBottom: 4 }}>
            <div style={{ width: nameW, flexShrink: 0 }} />
            <div style={{ position: 'relative', flex: 1, height: 16 }}>
              {hours.map(h => (
                <span key={h} style={{ position: 'absolute', left: `${((h - win.start) / (win.end - win.start)) * 100}%`, transform: h === win.end ? 'translateX(-100%)' : h === win.start ? 'none' : 'translateX(-50%)', fontSize: 10.5, fontWeight: 700, color: 'var(--text-faint)' }}>
                  {String(h % 24).padStart(2, '0')}:00
                </span>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {lanes.map(({ resource, blocks }) => {
              const ok = isBookable(resource)
              return (
                <div key={resource.id} style={{ display: 'flex', alignItems: 'stretch' }}>
                  <div style={{ width: nameW, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, paddingRight: 10, position: 'sticky', left: 0, background: 'var(--surface)', zIndex: 2, minWidth: 0 }}>
                    <ResourceThumb resource={resource} size={isMobile ? 28 : 32} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{resource.name}</div>
                      {!isMobile && <div style={{ fontSize: 11, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{categoryMeta(resource.category).label}</div>}
                    </div>
                  </div>
                  <div
                    role={ok ? 'button' : undefined}
                    tabIndex={ok ? 0 : undefined}
                    aria-label={ok ? `Book ${resource.name} on ${dayLabel(date, today)}` : `${resource.name} is not bookable`}
                    onClick={e => clickLane(e, resource)}
                    onKeyDown={e => { if (ok && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSlot(resource, date) } }}
                    style={{ position: 'relative', flex: 1, height: LANE_H, borderRadius: 12, cursor: ok ? 'copy' : 'not-allowed', overflow: 'hidden',
                      background: ok ? 'var(--surface2)' : 'repeating-linear-gradient(135deg, var(--surface2) 0 8px, var(--border) 8px 9px)', border: '1px solid var(--border)' }}>
                    {hours.slice(1, -1).map(h => (
                      <span key={h} aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: `${((h - win.start) / (win.end - win.start)) * 100}%`, width: 1, background: 'var(--border)' }} />
                    ))}
                    {!ok && <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1 }}><span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text3)', background: 'var(--surface2)', borderRadius: 8, padding: '2px 8px' }}>{resource.status === 'maintenance' ? 'In maintenance' : 'Unavailable'}</span></span>}
                    {blocks.map(({ booking: b, left, width, startsBefore, endsAfter }) => {
                      const pending = b.status !== 'confirmed'
                      return (
                        <button key={b.id} type="button" onClick={e => { e.stopPropagation(); onBooking(b) }}
                          title={`${clock(b.start_time)}–${clock(b.end_time)}${b.purpose ? ` · ${b.purpose}` : ''}${pending ? ' · waiting for approval' : ''}`}
                          aria-label={`${resource.name} booked ${clock(b.start_time)} to ${clock(b.end_time)}${b.purpose ? `, ${b.purpose}` : ''}${pending ? ', waiting for approval' : ''}`}
                          style={{ position: 'absolute', top: 5, bottom: 5, left: `calc(${left * 100}% + 1px)`, width: `calc(${width * 100}% - 2px)`, minWidth: 6,
                            borderRadius: `${startsBefore ? 3 : 9}px ${endsAfter ? 3 : 9}px ${endsAfter ? 3 : 9}px ${startsBefore ? 3 : 9}px`,
                            border: pending ? '1.5px dashed var(--warn-text)' : 'none', cursor: 'pointer', textAlign: 'left', padding: '0 8px', overflow: 'hidden', fontFamily: 'inherit',
                            background: pending ? 'var(--warn-bg)' : 'var(--org-solid)', color: pending ? 'var(--warn-text)' : 'var(--org-on-solid)', zIndex: 1 }}>
                          <span style={{ display: 'block', fontSize: 11.5, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.purpose || (pending ? 'Waiting for approval' : 'Booked')}</span>
                          <span style={{ display: 'block', fontSize: 10.5, fontWeight: 600, opacity: 0.85, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{clock(b.start_time)}–{clock(b.end_time)}</span>
                        </button>
                      )
                    })}
                    {now != null && <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: `${now * 100}%`, width: 2, background: 'var(--danger-text)', zIndex: 0 }} />}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div aria-hidden="true" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 12, fontSize: 11.5, color: 'var(--text3)', fontWeight: 600 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, height: 10, borderRadius: 3, background: 'var(--org-solid)' }} />Booked</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, height: 10, borderRadius: 3, background: 'var(--warn-bg)', border: '1.5px dashed var(--warn-text)', boxSizing: 'border-box' }} />Waiting for approval</span>
        {now != null && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 2, height: 12, background: 'var(--danger-text)' }} />Now</span>}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icon name="add" size={12} />Click a gap to book it</span>
      </div>
    </section>
  )
}

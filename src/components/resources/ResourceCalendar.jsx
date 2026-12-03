import React, { useState, useMemo } from 'react'
import { categoryMeta, fmtTime, BOOKING_STATUS_CONFIG, CATEGORIES } from '../../lib/resourceHelpers'
import Icon from '../../lib/icons'

const HOURS = Array.from({ length: 14 }, (_, i) => i + 7) // 7am - 8pm

function startOfWeek(d) {
  const date = new Date(d)
  const day = date.getDay()
  const diff = day === 0 ? -6 : 1 - day
  date.setDate(date.getDate() + diff)
  date.setHours(0, 0, 0, 0)
  return date
}

export default function ResourceCalendar({ resources, bookings, onSlotClick, onBookingClick }) {
  const [view, setView] = useState('week')
  const [cursor, setCursor] = useState(new Date())
  const [filterResource, setFilterResource] = useState('all')
  const [filterCategory, setFilterCategory] = useState('all')

  const filteredBookings = useMemo(() => {
    return bookings.filter(b => {
      if (['cancelled', 'declined'].includes(b.status)) return false
      if (filterResource !== 'all' && b.resource_id !== filterResource) return false
      if (filterCategory !== 'all') {
        const r = resources.find(x => x.id === b.resource_id)
        if (!r || r.category !== filterCategory) return false
      }
      return true
    })
  }, [bookings, filterResource, filterCategory, resources])

  const weekStart = startOfWeek(cursor)
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(d.getDate() + i); return d })

  const bookingsForDay = (day) => filteredBookings.filter(b => new Date(b.start_time).toDateString() === day.toDateString())
    .sort((a, b) => new Date(a.start_time) - new Date(b.start_time))

  const navigate = (dir) => {
    const d = new Date(cursor)
    if (view === 'day') d.setDate(d.getDate() + dir)
    else if (view === 'week') d.setDate(d.getDate() + dir * 7)
    else d.setMonth(d.getMonth() + dir)
    setCursor(d)
  }

  const monthDays = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
    const start = startOfWeek(first)
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d })
  }, [cursor])

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20, padding: 18, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          {['day', 'week', 'month', 'agenda'].map(v => (
            <button key={v} onClick={() => setView(v)} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: view === v ? 'var(--org-solid)' : 'var(--border-soft)', color: view === v ? 'var(--org-on-solid)' : 'var(--text2)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', textTransform: 'capitalize' }}>{v}</button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={() => navigate(-1)} style={navBtn}>‹</button>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', minWidth: 140, textAlign: 'center' }}>
            {view === 'month' ? cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : `${weekStart.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${days[6].toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`}
          </div>
          <button onClick={() => navigate(1)} style={navBtn}>›</button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <select value={filterResource} onChange={e => setFilterResource(e.target.value)} style={selStyle}>
            <option value="all">All resources</option>
            {resources.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <select value={filterCategory} onChange={e => setFilterCategory(e.target.value)} style={selStyle}>
            <option value="all">All categories</option>
            {CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </div>
      </div>

      {view === 'agenda' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filteredBookings.filter(b => new Date(b.end_time) >= new Date()).sort((a, b) => new Date(a.start_time) - new Date(b.start_time)).slice(0, 30).map(b => {
            const r = resources.find(x => x.id === b.resource_id)
            const bs = BOOKING_STATUS_CONFIG[b.status]
            return (
              <div key={b.id} onClick={() => onBookingClick(b)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: 'var(--surface2)', borderRadius: 10, cursor: 'pointer' }}>
                <div style={{ fontSize: 12, fontWeight: 700, width: 100 }}>{new Date(b.start_time).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
                <div style={{ flex: 1, fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}><Icon name={categoryMeta(r?.category).icon} /> {r?.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text3)' }}>{fmtTime(b.start_time)}–{fmtTime(b.end_time)}</div>
                <span style={{ fontSize: 10.5, fontWeight: 800, color: bs?.color, background: bs?.bg, borderRadius: 99, padding: '3px 9px' }}>{bs?.label}</span>
              </div>
            )
          })}
          {filteredBookings.filter(b => new Date(b.end_time) >= new Date()).length === 0 && <div style={{ textAlign: 'center', padding: 30, color: 'var(--text-faint)', fontSize: 13 }}>No upcoming bookings match these filters.</div>}
        </div>
      )}

      {(view === 'day' || view === 'week') && (
        <div style={{ overflowX: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: `50px repeat(${view === 'day' ? 1 : 7}, 1fr)`, gap: 2, minWidth: view === 'week' ? 640 : undefined }}>
          <div />
          {(view === 'day' ? [cursor] : days).map(d => (
            <div key={d.toDateString()} style={{ textAlign: 'center', fontSize: 11.5, fontWeight: 700, color: 'var(--text2)', padding: '6px 0', borderBottom: '2px solid var(--border)' }}>
              {d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}
            </div>
          ))}
          {HOURS.map(h => (
            <React.Fragment key={h}>
              <div style={{ fontSize: 10, color: 'var(--text-faint)', textAlign: 'right', paddingRight: 6, paddingTop: 2 }}>{h}:00</div>
              {(view === 'day' ? [cursor] : days).map(d => {
                const dayBookings = bookingsForDay(d).filter(b => new Date(b.start_time).getHours() === h)
                return (
                  <div key={d.toDateString() + h} onClick={() => onSlotClick(d, h)} style={{ minHeight: 34, border: '1px solid var(--border-soft)', borderRadius: 4, cursor: 'pointer', padding: 2, position: 'relative' }}>
                    {dayBookings.map(b => {
                      const r = resources.find(x => x.id === b.resource_id)
                      const bs = BOOKING_STATUS_CONFIG[b.status]
                      return (
                        <div key={b.id} onClick={e => { e.stopPropagation(); onBookingClick(b) }} title={`${r?.name} · ${fmtTime(b.start_time)}-${fmtTime(b.end_time)}`}
                          style={{ fontSize: 9.5, fontWeight: 700, color: bs?.color, background: bs?.bg, borderRadius: 4, padding: '2px 4px', marginBottom: 2, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', cursor: 'pointer' }}>
                          {r?.name}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </React.Fragment>
          ))}
        </div>
        </div>
      )}

      {view === 'month' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-faint)', textAlign: 'center', padding: 4 }}>{d}</div>)}
          {monthDays.map(d => {
            const dayBookings = bookingsForDay(d)
            const inMonth = d.getMonth() === cursor.getMonth()
            return (
              <div key={d.toISOString()} onClick={() => onSlotClick(d, 9)} style={{ minHeight: 64, border: '1px solid var(--border-soft)', borderRadius: 8, padding: 6, cursor: 'pointer', opacity: inMonth ? 1 : 0.35, background: d.toDateString() === new Date().toDateString() ? 'var(--org-tint, var(--surface2))' : 'var(--surface)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text2)', marginBottom: 3 }}>{d.getDate()}</div>
                {dayBookings.slice(0, 2).map(b => {
                  const r = resources.find(x => x.id === b.resource_id)
                  return <div key={b.id} onClick={e => { e.stopPropagation(); onBookingClick(b) }} style={{ fontSize: 9, background: b.status === 'confirmed' ? 'var(--org-solid)' : 'var(--warn-bg)', color: b.status === 'confirmed' ? 'var(--org-on-solid)' : 'var(--warn-text)', borderRadius: 3, padding: '1px 4px', marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r?.name}</div>
                })}
                {dayBookings.length > 2 && <div style={{ fontSize: 9, color: 'var(--text-faint)' }}>+{dayBookings.length - 2} more</div>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

const navBtn = { width: 28, height: 28, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontSize: 15, color: 'var(--text2)' }
const selStyle = { padding: '7px 10px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 12, background: 'var(--surface)', color: 'var(--text2)' }

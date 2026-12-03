import React, { useState } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { BOOKING_STATUS_CONFIG } from '../../lib/resourceHelpers'
import { clock, upcomingByDay } from '../../lib/resourceBoard'
import { checkOut } from '../../lib/resourceActions'
import { card, SectionHead, quietBtn, dangerBtn, smallBtn, Pill, MoreMenu } from './resourceUi'

const TONE = { pending: 'warn', confirmed: 'ok', changes_requested: 'warn' }

/**
 * Bookings still to come, under a heading per day. Each row opens the booking
 * to change it; the menu books it again, hands the kit out, or cancels.
 */
export default function ComingUp({ org, bookings, checkouts, resources, sessions, staff, authUserId, onChanged, onOpenBooking, onBookAgain, onViewCalendar }) {
  const [cancelling, setCancelling] = useState(null)
  const [failed, setFailed] = useState('')
  const { groups, more } = upcomingByDay(bookings, new Date(), 10)
  const byId = new Map(resources.map(r => [r.id, r]))

  const cancel = async b => {
    const { error } = await supabase.from('resource_bookings').update({ status: 'cancelled' }).eq('id', b.id)
    setCancelling(null)
    setFailed(error ? `That didn't save: ${error.message}` : '')
    onChanged()
  }
  const handOut = async b => {
    const r = byId.get(b.resource_id)
    if (!r) return
    const { error } = await checkOut({ org, resource: r, to: b.assigned_to || b.requested_by, quantity: b.quantity, expectedReturnAt: b.end_time, bookingId: b.id, authUserId })
    setFailed(error ? `That didn't save: ${error.message}` : '')
    onChanged()
  }
  const isOut = b => (checkouts || []).some(c => c.booking_id === b.id && ['checked_out', 'overdue'].includes(c.status) && !c.returned_at)

  return (
    <section aria-labelledby="rc-coming" style={card}>
      <SectionHead id="rc-coming" title="Coming up" action={<button type="button" onClick={onViewCalendar} style={{ ...quietBtn, ...smallBtn }}><Icon name="📅" size={14} />Calendar</button>} />
      {failed && <div role="alert" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', borderRadius: 10, padding: '8px 12px', fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>{failed}</div>}
      {groups.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--text3)', padding: '4px 2px' }}>Nothing booked yet. Use <strong>Book</strong> on a resource, or tap a gap on the day board.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {groups.map(g => (
            <div key={g.key}>
              <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: 1, textTransform: 'uppercase', color: 'var(--text3)', marginBottom: 6 }}>{g.label}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {g.list.map(b => {
                  const r = byId.get(b.resource_id)
                  const s = sessions.find(x => x.id === b.session_id)
                  const who = staff.find(x => x.id === b.assigned_to)
                  const out = isOut(b)
                  const st = BOOKING_STATUS_CONFIG[b.status]
                  return (
                    <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 6px 8px 10px', borderRadius: 12, background: 'var(--surface2)' }}>
                      <button type="button" onClick={() => onOpenBooking(b)} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
                        <span style={{ width: 52, flexShrink: 0, fontSize: 12.5, fontWeight: 900, color: 'var(--text)', lineHeight: 1.25 }}>{clock(b.start_time)}<span style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--text3)' }}>{clock(b.end_time)}</span></span>
                        <span style={{ minWidth: 0 }}>
                          <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r?.name || 'Removed resource'}</span>
                          <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[s?.title || b.purpose, who?.full_name].filter(Boolean).join(' · ') || 'No details'}</span>
                        </span>
                      </button>
                      {out ? <Pill tone="out">Out</Pill> : b.status !== 'confirmed' && <Pill tone={TONE[b.status] || 'muted'}>{st?.label}</Pill>}
                      {cancelling === b.id ? (
                        <span style={{ display: 'flex', gap: 4 }}>
                          <button type="button" onClick={() => cancel(b)} style={{ ...dangerBtn, ...smallBtn }}>Cancel it</button>
                          <button type="button" onClick={() => setCancelling(null)} style={{ ...quietBtn, ...smallBtn }}>Keep</button>
                        </span>
                      ) : (
                        <MoreMenu label={`More for ${r?.name || 'booking'} at ${clock(b.start_time)}`} items={[
                          { label: 'Change', icon: '✏️', onClick: () => onOpenBooking(b) },
                          { label: 'Book again next week', icon: '🔄', onClick: () => onBookAgain(b) },
                          r?.allows_checkout && !out && b.status === 'confirmed' && { label: 'Hand it out now', icon: '↗', onClick: () => handOut(b) },
                          { label: 'Cancel booking', icon: '✕', danger: true, onClick: () => setCancelling(b.id) },
                        ]} />
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
          {more > 0 && <button type="button" onClick={onViewCalendar} style={{ ...quietBtn, ...smallBtn, alignSelf: 'center' }}>{more} more in the calendar</button>}
        </div>
      )}
    </section>
  )
}

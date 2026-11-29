import React, { useState } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { clock, nextFreeStart, shortDay } from '../../lib/resourceBoard'
import { returnLoan } from '../../lib/resourceActions'
import { card, SectionHead, brandBtn, quietBtn, dangerBtn, smallBtn, ResourceThumb } from './resourceUi'

const KIND = {
  overdue: { icon: '⏰', tone: 'danger' },
  request: { icon: '🕐', tone: 'warn' },
  due_today: { icon: '⏳', tone: 'info' },
  maintenance: { icon: '🔧', tone: 'danger' },
  low_stock: { icon: '⚠', tone: 'warn' },
}

/**
 * One list of what needs a person on this page, each with the action that
 * clears it. Replaces the separate Requests tab and Inventory Alerts card.
 */
export default function NeedsYou({ org, items, bookings, checkouts, staff, authUserId, onChanged, onOpenBooking, onOpenResource, onGoTo }) {
  const [busy, setBusy] = useState(null)
  const [confirming, setConfirming] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const [failed, setFailed] = useState('')
  const shown = showAll ? items : items.slice(0, 5)

  const run = async (key, fn) => {
    setBusy(key); setFailed('')
    try {
      const res = await fn()
      if (res?.error) setFailed(`That didn't save: ${res.error.message}`)
    } finally { setBusy(null); setConfirming(null); onChanged() }
  }

  const approve = it => run(it.key, () => supabase.from('resource_bookings').update({ status: 'confirmed', approved_by: authUserId, approved_at: new Date().toISOString() }).eq('id', it.booking.id))
  const decline = it => run(it.key, () => supabase.from('resource_bookings').update({ status: 'declined', approved_by: authUserId, approved_at: new Date().toISOString() }).eq('id', it.booking.id))
  const suggest = it => {
    const b = it.booking
    const slot = nextFreeStart(bookings.filter(x => x.status === 'confirmed'), b.resource_id, new Date(b.end_time) - new Date(b.start_time), b.start_time, { excludeId: b.id })
    const words = `${shortDay(slot)} ${clock(slot)}`
    return run(it.key, () => supabase.from('resource_bookings').update({ status: 'changes_requested', notes: `${b.notes || ''}\n[Suggested instead: ${words}]`.trim() }).eq('id', b.id))
  }
  const returned = it => run(it.key, () => returnLoan({ org, checkout: it.checkout, resource: it.resource, checkouts, authUserId }))
  const backInService = it => run(it.key, () => supabase.from('resources').update({ status: 'available' }).eq('id', it.resource.id))

  return (
    <section aria-labelledby="rc-needs" style={card}>
      <SectionHead id="rc-needs" title="Needs you" count={items.length || null} />
      {failed && <div role="alert" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', borderRadius: 10, padding: '8px 12px', fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>{failed}</div>}

      {items.length === 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 2px' }}>
          <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--ok-bg)', color: 'var(--ok-text)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name="✓" size={20} /></span>
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>All clear</div>
            <div style={{ fontSize: 12.5, color: 'var(--text3)' }}>No requests to approve, nothing late back, no stock running low.</div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {shown.map(it => {
            const k = KIND[it.kind]
            const requester = it.booking ? staff.find(s => s.id === it.booking.requested_by) : null
            const borrower = it.checkout ? staff.find(s => s.id === it.checkout.checked_out_to) : null
            const working = busy === it.key
            return (
              <article key={it.key} style={{ border: '1px solid var(--border)', borderLeft: `4px solid var(--${k.tone}-text)`, borderRadius: 14, padding: '12px 12px 12px 12px', background: 'var(--surface)', opacity: working ? 0.6 : 1 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <ResourceThumb resource={it.resource} size={36} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', lineHeight: 1.35 }}>{it.title}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2, lineHeight: 1.4 }}>
                      <span style={{ color: `var(--${k.tone}-text)`, fontWeight: 700 }}><Icon name={k.icon} size={12} /> </span>
                      {it.detail}
                      {requester && ` · asked by ${requester.full_name}`}
                      {borrower && ` · with ${borrower.full_name}`}
                    </div>
                    {it.clash && <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--danger-text)', marginTop: 4 }}>Clashes with a confirmed booking {clock(it.clash.start_time)}–{clock(it.clash.end_time)}</div>}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10, paddingLeft: 46 }}>
                  {it.kind === 'request' && (
                    confirming === it.key ? <>
                      <button type="button" disabled={working} onClick={() => decline(it)} style={{ ...dangerBtn, ...smallBtn }}>Yes, decline</button>
                      <button type="button" onClick={() => setConfirming(null)} style={{ ...quietBtn, ...smallBtn }}>Keep it</button>
                    </> : <>
                      {!it.past && !it.clash && <button type="button" disabled={working} onClick={() => approve(it)} style={{ ...brandBtn, ...smallBtn }}><Icon name="✓" size={14} />Approve</button>}
                      {!it.past && <button type="button" disabled={working} onClick={() => suggest(it)} style={{ ...quietBtn, ...smallBtn }}>Suggest another time</button>}
                      <button type="button" onClick={() => setConfirming(it.key)} style={{ ...quietBtn, ...smallBtn }}>Decline</button>
                      <button type="button" onClick={() => onOpenBooking(it.booking)} style={{ ...quietBtn, ...smallBtn }}>Open</button>
                    </>
                  )}

                  {(it.kind === 'overdue' || it.kind === 'due_today') && <>
                    <button type="button" disabled={working} onClick={() => returned(it)} style={{ ...brandBtn, ...smallBtn }}><Icon name="✓" size={14} />It's back</button>
                    <button type="button" onClick={() => onGoTo('loans')} style={{ ...quietBtn, ...smallBtn }}>Damaged or missing?</button>
                  </>}

                  {it.kind === 'maintenance' && <>
                    <button type="button" disabled={working} onClick={() => backInService(it)} style={{ ...brandBtn, ...smallBtn }}>Back in service</button>
                    <button type="button" onClick={() => onOpenResource(it.resource)} style={{ ...quietBtn, ...smallBtn }}>Details</button>
                  </>}

                  {it.kind === 'low_stock' && <>
                    <button type="button" onClick={() => onGoTo('stock')} style={{ ...brandBtn, ...smallBtn }}>Update stock</button>
                    <button type="button" onClick={() => onOpenResource(it.resource)} style={{ ...quietBtn, ...smallBtn }}>Details</button>
                  </>}
                </div>
              </article>
            )
          })}
          {items.length > 5 && (
            <button type="button" onClick={() => setShowAll(s => !s)} style={{ ...quietBtn, ...smallBtn, alignSelf: 'center' }}>{showAll ? 'Show fewer' : `Show all ${items.length}`}</button>
          )}
        </div>
      )}
    </section>
  )
}

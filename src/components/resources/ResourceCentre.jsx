import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import OrgPageHero, { orgBrand, heroButtons } from '../shared/OrgPageHero'
import { localDate, needsYou, todaySummary } from '../../lib/resourceBoard'
import ResourceInventory from './ResourceInventory'
import ResourceDetailsDrawer from './ResourceDetailsDrawer'
import AddResourceModal from './AddResourceModal'
import BookingSheet from './BookingSheet'
import DayBoard from './DayBoard'
import NeedsYou from './NeedsYou'
import ComingUp from './ComingUp'
import ResourceCalendar from './ResourceCalendar'
import InventoryTable from './InventoryTable'
import ResourceCheckout from './ResourceCheckout'
import { card, brandBtn, quietBtn, ResourceThumb } from './resourceUi'

const VIEWS = [
  { key: 'overview', label: 'Overview', icon: 'home' },
  { key: 'calendar', label: 'Calendar', icon: '📅' },
  { key: 'stock', label: 'Stock', icon: '📦' },
  { key: 'loans', label: 'Loans', icon: '↗' },
]

// What most clubs and charities start with, one tap from the first-run screen.
const STARTERS = [
  { name: 'Minibus', category: 'vehicle' },
  { name: 'Main hall', category: 'room' },
  { name: 'Meeting room', category: 'room' },
  { name: 'Laptops', category: 'technology', quantity_total: 6, allows_checkout: true },
  { name: 'Football kit', category: 'sports_equipment', quantity_total: 20, allows_checkout: true },
  { name: 'First aid kit', category: 'equipment', quantity_total: 4, allows_checkout: true },
]

export default function ResourceCentre({ org, session: authSession }) {
  const authUserId = authSession?.user?.id
  const isMobile = useIsMobile()
  const [resources, setResources] = useState([])
  const [bookings, setBookings] = useState([])
  const [checkouts, setCheckouts] = useState([])
  const [sessions, setSessions] = useState([])
  const [staff, setStaff] = useState([])
  const [venues, setVenues] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [view, setView] = useState('overview')
  const [boardDate, setBoardDate] = useState(() => localDate(new Date()))
  const [sheet, setSheet] = useState(null) // null | draftFor() input
  const [detailsResource, setDetailsResource] = useState(null)
  const [editResource, setEditResource] = useState(null)
  const [addPreset, setAddPreset] = useState(null) // null | {} | starter
  const [failed, setFailed] = useState('')

  const load = useCallback(async () => {
    if (!org?.id) return
    const results = await Promise.all([
      supabase.from('resources').select('*').eq('org_id', org.id).order('name'),
      supabase.from('resource_bookings').select('*').eq('org_id', org.id).order('start_time'),
      supabase.from('resource_checkouts').select('*').eq('org_id', org.id).order('checked_out_at', { ascending: false }),
      supabase.from('sessions').select('id, title, session_date, start_time, end_time, venue_id').eq('org_id', org.id).order('session_date', { ascending: false }).limit(150),
      supabase.from('user_profiles').select('id, full_name').eq('org_id', org.id).in('role', ['admin', 'staff', 'volunteer']),
      supabase.from('venues').select('*').eq('org_id', org.id).order('name'),
    ])
    const [res, book, co, sess, st, vs] = results.map(r => r.data || [])
    setLoadError(results[0].error || results[1].error ? 'Some of your resources could not be loaded. Refresh to try again.' : '')
    setResources(res); setBookings(book); setCheckouts(co); setSessions(sess); setStaff(st); setVenues(vs)
    setLoading(false)
  }, [org?.id])

  useEffect(() => { load() }, [load])

  const active = useMemo(() => resources.filter(r => !r.archived_at), [resources])
  const needs = useMemo(() => needsYou({ resources, bookings, checkouts }), [resources, bookings, checkouts])
  const overdueLoans = needs.filter(n => n.kind === 'overdue').length

  const book = (from = {}) => setSheet(from)
  const openBooking = b => setSheet({ booking: b })
  const setStatus = async (resource, status) => {
    const { error } = await supabase.from('resources').update({ status }).eq('id', resource.id)
    setFailed(error ? `That didn't save: ${error.message}` : '')
    load()
  }
  const toggleAvailable = r => setStatus(r, ['unavailable', 'maintenance'].includes(r.status) ? 'available' : 'unavailable')
  const sendForMaintenance = async r => {
    await setStatus(r, 'maintenance')
    await supabase.from('resource_maintenance').insert({ org_id: org.id, resource_id: r.id, maintenance_type: 'general', description: 'Sent for maintenance' })
  }

  const heroBase = { minHeight: 46, padding: '0 16px', borderRadius: 13, border: '1.5px solid transparent', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, whiteSpace: 'nowrap' }
  const onHero = heroButtons(orgBrand(org), heroBase)

  return (
    <div style={{ padding: isMobile ? '14px 14px 28px' : '24px 28px 36px', boxSizing: 'border-box', width: '100%' }}>
      <OrgPageHero org={org} mobile={isMobile} title="Resources"
        subtitle="Book rooms, vehicles and kit, and see what's free at a glance."
        label="Today" detail={loading ? '…' : todaySummary({ bookings, checkouts })}
        actions={<>
          <button type="button" onClick={() => book({ date: view === 'overview' ? boardDate : undefined })} disabled={!active.length} style={{ ...onHero.main, flex: isMobile ? 1 : undefined, opacity: active.length ? 1 : 0.6 }}><Icon name="add" size={18} />Book something</button>
          <button type="button" onClick={() => setAddPreset({})} style={{ ...onHero.quiet, flex: isMobile ? 1 : undefined }}>Add a resource</button>
        </>} />

      {!loading && active.length > 0 && (
        <nav aria-label="Resource views" style={{ display: 'flex', gap: isMobile ? 2 : 4, padding: 4, borderRadius: 14, background: 'var(--surface2)', border: '1px solid var(--border)', marginBottom: 18, overflowX: 'auto', width: isMobile ? '100%' : 'fit-content', boxSizing: 'border-box' }}>
          {VIEWS.map(v => {
            const on = view === v.key
            const badge = v.key === 'overview' ? needs.length : v.key === 'loans' ? overdueLoans : 0
            return (
              <button key={v.key} type="button" aria-current={on ? 'page' : undefined} onClick={() => setView(v.key)}
                style={{ flex: isMobile ? '1 0 auto' : undefined, minHeight: 40, padding: isMobile ? '0 8px' : '0 16px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: isMobile ? 13 : 13.5, fontWeight: 800, whiteSpace: 'nowrap',
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: isMobile ? 5 : 7,
                  background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--text)' : 'var(--text3)', boxShadow: on ? '0 1px 4px #0000001a' : 'none' }}>
                {!isMobile && <Icon name={v.icon} size={15} />}{v.label}
                {badge > 0 && <span aria-label={`${badge} to look at`} style={{ minWidth: 18, height: 18, borderRadius: 9, padding: '0 5px', boxSizing: 'border-box', background: v.key === 'loans' ? 'var(--danger-text)' : 'var(--org-solid)', color: v.key === 'loans' ? '#fff' : 'var(--org-on-solid)', fontSize: 11, fontWeight: 900, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{badge}</span>}
              </button>
            )
          })}
        </nav>
      )}

      {(loadError || failed) && <div role="alert" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', border: '1px solid var(--danger-border)', borderRadius: 12, padding: '10px 14px', fontSize: 13, fontWeight: 700, marginBottom: 14 }}>{loadError || failed}</div>}

      {loading ? (
        <div aria-busy="true" aria-label="Loading resources" style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1.7fr) minmax(0, 1fr)', gap: 18 }}>
          <div style={{ height: 320, borderRadius: 20, background: 'var(--surface2)' }} />
          <div style={{ height: 320, borderRadius: 20, background: 'var(--surface2)' }} />
        </div>
      ) : active.length === 0 ? (
        <FirstRun isMobile={isMobile} onPick={s => setAddPreset(s)} />
      ) : view === 'overview' ? (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1.75fr) minmax(320px, 1fr)', gap: 18, alignItems: 'start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0, order: isMobile ? 2 : 1 }}>
            <DayBoard resources={active} bookings={bookings} date={boardDate} onDate={setBoardDate} isMobile={isMobile}
              onSlot={(r, date, start, end) => book({ resourceId: r.id, date, start, end })} onBooking={openBooking} />
            <ResourceInventory resources={active} bookings={bookings} checkouts={checkouts} venues={venues} isMobile={isMobile}
              onBook={r => book({ resourceId: r.id, date: boardDate })} onOpen={setDetailsResource} onEdit={setEditResource}
              onToggleAvailable={toggleAvailable} onMaintenance={sendForMaintenance} onAdd={() => setAddPreset({})} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0, order: isMobile ? 1 : 2 }}>
            <NeedsYou org={org} items={needs} bookings={bookings} checkouts={checkouts} staff={staff} authUserId={authUserId}
              onChanged={load} onOpenBooking={openBooking} onOpenResource={setDetailsResource} onGoTo={setView} />
            <ComingUp org={org} bookings={bookings} checkouts={checkouts} resources={resources} sessions={sessions} staff={staff} authUserId={authUserId}
              onChanged={load} onOpenBooking={openBooking} onBookAgain={b => setSheet({ booking: b, again: true })} onViewCalendar={() => setView('calendar')} />
          </div>
        </div>
      ) : view === 'calendar' ? (
        <ResourceCalendar resources={active} bookings={bookings} isMobile={isMobile}
          onSlotClick={(date, hour) => book({ date: localDate(date), start: `${String(hour).padStart(2, '0')}:00` })}
          onBookingClick={openBooking} />
      ) : view === 'stock' ? (
        <InventoryTable org={org} resources={resources} staff={staff} authUserId={authUserId} onChanged={load} onOpen={setDetailsResource} />
      ) : (
        <ResourceCheckout org={org} resources={resources} checkouts={checkouts} sessions={sessions} staff={staff} authUserId={authUserId} onChanged={load} />
      )}

      {sheet && (
        <BookingSheet org={org} resources={active} bookings={bookings} sessions={sessions} staff={staff} venues={venues} authUserId={authUserId}
          from={sheet} onClose={() => setSheet(null)} onSaved={load} />
      )}

      {detailsResource && (
        <ResourceDetailsDrawer resource={detailsResource} staff={staff} org={org} onClose={() => setDetailsResource(null)}
          onBook={r => { setDetailsResource(null); book({ resourceId: r.id }) }} onEdit={r => { setDetailsResource(null); setEditResource(r) }} onChanged={load} />
      )}

      {(addPreset || editResource) && (
        <AddResourceModal org={org} staff={staff} venues={venues} existingResource={editResource} preset={addPreset}
          onClose={() => { setAddPreset(null); setEditResource(null) }}
          onSaved={() => { setAddPreset(null); setEditResource(null); load() }} />
      )}
    </div>
  )
}

function FirstRun({ isMobile, onPick }) {
  const terms = useTerms()
  return (
    <section aria-labelledby="rc-first" style={{ ...card, padding: isMobile ? 20 : 32 }}>
      <h2 id="rc-first" style={{ margin: 0, fontFamily: 'var(--font-display, inherit)', fontSize: isMobile ? 22 : 26, fontWeight: 900, color: 'var(--text)' }}>What can your team book?</h2>
      <p style={{ margin: '6px 0 20px', fontSize: 14, color: 'var(--text3)', maxWidth: 560, lineHeight: 1.55 }}>
        Add the rooms, vehicles and kit people share. Then anyone can see what's free, book it for a {terms.session}, and you'll know who has what.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(3, minmax(0, 1fr))', gap: 10, marginBottom: 18 }}>
        {STARTERS.map(s => (
          <button key={s.name} type="button" onClick={() => onPick(s)}
            style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 60, padding: '8px 12px', borderRadius: 14, border: '1.5px dashed var(--border)', background: 'var(--surface)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
            <ResourceThumb resource={s} size={36} />
            <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{s.name}</span>
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => onPick({})} style={{ ...brandBtn, minHeight: 46 }}><Icon name="add" size={16} />Add something else</button>
        <span style={{ ...quietBtn, border: 'none', background: 'none', cursor: 'default', color: 'var(--text3)', fontWeight: 600, padding: 0 }}>You can set approval, stock and loan rules on each one.</span>
      </div>
    </section>
  )
}

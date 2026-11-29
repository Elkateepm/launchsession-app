import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import Icon from '../../lib/icons'
import { todayInLondon } from '../../lib/today'
import OrgPageHero, { orgBrand, heroButtons } from '../shared/OrgPageHero'
import { hasBank, heroLine, needsYou, summary } from '../../lib/paymentsBoard'
import { reconcileFees, stripeStatus } from '../../services/feePaymentsApi'
import NewChargeModal from './NewChargeModal'
import RecordPaymentDrawer from './RecordPaymentDrawer'
import PaymentsOverview from './PaymentsOverview'
import { ChargesView, ReceivedView, CashView } from './PaymentsLedgers'
import ChargeSheet from './ChargeSheet'
import GetPaid from './GetPaid'
import { Notice, Sheet, Avatar, personName, field } from './paymentsUi'

const VIEWS = [
  { key: 'overview', label: 'Overview', icon: '🏠' },
  { key: 'charges', label: 'Charges', icon: '🧾' },
  { key: 'received', label: 'Received', phone: 'Paid in', icon: '💷' },
  { key: 'cash', label: 'Cash', icon: '💰' },
  { key: 'getpaid', label: 'Get paid', icon: '💳' },
]

export default function Payments({ org, session, isAdmin }) {
  const isMobile = useIsMobile()
  const today = todayInLondon()
  const [view, setView] = useState('overview')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [charges, setCharges] = useState([])
  const [transactions, setTransactions] = useState([])
  const [children, setChildren] = useState([])
  const [sessions, setSessions] = useState([])
  const [staffMap, setStaffMap] = useState({})
  const [bank, setBank] = useState(null)
  const [connect, setConnect] = useState(null) // null while asking; { configured, account } after
  const [showNewCharge, setShowNewCharge] = useState(false)
  const [payDrawer, setPayDrawer] = useState(null) // { charge } | { childId } | { pickChild: true }
  const [openCharge, setOpenCharge] = useState(null)
  const [toast, setToast] = useState('')

  const showToast = useCallback(msg => { setToast(msg); setTimeout(() => setToast(''), 3200) }, [])

  const load = useCallback(async () => {
    if (!org?.id) return
    const results = await Promise.all([
      supabase.from('payment_charge_balances').select('*').eq('org_id', org.id).order('created_at', { ascending: false }),
      supabase.from('payment_transactions').select('*').eq('org_id', org.id).order('created_at', { ascending: false }),
      supabase.from('children').select('id, first_name, last_name, photo_url').eq('org_id', org.id).eq('active', true).order('first_name'),
      supabase.from('sessions').select('id, title, session_date').eq('org_id', org.id).order('session_date', { ascending: false }).limit(200),
      supabase.from('user_profiles').select('id, full_name').eq('org_id', org.id),
      // Missing until the migration is applied; the tab still works without it.
      supabase.from('org_payment_settings').select('*').eq('org_id', org.id).maybeSingle(),
    ])
    const [ch, tx, kids, sess, staff] = results.map(r => r.data || [])
    setLoadError(results[0].error || results[1].error ? 'Some payments could not be loaded. Refresh to try again.' : '')
    setCharges(ch); setTransactions(tx); setChildren(kids); setSessions(sess)
    const sm = {}
    for (const s of staff) sm[s.id] = s.full_name
    setStaffMap(sm)
    setBank(results[5].error ? null : results[5].data || null)
    setLoading(false)
  }, [org?.id])

  // Stripe: where the connected account stands, and any card payments that
  // finished since anyone last looked (there is no webhook).
  const checkStripe = useCallback(async () => {
    if (!org?.id) return
    const [{ data: st }, { data: rec }] = await Promise.all([stripeStatus(org.id), reconcileFees(org.id)])
    setConnect(st || { configured: false, unreachable: true })
    if (rec?.recorded) { showToast(rec.recorded === 1 ? '1 card payment came in' : `${rec.recorded} card payments came in`); load() }
  }, [org?.id, load, showToast])

  useEffect(() => { load() }, [load])
  useEffect(() => { checkStripe() }, [checkStripe])

  // Back from Stripe's onboarding: land on Get paid and tidy the address bar.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const back = params.get('stripe')
    if (back !== 'return' && back !== 'refresh') return
    setView('getpaid')
    if (back === 'refresh') showToast('That Stripe link ran out. Press Continue to carry on.')
    params.delete('stripe')
    const q = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}`)
  }, [showToast])

  const childMap = useMemo(() => Object.fromEntries(children.map(c => [c.id, c])), [children])
  const stats = useMemo(() => summary(charges, transactions, today), [charges, transactions, today])
  const cardsOn = !!(connect?.configured && connect?.account?.chargesEnabled)
  const needs = useMemo(() => needsYou({ charges, transactions, today, setup: connect ? { bank: hasBank(bank), cards: cardsOn } : null }), [charges, transactions, today, bank, cardsOn, connect])

  // Keep an open sheet showing fresh numbers after a save.
  const sheetCharge = openCharge ? charges.find(c => c.id === openCharge.id) || openCharge : null

  const heroBase = { minHeight: 46, padding: '0 16px', borderRadius: 13, border: '1.5px solid transparent', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, whiteSpace: 'nowrap' }
  const onHero = heroButtons(orgBrand(org), heroBase)

  const shared = { org, today, isMobile, isAdmin, charges, transactions, childMap, staffMap, onOpenCharge: setOpenCharge }

  return (
    <div style={{ padding: isMobile ? '14px 14px 28px' : '24px 28px 36px', boxSizing: 'border-box', width: '100%' }}>
      <OrgPageHero org={org} mobile={isMobile} title="Payments"
        subtitle="Trips, fees and kit: who has paid, who still owes, and a link families can pay by."
        label="Still to come in" detail={loading ? '…' : heroLine(stats)}
        actions={<>
          <button type="button" onClick={() => setShowNewCharge(true)} style={{ ...onHero.main, flex: isMobile ? 1 : undefined }}><Icon name="add" size={18} />New charge</button>
          <button type="button" onClick={() => setPayDrawer({ pickChild: true })} style={{ ...onHero.quiet, flex: isMobile ? 1 : undefined }}>Record a payment</button>
        </>} />

      <nav aria-label="Payment views" style={{ display: 'flex', gap: isMobile ? 2 : 4, padding: 4, borderRadius: 14, background: 'var(--surface2)', border: '1px solid var(--border)', marginBottom: 18, overflowX: 'auto', width: isMobile ? '100%' : 'fit-content', boxSizing: 'border-box' }}>
        {VIEWS.map(v => {
          const on = view === v.key
          const badge = v.key === 'overview' ? needs.length : v.key === 'cash' ? stats.cashCount : 0
          return (
            <button key={v.key} type="button" aria-current={on ? 'page' : undefined} onClick={() => setView(v.key)}
              style={{ flex: isMobile ? '1 0 auto' : undefined, minHeight: 40, padding: isMobile ? '0 6px' : '0 16px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: isMobile ? 12.5 : 13.5, fontWeight: 800, whiteSpace: 'nowrap',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: isMobile ? 4 : 7,
                background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--text)' : 'var(--text3)', boxShadow: on ? '0 1px 4px #0000001a' : 'none' }}>
              {!isMobile && <Icon name={v.icon} size={15} />}{isMobile ? v.phone || v.label : v.label}
              {badge > 0 && <span aria-label={`${badge} to look at`} style={{ minWidth: isMobile ? 16 : 18, height: isMobile ? 16 : 18, borderRadius: 9, padding: isMobile ? '0 4px' : '0 5px', boxSizing: 'border-box', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 11, fontWeight: 900, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{badge}</span>}
            </button>
          )
        })}
      </nav>

      {loadError && <Notice>{loadError}</Notice>}

      {loading ? (
        <div aria-busy="true" aria-label="Loading payments" style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1.7fr) minmax(0, 1fr)', gap: 18 }}>
          <div style={{ height: 320, borderRadius: 20, background: 'var(--surface2)' }} />
          <div style={{ height: 320, borderRadius: 20, background: 'var(--surface2)' }} />
        </div>
      ) : view === 'overview' ? (
        <PaymentsOverview {...shared} stats={stats} needs={needs} bank={bank} connect={connect}
          onNewCharge={() => setShowNewCharge(true)} onGoTo={setView} />
      ) : view === 'charges' ? (
        <ChargesView {...shared} onNewCharge={() => setShowNewCharge(true)} />
      ) : view === 'received' ? (
        <ReceivedView {...shared} session={session} onChanged={msg => { load(); showToast(msg) }} />
      ) : view === 'cash' ? (
        <CashView {...shared} onChanged={msg => { load(); showToast(msg) }} />
      ) : (
        <GetPaid org={org} isAdmin={isAdmin} isMobile={isMobile} bank={bank} connect={connect} session={session}
          onBankSaved={b => { setBank(b); showToast('Bank details saved') }} onRecheck={checkStripe} onConnectChanged={setConnect} />
      )}

      {showNewCharge && (
        <NewChargeModal org={org} session={session} children={children} sessions={sessions}
          onClose={() => setShowNewCharge(false)}
          onCreated={n => { load(); showToast(n === 1 ? 'Charge added' : `Charge added for ${n} people`) }} />
      )}

      {payDrawer && (payDrawer.pickChild ? (
        <PickPerson people={children} charges={charges} today={today} isMobile={isMobile} onClose={() => setPayDrawer(null)} onPick={id => setPayDrawer({ childId: id })} />
      ) : (
        <RecordPaymentDrawer org={org} session={session} charge={payDrawer.charge} childId={payDrawer.childId}
          onClose={() => setPayDrawer(null)} onRecorded={() => { load(); showToast('Payment recorded') }} />
      ))}

      {sheetCharge && (
        <ChargeSheet org={org} charge={sheetCharge} child={childMap[sheetCharge.child_id]} transactions={transactions} staffMap={staffMap}
          today={today} isMobile={isMobile} isAdmin={isAdmin} session={session} bank={bank} cardsOn={cardsOn}
          onClose={() => setOpenCharge(null)}
          onRecord={c => setPayDrawer({ charge: c })}
          onChanged={msg => { load(); if (msg) showToast(msg) }} />
      )}

      {toast && createPortal(
        <div role="status" style={{ position: 'fixed', bottom: isMobile ? 'calc(92px + env(safe-area-inset-bottom, 0px))' : 24, left: '50%', transform: 'translateX(-50%)', background: 'var(--text)', color: 'var(--surface)', padding: '11px 20px', borderRadius: 99, fontSize: 13.5, fontWeight: 800, zIndex: 10600, boxShadow: '0 12px 32px rgba(0,0,0,0.3)', maxWidth: 'calc(100vw - 32px)', textAlign: 'center' }}>
          {toast}
        </div>,
        document.body
      )}
    </div>
  )
}

// "Record a payment" without a charge in hand: pick who paid. People who owe
// something come first, with what they owe.
function PickPerson({ people, charges, today, isMobile, onClose, onPick }) {
  const [q, setQ] = useState('')
  const owed = useMemo(() => {
    const m = {}
    for (const c of charges) {
      if (['waived'].includes(c.computed_status) || c.status === 'waived') continue
      if (Number(c.remaining) > 0) m[c.child_id] = (m[c.child_id] || 0) + Number(c.remaining)
    }
    return m
  }, [charges])
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return people.filter(p => !s || personName(p).toLowerCase().includes(s))
      .sort((a, b) => (owed[b.id] ? 1 : 0) - (owed[a.id] ? 1 : 0))
      .slice(0, 100)
  }, [people, q, owed])
  return (
    <Sheet title="Who paid?" subtitle="People who owe something are at the top." onClose={onClose} isMobile={isMobile} labelledBy="pick-person">
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name" aria-label="Search by name" autoFocus style={{ ...field, marginBottom: 10 }} />
      {list.length === 0 && <div style={{ padding: 20, textAlign: 'center', color: 'var(--text3)', fontSize: 13.5 }}>Nobody matches "{q}".</div>}
      {list.map(p => (
        <button key={p.id} type="button" onClick={() => onPick(p.id)}
          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 54, padding: '6px 8px', borderRadius: 12, border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
          <Avatar child={p} size={36} />
          <span style={{ flex: 1, fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{personName(p)}</span>
          {owed[p.id] ? <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text2)' }}>owes £{owed[p.id].toFixed(2)}</span> : <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>nothing owed</span>}
        </button>
      ))}
    </Sheet>
  )
}

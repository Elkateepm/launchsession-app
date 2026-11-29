import React, { useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { dayInLondon } from '../../lib/today'
import { matches, money, status } from '../../lib/paymentsBoard'
import { PAYMENT_METHODS, fmtDate, methodLabel } from './paymentsShared'
import { card, brandBtn, quietBtn, smallBtn, field, SectionHead, ChargeRow, Empty, Notice, Avatar, personName, statusLabel } from './paymentsUi'

function Chips({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
      {options.map(o => {
        const on = value === o.value
        return (
          <button key={o.value} type="button" aria-pressed={on} onClick={() => onChange(o.value)}
            style={{ minHeight: 36, padding: '0 13px', borderRadius: 99, fontSize: 13, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, fontFamily: 'inherit',
              border: on ? '1.5px solid transparent' : '1.5px solid var(--border)', background: on ? 'var(--org-solid)' : 'var(--surface)', color: on ? 'var(--org-on-solid)' : 'var(--text2)' }}>
            {o.label}{o.count != null ? ` ${o.count}` : ''}
          </button>
        )
      })}
    </div>
  )
}

export function ChargesView({ today, charges, childMap, onOpenCharge, onNewCharge }) {
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('open')
  const counts = useMemo(() => {
    const c = { open: 0, overdue: 0, paid: 0, waived: 0, all: charges.length }
    for (const ch of charges) {
      const s = status(ch, today)
      if (['unpaid', 'part_paid', 'overdue'].includes(s)) c.open += 1
      if (s === 'overdue') c.overdue += 1
      if (s === 'paid' || s === 'refunded') c.paid += 1
      if (s === 'waived') c.waived += 1
    }
    return c
  }, [charges, today])
  const list = useMemo(() => charges.filter(c => {
    const s = status(c, today)
    const keep = filter === 'all' || (filter === 'open' && ['unpaid', 'part_paid', 'overdue'].includes(s)) || (filter === 'paid' && ['paid', 'refunded'].includes(s)) || s === filter
    return keep && matches(c, childMap[c.child_id], q)
  }), [charges, filter, q, childMap, today])

  if (!charges.length) {
    return <section style={card}><Empty icon="🧾" title="No charges yet" action={<button type="button" onClick={onNewCharge} style={brandBtn}><Icon name="add" size={16} />New charge</button>}>A charge is something someone owes: a trip, a term's fees, a kit order.</Empty></section>
  }
  return (
    <section aria-labelledby="pay-charges" style={card}>
      <SectionHead id="pay-charges" title="Charges" count={list.length} />
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name or what it's for" aria-label="Search charges" style={{ ...field, marginBottom: 10 }} />
      <Chips label="Show" value={filter} onChange={setFilter} options={[
        { value: 'open', label: 'Still owed', count: counts.open },
        { value: 'overdue', label: 'Overdue', count: counts.overdue },
        { value: 'paid', label: 'Paid', count: counts.paid },
        { value: 'waived', label: 'Waived', count: counts.waived },
        { value: 'all', label: 'All', count: counts.all },
      ]} />
      <div style={{ marginTop: 10 }}>
        {list.length === 0
          ? <Empty icon="🔍" title={q ? `Nothing matches "${q}"` : `No ${statusLabel(filter === 'open' ? 'unpaid' : filter).toLowerCase()} charges`} />
          : list.map(c => <ChargeRow key={c.id} charge={c} child={childMap[c.child_id]} today={today} onOpen={onOpenCharge} />)}
      </div>
    </section>
  )
}

export function ReceivedView({ charges, transactions, childMap, staffMap, onOpenCharge }) {
  const [method, setMethod] = useState('all')
  const chargeMap = useMemo(() => Object.fromEntries(charges.map(c => [c.id, c])), [charges])
  const used = useMemo(() => new Set(transactions.map(t => t.payment_method)), [transactions])
  const list = method === 'all' ? transactions : transactions.filter(t => t.payment_method === method)

  if (!transactions.length) {
    return <section style={card}><Empty icon="💷" title="Nothing received yet">Payments show here as you record them, and card payments arrive on their own.</Empty></section>
  }
  return (
    <section aria-labelledby="pay-received" style={card}>
      <SectionHead id="pay-received" title="Received" count={list.length} />
      <Chips label="Paid by" value={method} onChange={setMethod}
        options={[{ value: 'all', label: 'All' }, ...PAYMENT_METHODS.filter(m => used.has(m.key)).map(m => ({ value: m.key, label: m.label }))]} />
      <div style={{ marginTop: 10 }}>
        {list.map(t => {
          const child = childMap[t.child_id]
          const ch = chargeMap[t.charge_id]
          const refund = t.transaction_type === 'refund'
          return (
            <button key={t.id} type="button" onClick={() => ch && onOpenCharge(ch)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, padding: '8px 10px', borderRadius: 14, border: 'none', background: 'transparent', cursor: ch ? 'pointer' : 'default', textAlign: 'left', fontFamily: 'inherit' }}>
              <Avatar child={child} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{personName(child)}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {ch?.title || 'A charge that was removed'} · {methodLabel(t.payment_method)} · {fmtDate(t.payment_date)} · {t.recorded_by ? (staffMap[t.recorded_by] || 'Staff') : t.payment_method === 'card' ? 'paid online' : 'staff'}
                </span>
              </span>
              <span style={{ fontSize: 14.5, fontWeight: 900, color: refund ? 'var(--danger-text)' : 'var(--ok-text)', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{refund ? '−' : '+'}{money(t.amount)}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function CashView({ today, isMobile, transactions, childMap, staffMap, onChanged }) {
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const cash = transactions.filter(t => t.payment_method === 'cash' && t.transaction_type === 'payment')
  const waiting = cash.filter(t => !t.reconciled)
  // By the London day: slicing the UTC timestamp counted cash banked after
  // 11pm in summer as the next day's.
  const bankedToday = cash.filter(t => t.reconciled && dayInLondon(t.reconciled_at) === today)
  const total = list => list.reduce((s, t) => s + Number(t.amount), 0)

  const mark = async ids => {
    setBusy(ids.length > 1 ? 'all' : ids[0]); setError('')
    for (const id of ids) {
      const { error: err } = await supabase.rpc('reconcile_payment_transaction', { transaction_id: id })
      if (err) { setError(`That didn't save: ${err.message}`); break }
    }
    setBusy(null)
    onChanged(ids.length > 1 ? `${ids.length} cash payments marked as banked` : 'Marked as banked')
  }

  if (!cash.length) {
    return <section style={card}><Empty icon="💰" title="No cash taken yet">Cash payments you record show here until someone says they're banked.</Empty></section>
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text3)' }}>To bank</div>
          <div style={{ fontSize: isMobile ? 20 : 23, fontWeight: 900, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{money(total(waiting))}</div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', fontWeight: 600 }}>{waiting.length} {waiting.length === 1 ? 'payment' : 'payments'}</div>
        </div>
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text3)' }}>Banked today</div>
          <div style={{ fontSize: isMobile ? 20 : 23, fontWeight: 900, color: 'var(--ok-text)', fontVariantNumeric: 'tabular-nums' }}>{money(total(bankedToday))}</div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', fontWeight: 600 }}>{bankedToday.length} {bankedToday.length === 1 ? 'payment' : 'payments'}</div>
        </div>
      </div>
      <section aria-labelledby="pay-cash" style={card}>
        <SectionHead id="pay-cash" title="Cash to bank" count={waiting.length}
          action={waiting.length > 1 && <button type="button" disabled={!!busy} onClick={() => mark(waiting.map(t => t.id))} style={{ ...brandBtn, ...smallBtn }}>{busy === 'all' ? 'Saving…' : 'All banked'}</button>} />
        {error && <Notice>{error}</Notice>}
        {waiting.length === 0 ? <Empty icon="✅" title="All banked" /> : waiting.map(t => (
          <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 4px', borderTop: '1px solid var(--border-soft)' }}>
            <Avatar child={childMap[t.child_id]} size={34} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{money(t.amount)} from {childMap[t.child_id]?.first_name || 'someone'}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text3)' }}>Taken by {staffMap[t.recorded_by] || 'staff'} · {fmtDate(t.payment_date)}</div>
            </div>
            <button type="button" disabled={!!busy} onClick={() => mark([t.id])} style={{ ...quietBtn, ...smallBtn }}>{busy === t.id ? 'Saving…' : 'Banked'}</button>
          </div>
        ))}
      </section>
    </div>
  )
}

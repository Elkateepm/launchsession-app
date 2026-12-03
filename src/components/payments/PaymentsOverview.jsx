import React, { useMemo, useState } from 'react'
import Icon from '../../lib/icons'
import { dueWords, groupByItem, hasBank, money, status } from '../../lib/paymentsBoard'
import { chargeTypeLabel } from './paymentsShared'
import { card, brandBtn, quietBtn, smallBtn, softBtn, SectionHead, ChargeRow, Empty, ProgressBar, Sheet, Pill } from './paymentsUi'

export default function PaymentsOverview({ today, isMobile, charges, childMap, stats, needs, bank, connect, onOpenCharge, onNewCharge, onGoTo }) {
  const [openItem, setOpenItem] = useState(null)
  const items = useMemo(() => groupByItem(charges, today), [charges, today])

  if (!charges.length) {
    return (
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1.7fr) minmax(320px, 1fr)', gap: 18, alignItems: 'start' }}>
        <section style={{ ...card, padding: isMobile ? 20 : 30 }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display, inherit)', fontSize: isMobile ? 22 : 26, fontWeight: 900, color: 'var(--text)' }}>Nothing to collect yet</h2>
          <p style={{ margin: '6px 0 18px', fontSize: 14, color: 'var(--text3)', maxWidth: 520, lineHeight: 1.55 }}>
            Add a charge for a trip, a term's fees or a kit order. Everyone it's for gets a pay link, and you'll see who has paid as it comes in.
          </p>
          <button type="button" onClick={onNewCharge} style={{ ...brandBtn, minHeight: 46 }}><Icon name="add" size={16} />Add the first charge</button>
        </section>
        <GetPaidCard bank={bank} connect={connect} onGoTo={onGoTo} />
      </div>
    )
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1.75fr) minmax(320px, 1fr)', gap: 18, alignItems: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0, order: isMobile ? 2 : 1 }}>
        <Stats stats={stats} isMobile={isMobile} />
        <section aria-labelledby="pay-items" style={card}>
          <SectionHead id="pay-items" title="What you're collecting" count={items.length}
            action={<button type="button" onClick={() => onGoTo('charges')} style={{ ...quietBtn, ...smallBtn }}>Every charge</button>} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {items.slice(0, 12).map(g => <ItemRow key={g.key} item={g} today={today} onOpen={() => g.count === 1 ? onOpenCharge(g.charges[0]) : setOpenItem(g.key)} />)}
          </div>
          {items.length > 12 && <button type="button" onClick={() => onGoTo('charges')} style={{ ...softBtn, width: '100%', marginTop: 10 }}>See all {items.length}</button>}
        </section>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0, order: isMobile ? 1 : 2 }}>
        <NeedsYou needs={needs} childMap={childMap} today={today} onOpenCharge={onOpenCharge} onGoTo={onGoTo} />
        <GetPaidCard bank={bank} connect={connect} onGoTo={onGoTo} />
      </div>

      {openItem && (() => {
        const g = items.find(i => i.key === openItem)
        if (!g) return null
        const sorted = [...g.charges].sort((a, b) => rank(status(a, today)) - rank(status(b, today)))
        return (
          <Sheet title={g.title} subtitle={`${chargeTypeLabel(g.charge_type)} · ${g.paid} of ${g.counted} paid · ${money(g.outstanding)} still to come`} onClose={() => setOpenItem(null)} isMobile={isMobile} labelledBy="pay-item">
            <div style={{ marginBottom: 14 }}><ProgressBar value={g.progress} late={g.late > 0} /></div>
            {sorted.map(c => <ChargeRow key={c.id} charge={c} child={childMap[c.child_id]} today={today} showTitle={false} onOpen={ch => { setOpenItem(null); onOpenCharge(ch) }} />)}
          </Sheet>
        )
      })()}
    </div>
  )
}

const rank = s => ({ overdue: 0, part_paid: 1, unpaid: 2, paid: 3, refunded: 4, waived: 5 }[s] ?? 6)

function Stats({ stats, isMobile }) {
  const tiles = [
    { label: 'Still to come in', value: money(stats.outstanding), note: stats.owingCount ? `${stats.owingCount} ${stats.owingCount === 1 ? 'person' : 'people'}` : 'All paid up' },
    { label: 'Overdue', value: money(stats.overdue), note: stats.lateCount ? `${stats.lateCount} ${stats.lateCount === 1 ? 'person' : 'people'}` : 'Nobody late', late: stats.overdue > 0 },
    { label: 'In this month', value: money(stats.thisMonth), note: 'after refunds' },
    { label: 'Cash to bank', value: money(stats.cashToBank), note: stats.cashCount ? `${stats.cashCount} not banked` : 'All banked' },
  ]
  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
      {tiles.map(t => (
        <div key={t.label} style={{ ...card, padding: isMobile ? 14 : 16 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text3)' }}>{t.label}</div>
          <div style={{ fontSize: isMobile ? 20 : 23, fontWeight: 900, color: t.late ? 'var(--danger-text)' : 'var(--text)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{t.value}</div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', fontWeight: 600, marginTop: 2 }}>{t.note}</div>
        </div>
      ))}
    </div>
  )
}

function ItemRow({ item, today, onOpen }) {
  const late = item.late > 0
  return (
    <button type="button" onClick={onOpen}
      style={{ display: 'block', width: '100%', padding: '12px 10px', borderRadius: 14, border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', boxSizing: 'border-box' }}
      onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface2)' }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
      <span style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 4 }}>
        <span style={{ fontSize: 14.5, fontWeight: 900, color: 'var(--text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.title}</span>
        <span style={{ fontSize: 13, fontWeight: 800, color: item.done ? 'var(--ok-text)' : 'var(--text2)', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
          {item.done ? 'All paid' : `${money(item.outstanding)} to come`}
        </span>
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text3)', marginBottom: 8, flexWrap: 'wrap' }}>
        <span>{chargeTypeLabel(item.charge_type)}</span>
        <span aria-hidden="true">·</span>
        <span>{item.counted === 1 ? (item.paid ? 'Paid' : '1 person') : `${item.paid} of ${item.counted} paid`}</span>
        {item.due_date && !item.done && <><span aria-hidden="true">·</span><span style={{ color: late ? 'var(--danger-text)' : undefined, fontWeight: late ? 800 : 500 }}>{late ? `${item.late} overdue` : dueWords(item.due_date, today)}</span></>}
      </span>
      <ProgressBar value={item.progress} late={late} />
    </button>
  )
}

const NEED_COPY = {
  overdue: { icon: '⏰', tone: 'danger' },
  overpaid: { icon: '⚠️', tone: 'warn' },
  due_soon: { icon: '📅', tone: 'info' },
  cash: { icon: '💰', tone: 'info' },
  setup: { icon: '💳', tone: 'info' },
}

function NeedsYou({ needs, childMap, today, onOpenCharge, onGoTo }) {
  const [all, setAll] = useState(false)
  const shown = all ? needs : needs.slice(0, 6)
  return (
    <section aria-labelledby="pay-needs" style={card}>
      <SectionHead id="pay-needs" title="Needs you" count={needs.length || null} />
      {needs.length === 0 ? (
        <Empty icon="✅" title="Nothing to chase">Nobody is overdue and nothing is waiting to be banked.</Empty>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {shown.map(n => {
            const meta = NEED_COPY[n.kind]
            const child = n.charge ? childMap[n.charge.child_id] : null
            const who = child ? child.first_name : 'Someone'
            const text = {
              overdue: [`${who} owes ${money(n.amount)}`, `${n.charge?.title} · ${dueWords(n.charge?.due_date, today)}`],
              overpaid: [`${who} paid ${money(n.amount)} too much`, `${n.charge?.title} · refund it, or keep it towards something else`],
              due_soon: [`${who}: ${money(n.amount)} ${dueWords(n.charge?.due_date, today).toLowerCase()}`, `${n.charge?.title} · nothing paid yet`],
              cash: [`${money(n.amount)} cash to bank`, `${n.count} ${n.count === 1 ? 'payment' : 'payments'} nobody has marked as banked`],
              setup: ['Tell families how to pay you', 'Add your bank details, or connect Stripe for cards'],
            }[n.kind]
            const go = n.charge ? () => onOpenCharge(n.charge) : () => onGoTo(n.kind === 'cash' ? 'cash' : 'getpaid')
            return (
              <button key={n.key} type="button" onClick={go}
                style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 58, padding: '8px 12px', borderRadius: 14, border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', boxSizing: 'border-box' }}>
                <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 11, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  background: meta.tone === 'danger' ? 'var(--danger-bg)' : meta.tone === 'warn' ? 'var(--warn-bg)' : 'var(--org-tint, var(--surface2))',
                  color: meta.tone === 'danger' ? 'var(--danger-text)' : meta.tone === 'warn' ? 'var(--warn-text)' : 'var(--org-ink, var(--text2))' }}><Icon name={meta.icon} size={17} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{text[0]}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text[1]}</span>
                </span>
                <Icon name="▸" size={14} style={{ color: 'var(--text-faint)' }} />
              </button>
            )
          })}
          {needs.length > 6 && <button type="button" onClick={() => setAll(a => !a)} style={{ ...quietBtn, ...smallBtn }}>{all ? 'Show fewer' : `Show all ${needs.length}`}</button>}
        </div>
      )}
    </section>
  )
}

function GetPaidCard({ bank, connect, onGoTo }) {
  const bankOn = hasBank(bank)
  const acct = connect?.account
  const cards = connect == null ? { tone: 'muted', text: 'Checking…' }
    : !connect.configured ? { tone: 'muted', text: 'Not available yet' }
    : acct?.chargesEnabled ? { tone: 'ok', text: 'Taking cards' }
    : acct ? { tone: 'warn', text: 'Finish setting up' }
    : { tone: 'muted', text: 'Not connected' }
  return (
    <section aria-labelledby="pay-getpaid" style={card}>
      <SectionHead id="pay-getpaid" title="How families pay" />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
        <Line icon="💷" title="Bank transfer" note="Shown first on every pay link" pill={<Pill tone={bankOn ? 'ok' : 'muted'}>{bankOn ? 'Details added' : 'No details yet'}</Pill>} />
        <Line icon="💳" title="Card, through Stripe" note="Paid straight into your own Stripe account" pill={<Pill tone={cards.tone}>{cards.text}</Pill>} />
      </div>
      <button type="button" onClick={() => onGoTo('getpaid')} style={{ ...(bankOn && acct?.chargesEnabled ? quietBtn : brandBtn), width: '100%' }}>{bankOn && acct?.chargesEnabled ? 'Change how you get paid' : 'Set up how you get paid'}</button>
    </section>
  )
}

function Line({ icon, title, note, pill }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 11, background: 'var(--org-tint, var(--surface2))', color: 'var(--org-ink, var(--text2))', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name={icon} size={17} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)' }}>{note}</span>
      </span>
      {pill}
    </div>
  )
}

import React, { useState } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { todayInLondon } from '../../lib/today'
import { dueWords, money, payLink, refundable, status } from '../../lib/paymentsBoard'
import { chargeTypeLabel, fmtDate, methodLabel } from './paymentsShared'
import { Sheet, StatusPill, Avatar, personName, brandBtn, quietBtn, dangerBtn, smallBtn, field, Notice } from './paymentsUi'

// One charge: what's owed, what came in, the family's pay link, and the
// things staff do to it (record, refund, waive).
export default function ChargeSheet({ org, charge, child, transactions, staffMap, today, isMobile, isAdmin, session, bank, cardsOn, onClose, onRecord, onChanged }) {
  const [mode, setMode] = useState(null) // null | 'waive' | { refund: tx }
  const [copied, setCopied] = useState(false)
  const s = status(charge, today)
  const open = ['unpaid', 'part_paid', 'overdue'].includes(s)
  const history = transactions.filter(t => t.charge_id === charge.id)
  const link = charge.pay_token ? payLink(window.location.origin, charge.pay_token) : null
  const firstName = child?.first_name || ''
  const message = link
    ? `Hi, this is ${org?.name || 'us'}. ${money(charge.remaining)} is due for ${charge.title}${firstName ? ` (${firstName})` : ''}. You can pay here: ${link}`
    : ''

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { window.prompt('Copy this link', link) }
  }
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: charge.title, text: message }) } catch { /* closed */ }
    } else copy()
  }

  return (
    <Sheet title={charge.title} subtitle={`${chargeTypeLabel(charge.charge_type)} · ${charge.due_date ? dueWords(charge.due_date, today) : 'No due date'}`} onClose={onClose} isMobile={isMobile} labelledBy="charge-sheet"
      footer={open ? <>
        <button type="button" onClick={() => onRecord(charge)} style={{ ...brandBtn, flex: 1, minHeight: 46 }}><Icon name="✓" size={16} />Record a payment</button>
        {isAdmin && <button type="button" onClick={() => setMode('waive')} style={{ ...quietBtn, minHeight: 46 }}>Waive</button>}
      </> : null}>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <Avatar child={child} size={44} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15.5, fontWeight: 900, color: 'var(--text)' }}>{personName(child)}</div>
          <StatusPill charge={charge} today={today} style={{ marginTop: 4 }} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 18 }}>
        {[['Charged', money(charge.amount)], ['Paid', money(charge.paid_amount)], [s === 'waived' ? 'Waived' : 'Left to pay', money(s === 'waived' ? 0 : charge.remaining)]].map(([k, v], i) => (
          <div key={k} style={{ background: 'var(--surface2)', borderRadius: 14, padding: '10px 12px' }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text3)' }}>{k}</div>
            <div style={{ fontSize: 17, fontWeight: 900, color: i === 2 && s === 'overdue' ? 'var(--danger-text)' : 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{v}</div>
          </div>
        ))}
      </div>

      {s === 'waived' && <Notice tone="info">Waived{charge.waived_at ? ` on ${fmtDate(charge.waived_at)}` : ''}{charge.waived_by && staffMap[charge.waived_by] ? ` by ${staffMap[charge.waived_by]}` : ''}{charge.waiver_reason ? `: ${charge.waiver_reason}` : '.'}</Notice>}
      {charge.description && <p style={{ margin: '0 0 16px', fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.5 }}>{charge.description}</p>}

      {mode === 'waive' && <WaiveForm charge={charge} session={session} onCancel={() => setMode(null)} onDone={() => { setMode(null); onChanged('Charge waived') }} />}
      {mode?.refund && <RefundForm tx={mode.refund} charge={charge} session={session} onCancel={() => setMode(null)} onDone={() => { setMode(null); onChanged('Refund recorded') }} />}

      {open && link && (
        <section aria-labelledby="pay-link-h" style={{ border: '1px solid var(--org-border, var(--border))', background: 'var(--org-tint, var(--surface2))', borderRadius: 16, padding: 14, marginBottom: 18 }}>
          <h3 id="pay-link-h" style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 900, color: 'var(--org-ink, var(--text))', display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="🔗" size={15} />Pay link</h3>
          <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.5 }}>
            Send this to {firstName ? `${firstName}'s family` : 'the family'}. It shows {bank ? 'your bank details first' : 'what they owe'}{cardsOn ? ', with paying by card as the other option' : ''}.
            {!bank && !cardsOn && ' Add your bank details in Get paid so the link tells them how to pay.'}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={copy} style={{ ...brandBtn, ...smallBtn, minHeight: 40 }}><Icon name={copied ? '✓' : '📎'} size={14} />{copied ? 'Copied' : 'Copy link'}</button>
            <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" style={{ ...quietBtn, ...smallBtn, minHeight: 40, textDecoration: 'none' }}><Icon name="💬" size={14} />WhatsApp</a>
            {typeof navigator !== 'undefined' && navigator.share && <button type="button" onClick={share} style={{ ...quietBtn, ...smallBtn, minHeight: 40 }}><Icon name="📡" size={14} />Share</button>}
            <a href={link} target="_blank" rel="noreferrer" style={{ ...quietBtn, ...smallBtn, minHeight: 40, textDecoration: 'none' }}>Preview</a>
          </div>
        </section>
      )}

      <h3 style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 900, color: 'var(--text)' }}>What's come in</h3>
      {history.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--text3)', padding: '6px 0 4px' }}>Nothing yet.</div>
      ) : history.map(t => {
        const refund = t.transaction_type === 'refund'
        const canRefund = !refund && refundable(t, charge) > 0
        return (
          <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px solid var(--border-soft)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: refund ? 'var(--danger-text)' : 'var(--text)' }}>{refund ? `Refund −${money(t.amount)}` : `${money(t.amount)} · ${methodLabel(t.payment_method)}`}</div>
              <div style={{ fontSize: 12, color: 'var(--text3)' }}>
                {fmtDate(t.payment_date)} · {t.recorded_by ? (staffMap[t.recorded_by] || 'Staff') : t.payment_method === 'card' ? 'Paid online' : 'Staff'}
                {t.reference ? ` · ${t.reference}` : ''}
              </div>
            </div>
            {canRefund && <button type="button" onClick={() => setMode({ refund: t })} style={{ ...quietBtn, ...smallBtn }}>Refund</button>}
          </div>
        )
      })}
    </Sheet>
  )
}

function WaiveForm({ charge, session, onCancel, onDone }) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setSaving(true); setError('')
    const { error: err } = await supabase.from('payment_charges').update({
      status: 'waived', waived_by: session?.user?.id, waived_at: new Date().toISOString(), waiver_reason: reason.trim() || null,
    }).eq('id', charge.id)
    setSaving(false)
    // Used to fail silently and leave the dialog open with no word.
    if (err) setError(`That didn't save: ${err.message}`)
    else onDone()
  }
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 16, padding: 14, marginBottom: 18 }}>
      <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--text)', marginBottom: 4 }}>Waive {money(charge.remaining)}?</div>
      <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 10 }}>Nobody will be asked for it again. It stays on record with your reason.</div>
      <textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="Why (for example, hardship fund)" aria-label="Reason for waiving" style={{ ...field, minHeight: 64, resize: 'vertical', marginBottom: 10 }} />
      {error && <Notice>{error}</Notice>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={onCancel} style={{ ...quietBtn, flex: 1 }}>Keep it</button>
        <button type="button" onClick={save} disabled={saving} style={{ ...dangerBtn, flex: 1, opacity: saving ? 0.6 : 1 }}>{saving ? 'Waiving…' : 'Waive it'}</button>
      </div>
    </div>
  )
}

function RefundForm({ tx, charge, session, onCancel, onDone }) {
  const max = refundable(tx, charge)
  const [amount, setAmount] = useState(String(max))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const card = tx.payment_method === 'card' && !tx.recorded_by
  const save = async () => {
    const amt = Math.round(parseFloat(amount) * 100) / 100
    if (!amt || amt <= 0 || amt > max) { setError(`Enter an amount up to ${money(max)}.`); return }
    setSaving(true); setError('')
    const { error: err } = await supabase.from('payment_transactions').insert({
      org_id: tx.org_id, charge_id: tx.charge_id, child_id: tx.child_id, amount: amt, payment_method: tx.payment_method,
      payment_date: todayInLondon(), reference: `Refund of ${tx.reference || tx.id.slice(0, 8)}`,
      transaction_type: 'refund', recorded_by: session?.user?.id,
    })
    setSaving(false)
    if (err) setError(`That didn't save: ${err.message}`)
    else onDone()
  }
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 16, padding: 14, marginBottom: 18 }}>
      <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--text)', marginBottom: 4 }}>Record a refund</div>
      <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 10, lineHeight: 1.5 }}>
        {card ? 'This was paid by card. Give the money back in your Stripe dashboard first, then record it here so the balance is right.' : 'This records money you have given back. The original payment stays on record.'}
      </div>
      <label style={{ display: 'block', fontSize: 12, fontWeight: 800, color: 'var(--text3)', marginBottom: 6 }} htmlFor="refund-amt">Amount (up to {money(max)})</label>
      <input id="refund-amt" type="number" inputMode="decimal" step="0.01" min="0" max={max} value={amount} onChange={e => setAmount(e.target.value)} style={{ ...field, marginBottom: 10 }} />
      {error && <Notice>{error}</Notice>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={onCancel} style={{ ...quietBtn, flex: 1 }}>Cancel</button>
        <button type="button" onClick={save} disabled={saving} style={{ ...dangerBtn, flex: 1, opacity: saving ? 0.6 : 1 }}>{saving ? 'Saving…' : 'Record refund'}</button>
      </div>
    </div>
  )
}

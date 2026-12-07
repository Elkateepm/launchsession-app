import React, { useMemo, useRef, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { LS, useRowAtEnd, rowFade } from '../fundraisingShared'
import { buildLedgerCsv, downloadCsv } from '../../../lib/giftAid'
import { sendDonorEmail } from '../../../lib/fundraisingClient'
import StepUpConfirm from '../StepUpConfirm'
import { todayInLondon } from '../../../lib/today'
import OrbitIcon from '../../orbit/OrbitIcon'
import { useIsMobile } from '../../../hooks/useIsMobile'

const money = (n) => `£${Number(n || 0).toFixed(2)}`
const field = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }
const ghost = { minHeight: 44, padding: '8px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }
const pill = (bg, color) => ({ display: 'inline-block', padding: '2px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 800, background: bg, color })

const FILTERS = [
  ['all', 'All gifts'], ['online', 'Online'], ['offline', 'Offline'], ['gift_aid', 'Gift Aid'],
  ['awaiting_payout', 'Awaiting payout'], ['refunded', 'Refunded'], ['unthanked', 'Unthanked'],
]
const CLAIM_LABEL = {
  not_claimed: null, in_batch: 'In claim batch', claimed: 'Claimed', adjustment_needed: 'Claim needs adjusting',
}

// The donation ledger: every gift in one list, with the corrections money
// needs (refund, correct, move, void) behind step-up confirmation and the
// audit log. Admins only — managers see aggregates, never donor rows.
export default function DonationsLedger({ org, session, campaigns = [], donations = [], supportersById = {}, declarationsById = {}, campaignFilter, onChanged }) {
  const isMobile = useIsMobile()
  const [filter, setFilter] = useState('all')
  const filterRowRef = useRef(null)
  const filterAtEnd = useRowAtEnd(filterRowRef, isMobile)
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [stepUp, setStepUp] = useState(null)
  const [correcting, setCorrecting] = useState(null)

  const campaignName = (id) => campaigns.find(c => c.id === id)?.name || 'Campaign'
  const net = (d) => Number(d.amount || 0) - Number(d.refunded_amount || 0) - Number(d.fee_amount || 0)

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return donations.filter(d => {
      if (campaignFilter && d.campaign_id !== campaignFilter) return false
      if (filter === 'online' && d.source !== 'online') return false
      if (filter === 'offline' && d.source === 'online') return false
      if (filter === 'gift_aid' && !d.gift_aid) return false
      if (filter === 'awaiting_payout' && d.payout_status !== 'awaiting_payout') return false
      if (filter === 'refunded' && !(d.refunded_amount > 0)) return false
      if (filter === 'unthanked' && (d.thank_you_sent_at || !d.supporter_id || !supportersById[d.supporter_id]?.email)) return false
      if (q && !`${d.donor_name || ''} ${d.reference || ''} ${d.donation_date || ''}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [donations, filter, search, campaignFilter, supportersById])
  const filteredTotal = rows.filter(d => ['paid', 'recorded', 'partially_refunded'].includes(d.status)).reduce((s, d) => s + net(d), 0)

  const run = async (key, fn) => {
    setBusy(key); setError(''); setNotice('')
    try { await fn(); if (onChanged) await onChanged() } catch (e) { setError(e.message || 'That did not work. Please try again.') }
    setBusy('')
  }

  const thank = (d) => run(`thank-${d.id}`, async () => { await sendDonorEmail('thank_you', d.id, session); setNotice('Thank-you sent.') })
  const receipt = (d) => run(`receipt-${d.id}`, async () => { await sendDonorEmail('receipt', d.id, session); setNotice('Receipt sent.') })
  const reconcile = (d) => run(`rec-${d.id}`, async () => {
    const { error: err } = await supabase.from('fundraising_donations').update({ payout_status: 'reconciled', updated_at: new Date().toISOString() }).eq('id', d.id)
    if (err) throw err
    await supabase.rpc('log_fundraising_action', { p_action: 'payout_reconciled', p_entity_type: 'donation', p_entity_id: d.id })
    setNotice('Marked as reconciled against its payout.')
  })

  const exportCsv = () => setStepUp({
    title: 'Export the donation ledger?',
    body: 'The export contains donor names and references. Keep it somewhere private.',
    confirmLabel: 'Export ledger',
    action: async () => {
      downloadCsv(`donations-${todayInLondon()}.csv`, buildLedgerCsv(rows))
      await supabase.rpc('log_fundraising_action', { p_action: 'ledger_exported', p_entity_type: 'organisation', p_entity_id: org.id, p_after: { rows: rows.length } })
      setNotice('Ledger exported.')
    },
  })

  const applyCorrection = () => {
    const { donation, action, amount, reason, campaignId } = correcting
    if (!reason.trim()) { setError('A reason is required so the audit trail explains this change.'); return }
    setStepUp({
      title: action === 'refund' ? 'Refund this donation?' : action === 'void' ? 'Void this donation?' : 'Correct this donation?',
      body: 'Campaign totals update automatically. The change and your reason are written to the audit log.',
      confirmLabel: 'Confirm',
      action: async () => {
        if (donation.source === 'online' && action === 'refund') {
          const res = await fetch('/api/create-checkout-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
            body: JSON.stringify({ action: 'donation_refund', org_id: org.id, donation_id: donation.id, amount: Number(amount), reason: reason.trim() }),
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(data.error || 'The refund could not be issued.')
          setCorrecting(null)
          setNotice('Refund issued through Stripe.')
          if (onChanged) await onChanged()
          return
        }
        const { error: err } = await supabase.rpc('fundraising_correct_donation', {
          p_donation_id: donation.id, p_action: action, p_reason: reason.trim(),
          p_amount: action === 'void' ? null : Number(amount), p_campaign_id: action === 'move_campaign' ? campaignId : null,
        })
        if (err) throw err
        setCorrecting(null)
        setNotice('Donation updated.')
        if (onChanged) await onChanged()
      },
    })
  }

  return (
    <div>
      {/* Inline styles cannot hide a scrollbar in WebKit; the mobile row
          still swipes sideways, it just does not show a track. */}
      <style>{'.ls-ledger-row::-webkit-scrollbar{display:none}'}</style>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <div style={isMobile ? { position: 'relative', flex: '1 1 100%', minWidth: 0, margin: '0 -12px' } : { display: 'contents' }}>
        <div ref={filterRowRef} className={isMobile ? 'ls-ledger-row' : undefined} style={isMobile ? {
          display: 'flex', gap: 6, flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none',
          padding: '2px 12px 6px', minWidth: 0,
        } : { display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1 }}>
          {FILTERS.map(([k, text]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
              style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: `1.5px solid ${filter === k ? LS.primary : 'var(--border)'}`, background: filter === k ? LS.primary : 'var(--surface)', color: filter === k ? '#fff' : 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', ...(isMobile ? { flex: '0 0 auto', whiteSpace: 'nowrap' } : null) }}>
              {text}
            </button>
          ))}
        </div>
        {isMobile && <div aria-hidden="true" style={rowFade(filterAtEnd)} />}
        </div>
        <button type="button" style={ghost} onClick={exportCsv}>Export CSV</button>
      </div>
      <input style={{ ...field, marginBottom: 10 }} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search donor, reference or date…" aria-label="Search donations" />
      <div style={{ fontSize: 13.5, color: 'var(--text2)', marginBottom: 10 }}>{rows.length} gift{rows.length === 1 ? '' : 's'} · {money(filteredTotal)} net</div>
      {error && <div role="alert" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, marginBottom: 10 }}>{error}</div>}
      {notice && <div role="status" style={{ background: 'var(--ok-bg)', color: 'var(--ok-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, marginBottom: 10 }}>{notice}</div>}
      {!rows.length && <div style={{ background: 'var(--surface)', border: '1px dashed var(--border)', borderRadius: 14, padding: 20, color: 'var(--text2)', fontSize: 14 }}><OrbitIcon name="searching" size={34} float style={{ display: 'block', marginBottom: 8 }} />No gifts match. Record a donation and it will appear here straight away.</div>}
      {rows.map(d => {
        const supporter = supportersById[d.supporter_id]
        const declaration = declarationsById[d.gift_aid_declaration_id]
        const canThank = d.supporter_id && supporter?.email && !d.thank_you_sent_at && !supporter.do_not_contact
        return (
          <div key={d.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 14, marginBottom: 10 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{d.anonymous ? 'Anonymous' : (d.donor_name || 'Anonymous')}</div>
                <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 2 }}>
                  {d.donation_date} · {campaignName(d.campaign_id)} · {d.payment_method || 'recorded'}{d.reference ? ` · ${d.reference}` : ''}{d.source === 'import' ? ' · imported' : ''}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  <span style={pill('var(--surface-hover)', 'var(--text2)')}>{d.source === 'online' ? 'Online' : 'Offline'}</span>
                  {d.status === 'refunded' && <span style={pill('var(--surface-hover)', 'var(--text2)')}>Refunded</span>}
                  {d.status === 'partially_refunded' && <span style={pill('var(--warn-bg)', 'var(--warn-text)')}>Part refunded</span>}
                  {d.status === 'cancelled' && <span style={pill('var(--danger-bg)', 'var(--danger-text)')}>Void</span>}
                  {d.gift_aid && <span style={pill(declaration ? 'var(--ok-bg)' : 'var(--warn-bg)', declaration ? 'var(--ok-text)' : 'var(--warn-text)')}>{declaration ? 'Gift Aid · declaration on file' : 'Gift Aid · declaration needed'}</span>}
                  {d.gift_aid && CLAIM_LABEL[d.gift_aid_claim_status] && <span style={pill('var(--surface-hover)', 'var(--text2)')}>{CLAIM_LABEL[d.gift_aid_claim_status]}</span>}
                  {d.payout_status === 'awaiting_payout' && <span style={pill('var(--warn-bg)', 'var(--warn-text)')}>Awaiting payout</span>}
                  {d.receipt_sent_at && <span style={pill('var(--surface-hover)', 'var(--text2)')}>Receipt sent</span>}
                  {d.thank_you_sent_at && <span style={pill('var(--ok-bg)', 'var(--ok-text)')}>Thanked</span>}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text)' }}>{money(net(d))}</div>
                {d.refunded_amount > 0 && <div style={{ fontSize: 12, color: 'var(--text2)' }}>{money(d.amount)} − {money(d.refunded_amount)} refunded</div>}
                {d.fee_amount > 0 && <div style={{ fontSize: 12, color: 'var(--text2)' }}>fee {money(d.fee_amount)}</div>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              {canThank && <button type="button" style={ghost} disabled={busy === `thank-${d.id}`} onClick={() => thank(d)}>{busy === `thank-${d.id}` ? 'Sending…' : 'Send thank-you'}</button>}
              {d.supporter_id && supporter?.email && !d.receipt_sent_at && <button type="button" style={ghost} disabled={busy === `receipt-${d.id}`} onClick={() => receipt(d)}>Send receipt</button>}
              {d.payout_status === 'awaiting_payout' && <button type="button" style={ghost} disabled={busy === `rec-${d.id}`} onClick={() => reconcile(d)}>Mark payout reconciled</button>}
              {d.status !== 'cancelled' && d.status !== 'refunded' && <button type="button" style={ghost} onClick={() => setCorrecting({ donation: d, action: 'refund', amount: '', reason: '', campaignId: d.campaign_id })}>Refund</button>}
              {d.status !== 'cancelled' && <button type="button" style={ghost} onClick={() => setCorrecting({ donation: d, action: 'correct_amount', amount: d.amount, reason: '', campaignId: d.campaign_id })}>Correct</button>}
            </div>
            {correcting?.donation.id === d.id && (
              <div style={{ marginTop: 12, border: '1.5px solid var(--border)', borderRadius: 12, padding: 14 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                  {[['refund', 'Refund'], ['correct_amount', 'Correct amount'], ['move_campaign', 'Move campaign'], ['void', 'Void']].map(([k, text]) => (
                    <button key={k} type="button" onClick={() => setCorrecting({ ...correcting, action: k })} aria-pressed={correcting.action === k}
                      style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: `1.5px solid ${correcting.action === k ? LS.primary : 'var(--border)'}`, background: correcting.action === k ? LS.primary : 'var(--surface)', color: correcting.action === k ? '#fff' : 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                      {text}
                    </button>
                  ))}
                </div>
                {correcting.action === 'refund' && <input style={{ ...field, marginBottom: 8 }} inputMode="decimal" placeholder="Refund amount (£)" value={correcting.amount} onChange={e => setCorrecting({ ...correcting, amount: e.target.value })} aria-label="Refund amount" />}
                {correcting.action === 'correct_amount' && <input style={{ ...field, marginBottom: 8 }} inputMode="decimal" placeholder="Correct amount (£)" value={correcting.amount} onChange={e => setCorrecting({ ...correcting, amount: e.target.value })} aria-label="Correct amount" />}
                {correcting.action === 'move_campaign' && (
                  <select style={{ ...field, marginBottom: 8 }} value={correcting.campaignId} onChange={e => setCorrecting({ ...correcting, campaignId: e.target.value })} aria-label="Move to campaign">
                    {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
                <input style={field} placeholder="Reason (kept in the audit log)" value={correcting.reason} onChange={e => setCorrecting({ ...correcting, reason: e.target.value })} aria-label="Reason" />
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <button type="button" style={{ minHeight: 44, padding: '10px 18px', borderRadius: 10, border: 'none', background: LS.primary, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }} onClick={applyCorrection}>Continue</button>
                  <button type="button" style={ghost} onClick={() => setCorrecting(null)}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        )
      })}
      {stepUp && <StepUpConfirm title={stepUp.title} body={stepUp.body} confirmLabel={stepUp.confirmLabel} onClose={() => setStepUp(null)} onConfirm={stepUp.action} />}
    </div>
  )
}

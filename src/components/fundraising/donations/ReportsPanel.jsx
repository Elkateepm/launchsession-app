import React, { useMemo, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { LS } from '../fundraisingShared'
import { todayInLondon } from '../../../lib/today'
import StepUpConfirm from '../StepUpConfirm'
import OrbitIcon from '../../orbit/OrbitIcon'

const money = (n) => `£${Number(n || 0).toFixed(2)}`
const btn = { minHeight: 44, padding: '10px 18px', borderRadius: 10, border: 'none', background: LS.primary, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }
const ghost = { ...btn, background: 'var(--surface)', color: 'var(--text)', border: '1.5px solid var(--border)', fontWeight: 700 }
const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 16, marginBottom: 12 }
const field = { minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }

function downloadCsv(name, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const blob = new Blob([rows.map(r => r.map(esc).join(',')).join('\n')], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  URL.revokeObjectURL(url)
}

// Trustee-ready inputs and the month-end export. Admins see donor-level
// exports (step-up + audit); managers see the same totals without donor
// rows, built from aggregates and the grants pipeline.
export default function ReportsPanel({ org, donations = [], campaigns = [], applications = [], aggregates, caps }) {
  const [month, setMonth] = useState(todayInLondon().slice(0, 7))
  const [error] = useState('')
  const [notice, setNotice] = useState('')
  const [stepUp, setStepUp] = useState(null)
  const [busy, setBusy] = useState(false)

  const summary = useMemo(() => {
    const paid = donations.filter(d => d.status !== 'refunded')
    const gross = paid.reduce((s, d) => s + Number(d.amount || 0) - Number(d.refunded_amount || 0), 0)
    const net = paid.reduce((s, d) => s + Number(d.net_amount ?? d.amount ?? 0), 0)
    const restricted = {}
    const campaignById = {}
    campaigns.forEach(c => { campaignById[c.id] = c })
    paid.forEach(d => {
      const label = campaignById[d.campaign_id]?.restricted_fund_label
      if (label) restricted[label] = (restricted[label] || 0) + Number(d.amount || 0) - Number(d.refunded_amount || 0)
    })
    const awarded = applications.filter(a => a.stage === 'awarded')
    return {
      gross, net,
      gifts: paid.length,
      giftAidReady: aggregates?.gift_aid_ready?.reclaim ?? 0,
      awardedCount: awarded.length,
      awardedTotal: awarded.reduce((s, a) => s + Number(a.amount_awarded || 0), 0),
      restricted: Object.entries(restricted),
    }
  }, [donations, campaigns, applications, aggregates])

  const trusteeCsv = () => {
    const rows = [
      ['Fundraising summary', org.name, todayInLondon()],
      [],
      ['Total raised (after refunds)', summary.gross.toFixed(2)],
      ['Net after fees', summary.net.toFixed(2)],
      ['Gifts recorded', summary.gifts],
      ['Gift Aid ready to reclaim', Number(summary.giftAidReady).toFixed(2)],
      ['Grants awarded', summary.awardedCount],
      ['Grant income awarded', summary.awardedTotal.toFixed(2)],
      [],
      ['Restricted funds', 'Amount'],
      ...summary.restricted.map(([label, amount]) => [label, amount.toFixed(2)]),
      [],
      ['Campaign', 'Raised', 'Target', 'Restricted fund'],
      ...campaigns.map(c => [c.name, Number(c.raised || 0).toFixed(2), c.target_amount ?? '', c.restricted_fund_label || '']),
    ]
    downloadCsv(`fundraising-summary-${todayInLondon()}.csv`, rows)
    setNotice('Trustee summary downloaded.')
  }

  const monthEnd = () => setStepUp({
    title: 'Export month-end donor data?',
    body: 'This downloads every donation in the chosen month with donor names, campaigns, restricted labels and Gift Aid state. The export is recorded in the audit log.',
    confirmLabel: 'Export CSV',
    action: async () => {
      setBusy(true)
      const { data, error: err } = await supabase.rpc('fundraising_month_end_export', { p_month: `${month}-01` })
      setBusy(false)
      if (err) throw err
      const rows = [
        ['Date', 'Donor', 'Campaign', 'Restricted fund', 'Amount', 'Fee', 'Net', 'Refunded', 'Method', 'Source', 'Status', 'Gift Aid ready', 'Gift Aid claim status', 'Reference'],
        ...(data.rows || []).map(r => [r.date, r.donor, r.campaign || '', r.restricted_fund || '', r.amount, r.fee, r.net, r.refunded, r.method, r.source, r.status, r.gift_aid_ready ? 'yes' : 'no', r.gift_aid_claim_status, r.reference || '']),
      ]
      downloadCsv(`fundraising-month-end-${month}.csv`, rows)
      setNotice(`Month-end export downloaded (${(data.rows || []).length} rows).`)
    },
  })

  const funderCsv = (campaign) => {
    const gifts = donations.filter(d => d.campaign_id === campaign.id && d.status !== 'refunded')
    const rows = [
      ['Campaign report', campaign.name, org.name],
      ['Raised', Number(campaign.raised || 0).toFixed(2)],
      ['Target', campaign.target_amount ?? ''],
      ['Restricted fund', campaign.restricted_fund_label || 'Unrestricted'],
      ['Gifts', gifts.length],
      ['Gift Aid ready gifts', gifts.filter(d => d.gift_aid_declaration_id && d.gift_aid_claim_status === 'not_claimed').length],
      [],
      ['Date', 'Amount', 'Method', 'Gift Aid'],
      ...gifts.map(d => [d.donation_date, Number(d.amount).toFixed(2), d.payment_method, d.gift_aid_declaration_id ? 'declaration held' : '']),
    ]
    downloadCsv(`campaign-report-${campaign.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, rows)
    setNotice('Campaign report downloaded (no donor names included).')
  }

  return (
    <div style={card}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <OrbitIcon name="checklist" size={30} />
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: 'var(--text)', flex: 1 }}>Reports</h3>
      </div>
      {error && <div role="alert" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, marginTop: 12 }}>{error}</div>}
      {notice && <div role="status" style={{ background: 'var(--ok-bg)', color: 'var(--ok-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, marginTop: 12 }}>{notice}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(160px,100%),1fr))', gap: 10, marginTop: 14 }}>
        {[
          ['Raised (after refunds)', money(summary.gross)],
          ['Net after fees', money(summary.net)],
          ['Gift Aid ready', money(summary.giftAidReady)],
          ['Grants awarded', `${summary.awardedCount} · ${money(summary.awardedTotal)}`],
        ].map(([label, value]) => (
          <div key={label} style={{ background: 'var(--surface-hover)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-faint)' }}>{label}</div>
            <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text)', marginTop: 2 }}>{value}</div>
          </div>
        ))}
      </div>

      {summary.restricted.length > 0 && (
        <div style={{ marginTop: 12, fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.8 }}>
          Restricted funds: {summary.restricted.map(([label, amount]) => `${label} ${money(amount)}`).join(' · ')}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
        <button type="button" style={ghost} onClick={trusteeCsv}>Trustee summary (CSV)</button>
        {campaigns.slice(0, 3).map(c => (
          <button key={c.id} type="button" style={ghost} onClick={() => funderCsv(c)}>Funder report: {c.name}</button>
        ))}
      </div>

      {caps.donor_details && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
          <label style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text2)' }}>Month-end export</label>
          <input type="month" style={field} value={month} onChange={e => setMonth(e.target.value)} aria-label="Export month" />
          <button type="button" style={btn} disabled={busy} onClick={monthEnd}>{busy ? 'Exporting…' : 'Export donor CSV'}</button>
        </div>
      )}
      <p style={{ fontSize: 12.5, color: 'var(--text-faint)', lineHeight: 1.6, marginTop: 10 }}>
        Funder reports never include donor names. The month-end donor export needs your password and is audit-logged.
      </p>

      {stepUp && <StepUpConfirm title={stepUp.title} body={stepUp.body} confirmLabel={stepUp.confirmLabel} onClose={() => setStepUp(null)} onConfirm={stepUp.action} />}
    </div>
  )
}

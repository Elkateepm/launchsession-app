import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { LS } from '../fundraisingShared'
import { QRCard } from '../../shared/QRShareSheet'
import StepUpConfirm from '../StepUpConfirm'
import OrbitIcon from '../../orbit/OrbitIcon'

const money = (n) => `£${Number(n || 0).toFixed(2)}`
const btn = { minHeight: 44, padding: '10px 18px', borderRadius: 10, border: 'none', background: LS.primary, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }
const ghost = { ...btn, background: 'var(--surface)', color: 'var(--text)', border: '1.5px solid var(--border)', fontWeight: 700 }
const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 16, marginBottom: 12 }
const pill = (bg, color) => ({ display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 800, background: bg, color })
const field = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }

async function donationApi(action, body, session) {
  const res = await fetch('/api/create-checkout-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify({ action, ...body }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'That did not work. Please try again.')
  return data
}

// Online giving: the organisation's own Stripe account takes card donations
// on public campaign pages. Fundraising is in Platform; card checkout needs
// the Payments plan (trials get everything). Without card giving, public
// pages still work with bank-transfer instructions.
export default function OnlineGivingPanel({ org, session, campaigns = [], paymentLinks = [], caps, onChanged, goSettings }) {
  const [connect, setConnect] = useState(null)
  const [payouts, setPayouts] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [stepUp, setStepUp] = useState(null)
  const [shareCampaignId, setShareCampaignId] = useState('')
  const [copied, setCopied] = useState(false)

  const publicCampaigns = campaigns.filter(c => c.public_status === 'public')
  const linkFor = (campaignId) => paymentLinks.find(l => l.campaign_id === campaignId && l.status === 'active')
  const shareCampaign = publicCampaigns.find(c => c.id === shareCampaignId) || publicCampaigns[0]
  const shareLink = shareCampaign ? linkFor(shareCampaign.id) : null
  const shareUrl = shareLink ? `${window.location.origin}/pay/${shareLink.slug}` : ''
  const live = caps.online_giving_plan && connect?.account?.chargesEnabled

  const loadConnect = useCallback(async () => {
    if (!caps.payments_refunds) return
    try {
      const data = await donationApi('donation_connect_status', { org_id: org.id }, session)
      setConnect(data)
    } catch (e) { setError(e.message) }
  }, [org.id, session, caps.payments_refunds])

  useEffect(() => { loadConnect() }, [loadConnect])

  const run = async (key, fn) => {
    setBusy(key); setError(''); setNotice('')
    try { await fn() } catch (e) { setError(e.message || 'That did not work. Please try again.') }
    setBusy('')
  }

  const startConnect = () => setStepUp({
    title: 'Connect Stripe for online giving?',
    body: 'You will be taken to Stripe to connect (or create) your organisation’s own Stripe account. Donations are paid directly to that account — LaunchSession never holds the money.',
    confirmLabel: 'Continue to Stripe',
    action: async () => {
      const data = await donationApi('donation_connect_start', { org_id: org.id }, session)
      if (data.url) window.location.href = data.url
    },
  })

  const reconcile = () => run('reconcile', async () => {
    const data = await donationApi('donation_reconcile', { org_id: org.id }, session)
    setNotice(`Reconciled: ${data.recorded} gift${data.recorded === 1 ? '' : 's'} recorded, ${data.payout_matched} matched to payouts.`)
    await loadPayouts()
    if (onChanged) await onChanged()
  })

  const loadPayouts = useCallback(async () => {
    if (!caps.payments_refunds) return
    try {
      const data = await donationApi('donation_payouts', { org_id: org.id }, session)
      setPayouts(data)
    } catch (e) { setError(e.message) }
  }, [org.id, session, caps.payments_refunds])

  useEffect(() => { if (live) loadPayouts() }, [live, loadPayouts])

  const saveSuggested = (campaignId, text) => run(`suggested-${campaignId}`, async () => {
    const amounts = text.split(',').map(s => Number(s.trim())).filter(n => n > 0).slice(0, 6)
    if (!amounts.length) throw new Error('Enter amounts like 10, 25, 50, 100.')
    const link = linkFor(campaignId)
    if (!link) throw new Error('Publish the campaign first so it has a public page.')
    const { error: err } = await supabase.from('fundraising_payment_links').update({ suggested_amounts: amounts }).eq('id', link.id)
    if (err) throw err
    setNotice('Suggested amounts saved.')
    if (onChanged) await onChanged()
  })

  return (
    <div>
      {error && <div role="alert" style={{ ...card, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 13.5 }}>{error}</div>}
      {notice && <div role="status" style={{ ...card, background: 'var(--ok-bg)', color: 'var(--ok-text)', fontSize: 13.5 }}>{notice}</div>}

      {!caps.online_giving_plan && (
        <div style={card}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <OrbitIcon name="warning" size={30} />
            <div>
              <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 900, color: 'var(--text)' }}>Card giving needs the Payments plan</h3>
              <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text2)', margin: 0 }}>
                Fundraising is included in Platform, so campaigns, the ledger and Gift Aid all work now. Taking card donations on public pages needs Payments/Office. Until then, public pages show your story with bank-transfer giving.
              </p>
            </div>
          </div>
        </div>
      )}

      <div style={card}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: 'var(--text)', flex: 1 }}>Online giving</h3>
          {live
            ? <span style={pill('var(--ok-bg)', 'var(--ok-text)')}>Live — cards on</span>
            : connect?.account
              ? <span style={pill('var(--warn-bg)', 'var(--warn-text)')}>Stripe onboarding unfinished</span>
              : <span style={pill('var(--surface-hover)', 'var(--text2)')}>Not connected</span>}
        </div>
        <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text2)', margin: '10px 0 0' }}>
          {live
            ? `Supporters can give by card to ${connect.account.name || org.name}. Receipts are emailed automatically, Gift Aid is captured at checkout, and refunds and payouts reconcile here.`
            : 'Connect your own Stripe account so supporters can give by card. Your charity details and refund policy are shown by Stripe during setup.'}
        </p>
        <div style={{ fontSize: 13.5, color: 'var(--text2)', marginTop: 10, lineHeight: 1.7 }}>
          Charity: <strong style={{ color: 'var(--text)' }}>{org.name}</strong>
          {org.charity_number ? <> · Number {org.charity_number}</> : <> · <span style={{ color: 'var(--warn-text)', fontWeight: 700 }}>No charity number recorded</span></>}
          {' · '}HMRC Gift Aid: {org.hmrc_recognised ? 'recognised' : 'not recorded'}
          {goSettings && <> · <button type="button" onClick={goSettings} style={{ background: 'none', border: 'none', color: LS.primary, fontWeight: 800, textDecoration: 'underline', cursor: 'pointer', fontSize: 13.5, padding: 0 }}>Edit in Settings</button></>}
        </div>
        {caps.payments_refunds && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            {!live && <button type="button" style={btn} onClick={startConnect}>{connect?.account ? 'Finish Stripe setup' : 'Connect Stripe'}</button>}
            {live && <button type="button" style={ghost} disabled={busy === 'reconcile'} onClick={reconcile}>{busy === 'reconcile' ? 'Reconciling…' : 'Reconcile gifts & payouts'}</button>}
          </div>
        )}
        {connect?.configured === false && <p style={{ fontSize: 13, color: 'var(--warn-text)', marginTop: 10 }}>Stripe is not configured on this deployment yet (preview environments have no Stripe key). Card giving switches on in production once connected.</p>}
      </div>

      <div style={card}>
        <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 900, color: 'var(--text)' }}>Share a campaign</h3>
        {publicCampaigns.length ? (
          <>
            <select style={{ ...field, marginBottom: 12 }} value={shareCampaign?.id || ''} onChange={e => setShareCampaignId(e.target.value)} aria-label="Campaign to share">
              {publicCampaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {shareUrl ? (
              <>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <code style={{ flex: 1, minWidth: 220, fontSize: 13.5, background: 'var(--surface-hover)', borderRadius: 10, padding: '12px 14px', color: 'var(--text)', wordBreak: 'break-all' }}>{shareUrl}</code>
                  <button type="button" style={ghost} onClick={async () => { await navigator.clipboard.writeText(shareUrl); setCopied(true); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'Copied' : 'Copy link'}</button>
                </div>
                <div style={{ marginTop: 14, maxWidth: 320 }}>
                  <QRCard title={shareCampaign.name} subtitle={`Scan to donate to ${org.name}`} url={shareUrl} primary={LS.primary} />
                </div>
                {caps.manage_campaigns && (
                  <SuggestedAmounts link={shareLink} busy={busy === `suggested-${shareCampaign.id}`} onSave={(text) => saveSuggested(shareCampaign.id, text)} />
                )}
              </>
            ) : (
              <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.65 }}>This campaign is public but has no share link yet. Open the campaign and save it to create one.</p>
            )}
          </>
        ) : (
          <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.65, margin: 0 }}>Publish a campaign (open it and turn on its public page) to get a shareable link and QR code. Posters, newsletters and social posts can all point to the same page.</p>
        )}
      </div>

      {live && payouts && (
        <div style={card}>
          <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 900, color: 'var(--text)' }}>Payouts</h3>
          {payouts.payouts.length ? payouts.payouts.map(p => (
            <div key={p.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', borderTop: '1px solid var(--border)', padding: '9px 0', fontSize: 14 }}>
              <span style={{ flex: 1, color: 'var(--text)', fontWeight: 700 }}>{money(p.amount)}</span>
              <span style={{ color: 'var(--text2)' }}>{p.status}{p.arrival_date ? ` · arrives ${p.arrival_date}` : ''}</span>
            </div>
          )) : <p style={{ fontSize: 14, color: 'var(--text2)', margin: 0 }}>No payouts yet. Stripe pays out on its usual schedule once gifts arrive.</p>}
          {payouts.awaiting.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>Awaiting payout ({payouts.awaiting.length})</div>
              {payouts.awaiting.map(d => (
                <div key={d.id} style={{ fontSize: 13.5, color: 'var(--text2)', padding: '5px 0', borderTop: '1px solid var(--border)' }}>
                  {d.donor_name} · {money(d.net_amount ?? d.amount)} · {d.donation_date}
                </div>
              ))}
              <p style={{ fontSize: 12.5, color: 'var(--text-faint)', lineHeight: 1.6 }}>Gifts stay here until their payout lands. Anything still listed after its payout date is a mismatch to check in Stripe.</p>
            </div>
          )}
        </div>
      )}

      {stepUp && <StepUpConfirm title={stepUp.title} body={stepUp.body} confirmLabel={stepUp.confirmLabel} onClose={() => setStepUp(null)} onConfirm={stepUp.action} />}
    </div>
  )
}

function SuggestedAmounts({ link, busy, onSave }) {
  const [text, setText] = useState((link?.suggested_amounts || [10, 25, 50, 100]).join(', '))
  useEffect(() => { setText((link?.suggested_amounts || [10, 25, 50, 100]).join(', ')) }, [link?.id, link?.suggested_amounts])
  return (
    <div style={{ marginTop: 14 }}>
      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', marginBottom: 6 }}>Suggested amounts (£, comma-separated)</label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input style={field} value={text} onChange={e => setText(e.target.value)} aria-label="Suggested amounts" />
        <button type="button" style={ghost} disabled={busy} onClick={() => onSave(text)}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  )
}

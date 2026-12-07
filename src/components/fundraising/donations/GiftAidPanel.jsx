import React, { useMemo, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { LS } from '../fundraisingShared'
import { reclaimFor, buildGiftAidScheduleCsv, downloadCsv, giftAidDeclarationText, GIFT_AID_WORDING_VERSION } from '../../../lib/giftAid'
import { sendDonorEmail } from '../../../lib/fundraisingClient'
import { todayInLondon } from '../../../lib/today'
import StepUpConfirm from '../StepUpConfirm'
import OrbitIcon from '../../orbit/OrbitIcon'

const money = (n) => `£${Number(n || 0).toFixed(2)}`
const field = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }
const btn = { minHeight: 44, padding: '10px 16px', borderRadius: 10, border: 'none', background: LS.primary, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }
const ghost = { ...btn, background: 'var(--surface)', color: 'var(--text)', border: '1.5px solid var(--border)', fontWeight: 700 }
const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 16, marginBottom: 12 }
const pill = (bg, color) => ({ display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 800, background: bg, color })

const STATUS = {
  draft: ['Draft', 'var(--surface-hover)', 'var(--text2)'],
  ready: ['Ready to submit', 'var(--ok-bg)', 'var(--ok-text)'],
  submitted: ['Submitted', 'var(--info-bg, var(--surface-hover))', 'var(--text)'],
  paid: ['Paid', 'var(--ok-bg)', 'var(--ok-text)'],
  needs_attention: ['Needs attention', 'var(--warn-bg)', 'var(--warn-text)'],
  cancelled: ['Cancelled', 'var(--surface-hover)', 'var(--text-faint)'],
}

function isReady(d, declarationsById) {
  if (!d.gift_aid || d.gift_aid_claim_status !== 'not_claimed') return false
  if (!['paid', 'recorded', 'partially_refunded'].includes(d.status)) return false
  const g = declarationsById[d.gift_aid_declaration_id]
  return !!g && !g.cancelled_at && g.tax_statement_confirmed && (g.postcode || (g.country && g.country !== 'United Kingdom'))
}

export default function GiftAidPanel({ org, session, donations = [], supportersById = {}, declarationsById = {}, batches = [], aggregates, caps, onChanged, goSettings }) {
  const [selected, setSelected] = useState(() => new Set())
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [stepUp, setStepUp] = useState(null)
  const [fixingId, setFixingId] = useState(null)
  const [paymentForms, setPaymentForms] = useState({})

  const ready = useMemo(() => donations.filter(d => isReady(d, declarationsById)), [donations, declarationsById])
  const missing = useMemo(() => donations.filter(d => d.gift_aid && d.gift_aid_claim_status === 'not_claimed' && ['paid', 'recorded', 'partially_refunded'].includes(d.status) && !isReady(d, declarationsById)), [donations, declarationsById])
  const readyReclaim = ready.reduce((sum, d) => sum + reclaimFor((d.amount - (d.refunded_amount || 0))), 0)
  const selectedReclaim = ready.filter(d => selected.has(d.id)).reduce((sum, d) => sum + reclaimFor((d.amount - (d.refunded_amount || 0))), 0)
  const hmrcBlocked = !org?.hmrc_recognised || !org?.charity_number

  const run = async (key, fn) => {
    setBusy(key); setError(''); setNotice('')
    try { await fn(); if (onChanged) await onChanged() } catch (e) { setError(e.message || 'That did not work. Please try again.') }
    setBusy('')
  }

  const createBatch = () => run('create', async () => {
    const ids = selected.size ? [...selected] : null
    const { error: err } = await supabase.rpc('create_gift_aid_batch', { p_donation_ids: ids })
    if (err) throw err
    setSelected(new Set())
    setNotice('Claim batch created. Validate it, export the schedule, then submit it to HMRC.')
  })

  const validate = (b) => run(`validate-${b.id}`, async () => {
    const { data, error: err } = await supabase.rpc('validate_gift_aid_batch', { p_batch_id: b.id })
    if (err) throw err
    setNotice(data.status === 'ready' ? 'Batch validated — ready to submit.' : 'Batch still has blockers. They are listed on the batch.')
  })

  const submit = (b) => setStepUp({
    title: 'Submit this Gift Aid claim?',
    body: `This marks ${b.donation_count} donations (£${Number(b.gift_aid_amount).toFixed(2)} to reclaim) as claimed. Submit the exported schedule through Charities Online or recognised software, then record HMRC’s payment here when it lands.`,
    confirmLabel: 'Submit claim',
    action: async () => {
      const { error: err } = await supabase.rpc('submit_gift_aid_batch', { p_batch_id: b.id })
      if (err) throw err
      setNotice('Claim submitted. Record the HMRC payment here when it arrives.')
      if (onChanged) await onChanged()
    },
  })

  const exportSchedule = (b) => setStepUp({
    title: 'Export the HMRC schedule?',
    body: 'The schedule contains donor names, addresses and postcodes. It is the file HMRC needs — keep it somewhere private.',
    confirmLabel: 'Export schedule',
    action: async () => {
      const rows = (b.schedule_snapshot || []).map(r => ({ ...r, amount: r.amount }))
      downloadCsv(`gift-aid-schedule-${b.id.slice(0, 8)}.csv`, buildGiftAidScheduleCsv(rows))
      await supabase.rpc('log_fundraising_action', { p_action: 'schedule_exported', p_entity_type: 'gift_aid_batch', p_entity_id: b.id })
      setNotice('Schedule exported. Submit it through Charities Online or recognised software.')
    },
  })

  const recordPayment = (b) => run(`pay-${b.id}`, async () => {
    const form = paymentForms[b.id] || {}
    const amount = Number(form.amount ?? b.gift_aid_amount)
    if (!amount || amount <= 0) throw new Error('Enter the amount HMRC paid.')
    const { data, error: err } = await supabase.rpc('record_hmrc_payment', {
      p_batch_id: b.id, p_amount: amount, p_date: form.date || todayInLondon(), p_reference: form.reference || null,
    })
    if (err) throw err
    setNotice(data.matches ? 'HMRC payment matched the claim — batch paid.' : 'HMRC paid a different amount than claimed. The batch is flagged for a check against the remittance advice.')
  })

  const cancel = (b) => run(`cancel-${b.id}`, async () => {
    const { error: err } = await supabase.rpc('cancel_gift_aid_batch', { p_batch_id: b.id })
    if (err) throw err
    setNotice('Batch cancelled — its gifts are back in the ready queue.')
  })

  const requestDeclaration = (d) => run(`req-${d.id}`, async () => {
    await sendDonorEmail('declaration_request', d.id, session)
    setNotice('Declaration request sent. When the donor replies, add the declaration here.')
  })

  if (!caps?.donor_details) {
    const r = aggregates?.gift_aid_ready
    return (
      <div style={card}>
        <h3 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 900, color: 'var(--text)' }}>Gift Aid</h3>
        <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text2)', margin: 0 }}>
          {r?.count ? `${money(r.reclaim)} is ready to reclaim from ${r.count} donation${r.count === 1 ? '' : 's'} with declarations on file.` : 'No Gift Aid is waiting to be claimed right now.'}
          {' '}Donor details and claim submission stay with admins.
        </p>
      </div>
    )
  }

  return (
    <div>
      <div style={{ ...card, borderColor: ready.length ? 'var(--ok-border, var(--border))' : 'var(--border)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--text)' }}>{money(readyReclaim)} ready to reclaim</div>
            <div style={{ fontSize: 13.5, color: 'var(--text2)', marginTop: 4, lineHeight: 1.6 }}>
              {ready.length ? `${ready.length} donation${ready.length === 1 ? '' : 's'} have a valid declaration. Tick gifts to claim some now, or create one batch from everything ready.` : 'Gifts appear here automatically the moment a valid declaration exists.'}
            </div>
          </div>
          <button type="button" style={btn} disabled={!ready.length || busy === 'create'} onClick={createBatch}>
            {busy === 'create' ? 'Creating…' : selected.size ? `Create batch (${selected.size} gifts · ${money(selectedReclaim)})` : 'Create claim batch'}
          </button>
        </div>
        {hmrcBlocked && (
          <div role="status" style={{ marginTop: 14, background: 'var(--warn-bg)', color: 'var(--warn-text)', borderRadius: 10, padding: '12px 14px', fontSize: 13.5, lineHeight: 1.65 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><OrbitIcon name="warning" size={24} /><strong>Claims cannot be submitted yet.</strong></span> {!org?.hmrc_recognised && 'HMRC recognition is not recorded for this organisation. '}{!org?.charity_number && 'No charity number is recorded. '}Gift Aid can only be claimed by an HMRC-recognised charity or CASC.
            {goSettings && <> <button type="button" onClick={goSettings} style={{ background: 'none', border: 'none', color: 'inherit', fontWeight: 800, textDecoration: 'underline', cursor: 'pointer', fontSize: 13.5, padding: 0 }}>Fix it in Settings</button></>}
          </div>
        )}
        <ol style={{ margin: '14px 0 0', paddingLeft: 20, fontSize: 13.5, lineHeight: 1.8, color: 'var(--text2)' }}>
          <li>Create a batch from the ready queue.</li>
          <li>Validate — blockers are listed on the batch and fixable here.</li>
          <li>Export the HMRC schedule and submit it through Charities Online or recognised software.</li>
          <li>Record HMRC’s payment when it lands; matching amounts close the batch automatically.</li>
        </ol>
        <p style={{ fontSize: 12.5, color: 'var(--text-faint)', margin: '8px 0 0', lineHeight: 1.6 }}>
          Declarations are kept for 6 years after the most recent claimed donation. Claims must be made within 4 years of the end of the financial period the donation was received in.
        </p>
      </div>

      {error && <div role="alert" style={{ ...card, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 13.5 }}>{error}</div>}
      {notice && <div role="status" style={{ ...card, background: 'var(--ok-bg)', color: 'var(--ok-text)', fontSize: 13.5 }}>{notice}</div>}

      {ready.length > 0 && (
        <div style={card}>
          <h4 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>Ready to claim</h4>
          {ready.map(d => (
            <label key={d.id} style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, cursor: 'pointer', borderTop: '1px solid var(--border)', padding: '6px 0' }}>
              <input type="checkbox" checked={selected.has(d.id)} onChange={e => setSelected(prev => { const next = new Set(prev); e.target.checked ? next.add(d.id) : next.delete(d.id); return next })} />
              <span style={{ flex: 1, fontSize: 14, color: 'var(--text)' }}>{d.anonymous ? 'Anonymous' : d.donor_name} · {d.donation_date}</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{money(d.amount - (d.refunded_amount || 0))}</span>
              <span style={{ fontSize: 13, color: 'var(--ok-text)', fontWeight: 700 }}>+{money(reclaimFor(d.amount - (d.refunded_amount || 0)))}</span>
            </label>
          ))}
        </div>
      )}

      {missing.length > 0 && (
        <div style={card}>
          <h4 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>Missing declarations</h4>
          <p style={{ fontSize: 13.5, color: 'var(--text2)', margin: '0 0 10px', lineHeight: 1.6 }}>These gifts were marked for Gift Aid but have no valid declaration. Add one here, or ask the donor in one tap.</p>
          {missing.map(d => (
            <div key={d.id} style={{ borderTop: '1px solid var(--border)', padding: '10px 0' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ flex: 1, fontSize: 14, color: 'var(--text)' }}>{d.anonymous ? 'Anonymous' : d.donor_name} · {d.donation_date} · {money(d.amount)}</span>
                <button type="button" style={ghost} onClick={() => setFixingId(fixingId === d.id ? null : d.id)}>{fixingId === d.id ? 'Close' : 'Add declaration'}</button>
                {supportersById[d.supporter_id]?.email && (
                  <button type="button" style={ghost} disabled={busy === `req-${d.id}`} onClick={() => requestDeclaration(d)}>{busy === `req-${d.id}` ? 'Sending…' : 'Request declaration'}</button>
                )}
              </div>
              {fixingId === d.id && (
                <DeclarationFix org={org} donation={d} supporter={supportersById[d.supporter_id]} busy={busy === `fix-${d.id}`}
                  onSave={(payload) => run(`fix-${d.id}`, async () => { await payload(); setFixingId(null); setNotice('Declaration saved — the gift is ready to claim.') })} />
              )}
            </div>
          ))}
        </div>
      )}

      <h4 style={{ margin: '18px 0 10px', fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>Claim batches</h4>
      {!batches.length && <div style={{ ...card, color: 'var(--text2)', fontSize: 14 }}>No claim batches yet. Your first batch takes one click from the ready queue above.</div>}
      {batches.map(b => {
        const [text, bg, color] = STATUS[b.status] || STATUS.draft
        const form = paymentForms[b.id] || {}
        const setForm = (patch) => setPaymentForms(prev => ({ ...prev, [b.id]: { ...form, ...patch } }))
        return (
          <div key={b.id} style={card}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={pill(bg, color)}>{text}</span>
              <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{money(b.gift_aid_amount)} to reclaim</span>
              <span style={{ fontSize: 13, color: 'var(--text2)' }}>{b.donation_count} donations · {money(b.total_amount)} of gifts</span>
              {b.hmrc_reference && <span style={{ fontSize: 13, color: 'var(--text2)' }}>Ref {b.hmrc_reference}</span>}
            </div>
            {(b.validation_errors || []).length > 0 && (
              <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 13.5, color: 'var(--warn-text)', lineHeight: 1.7 }}>
                {b.validation_errors.map((e, i) => <li key={i}>{e.message}</li>)}
              </ul>
            )}
            {b.status === 'paid' && (
              <div style={{ fontSize: 13.5, color: 'var(--ok-text)', marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}><OrbitIcon name="celebrating" size={24} float />HMRC paid {money(b.hmrc_payment_amount)}{b.hmrc_payment_date ? ` on ${b.hmrc_payment_date}` : ''}.</div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              {['draft', 'needs_attention'].includes(b.status) && <button type="button" style={ghost} disabled={busy === `validate-${b.id}`} onClick={() => validate(b)}>{busy === `validate-${b.id}` ? 'Validating…' : 'Validate'}</button>}
              {b.status === 'ready' && <button type="button" style={btn} onClick={() => submit(b)}>Submit claim</button>}
              {['draft', 'ready', 'submitted', 'needs_attention'].includes(b.status) && <button type="button" style={ghost} onClick={() => exportSchedule(b)}>Export HMRC schedule</button>}
              {['draft', 'ready', 'needs_attention'].includes(b.status) && <button type="button" style={ghost} disabled={busy === `cancel-${b.id}`} onClick={() => cancel(b)}>Return gifts to queue</button>}
            </div>
            {['submitted', 'needs_attention'].includes(b.status) && (
              <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div style={{ fontSize: 13.5, color: 'var(--text2)', marginBottom: 8 }}>Record HMRC’s payment. Expected <strong>{money(b.gift_aid_amount)}</strong> — an exact match closes the batch as paid.</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                  <input style={field} inputMode="decimal" placeholder={Number(b.gift_aid_amount).toFixed(2)} value={form.amount ?? ''} onChange={e => setForm({ amount: e.target.value })} aria-label="Amount HMRC paid" />
                  <input style={field} type="date" value={form.date || todayInLondon()} onChange={e => setForm({ date: e.target.value })} aria-label="Payment date" />
                  <input style={field} placeholder="HMRC reference (optional)" value={form.reference || ''} onChange={e => setForm({ reference: e.target.value })} aria-label="HMRC reference" />
                  <button type="button" style={btn} disabled={busy === `pay-${b.id}`} onClick={() => recordPayment(b)}>{busy === `pay-${b.id}` ? 'Recording…' : 'Record payment'}</button>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {stepUp && (
        <StepUpConfirm title={stepUp.title} body={stepUp.body} confirmLabel={stepUp.confirmLabel}
          onClose={() => setStepUp(null)}
          onConfirm={async () => { await stepUp.action() }} />
      )}
    </div>
  )
}

// Inline declaration capture for a gift already in the queue: prefilled from
// the supporter record, minimal HMRC fields, plain-words scope.
function DeclarationFix({ org, donation, supporter, busy, onSave }) {
  const [name, setName] = useState([supporter?.first_name, supporter?.last_name].filter(Boolean).join(' ') || donation.donor_name || '')
  const [addressLine1, setAddressLine1] = useState(supporter?.address_line1 || '')
  const [city, setCity] = useState(supporter?.city || '')
  const [postcode, setPostcode] = useState(supporter?.postcode || '')
  const [country, setCountry] = useState(supporter?.country || 'United Kingdom')
  const [scope, setScope] = useState('present_future')
  const [taxConfirmed, setTaxConfirmed] = useState(false)
  const [problem, setProblem] = useState('')

  const save = () => {
    if (!taxConfirmed) { setProblem('The donor must confirm they pay UK tax.'); return }
    if (!name.trim() || !addressLine1.trim()) { setProblem('HMRC needs the donor’s full name and home address.'); return }
    if (country === 'United Kingdom' && !postcode.trim()) { setProblem('HMRC needs a UK postcode for UK addresses.'); return }
    setProblem('')
    onSave(async () => {
      const { data: declaration, error } = await supabase.from('gift_aid_declarations').insert({
        org_id: org.id,
        supporter_id: donation.supporter_id,
        declaration_date: todayInLondon(),
        wording_version: GIFT_AID_WORDING_VERSION,
        scope,
        source: 'recorded',
        donor_name: name.trim(),
        address_line1: addressLine1.trim(),
        city: city.trim() || null,
        postcode: postcode.trim().toUpperCase() || null,
        country,
        tax_statement_confirmed: true,
      }).select('id').single()
      if (error) throw error
      const { error: linkErr } = await supabase.from('fundraising_donations')
        .update({ gift_aid_declaration_id: declaration.id, updated_at: new Date().toISOString() }).eq('id', donation.id)
      if (linkErr) throw linkErr
      if (donation.supporter_id) {
        await supabase.from('fundraising_supporters').update({
          address_line1: addressLine1.trim(), city: city.trim() || null,
          postcode: postcode.trim().toUpperCase() || null, country, gift_aid_status: 'declaration_held',
        }).eq('id', donation.supporter_id)
      }
      await supabase.rpc('log_fundraising_action', { p_action: 'declaration_added', p_entity_type: 'donation', p_entity_id: donation.id })
    })
  }

  return (
    <div style={{ marginTop: 12, border: '1.5px solid var(--border)', borderRadius: 12, padding: 14 }}>
      <div style={{ fontSize: 13.5, lineHeight: 1.65, color: 'var(--text2)' }}>{giftAidDeclarationText(org?.name)}</div>
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', marginTop: 12 }}>
        <input type="checkbox" checked={taxConfirmed} onChange={e => setTaxConfirmed(e.target.checked)} style={{ marginTop: 3 }} />
        <span style={{ fontSize: 13.5, color: 'var(--text)' }}>The donor confirmed this</span>
      </label>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
        {[['single', 'Just this gift'], ['present_future', 'This and future gifts'], ['all', 'Past 4 years too']].map(([k, text]) => (
          <button key={k} type="button" onClick={() => setScope(k)} aria-pressed={scope === k}
            style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: `1.5px solid ${scope === k ? LS.primary : 'var(--border)'}`, background: scope === k ? LS.primary : 'var(--surface)', color: scope === k ? '#fff' : 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
            {text}
          </button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8, marginTop: 12 }}>
        <input style={field} value={name} onChange={e => setName(e.target.value)} placeholder="Donor full name" aria-label="Donor full name" />
        <input style={field} value={addressLine1} onChange={e => setAddressLine1(e.target.value)} placeholder="House name/number and street" aria-label="Home address" />
        <input style={field} value={city} onChange={e => setCity(e.target.value)} placeholder="Town / city" aria-label="Town or city" />
        <input style={field} value={postcode} onChange={e => setPostcode(e.target.value)} placeholder="Postcode" aria-label="Postcode" />
        <select style={field} value={country} onChange={e => setCountry(e.target.value)} aria-label="Country">
          <option value="United Kingdom">United Kingdom</option>
          <option value="Ireland">Ireland</option>
          <option value="Outside the UK">Outside the UK</option>
        </select>
      </div>
      {problem && <div role="alert" style={{ fontSize: 13, color: 'var(--danger-text)', marginTop: 10 }}>{problem}</div>}
      <button type="button" style={{ ...btn, marginTop: 12 }} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save declaration'}</button>
    </div>
  )
}

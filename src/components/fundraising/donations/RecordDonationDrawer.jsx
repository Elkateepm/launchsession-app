import React, { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '../../../lib/supabase'
import { LS } from '../fundraisingShared'
import { todayInLondon } from '../../../lib/today'
import { giftAidDeclarationText, reclaimFor, GIFT_AID_WORDING_VERSION } from '../../../lib/giftAid'
import { sendDonorEmail } from '../../../lib/fundraisingClient'
import { useIsMobile } from '../../../hooks/useIsMobile'

const ADMIN_METHODS = [
  { key: 'cash', label: 'Cash' },
  { key: 'bank_transfer', label: 'Bank transfer' },
  { key: 'cheque', label: 'Cheque' },
  { key: 'card', label: 'Card (taken elsewhere)' },
  { key: 'other', label: 'Other' },
]
const STAFF_METHODS = ADMIN_METHODS.filter(m => m.key !== 'card')

const field = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }
const label = { display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', margin: '14px 0 6px' }

// Records a donation through the record_fundraising_donation RPC, which owns
// supporter resolution, declaration snapshots and the audit row. Staff mode is
// the single event-cash screen: amount, campaign, method, date — no donor
// fields, no ledger read-back.
export default function RecordDonationDrawer({ org, session, campaigns = [], supporters = [], declarationsBySupporter = {}, initialCampaignId, staffMode = false, onClose, onSaved }) {
  const isMobile = useIsMobile()
  const [amount, setAmount] = useState('')
  const [campaignId, setCampaignId] = useState(initialCampaignId || campaigns[0]?.id || '')
  const [method, setMethod] = useState('cash')
  const [date, setDate] = useState(todayInLondon())
  const [mode, setMode] = useState(staffMode ? 'anonymous' : 'new')
  const [supporterId, setSupporterId] = useState('')
  const [supporterSearch, setSupporterSearch] = useState('')
  const [donorName, setDonorName] = useState('')
  const [email, setEmail] = useState('')
  const [reference, setReference] = useState('')
  const [giftAid, setGiftAid] = useState(false)
  const [taxConfirmed, setTaxConfirmed] = useState(false)
  const [scope, setScope] = useState('present_future')
  const [addressLine1, setAddressLine1] = useState('')
  const [city, setCity] = useState('')
  const [postcode, setPostcode] = useState('')
  const [country, setCountry] = useState('GB')
  const [sendReceipt, setSendReceipt] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)

  const methods = staffMode ? STAFF_METHODS : ADMIN_METHODS
  const filteredSupporters = useMemo(() => {
    const q = supporterSearch.trim().toLowerCase()
    return supporters.filter(s => !q || `${s.first_name || ''} ${s.last_name || ''} ${s.email || ''}`.toLowerCase().includes(q)).slice(0, 8)
  }, [supporters, supporterSearch])
  // Prefill the declaration address from the supporter record so recording a
  // gift never re-asks for details already held.
  const pickSupporter = (s) => {
    setSupporterId(s.id)
    if (s.address_line1) setAddressLine1(s.address_line1)
    if (s.city) setCity(s.city)
    if (s.postcode) setPostcode(s.postcode)
  }
  const existingDeclaration = mode === 'existing' && supporterId ? declarationsBySupporter[supporterId] : null
  const declarationOnFile = !!existingDeclaration?.valid
  const needsDeclaration = giftAid && !declarationOnFile
  const canReceipt = !staffMode && mode !== 'anonymous' && (mode === 'existing'
    ? !!supporters.find(s => s.id === supporterId)?.email
    : /.+@.+\..+/.test(email))

  const validate = () => {
    const amt = Number(amount)
    if (!amt || amt <= 0) return 'Enter an amount greater than £0.'
    if (!campaignId) return 'Choose a campaign.'
    if (mode === 'existing' && !supporterId) return 'Choose the supporter, or switch to New donor.'
    if (mode === 'new' && !donorName.trim()) return 'Enter the donor’s name, or choose Anonymous.'
    if (needsDeclaration) {
      if (!taxConfirmed) return 'Gift Aid needs the donor to confirm they pay UK tax — tick the declaration box, or turn Gift Aid off.'
      if (!addressLine1.trim()) return 'Gift Aid needs the donor’s home address (house name or number and street).'
      if (country === 'GB' && !postcode.trim()) return 'Gift Aid needs a UK postcode for UK addresses.'
    }
    return ''
  }

  const save = async () => {
    const problem = validate()
    if (problem) { setError(problem); return }
    setSaving(true); setError('')
    const payload = {
      campaign_id: campaignId,
      amount: Number(amount),
      payment_method: method,
      donation_date: date,
      supporter_mode: mode,
      supporter_id: mode === 'existing' ? supporterId : null,
      donor_name: mode === 'new' ? donorName.trim() : null,
      email: mode === 'new' ? (email.trim() || null) : null,
      reference: reference.trim() || null,
      gift_aid: giftAid && mode !== 'anonymous',
      address_line1: addressLine1.trim() || null,
      city: city.trim() || null,
      postcode: postcode.trim() || null,
      country,
      declaration: needsDeclaration ? {
        tax_confirmed: taxConfirmed,
        scope,
        source: 'recorded',
        wording_version: GIFT_AID_WORDING_VERSION,
        donor_name: mode === 'new' ? donorName.trim() : undefined,
        address_line1: addressLine1.trim(),
        city: city.trim() || null,
        postcode: postcode.trim() || null,
        country,
      } : null,
    }
    const { data, error: err } = await supabase.rpc('record_fundraising_donation', { p: payload })
    if (err) { setSaving(false); setError(err.message || 'That donation could not be recorded.'); return }
    let receiptNote = ''
    if (sendReceipt && canReceipt && data?.donation_id) {
      try {
        await sendDonorEmail('receipt', data.donation_id, session)
        receiptNote = ' Receipt and thank-you sent.'
      } catch (e) {
        receiptNote = ` The receipt could not be sent (${e.message}) — you can send it from the ledger.`
      }
    }
    setSaving(false)
    setDone({ ...data, receiptNote })
    if (onSaved) onSaved(data)
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 1100, display: 'flex', justifyContent: isMobile ? 'center' : 'flex-end', alignItems: isMobile ? 'flex-end' : 'stretch' }} onClick={onClose}>
      <motion.div
        initial={isMobile ? { y: 60, opacity: 0 } : { x: 40, opacity: 0 }} animate={isMobile ? { y: 0, opacity: 1 } : { x: 0, opacity: 1 }}
        onClick={e => e.stopPropagation()}
        style={isMobile ? {
          // Bottom sheet: full width, capped height, rounded top corners.
          // No bottom padding — the sticky footer owns the bottom edge.
          background: 'var(--surface)', width: '100%', maxHeight: '92dvh', overflowY: 'auto',
          padding: '10px 22px 0', boxSizing: 'border-box',
          borderTopLeftRadius: 20, borderTopRightRadius: 20,
        } : { background: 'var(--surface)', width: 'min(480px, 100vw)', height: '100%', overflowY: 'auto', padding: 22, boxSizing: 'border-box' }}
        role="dialog" aria-modal="true" aria-label={staffMode ? 'Record event cash' : 'Record a donation'}
      >
        {isMobile && <div data-testid="drag-handle" aria-hidden="true" style={{ width: 40, height: 4, borderRadius: 999, background: 'var(--border)', margin: '0 auto 12px' }} />}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: 'var(--text)' }}>{staffMode ? 'Record event cash' : 'Record a donation'}</h3>
          <button type="button" onClick={onClose} aria-label="Close" style={{ minWidth: 44, minHeight: 44, border: 'none', background: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--text2)' }}>×</button>
        </div>

        {done ? (
          <div style={{ marginTop: 18 }}>
            <div style={{ background: 'var(--ok-bg)', color: 'var(--ok-text)', borderRadius: 12, padding: '14px 16px', fontSize: 14.5, lineHeight: 1.6 }}>
              <strong>Recorded — thank you.</strong>
              {done.gift_aid_ready && ' The Gift Aid declaration is on file, so this gift is ready to claim.'}
              {giftAid && !done.gift_aid_ready && ' Gift Aid cannot be claimed on this one yet — add the declaration from the Gift Aid queue when you have it.'}
              {done.receiptNote}
            </div>
            <button type="button" onClick={onClose} style={{ marginTop: 16, minHeight: 44, padding: '10px 18px', borderRadius: 10, border: 'none', background: LS.primary, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>Done</button>
          </div>
        ) : (
          <>
            <label style={label}>Amount (£)</label>
            <input style={field} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="25.00" />
            <label style={label}>Campaign</label>
            <select style={field} value={campaignId} onChange={e => setCampaignId(e.target.value)}>
              <option value="">Choose a campaign…</option>
              {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={label}>How it was given</label>
                <select style={field} value={method} onChange={e => setMethod(e.target.value)}>
                  {methods.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
              </div>
              <div>
                <label style={label}>Date</label>
                <input style={field} type="date" value={date} max={todayInLondon()} onChange={e => setDate(e.target.value)} />
              </div>
            </div>

            {!staffMode && (
              <>
                <label style={label}>Donor</label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[['existing', 'Existing supporter'], ['new', 'New donor'], ['anonymous', 'Anonymous']].map(([k, text]) => (
                    <button key={k} type="button" onClick={() => setMode(k)} aria-pressed={mode === k}
                      style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: `1.5px solid ${mode === k ? LS.primary : 'var(--border)'}`, background: mode === k ? LS.primary : 'var(--surface)', color: mode === k ? '#fff' : 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                      {text}
                    </button>
                  ))}
                </div>
                {mode === 'existing' && (
                  <>
                    <input style={{ ...field, marginTop: 10 }} value={supporterSearch} onChange={e => setSupporterSearch(e.target.value)} placeholder="Search supporters…" />
                    <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                      {filteredSupporters.map(s => (
                        <button key={s.id} type="button" onClick={() => pickSupporter(s)} aria-pressed={supporterId === s.id}
                          style={{ minHeight: 44, textAlign: 'left', padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${supporterId === s.id ? LS.primary : 'var(--border)'}`, background: 'var(--surface)', color: 'var(--text)', fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
                          {[s.first_name, s.last_name].filter(Boolean).join(' ') || s.email || 'Supporter'}
                          {declarationsBySupporter[s.id]?.valid ? ' · Gift Aid declaration on file' : ''}
                        </button>
                      ))}
                      {!filteredSupporters.length && <div style={{ fontSize: 13, color: 'var(--text2)' }}>No supporters match. Use New donor to add them.</div>}
                    </div>
                  </>
                )}
                {mode === 'new' && (
                  <>
                    <label style={label}>Donor name</label>
                    <input style={field} value={donorName} onChange={e => setDonorName(e.target.value)} placeholder="Full name" />
                    <label style={label}>Email (for the receipt)</label>
                    <input style={field} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="donor@example.org" />
                  </>
                )}
                {mode !== 'anonymous' && (
                  <>
                    <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', marginTop: 16 }}>
                      <input type="checkbox" checked={giftAid} onChange={e => setGiftAid(e.target.checked)} style={{ marginTop: 3 }} />
                      <span style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--text2)' }}><strong style={{ color: 'var(--text)' }}>Gift Aid this donation</strong>{Number(amount) > 0 ? ` — £${Number(amount).toFixed(2)} becomes £${(Number(amount) + reclaimFor(amount)).toFixed(2)} with Gift Aid.` : ' — claim an extra 25% from HMRC.'}</span>
                    </label>
                    {giftAid && declarationOnFile && (
                      <div style={{ marginTop: 10, background: 'var(--ok-bg)', color: 'var(--ok-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13, lineHeight: 1.6 }}>
                        A valid declaration is already on file for this supporter, so this gift will be ready to claim.
                      </div>
                    )}
                    {needsDeclaration && (
                      <div style={{ marginTop: 12, border: '1.5px solid var(--border)', borderRadius: 12, padding: 14 }}>
                        <div style={{ fontSize: 13.5, lineHeight: 1.65, color: 'var(--text2)' }}>{giftAidDeclarationText(org?.name)}</div>
                        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', marginTop: 12 }}>
                          <input type="checkbox" checked={taxConfirmed} onChange={e => setTaxConfirmed(e.target.checked)} style={{ marginTop: 3 }} />
                          <span style={{ fontSize: 13.5, color: 'var(--text)' }}>The donor confirmed this</span>
                        </label>
                        <label style={label}>Which gifts does this cover?</label>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {[['this_gift', 'Just this gift'], ['present_future', 'This and future gifts'], ['past_future', 'Past 4 years too']].map(([k, text]) => (
                            <button key={k} type="button" onClick={() => setScope(k)} aria-pressed={scope === k}
                              style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: `1.5px solid ${scope === k ? LS.primary : 'var(--border)'}`, background: scope === k ? LS.primary : 'var(--surface)', color: scope === k ? '#fff' : 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                              {text}
                            </button>
                          ))}
                        </div>
                        <label style={label}>Home address — house name/number and street</label>
                        <input style={field} value={addressLine1} onChange={e => setAddressLine1(e.target.value)} placeholder="1 High Street" />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                          <div>
                            <label style={label}>Town / city</label>
                            <input style={field} value={city} onChange={e => setCity(e.target.value)} />
                          </div>
                          <div>
                            <label style={label}>Postcode</label>
                            <input style={field} value={postcode} onChange={e => setPostcode(e.target.value)} placeholder="SW1A 1AA" />
                          </div>
                        </div>
                        <label style={label}>Country</label>
                        <select style={field} value={country} onChange={e => setCountry(e.target.value)}>
                          <option value="GB">United Kingdom</option>
                          <option value="IE">Ireland</option>
                          <option value="OTHER">Outside the UK</option>
                        </select>
                        <p style={{ fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.55, margin: '10px 0 0' }}>Declarations are kept for 6 years after the most recent claimed donation, as HMRC requires.</p>
                      </div>
                    )}
                  </>
                )}
                <label style={label}>Reference (optional)</label>
                <input style={field} value={reference} onChange={e => setReference(e.target.value)} placeholder="Bank reference, cheque number…" />
                {canReceipt && (
                  <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', marginTop: 14 }}>
                    <input type="checkbox" checked={sendReceipt} onChange={e => setSendReceipt(e.target.checked)} style={{ marginTop: 3 }} />
                    <span style={{ fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.55 }}>Email a receipt now. Receipts confirm the gift — they are not marketing, so they do not need marketing consent.</span>
                  </label>
                )}
              </>
            )}

            {error && <div role="alert" style={{ fontSize: 13.5, color: 'var(--danger-text)', background: 'var(--danger-bg)', borderRadius: 10, padding: '10px 12px', marginTop: 16, lineHeight: 1.6 }}>{error}</div>}
            {isMobile && staffMode && <p style={{ fontSize: 12.5, color: 'var(--text-faint)', lineHeight: 1.6, marginTop: 14 }}>Event cash is recorded anonymously and logged with your name for the audit trail. An admin can add donor details later if needed.</p>}
            <div style={isMobile ? {
              position: 'sticky', bottom: 0, display: 'flex', gap: 8,
              // Negative side margins run the footer edge to edge; the
              // safe-area padding keeps the buttons clear of the home bar.
              margin: '20px -22px 0', padding: '12px 22px calc(12px + env(safe-area-inset-bottom, 0px))',
              background: 'var(--surface)', borderTop: '1px solid var(--border)',
            } : { display: 'flex', gap: 8, marginTop: 20 }}>
              <button type="button" onClick={save} disabled={saving} style={{ minHeight: 48, padding: '12px 22px', borderRadius: 12, border: 'none', background: LS.primary, color: '#fff', fontWeight: 800, fontSize: 15, cursor: saving ? 'default' : 'pointer', fontFamily: 'inherit', opacity: saving ? 0.65 : 1, ...(isMobile ? { flex: 1 } : null) }}>
                {saving ? 'Recording…' : 'Record donation'}
              </button>
              <button type="button" onClick={onClose} disabled={saving} style={{ minHeight: 48, padding: '12px 18px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', ...(isMobile ? { flexShrink: 0 } : null) }}>Cancel</button>
            </div>
            {!isMobile && staffMode && <p style={{ fontSize: 12.5, color: 'var(--text-faint)', lineHeight: 1.6, marginTop: 14 }}>Event cash is recorded anonymously and logged with your name for the audit trail. An admin can add donor details later if needed.</p>}
          </>
        )}
      </motion.div>
    </div>
  )
}

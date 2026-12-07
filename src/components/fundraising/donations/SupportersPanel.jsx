import React, { useMemo, useState } from 'react'
import { LS } from '../fundraisingShared'
import { supporterName, summariseSupporters, updateSupporter, mergeSupporters } from './supporters'
import { sendDonorEmail } from '../../../lib/fundraisingClient'
import OrbitIcon from '../../orbit/OrbitIcon'

const money = (n) => `£${Number(n || 0).toFixed(2)}`
const field = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }
const ghost = { minHeight: 44, padding: '8px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }
const pill = (bg, color) => ({ display: 'inline-block', padding: '2px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 800, background: bg, color })

// Supporters are deliberately not a CRM, and never part of People/child
// records: donor details stay money-gated. The useful jobs here are thanking
// people quickly, keeping declarations and consent straight, and merging
// duplicates so totals stay true.
export default function SupportersPanel({ org, session, campaigns = [], supporters = [], donations = [], declarationsBySupporter = {}, onChanged }) {
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [mergeTarget, setMergeTarget] = useState('')

  const summarised = useMemo(() => summariseSupporters(supporters, donations), [supporters, donations])
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return summarised
      .filter(s => !q || `${s.first_name || ''} ${s.last_name || ''} ${s.email || ''}`.toLowerCase().includes(q))
      .sort((a, b) => b.total - a.total)
  }, [summarised, search])
  const unthanked = useMemo(() => donations.filter(d =>
    d.supporter_id && !d.thank_you_sent_at && ['paid', 'recorded', 'partially_refunded'].includes(d.status)
    && supporters.find(s => s.id === d.supporter_id)?.email
    && !supporters.find(s => s.id === d.supporter_id)?.do_not_contact
  ), [donations, supporters])
  const campaignName = (id) => campaigns.find(c => c.id === id)?.name || 'Campaign'

  const run = async (key, fn) => {
    setBusy(key); setError(''); setNotice('')
    try { await fn(); if (onChanged) await onChanged() } catch (e) { setError(e.message || 'That did not work. Please try again.') }
    setBusy('')
  }
  const thank = (d) => run(`thank-${d.id}`, async () => { await sendDonorEmail('thank_you', d.id, session); setNotice('Thank-you sent.') })

  return (
    <div>
      <p style={{ fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.65, margin: '0 0 14px' }}>
        Supporters are separate from young people and families — donor details stay with admins. Receipts confirm a gift and need no marketing consent; marketing email is a separate, explicit opt-in.
      </p>
      {error && <div role="alert" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, marginBottom: 10 }}>{error}</div>}
      {notice && <div role="status" style={{ background: 'var(--ok-bg)', color: 'var(--ok-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, marginBottom: 10 }}>{notice}</div>}

      {unthanked.length > 0 && (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 16, marginBottom: 14 }}>
          <h4 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 900, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}><OrbitIcon name="love" size={26} float />Waiting for a thank-you ({unthanked.length})</h4>
          <p style={{ fontSize: 13.5, color: 'var(--text2)', margin: '0 0 10px', lineHeight: 1.6 }}>One tap sends the thank-you. Quick thanks are what bring supporters back.</p>
          {unthanked.map(d => (
            <div key={d.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', borderTop: '1px solid var(--border)', padding: '8px 0' }}>
              <span style={{ flex: 1, fontSize: 14, color: 'var(--text)' }}>{d.donor_name} · {money(d.amount)} · {campaignName(d.campaign_id)} · {d.donation_date}</span>
              <button type="button" style={ghost} disabled={busy === `thank-${d.id}`} onClick={() => thank(d)}>{busy === `thank-${d.id}` ? 'Sending…' : 'Send thank-you'}</button>
            </div>
          ))}
        </div>
      )}

      <input style={{ ...field, marginBottom: 12 }} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search supporters…" aria-label="Search supporters" />
      {!filtered.length && <div style={{ background: 'var(--surface)', border: '1px dashed var(--border)', borderRadius: 14, padding: 20, color: 'var(--text2)', fontSize: 14 }}><OrbitIcon name="searching" size={34} float style={{ display: 'block', marginBottom: 8 }} />No supporters yet. They appear here automatically when you record a named donation.</div>}
      {filtered.map(s => {
        const declaration = declarationsBySupporter[s.id]
        const gifts = donations.filter(d => d.supporter_id === s.id)
        const open = openId === s.id
        return (
          <div key={s.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 14, marginBottom: 10 }}>
            <button type="button" onClick={() => setOpenId(open ? null : s.id)} aria-expanded={open}
              style={{ width: '100%', minHeight: 44, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', padding: 0 }}>
              <span style={{ flex: 1, fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{supporterName(s)}</span>
              {declaration?.valid
                ? <span style={pill('var(--ok-bg)', 'var(--ok-text)')}>Gift Aid declaration on file</span>
                : <span style={pill('var(--surface-hover)', 'var(--text2)')}>No declaration</span>}
              {s.email_consent_status === 'marketing' && <span style={pill('var(--surface-hover)', 'var(--text2)')}>Marketing opt-in</span>}
              {s.do_not_contact && <span style={pill('var(--danger-bg)', 'var(--danger-text)')}>Do not contact</span>}
              <span style={{ fontSize: 14, color: 'var(--text2)' }}>{money(s.total)} · {s.count} gift{s.count === 1 ? '' : 's'}{s.last ? ` · last ${s.last}` : ''}</span>
            </button>
            {open && (
              <SupporterDetail org={org} supporter={s} gifts={gifts} declaration={declaration} campaignName={campaignName}
                supporters={summarised} mergeTarget={mergeTarget} setMergeTarget={setMergeTarget}
                busy={busy} run={run} />
            )}
          </div>
        )
      })}
    </div>
  )
}

function SupporterDetail({ org, supporter: s, gifts, declaration, campaignName, supporters, mergeTarget, setMergeTarget, busy, run }) {
  const [form, setForm] = useState({
    email: s.email || '', phone: s.phone || '',
    address_line1: s.address_line1 || '', city: s.city || '', postcode: s.postcode || '', country: s.country || 'United Kingdom',
    email_consent_status: s.email_consent_status || 'unknown', do_not_contact: !!s.do_not_contact,
  })
  const set = (patch) => setForm(prev => ({ ...prev, ...patch }))
  const save = () => run(`save-${s.id}`, async () => {
    await updateSupporter(org.id, s.id, {
      email: form.email.trim().toLowerCase() || null, phone: form.phone.trim() || null,
      address_line1: form.address_line1.trim() || null, city: form.city.trim() || null,
      postcode: form.postcode.trim().toUpperCase() || null, country: form.country,
      email_consent_status: form.email_consent_status, do_not_contact: form.do_not_contact,
    })
  })
  const merge = () => run(`merge-${s.id}`, async () => {
    if (!mergeTarget) throw new Error('Choose the supporter record to keep.')
    await mergeSupporters(org.id, mergeTarget, s.id)
  })

  return (
    <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
      <div style={{ fontSize: 13.5, lineHeight: 1.65, color: 'var(--text2)' }}>
        {declaration?.valid
          ? `Gift Aid declaration on file since ${declaration.declaration_date} (${declaration.scope === 'all' ? 'past 4 years and future gifts' : declaration.scope === 'single' ? 'single gift' : 'this and future gifts'}).`
          : 'No valid Gift Aid declaration. A declaration needs the donor’s full name, home address including postcode, and confirmation they pay UK tax. Add one from the Gift Aid queue when a gift is waiting.'}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8, marginTop: 12 }}>
        <input style={field} value={form.email} onChange={e => set({ email: e.target.value })} placeholder="Email" aria-label="Email" />
        <input style={field} value={form.phone} onChange={e => set({ phone: e.target.value })} placeholder="Phone (optional)" aria-label="Phone" />
        <input style={field} value={form.address_line1} onChange={e => set({ address_line1: e.target.value })} placeholder="House name/number and street" aria-label="Home address" />
        <input style={field} value={form.city} onChange={e => set({ city: e.target.value })} placeholder="Town / city" aria-label="Town or city" />
        <input style={field} value={form.postcode} onChange={e => set({ postcode: e.target.value })} placeholder="Postcode" aria-label="Postcode" />
        <select style={field} value={form.email_consent_status} onChange={e => set({ email_consent_status: e.target.value })} aria-label="Email consent">
          <option value="unknown">Email consent: not asked</option>
          <option value="transactional_only">Receipts only</option>
          <option value="marketing">Marketing opt-in</option>
          <option value="unsubscribed">Unsubscribed</option>
        </select>
      </div>
      <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', marginTop: 10, fontSize: 13.5, color: 'var(--text)' }}>
        <input type="checkbox" checked={form.do_not_contact} onChange={e => set({ do_not_contact: e.target.checked })} />
        Do not contact this supporter
      </label>
      <button type="button" style={{ minHeight: 44, padding: '10px 18px', borderRadius: 10, border: 'none', background: LS.primary, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', marginTop: 12 }} disabled={busy === `save-${s.id}`} onClick={save}>
        {busy === `save-${s.id}` ? 'Saving…' : 'Save supporter'}
      </button>

      <h5 style={{ margin: '16px 0 8px', fontSize: 13.5, fontWeight: 900, color: 'var(--text)' }}>Gift history</h5>
      {gifts.length ? gifts.map(d => (
        <div key={d.id} style={{ fontSize: 13.5, color: 'var(--text2)', padding: '4px 0', borderTop: '1px solid var(--border)' }}>
          {d.donation_date} · {money(d.amount - (d.refunded_amount || 0))} · {campaignName(d.campaign_id)}{d.gift_aid ? ' · Gift Aid' : ''}{d.thank_you_sent_at ? ' · thanked' : ''}
        </div>
      )) : <div style={{ fontSize: 13.5, color: 'var(--text2)' }}>No gifts recorded yet.</div>}

      <h5 style={{ margin: '16px 0 8px', fontSize: 13.5, fontWeight: 900, color: 'var(--text)' }}>Duplicate record?</h5>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select style={{ ...field, flex: '1 1 220px' }} value={mergeTarget} onChange={e => setMergeTarget(e.target.value)} aria-label="Merge into">
          <option value="">Merge this record into…</option>
          {supporters.filter(x => x.id !== s.id).map(x => <option key={x.id} value={x.id}>{supporterName(x)}</option>)}
        </select>
        <button type="button" style={ghost} disabled={!mergeTarget || busy === `merge-${s.id}`} onClick={merge}>{busy === `merge-${s.id}` ? 'Merging…' : 'Merge'}</button>
      </div>
      <p style={{ fontSize: 12.5, color: 'var(--text-faint)', lineHeight: 1.6 }}>Merging moves gifts and declarations to the record you keep and marks this one merged — nothing is deleted.</p>
    </div>
  )
}

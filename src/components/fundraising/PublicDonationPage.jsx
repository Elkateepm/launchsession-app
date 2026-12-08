import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { giftAidDeclarationText, reclaimFor, GIFT_AID_WORDING_VERSION } from '../../lib/giftAid'

// Public, unauthenticated donation page at /pay/:slug. Data comes only from
// the get_public_donation_page RPC — there is deliberately no anon policy on
// campaigns or donations.
//
// Gift Aid is one short step in plain English and never blocks the gift: an
// incomplete declaration still completes the donation, and the charity can
// finish the declaration afterwards. Returning donors are recognised by
// email and offered a one-tap "use my saved details" — their address is
// resolved server-side and never sent to this browser.

const TEXT = 'var(--text)'
const MUTED = 'var(--text3)'
const BORDER = 'var(--border)'
const money = (n) => `£${Number(n || 0).toFixed(2)}`
const field = { width: '100%', boxSizing: 'border-box', minHeight: 48, padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${BORDER}`, background: 'var(--surface)', color: TEXT, fontSize: 16, fontFamily: 'inherit' }
const label = { display: 'block', fontSize: 13, fontWeight: 700, color: TEXT, margin: '16px 0 7px' }

export default function PublicDonationPage() {
  const [page, setPage] = useState(null)
  const [status, setStatus] = useState('loading')
  const [amount, setAmount] = useState(25)
  const [custom, setCustom] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [giftAid, setGiftAid] = useState(false)
  const [taxConfirmed, setTaxConfirmed] = useState(false)
  const [scope, setScope] = useState('present_future')
  const [addressLine1, setAddressLine1] = useState('')
  const [city, setCity] = useState('')
  const [postcode, setPostcode] = useState('')
  const [country, setCountry] = useState('GB')
  const [marketing, setMarketing] = useState(false)
  const [message, setMessage] = useState('')
  const [prefill, setPrefill] = useState(null)
  const [useSaved, setUseSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [thanks, setThanks] = useState(null)

  const slug = useMemo(() => window.location.pathname.replace(/^\/pay\//, '').replace(/\/$/, ''), [])
  const params = useMemo(() => new URLSearchParams(window.location.search), [])

  useEffect(() => {
    if (!slug) { setStatus('missing'); return }
    supabase.rpc('get_public_donation_page', { p_slug: slug }).then(({ data, error: err }) => {
      if (err || !data) { setStatus('missing'); return }
      setPage(data)
      setStatus('ok')
      const suggested = (data.suggested_amounts || [10, 25, 50, 100]).map(Number)
      if (suggested.length) setAmount(suggested.includes(25) ? 25 : suggested[0])
    })
  }, [slug])

  useEffect(() => {
    const cs = params.get('cs')
    if (!params.get('thanks') || !cs) return
    let tries = 0
    const poll = async () => {
      tries += 1
      try {
        const res = await fetch('/api/create-checkout-session', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'donation_status', checkout_session_id: cs }),
        })
        const data = await res.json().catch(() => ({}))
        if (data.status === 'paid') { setThanks('paid'); return }
        if (data.status === 'expired') { setThanks('expired'); return }
      } catch { /* keep polling briefly */ }
      if (tries < 12) setTimeout(poll, 2500)
      else setThanks('pending')
    }
    poll()
  }, [params])

  const chosenAmount = custom ? Number(custom) : amount
  const brand = page?.org_primary_color || '#1B9AAA'

  const checkPrefill = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return
    const { data } = await supabase.rpc('public_donor_prefill', { p_slug: slug, p_email: email })
    if (data?.known) {
      setPrefill(data)
      if (data.first_name && !name) setName(data.first_name)
      if (data.declaration_on_file) { setGiftAid(true); setUseSaved(true) }
    }
  }

  const donate = async () => {
    setError('')
    if (!chosenAmount || chosenAmount < 1) { setError('Choose an amount of £1 or more.'); return }
    if (!anonymous && !name.trim()) { setError('Please add your name, or choose to give anonymously.'); return }
    setBusy(true)
    try {
      const res = await fetch('/api/create-checkout-session', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'donation_checkout', slug, amount: chosenAmount,
          donor: {
            name: anonymous ? '' : name.trim(), email: email.trim(), anonymous,
            gift_aid: giftAid && !anonymous, tax_confirmed: taxConfirmed, use_saved_declaration: useSaved,
            scope, address_line1: addressLine1.trim(), city: city.trim(), postcode: postcode.trim(), country,
            marketing_opt_in: marketing, message: message.trim(), wording_version: GIFT_AID_WORDING_VERSION,
          },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.url) throw new Error(data.error || 'Card giving could not start. Please try again.')
      window.location.href = data.url
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  if (status === 'loading') return <Centered><div style={{ color: MUTED, fontSize: 15 }}>Loading…</div></Centered>
  if (status === 'missing') {
    return (
      <Centered>
        <div style={{ textAlign: 'center', maxWidth: 380 }}>
          <div style={{ fontSize: 19, fontWeight: 800, color: TEXT, marginBottom: 8 }}>This page isn't available</div>
          <div style={{ fontSize: 14.5, color: MUTED, lineHeight: 1.55 }}>The link may have expired, or the campaign may have finished. If someone shared it with you, ask them for an up-to-date link.</div>
        </div>
      </Centered>
    )
  }

  const raised = Number(page.raised || 0)
  const target = Number(page.target_amount || 0)
  const pct = target > 0 ? Math.min(100, Math.round((raised / target) * 100)) : null
  const amounts = (page.suggested_amounts || [10, 25, 50, 100]).map(Number)

  if (thanks) {
    return (
      <Centered>
        <div style={{ textAlign: 'center', maxWidth: 440 }}>
          <div style={{ fontSize: 24, fontWeight: 900, color: TEXT, marginBottom: 10 }}>
            {thanks === 'paid' ? 'Thank you — your gift is in' : thanks === 'expired' ? 'That payment did not complete' : 'Thank you — we are confirming your gift'}
          </div>
          <p style={{ fontSize: 15, color: MUTED, lineHeight: 1.65 }}>
            {thanks === 'paid'
              ? `${page.thank_you_message || `Your donation to ${page.campaign_name} has been recorded.`} A receipt is on its way to your email.`
              : thanks === 'expired'
                ? 'No money was taken. You can try again whenever you are ready.'
                : 'Your payment went through and is being recorded. Your receipt will follow by email.'}
          </p>
          {thanks === 'expired' && (
            <button type="button" onClick={() => { window.location.href = `/pay/${slug}` }} style={{ minHeight: 48, padding: '12px 22px', borderRadius: 12, border: 'none', background: brand, color: '#fff', fontWeight: 800, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit', marginTop: 14 }}>
              Try again
            </button>
          )}
        </div>
      </Centered>
    )
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--surface2)', padding: '0 0 48px' }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '28px 18px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 22 }}>
          {page.org_logo_url
            ? <img src={page.org_logo_url} alt="" style={{ width: 40, height: 40, borderRadius: 11, objectFit: 'contain', background: 'var(--logo-backdrop)', padding: 4, boxSizing: 'border-box' }} />
            : <div style={{ width: 40, height: 40, borderRadius: 11, background: brand, display: 'grid', placeItems: 'center', color: '#fff', fontWeight: 800, fontSize: 16 }}>{(page.org_name || '?').slice(0, 1)}</div>}
          <div style={{ fontSize: 14.5, fontWeight: 700, color: TEXT }}>{page.org_name}</div>
        </div>

        {page.campaign_image_url && <img src={page.campaign_image_url} alt="" style={{ width: '100%', borderRadius: 16, marginBottom: 20, display: 'block' }} />}
        <h1 style={{ fontSize: 27, fontWeight: 800, color: TEXT, lineHeight: 1.25, margin: '0 0 12px' }}>{page.campaign_name}</h1>
        {page.campaign_description && <p style={{ fontSize: 15.5, color: MUTED, lineHeight: 1.6, margin: '0 0 18px' }}>{page.campaign_description}</p>}
        {page.restricted_fund_label && (
          <div style={{ fontSize: 13.5, color: TEXT, background: 'var(--warn-bg)', borderRadius: 10, padding: '10px 12px', marginBottom: 16 }}>
            Gifts to this campaign are restricted: {page.restricted_fund_label}.
          </div>
        )}
        <div style={{ background: 'var(--surface)', border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16, marginBottom: 18 }}>
          <div style={{ fontSize: 20, fontWeight: 900, color: TEXT }}>{money(raised)} raised{target ? ` of ${money(target)}` : ''}</div>
          {pct !== null && (
            <div style={{ height: 10, borderRadius: 999, background: 'var(--surface-hover)', marginTop: 10, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${pct}%`, background: brand, borderRadius: 999 }} />
            </div>
          )}
          {page.end_date && <div style={{ fontSize: 13, color: MUTED, marginTop: 8 }}>Ends {page.end_date}</div>}
        </div>

        {!page.card_available ? (
          <div style={{ background: 'var(--surface)', border: `1px solid ${BORDER}`, borderRadius: 14, padding: 18 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 800, color: TEXT }}>Give by bank transfer</h2>
            {page.bank_transfer_instructions ? (
              <p style={{ fontSize: 15, color: MUTED, lineHeight: 1.65, whiteSpace: 'pre-line', margin: 0 }}>{page.bank_transfer_instructions}</p>
            ) : (
              <p style={{ fontSize: 15, color: MUTED, lineHeight: 1.65, margin: 0 }}>
                Card giving is not switched on for this campaign yet. {page.org_contact_email ? <>To give, contact <a href={`mailto:${page.org_contact_email}`} style={{ color: brand, fontWeight: 700 }}>{page.org_contact_email}</a>.</> : 'Please contact the organisation to give.'}
              </p>
            )}
          </div>
        ) : (
          <div style={{ background: 'var(--surface)', border: `1px solid ${BORDER}`, borderRadius: 14, padding: 18 }}>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800, color: TEXT }}>Donate by card</h2>
            <p style={{ fontSize: 13.5, color: MUTED, margin: '0 0 12px', lineHeight: 1.6 }}>Your gift goes directly to {page.org_name} through Stripe. LaunchSession never holds the money.</p>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {amounts.map(a => (
                <button key={a} type="button" onClick={() => { setAmount(a); setCustom('') }} aria-pressed={!custom && amount === a}
                  style={{ minHeight: 48, minWidth: 72, padding: '10px 16px', borderRadius: 999, border: `1.5px solid ${!custom && amount === a ? brand : BORDER}`, background: !custom && amount === a ? brand : 'var(--surface)', color: !custom && amount === a ? '#fff' : TEXT, fontWeight: 800, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit' }}>
                  £{a}
                </button>
              ))}
            </div>
            <label style={label}>Or your own amount (£)</label>
            <input style={field} inputMode="decimal" value={custom} onChange={e => setCustom(e.target.value)} placeholder="e.g. 35" />

            <label style={label}>Your email (for your receipt)</label>
            <input style={field} type="email" value={email} onChange={e => setEmail(e.target.value)} onBlur={checkPrefill} placeholder="you@example.org" />
            {prefill?.known && (
              <div style={{ marginTop: 10, background: 'var(--ok-bg)', color: 'var(--ok-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, lineHeight: 1.6 }}>
                Welcome back{prefill.first_name ? `, ${prefill.first_name}` : ''}.{prefill.declaration_on_file ? ' Your Gift Aid details are saved — one tap below uses them.' : ''}
              </div>
            )}

            <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', marginTop: 16, fontSize: 14.5, color: TEXT }}>
              <input type="checkbox" checked={anonymous} onChange={e => setAnonymous(e.target.checked)} />
              Give anonymously (your name is not shown or stored with the gift)
            </label>
            {!anonymous && (
              <>
                <label style={label}>Your name</label>
                <input style={field} value={name} onChange={e => setName(e.target.value)} placeholder="Full name" />
              </>
            )}

            {!anonymous && (
              <div style={{ marginTop: 18, border: `1.5px solid ${BORDER}`, borderRadius: 12, padding: 14 }}>
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input type="checkbox" checked={giftAid} onChange={e => setGiftAid(e.target.checked)} style={{ marginTop: 3 }} />
                  <span style={{ fontSize: 14.5, lineHeight: 1.55, color: TEXT }}>
                    <strong>Add Gift Aid</strong> — {chosenAmount > 0 ? `your ${money(chosenAmount)} becomes ${money(chosenAmount + reclaimFor(chosenAmount))}` : 'HMRC adds 25%'} at no cost to you.
                  </span>
                </label>
                {giftAid && prefill?.declaration_on_file && (
                  <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', marginTop: 12 }}>
                    <input type="checkbox" checked={useSaved} onChange={e => setUseSaved(e.target.checked)} style={{ marginTop: 3 }} />
                    <span style={{ fontSize: 14, color: TEXT }}>Use my saved Gift Aid details</span>
                  </label>
                )}
                {giftAid && !useSaved && (
                  <>
                    <p style={{ fontSize: 13.5, lineHeight: 1.65, color: MUTED, margin: '12px 0 0' }}>{giftAidDeclarationText(page.org_name)}</p>
                    <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', marginTop: 12 }}>
                      <input type="checkbox" checked={taxConfirmed} onChange={e => setTaxConfirmed(e.target.checked)} style={{ marginTop: 3 }} />
                      <span style={{ fontSize: 14, color: TEXT }}>I confirm this</span>
                    </label>
                    <label style={label}>Which gifts does this cover?</label>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {[['this_gift', 'Just this gift'], ['present_future', 'This and future gifts'], ['past_future', 'Past 4 years too']].map(([k, text]) => (
                        <button key={k} type="button" onClick={() => setScope(k)} aria-pressed={scope === k}
                          style={{ minHeight: 48, padding: '10px 14px', borderRadius: 999, border: `1.5px solid ${scope === k ? brand : BORDER}`, background: scope === k ? brand : 'var(--surface)', color: scope === k ? '#fff' : TEXT, fontWeight: 700, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }}>
                          {text}
                        </button>
                      ))}
                    </div>
                    <label style={label}>Home address — house name/number and street</label>
                    <input style={field} value={addressLine1} onChange={e => setAddressLine1(e.target.value)} placeholder="1 High Street" />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div><label style={label}>Town / city</label><input style={field} value={city} onChange={e => setCity(e.target.value)} /></div>
                      <div><label style={label}>Postcode</label><input style={field} value={postcode} onChange={e => setPostcode(e.target.value)} placeholder="SW1A 1AA" /></div>
                    </div>
                    <label style={label}>Country</label>
                    <select style={field} value={country} onChange={e => setCountry(e.target.value)}>
                      <option value="GB">United Kingdom</option>
                      <option value="IE">Ireland</option>
                      <option value="OTHER">Outside the UK</option>
                    </select>
                    <p style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.6, margin: '10px 0 0' }}>
                      Gift Aid is optional — your gift goes through either way. If anything is missing, {page.org_name} can email you to finish it.
                    </p>
                  </>
                )}
              </div>
            )}

            <label style={label}>Message (optional)</label>
            <input style={field} value={message} onChange={e => setMessage(e.target.value)} placeholder="A few words for the team…" />
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', marginTop: 14 }}>
              <input type="checkbox" checked={marketing} onChange={e => setMarketing(e.target.checked)} style={{ marginTop: 3 }} />
              <span style={{ fontSize: 13.5, color: MUTED, lineHeight: 1.55 }}>Email me occasional updates from {page.org_name}. Separate from your receipt — receipts always arrive.</span>
            </label>

            {error && <div role="alert" style={{ fontSize: 14, color: 'var(--danger-text)', background: 'var(--danger-bg)', borderRadius: 10, padding: '10px 12px', marginTop: 14 }}>{error}</div>}
            <button type="button" onClick={donate} disabled={busy}
              style={{ width: '100%', minHeight: 54, marginTop: 18, borderRadius: 12, border: 'none', background: brand, color: '#fff', fontWeight: 900, fontSize: 16, cursor: busy ? 'default' : 'pointer', fontFamily: 'inherit', opacity: busy ? 0.65 : 1 }}>
              {busy ? 'Taking you to Stripe…' : `Donate ${chosenAmount > 0 ? money(chosenAmount) : ''} by card`}
            </button>
            <p style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.6, margin: '12px 0 0', textAlign: 'center' }}>
              Secure checkout by Stripe. {page.charity_number ? `${page.org_name} is a registered charity (${page.charity_number}).` : ''}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

function Centered({ children }) {
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--surface2)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
      {children}
    </div>
  )
}

import React, { useEffect, useState } from 'react'
import { feeCheckout, feeInfo } from '../../services/feePaymentsApi'
import { brandPalette, contrastRatio, darken, hexToRgb } from '../../lib/brandColors'
import { bankReference, money } from '../../lib/paymentsBoard'

// The page a family opens from a pay link: /fees/<token>.
//
// Everything comes from the server (fee_info), which shows only what a family
// needs: the organisation's name and logo, what the charge is for, the first
// name it's for, and how much is left. Bank transfer comes first; paying by
// card through the organisation's own Stripe account is the other option,
// shown only when the organisation has connected one.

const TEXT = '#0f172a'
const MUTED = '#475569'
const BORDER = '#e2e8f0'

function brandFor(org) {
  const primary = hexToRgb(org?.primaryColor) ? org.primaryColor : '#1B9AAA'
  let ink = brandPalette(primary, false).ink
  for (let i = 0; contrastRatio(ink, '#ffffff') < 4.5 && i < 20; i++) ink = darken(ink, 0.08)
  return { ink, hero: `linear-gradient(135deg, ${darken(ink, 0.1)} 0%, ${ink} 100%)` }
}

export default function PublicFeePage() {
  // Read once: the address bar is tidied after a return from Stripe, and the
  // page must keep knowing it was a return.
  const [{ token, returning, cs }] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return { token: window.location.pathname.replace(/^\/fees\//, '').replace(/\/$/, ''), returning: params.get('paid') === '1', cs: params.get('cs') }
  })
  const [info, setInfo] = useState(null)
  const [state, setState] = useState('loading') // loading | ok | missing | error
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')

  useEffect(() => {
    let alive = true
    const ask = async (tries) => {
      const { data, error: err } = await feeInfo(token, cs)
      if (!alive) return
      if (err) { setState(/not right|not available/i.test(err) ? 'missing' : 'error'); setError(err); return }
      // Back from Stripe a moment before Stripe has finished: ask again briefly.
      if (returning && !data.justPaid && data.status !== 'paid' && tries > 0) { setTimeout(() => ask(tries - 1), 1500); return }
      setInfo(data); setState('ok')
      if (returning) window.history.replaceState(null, '', window.location.pathname)
    }
    ask(returning ? 4 : 0)
    return () => { alive = false }
  }, [token, cs, returning])

  const pay = async () => {
    setPaying(true); setError('')
    const { data, error: err } = await feeCheckout(token)
    if (err || !data?.url) { setPaying(false); setError(err || 'Card payment is not available right now. Please use bank transfer.'); return }
    window.location.assign(data.url)
  }
  const copy = async (label, value) => {
    try { await navigator.clipboard.writeText(value); setCopied(label); setTimeout(() => setCopied(''), 1800) } catch { /* nothing to do */ }
  }

  if (state === 'loading') return <Shell><p style={{ color: MUTED, textAlign: 'center', padding: 40 }}>{returning ? 'Checking your payment…' : 'Loading…'}</p></Shell>
  if (state !== 'ok') {
    return (
      <Shell>
        <div style={{ textAlign: 'center', padding: '40px 20px' }}>
          <h1 style={{ fontSize: 21, color: TEXT, margin: '0 0 8px' }}>{state === 'missing' ? "This pay link isn't working" : 'Something went wrong'}</h1>
          <p style={{ color: MUTED, fontSize: 15, lineHeight: 1.55, margin: 0 }}>{state === 'missing' ? 'Please ask whoever sent it for a new one.' : 'Please try again in a minute.'}</p>
        </div>
      </Shell>
    )
  }

  const brand = brandFor(info.org)
  const ref = bankReference({ title: info.title }, { first_name: info.childFirstName })
  const settled = info.status === 'paid' || info.status === 'waived'

  return (
    <Shell>
      <header style={{ background: brand.hero, color: '#fff', borderRadius: 22, padding: '22px 20px', marginBottom: 16 }}>
        {info.org.logoUrl && <img src={info.org.logoUrl} alt="" style={{ height: 40, maxWidth: 180, objectFit: 'contain', background: '#fff', borderRadius: 10, padding: 6, marginBottom: 14 }} />}
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1.4, textTransform: 'uppercase', opacity: 0.9 }}>{info.org.name}</div>
        <h1 style={{ fontSize: 26, lineHeight: 1.15, margin: '6px 0 4px', fontWeight: 900 }}>{info.title}</h1>
        {info.childFirstName && <div style={{ fontSize: 15, opacity: 0.92 }}>for {info.childFirstName}</div>}
      </header>

      {info.justPaid && <Banner tone="ok">Thank you, your card payment has gone through. {info.org.name} can see it now.</Banner>}
      {returning && !info.justPaid && info.status !== 'paid' && <Banner tone="info">We haven't heard from Stripe yet. If you finished paying, this page will show it shortly.</Banner>}

      <section style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 18, padding: 18, marginBottom: 16 }}>
        {settled ? (
          <div style={{ textAlign: 'center', padding: '6px 0' }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: '#15803d' }}>{info.status === 'waived' ? 'Nothing to pay' : 'Paid in full'}</div>
            <div style={{ fontSize: 14.5, color: MUTED, marginTop: 4 }}>{info.status === 'waived' ? `${info.org.name} has cleared this one.` : `${money(info.paid)} received. Thank you.`}</div>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: MUTED }}>To pay</div>
            <div style={{ fontSize: 36, fontWeight: 900, color: TEXT, fontVariantNumeric: 'tabular-nums' }}>{money(info.remaining)}</div>
            <div style={{ fontSize: 14, color: info.status === 'overdue' ? '#b91c1c' : MUTED, fontWeight: info.status === 'overdue' ? 800 : 500 }}>
              {info.paid > 0 ? `${money(info.paid)} of ${money(info.amount)} already paid. ` : ''}
              {info.dueDate ? `${info.status === 'overdue' ? 'Was due' : 'Due'} ${new Date(`${info.dueDate}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' })}` : ''}
            </div>
            {info.description && <p style={{ fontSize: 14, color: MUTED, lineHeight: 1.5, margin: '10px 0 0' }}>{info.description}</p>}
          </>
        )}
      </section>

      {!settled && (
        <>
          {info.bank && (
            <section style={{ background: '#fff', border: `2px solid ${brand.ink}`, borderRadius: 18, padding: 18, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 4 }}>
                <h2 style={{ fontSize: 18, margin: 0, color: TEXT }}>Pay by bank transfer</h2>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#fff', background: brand.ink, borderRadius: 99, padding: '3px 10px' }}>Preferred</span>
              </div>
              <p style={{ fontSize: 14, color: MUTED, margin: '0 0 12px', lineHeight: 1.5 }}>Our first choice: all of it reaches {info.org.name}, with no card fees.</p>
              {[['Name', info.bank.accountName], ['Sort code', info.bank.sortCode], ['Account number', info.bank.accountNumber], ['Reference', ref]].map(([k, v]) => (
                <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: `1px solid ${BORDER}` }}>
                  <span style={{ flex: '0 0 118px', fontSize: 13.5, color: MUTED, fontWeight: 700 }}>{k}</span>
                  <span style={{ flex: 1, fontSize: 16, fontWeight: 800, color: TEXT, fontVariantNumeric: 'tabular-nums', wordBreak: 'break-word' }}>{v}</span>
                  <button type="button" onClick={() => copy(k, v)} aria-label={`Copy ${k}`} style={{ minHeight: 36, padding: '0 12px', borderRadius: 10, border: `1.5px solid ${BORDER}`, background: '#fff', color: brand.ink, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{copied === k ? 'Copied' : 'Copy'}</button>
                </div>
              ))}
              {info.bank.hint && <p style={{ fontSize: 13.5, color: MUTED, margin: '8px 0 0' }}>{info.bank.hint}</p>}
            </section>
          )}

          {info.card && (
            <section style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 18, padding: 18, marginBottom: 12 }}>
              <h2 style={{ fontSize: 18, margin: '0 0 4px', color: TEXT }}>{info.bank ? 'Or pay online by card' : 'Pay online by card'}</h2>
              <p style={{ fontSize: 14, color: MUTED, margin: '0 0 12px', lineHeight: 1.5 }}>Card, Apple Pay or Google Pay, on Stripe's secure page. You'll come straight back here.</p>
              <button type="button" onClick={pay} disabled={paying}
                style={{ width: '100%', minHeight: 52, borderRadius: 14, border: 'none', background: info.bank ? '#fff' : brand.ink, color: info.bank ? brand.ink : '#fff', outline: info.bank ? `2px solid ${brand.ink}` : 'none', fontSize: 16, fontWeight: 900, cursor: 'pointer', opacity: paying ? 0.6 : 1 }}>
                {paying ? 'Opening Stripe…' : `Pay ${money(info.remaining)} by card`}
              </button>
            </section>
          )}

          {!info.bank && !info.card && (
            <Banner tone="info">{info.org.name} hasn't added a way to pay online yet. Please pay them the way you usually do.</Banner>
          )}
          {error && <Banner tone="error">{error}</Banner>}
        </>
      )}

      <p style={{ textAlign: 'center', fontSize: 12.5, color: '#94a3b8', margin: '22px 0 8px' }}>Sent through LaunchSession for {info.org.name}</p>
    </Shell>
  )
}

function Shell({ children }) {
  return (
    <main style={{ minHeight: '100vh', background: '#f8fafc', fontFamily: 'Inter, system-ui, -apple-system, sans-serif', padding: '18px 16px calc(24px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', colorScheme: 'light' }}>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>{children}</div>
    </main>
  )
}

function Banner({ tone, children }) {
  const c = { ok: ['#dcfce7', '#166534'], info: ['#e0f2fe', '#075985'], error: ['#fee2e2', '#991b1b'] }[tone]
  return <div role={tone === 'error' ? 'alert' : 'status'} style={{ background: c[0], color: c[1], borderRadius: 14, padding: '12px 14px', fontSize: 14.5, fontWeight: 700, lineHeight: 1.45, marginBottom: 14 }}>{children}</div>
}

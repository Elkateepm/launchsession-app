import React, { useState } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { cleanBank, hasBank } from '../../lib/paymentsBoard'
import { stripeForget, stripeStart } from '../../services/feePaymentsApi'
import { card, brandBtn, quietBtn, smallBtn, field, SectionHead, Notice, Pill } from './paymentsUi'

// How families pay: bank transfer (always shown first on a pay link) and,
// optionally, card through the organisation's own Stripe account.
export default function GetPaid({ org, isAdmin, isMobile, bank, connect, session, onBankSaved, onRecheck, onConnectChanged }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1fr) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
      <BankCard org={org} isAdmin={isAdmin} bank={bank} session={session} onSaved={onBankSaved} />
      <StripeCard org={org} isAdmin={isAdmin} connect={connect} onRecheck={onRecheck} onConnectChanged={onConnectChanged} />
    </div>
  )
}

function BankCard({ org, isAdmin, bank, session, onSaved }) {
  const [editing, setEditing] = useState(!hasBank(bank))
  const [form, setForm] = useState({ name: bank?.bank_account_name || '', sortCode: bank?.bank_sort_code || '', accountNumber: bank?.bank_account_number || '', hint: bank?.bank_reference_hint || '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  const save = async () => {
    const { value, error: bad } = cleanBank(form)
    if (bad) { setError(bad); return }
    setSaving(true); setError('')
    const row = { org_id: org.id, ...value, updated_at: new Date().toISOString(), updated_by: session?.user?.id || null }
    const { data, error: err } = await supabase.from('org_payment_settings').upsert(row, { onConflict: 'org_id' }).select().maybeSingle()
    setSaving(false)
    if (err) { setError(`That didn't save: ${err.message}`); return }
    setEditing(false)
    onSaved(data || row)
  }

  return (
    <section aria-labelledby="gp-bank" style={card}>
      <SectionHead id="gp-bank" title="Bank transfer" action={<Pill tone="ok">Preferred</Pill>} />
      <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text3)', lineHeight: 1.55 }}>
        Every pay link shows these first, with a reference to use, so the money arrives with nothing taken off it.
      </p>
      {!isAdmin && !hasBank(bank) && <Notice tone="info">An owner or administrator can add the bank details.</Notice>}
      {(!editing || !isAdmin) && hasBank(bank) ? (
        <>
          <dl style={{ margin: '0 0 14px', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 16px', fontSize: 14 }}>
            <dt style={{ color: 'var(--text3)', fontWeight: 700 }}>Name</dt><dd style={{ margin: 0, fontWeight: 800, color: 'var(--text)' }}>{bank.bank_account_name}</dd>
            <dt style={{ color: 'var(--text3)', fontWeight: 700 }}>Sort code</dt><dd style={{ margin: 0, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{bank.bank_sort_code}</dd>
            <dt style={{ color: 'var(--text3)', fontWeight: 700 }}>Account</dt><dd style={{ margin: 0, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{bank.bank_account_number}</dd>
            {bank.bank_reference_hint && <><dt style={{ color: 'var(--text3)', fontWeight: 700 }}>Note</dt><dd style={{ margin: 0, color: 'var(--text2)' }}>{bank.bank_reference_hint}</dd></>}
          </dl>
          {isAdmin && <button type="button" onClick={() => setEditing(true)} style={{ ...quietBtn, ...smallBtn }}><Icon name="✏️" size={14} />Change</button>}
        </>
      ) : isAdmin ? (
        <div>
          <Field label="Name on the account" id="gp-name"><input id="gp-name" value={form.name} onChange={set('name')} autoComplete="off" style={field} /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: 10 }}>
            <Field label="Sort code" id="gp-sc"><input id="gp-sc" value={form.sortCode} onChange={set('sortCode')} inputMode="numeric" placeholder="12-34-56" autoComplete="off" style={field} /></Field>
            <Field label="Account number" id="gp-an"><input id="gp-an" value={form.accountNumber} onChange={set('accountNumber')} inputMode="numeric" placeholder="12345678" autoComplete="off" style={field} /></Field>
          </div>
          <Field label="Note for families (optional)" id="gp-hint"><input id="gp-hint" value={form.hint} onChange={set('hint')} placeholder="For example: we check transfers every Friday" style={field} /></Field>
          {error && <Notice>{error}</Notice>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={save} disabled={saving} style={{ ...brandBtn, flex: 1, minHeight: 44, opacity: saving ? 0.6 : 1 }}>{saving ? 'Saving…' : 'Save bank details'}</button>
            {hasBank(bank) && <button type="button" onClick={() => setEditing(false)} style={{ ...quietBtn, minHeight: 44 }}>Cancel</button>}
          </div>
        </div>
      ) : null}
    </section>
  )
}

function StripeCard({ org, isAdmin, connect, onRecheck, onConnectChanged }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [confirmForget, setConfirmForget] = useState(false)
  const acct = connect?.account

  const start = async () => {
    setBusy('start'); setError('')
    const { data, error: err } = await stripeStart(org.id)
    if (err || !data?.url) { setBusy(''); setError(err || 'Stripe did not answer. Try again in a moment.'); return }
    window.location.assign(data.url)
  }
  const recheck = async () => { setBusy('check'); await onRecheck(); setBusy('') }
  const forget = async () => {
    setBusy('forget'); setError('')
    const { data, error: err } = await stripeForget(org.id)
    setBusy(''); setConfirmForget(false)
    if (err) setError(err)
    else onConnectChanged(data)
  }

  let pill, body, actions = null
  if (connect == null) {
    pill = <Pill>Checking…</Pill>
    body = 'Asking Stripe…'
  } else if (connect.unreachable) {
    pill = <Pill tone="warn">Can't check</Pill>
    body = 'We could not reach the server to check your Stripe account. Bank transfer still works.'
    actions = <button type="button" onClick={recheck} style={{ ...quietBtn, ...smallBtn }}>Try again</button>
  } else if (!connect.configured) {
    pill = <Pill>Not available yet</Pill>
    body = 'Paying by card is not switched on for LaunchSession yet. Families can pay by bank transfer in the meantime.'
  } else if (!acct) {
    pill = <Pill>Not connected</Pill>
    body = 'Connect your own Stripe account and families can pay by card, Apple Pay or Google Pay from the same link. The money goes straight to your account; Stripe takes its usual fee and LaunchSession takes nothing.'
    actions = isAdmin
      ? <button type="button" onClick={start} disabled={!!busy} style={{ ...brandBtn, minHeight: 44, opacity: busy ? 0.6 : 1 }}>{busy === 'start' ? 'Opening Stripe…' : 'Connect Stripe'}</button>
      : <Notice tone="info">An owner or administrator can connect Stripe.</Notice>
  } else if (!acct.chargesEnabled) {
    pill = <Pill tone="warn">Finish setting up</Pill>
    body = acct.detailsSubmitted
      ? 'Stripe is checking your details. Card payments switch on as soon as they are happy; this can take a few minutes.'
      : 'Stripe needs a few more details (your organisation, who runs it and where to pay out) before you can take cards.'
    actions = <>
      {isAdmin && !acct.detailsSubmitted && <button type="button" onClick={start} disabled={!!busy} style={{ ...brandBtn, minHeight: 44 }}>{busy === 'start' ? 'Opening Stripe…' : 'Continue in Stripe'}</button>}
      <button type="button" onClick={recheck} disabled={!!busy} style={{ ...quietBtn, minHeight: 44 }}>{busy === 'check' ? 'Checking…' : 'Check again'}</button>
    </>
  } else {
    pill = <Pill tone="ok">Taking cards</Pill>
    body = <>Card payments go to <strong>{acct.name || 'your Stripe account'}</strong>{acct.payoutsEnabled ? '' : ', and Stripe will pay out once it has your bank account'}. Refunds and disputes are handled in your Stripe dashboard.{acct.due > 0 ? ` Stripe has asked for ${acct.due} more ${acct.due === 1 ? 'detail' : 'details'}.` : ''}</>
    actions = <>
      <a href="https://dashboard.stripe.com/" target="_blank" rel="noreferrer" style={{ ...quietBtn, minHeight: 44, textDecoration: 'none' }}>Open Stripe</a>
      {isAdmin && acct.due > 0 && <button type="button" onClick={start} style={{ ...brandBtn, minHeight: 44 }}>Update details</button>}
    </>
  }

  return (
    <section aria-labelledby="gp-stripe" style={card}>
      <SectionHead id="gp-stripe" title="Card, through Stripe" action={pill} />
      <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text3)', lineHeight: 1.55 }}>{body}</p>
      {connect?.mode === 'test' && acct && <Notice tone="info">Stripe test mode: no real money moves.</Notice>}
      {error && <Notice>{error}</Notice>}
      {actions && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>{actions}</div>}
      {isAdmin && acct && (
        <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--border-soft)' }}>
          {confirmForget ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: 'var(--text2)', flex: '1 1 200px' }}>Stop taking cards through this account? Payments already made stay in it.</span>
              <button type="button" onClick={() => setConfirmForget(false)} style={{ ...quietBtn, ...smallBtn }}>Keep it</button>
              <button type="button" onClick={forget} disabled={!!busy} style={{ ...quietBtn, ...smallBtn, color: 'var(--danger-text)' }}>{busy === 'forget' ? 'Disconnecting…' : 'Disconnect'}</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmForget(true)} style={{ border: 'none', background: 'none', padding: 0, fontSize: 13, fontWeight: 700, color: 'var(--text3)', cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit' }}>Use a different Stripe account</button>
          )}
        </div>
      )}
    </section>
  )
}

function Field({ label, id, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label htmlFor={id} style={{ display: 'block', fontSize: 12.5, fontWeight: 800, color: 'var(--text3)', marginBottom: 6 }}>{label}</label>
      {children}
    </div>
  )
}

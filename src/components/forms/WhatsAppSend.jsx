import React, { useEffect, useState } from 'react'
import Icon from '../../lib/icons'
import { whatsappApi } from '../../lib/whatsappApi'
import { formMessage, toWaNumber, waLink } from '../../lib/whatsapp'
import { BTN, BTN_BRAND, FormSheet, formLink } from './FormsLibrary'

// Sending a form by WhatsApp. With a WhatsApp Business account connected in
// Settings it goes to everyone at once. Without one, each person is a tap that
// opens the sender's own WhatsApp with the message written, so it works on day
// one and costs nothing.

// WhatsApp's own dark green: the bright one leaves white text unreadable.
const GREEN = { ...BTN, background: '#075E54', color: '#fff', border: '1px solid transparent' }
const label = { display: 'block', margin: '0 0 8px', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }
const hint = { margin: '9px 2px 0', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.5 }

export function PeopleList({ list, missing = [], missingWhat, title = 'Who was there', off, onToggle, action }) {
  if (!list.length) return null
  return (
    <fieldset style={{ border: 'none', padding: 0, margin: '0 0 10px', minWidth: 0 }}>
      <legend style={label}>{title}</legend>
      <div style={{ display: 'grid', maxHeight: action ? 260 : 190, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 12 }}>
        {list.map((p, i) => {
          const row = { display: 'flex', alignItems: 'center', gap: 11, minHeight: 44, padding: '6px 12px', boxSizing: 'border-box', borderTop: i ? '1px solid var(--border-soft, var(--border))' : 'none' }
          const name = <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700, color: 'var(--text)', overflowWrap: 'anywhere' }}>{p.name}</span>
          return action ? <div key={p.id} style={row}>{name}{action(p)}</div> : (
            <label key={p.id} style={{ ...row, cursor: 'pointer' }}>
              <input type="checkbox" checked={!off.has(p.id)} onChange={() => onToggle(p.id)} style={{ width: 18, height: 18, flexShrink: 0, accentColor: 'var(--org-solid)' }} />
              {name}
            </label>
          )
        })}
      </div>
      {missing.length > 0 && <p style={{ ...hint, marginTop: 7 }}>No {missingWhat} for {missing.length === 1 ? missing[0] : `${missing.length} others`}. Use the link or QR code for them.</p>}
    </fieldset>
  )
}

/** The organisation's connection: null until it has been looked up. */
export function useWhatsapp(wanted = true) {
  const [status, setStatus] = useState(null)
  useEffect(() => {
    if (!wanted) return undefined
    let cancelled = false
    whatsappApi('whatsapp_status').then(s => { if (!cancelled) setStatus(s) })
    return () => { cancelled = true }
  }, [wanted])
  return status
}

/**
 * people: [{ id, name, phone }]. `onBefore` runs first and can stop the send by
 * returning false. `onSent` gets { sent, failed } once WhatsApp has taken them.
 */
export default function WhatsAppSend({ org, form, session, url, people, missing, status, onBefore, onSent, onSetUp }) {
  const [off, setOff] = useState(new Set())
  const [opened, setOpened] = useState(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const picked = people.filter(p => !off.has(p.id))
  const toggle = id => setOff(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })

  if (!status) return <p role="status" style={{ fontSize: 13.5, color: 'var(--text3)', margin: '0 0 12px' }}>Checking WhatsApp…</p>
  if (!people.length) return <p style={{ fontSize: 13.5, color: 'var(--text3)', margin: '0 0 12px', lineHeight: 1.55 }}>There are no mobile numbers for this group. Share the link or QR code instead.</p>

  if (!status.ready) {
    const text = formMessage({ orgName: org.name, formName: form.name, sessionTitle: session?.title, url })
    return (
      <div style={{ marginBottom: 14 }}>
        <PeopleList title={session ? undefined : 'Who to message'} list={people} missing={missing} missingWhat="mobile number" action={p => (
          <a href={waLink(p.phone, text)} target="_blank" rel="noreferrer" aria-label={`Open WhatsApp to message ${p.name}`}
            onClick={() => { onBefore?.(); setOpened(prev => new Set(prev).add(p.id)) }}
            style={{ ...(opened.has(p.id) ? BTN : GREEN), textDecoration: 'none', flexShrink: 0, padding: '0 12px' }}>
            {opened.has(p.id) ? <><Icon name="✓" /> Opened</> : <><Icon name="💬" /> Message</>}
          </a>
        )} />
        <p style={hint}>Each one opens your own WhatsApp with the message written. You press send.</p>
        {onSetUp && (
          <button type="button" onClick={onSetUp} style={{ ...BTN, marginTop: 9, width: '100%' }}>
            {status.connected ? 'See why WhatsApp is not ready' : 'Connect WhatsApp to message everyone at once'}
          </button>
        )}
      </div>
    )
  }

  const send = async () => {
    setError(''); setBusy(true)
    if (onBefore && await onBefore() === false) { setBusy(false); return }
    const r = await whatsappApi('whatsapp_form', { form_id: form.id, session_id: session?.id, phones: picked.map(p => p.phone) })
    setBusy(false)
    if (!r.ok) { setError(`Nothing was sent. ${r.error}`); return }
    const name = Object.fromEntries(people.map(p => [p.phone, p.name]))
    onSent({ sent: r.sent, failed: (r.failed || []).map(n => name[n] || `+${n}`) })
  }
  return (
    <div style={{ marginBottom: 8 }}>
      <PeopleList title={session ? undefined : 'Who to message'} list={people} missing={missing} missingWhat="mobile number" off={off} onToggle={toggle} />
      <button type="button" onClick={send} disabled={busy || !picked.length || picked.length > 100} style={{ ...GREEN, width: '100%', minHeight: 50, fontSize: 15, opacity: picked.length ? 1 : 0.55 }}>
        <Icon name="💬" /> {busy ? 'Sending…' : picked.length ? `WhatsApp ${picked.length} ${picked.length === 1 ? 'person' : 'people'}` : 'Choose who to message'}
      </button>
      <p style={hint}>{picked.length > 100 ? 'Choose 100 people or fewer.' : `From ${status.phone || 'your WhatsApp number'}. Only message people who have agreed to hear from you on WhatsApp.`}</p>
      {error && <div role="alert" style={{ padding: '11px 14px', borderRadius: 11, background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.45, marginTop: 10 }}>{error}</div>}
    </div>
  )
}

/** The same thing for any form: people you already know of, or numbers you type. */
export function WhatsAppFormSheet({ org, form, recipients, onClose, onSetUp }) {
  const status = useWhatsapp()
  const [typed, setTyped] = useState('')
  const [done, setDone] = useState(null)
  const url = formLink(org, form)

  const known = !!recipients
  const people = []
  const missing = []
  for (const r of known ? recipients : typed.split(/[,\n]/).filter(t => t.trim()).map(t => ({ name: t.trim(), phone: t }))) {
    const phone = toWaNumber(r.phone)
    if (!phone) missing.push(r.name)
    else if (!people.some(p => p.phone === phone)) people.push({ id: phone, name: r.name, phone })
  }

  return (
    <FormSheet title="Send on WhatsApp" subtitle={form.name} onClose={onClose}>
      {done ? (
        <div role="status">
          <p style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800, color: 'var(--text)', lineHeight: 1.5 }}>Sent to {done.sent} {done.sent === 1 ? 'person' : 'people'}.{done.failed.length > 0 && ` Could not send to ${done.failed.join(', ')}.`}</p>
          <button type="button" onClick={onClose} style={{ ...BTN_BRAND, width: '100%' }}>Done</button>
        </div>
      ) : (
        <>
          {!known && (
            <>
              <a href={waLink(null, formMessage({ orgName: org.name, formName: form.name, url }))} target="_blank" rel="noreferrer" style={{ ...GREEN, width: '100%', minHeight: 50, fontSize: 15, textDecoration: 'none' }}><Icon name="💬" /> Choose a person or group in WhatsApp</a>
              <label htmlFor="wa-numbers" style={{ ...label, marginTop: 20 }}>Or type mobile numbers</label>
              <textarea id="wa-numbers" rows={3} value={typed} onChange={e => setTyped(e.target.value)} placeholder="07123 456789, 07987 654321"
                style={{ width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, fontFamily: 'inherit', resize: 'vertical', marginBottom: 12 }} />
              {missing.length > 0 && <p style={{ ...hint, margin: '-4px 2px 12px' }}>Not a mobile number: {missing.join(', ')}</p>}
            </>
          )}
          {(known || people.length > 0) && <WhatsAppSend org={org} form={form} url={url} people={people} missing={known ? missing : []} status={status} onSent={setDone} onSetUp={onSetUp} />}
        </>
      )}
    </FormSheet>
  )
}

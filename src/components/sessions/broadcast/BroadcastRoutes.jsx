import React, { useState } from 'react'
import { Check, Copy, Mail, MessageCircle, MessagesSquare, Share2, Users } from 'lucide-react'
import { useIsMobile } from '../../../hooks/useIsMobile'
import { normaliseUkPhone, recipientName, whatsappPersonLink, whatsappShareLink } from '../../../lib/sessionBroadcast'
import { smsLink } from '../../registers/inviteLinks'
import { flowButton, flowInput } from '../SessionSheet'

const line = { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }
const action = { ...flowButton, ...line, justifyContent: 'center', fontSize: 13, padding: '9px 12px', textDecoration: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }
const note = { fontSize: 12.5, lineHeight: 1.55, margin: 0, color: 'var(--text3)' }

// Work from the selected register only. Siblings can share a phone as well
// as an inbox. Keep numbers out of group links and out of the message itself.
export function phoneContacts(included) {
  const byPhone = new Map()
  const suppressed = new Set(included.filter(p => p.suppressed).map(p => normaliseUkPhone(p.parent_phone)))
  for (const p of included) {
    const number = normaliseUkPhone(p.parent_phone)
    if (!number || !number.startsWith('447') || suppressed.has(number)) continue
    if (!byPhone.has(number)) byPhone.set(number, { number, names: new Set(), noEmail: true })
    const record = byPhone.get(number)
    record.names.add(p.source === 'parent' ? p.parent_name || 'Carer of ' + recipientName(p) : recipientName(p))
    if (p.email) record.noEmail = false
  }
  return [...byPhone.values()].map(({ names, ...rest }) => ({ ...rest, name: [...names].join(' / ') }))
}

export function availableRoutes(counts, contacts, chats, loaded) {
  const phoneCount = contacts.length + (contacts.length === 1 ? ' mobile' : ' mobiles')
  return [
    { key: 'email', label: 'Email', disabled: loaded && !counts.willReceive, Icon: Mail, tone: '#5140a1', bg: '#ede9fe', hint: counts.willReceive + (counts.willReceive === 1 ? ' inbox' : ' inboxes') + ' · direct' },
    { key: 'whatsapp', label: 'WhatsApp', Icon: MessageCircle, tone: '#037953', bg: '#d6f8ea', hint: 'Open in app' },
    { key: 'sms', label: 'SMS', Icon: MessagesSquare, tone: '#1a5cb8', bg: '#e3efff', hint: contacts.length ? phoneCount + ' · in app' : 'No UK mobile', disabled: !contacts.length },
    ...(chats.length ? [{ key: 'chat', label: 'Team chat', Icon: Users, tone: '#126872', bg: '#d4f5fa', hint: chats.length === 1 ? '1 linked chat' : chats.length + ' linked chats' }] : []),
    { key: 'copy', label: 'Copy', Icon: Copy, tone: '#8a5012', bg: '#fff0d4', hint: 'Clipboard' },
    ...(typeof navigator.share === 'function' ? [{ key: 'share', label: 'Other apps', Icon: Share2, tone: '#8c387b', bg: '#ffe9fb', hint: 'Device share' }] : []),
  ]
}

export function RouteSelector({ routes, selected, onChange, compact }) {
  const tablet = useIsMobile(1010)
  const columns = compact ? 2 : tablet && routes.length === 6 ? 3 : routes.length
  const small = compact || columns > 4
  return <div role="group" aria-label="Delivery routes" style={{ display: 'grid', gap: 8, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
    {routes.map(({ key, label, Icon, bg, tone, hint, disabled }) => {
      const on = selected.includes(key)
      return <button key={key} type="button" role="checkbox" aria-checked={on} disabled={disabled}
        onClick={() => onChange(on ? selected.filter(k => k !== key) : [...selected, key])}
        style={{ ...line, flexWrap: small ? 'wrap' : 'nowrap', gap: small ? '4px 5px' : 10, padding: small ? '9px 8px' : '11px 12px', gridColumn: compact && routes.length % 2 && key === routes[routes.length - 1].key ? '1 / -1' : undefined, minHeight: 60, cursor: disabled ? 'default' : 'pointer', textAlign: 'left', fontFamily: 'inherit', borderRadius: 14, background: on ? 'var(--org-a10)' : 'var(--surface)', border: '1px solid ' + (on ? 'var(--org-ink)' : 'var(--border2)'), boxShadow: on ? 'inset 0 0 0 .5px var(--org-ink)' : 'none' }}>
        <span style={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: small ? 23 : 32, height: small ? 23 : 32, borderRadius: 9, background: bg, color: tone }}><Icon size={small ? 15 : 18} aria-hidden="true" /></span>
        <span style={{ flex: '1 1 0', color: disabled ? 'var(--text3)' : 'var(--text)', fontWeight: 800, fontSize: small ? 12 : 13.5 }}>{label}
          {!small && <span style={{ display: 'block', fontWeight: 550, fontSize: 11.5, color: 'var(--text3)', marginTop: 3 }}>{hint}</span>}
        </span>
        <span aria-hidden="true" style={{ flexShrink: 0, display: 'grid', placeItems: 'center', width: 17, height: 17, borderRadius: 5, border: '1px solid ' + (on ? 'transparent' : 'var(--border2)'), background: on ? 'var(--org-solid)' : 'var(--surface2)', color: 'var(--org-on-solid)' }}>{on && <Check size={13} strokeWidth={3} />}</span>
        {small && <span style={{ width: '100%', color: 'var(--text3)', fontSize: 11.5 }}>{hint}</span>}
      </button>
    })}
  </div>
}

// The server records email and the existing WhatsApp/copy handoffs. A
// device link never confirms delivery, and never triggers an email.
export function ShareActions({ selected, contacts, text, record, busy, completed, mark }) {
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [sharing, setSharing] = useState(false)
  const whatsapp = selected.includes('whatsapp')
  const sms = selected.includes('sms')
  const matches = contacts.filter(c => c.name.toLowerCase().includes(query.trim().toLowerCase()))
  const disabled = busy || sharing
  const openLink = (event, key) => {
    if (disabled) event.preventDefault()
    else mark(key)
  }
  const openShareApp = async key => {
    if (disabled) return
    setError('')
    setSharing(true)
    try {
      if (key === 'share') await navigator.share({ text })
      else if (key === 'copy') await navigator.clipboard.writeText(text)
      else window.open(whatsappShareLink(text), '_blank', 'noopener,noreferrer')
      mark(key)
      if (key !== 'share' && !completed.includes(key)) await record(key)
    } catch (e) {
      if (e.name !== 'AbortError') setError(key === 'copy' ? 'Couldn’t copy automatically. Select the message and copy it manually.' : 'Couldn’t open the app. Try copying the message instead.')
    } finally {
      setSharing(false)
    }
  }
  return <div style={{ display: 'grid', gap: 12, alignContent: 'start', minWidth: 0 }}>
    <div>
      <h3 style={{ margin: '0 0 5px', fontSize: 16, fontWeight: 850 }}>Share from this device</h3>
      <p style={note}>Check the recipient and tap send in each app. LaunchSession can’t confirm delivery there.</p>
    </div>
    <div style={{ ...line, flexWrap: 'wrap' }}>
      {whatsapp && <button type="button" disabled={disabled} onClick={() => openShareApp('whatsapp')} style={{ ...action, background: '#087556', color: '#fff', borderColor: 'transparent' }}><MessageCircle size={16} />Open WhatsApp</button>}
      {selected.includes('copy') && <button type="button" disabled={disabled} onClick={() => openShareApp('copy')} style={action}><Copy size={16} />{completed.includes('copy') ? 'Copy again' : 'Copy message'}</button>}
      {selected.includes('share') && <button type="button" disabled={disabled} onClick={() => openShareApp('share')} style={action}><Share2 size={16} />Other apps</button>}
    </div>
    {error && <p role="alert" style={{ ...note, color: 'var(--danger-text)' }}>{error}</p>}
    {completed.length > 0 && <div role="status" style={note}>
      {completed.includes('whatsapp') && <div>WhatsApp link opened. Choose your recipients there.</div>}
      {completed.includes('copy') && <div>Message copied to your clipboard.</div>}
      {completed.includes('share') && <div>Message shared with your chosen app.</div>}
    </div>}
    {(sms || whatsapp) && !!contacts.length && <>
      <div style={{ ...line, justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 12 }}>
        <strong style={{ fontSize: 14 }}>Individual contacts</strong>
        <span style={{ ...note, fontWeight: 750 }}>{contacts.length} UK mobile{contacts.length === 1 ? '' : 's'}</span>
      </div>
      {contacts.length > 4 && <input type="search" aria-label="Find a contact" placeholder="Find a contact" style={flowInput} value={query} onChange={e => setQuery(e.target.value)} />}
      <div style={{ display: 'grid', gap: 6, maxHeight: 286, overflowY: 'auto' }}>
        {matches.map(c => <div key={c.number} style={{ ...line, flexWrap: 'wrap', background: 'var(--surface2)', padding: '9px 10px', borderRadius: 12 }}>
          <div style={{ flex: '1 1 105px', minWidth: 0, overflowWrap: 'anywhere' }}>
            <strong style={{ fontSize: 13 }}>{c.name}</strong>
            <div style={note}>•••• {c.number.slice(-4)}{c.noEmail && ' · No email'}</div>
          </div>
          {whatsapp && <a aria-disabled={disabled} href={whatsappPersonLink(c.number, text)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp for ${c.name}`} style={{ ...action, minWidth: 44 }} onClick={e => openLink(e, 'wa-' + c.number)}>
            {completed.includes('wa-' + c.number) ? <Check aria-label="Opened" size={15} /> : <MessageCircle size={16} />} WhatsApp
          </a>}
          {sms && <a aria-disabled={disabled} href={smsLink('+' + c.number, text)} aria-label={`Text ${c.name}`} style={action} onClick={e => openLink(e, 'sms-' + c.number)}>
            {completed.includes('sms-' + c.number) && <Check aria-label="Opened" size={15} />} SMS
          </a>}
        </div>)}
        {!matches.length && <p style={note}>No matching contacts.</p>}
      </div>
      <p style={note}>A tick means the link was opened. Check delivery in the app and use an approved device for family messages.</p>
    </>}
  </div>
}

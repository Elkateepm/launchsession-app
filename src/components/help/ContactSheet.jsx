import React, { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { MESSAGE_MAX, SUPPORT_KINDS } from '../../lib/supportMessage'
import { BTN, BTN_BRAND, FormSheet } from '../forms/FormsLibrary'
import Icon from '../../lib/icons'

// Writing to LaunchSession. The message goes from here rather than from the
// person's own email app, because plenty of phones have none set up.

const ASK = {
  question: 'What would you like help with?',
  idea: 'What would make LaunchSession better for you?',
  problem: 'What went wrong, and what were you doing at the time?',
}

async function send(body) {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch('/api/send-form-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify({ type: 'support_message', ...body }),
    })
    const data = await res.json().catch(() => ({}))
    return res.ok ? null : data.error || 'Your message could not be sent. Please try again in a minute.'
  } catch (e) {
    return 'Could not connect. Check your internet and try again.'
  }
}

export default function ContactSheet({ kind, email, page, article, onClose }) {
  const [message, setMessage] = useState('')
  const [state, setState] = useState('writing') // writing | sending | sent
  const [error, setError] = useState('')
  const { label } = SUPPORT_KINDS[kind]

  const submit = async e => {
    e.preventDefault()
    if (state === 'sending') return
    if (message.trim().length < 3) { setError('Write your message first.'); return }
    setError(''); setState('sending')
    const failed = await send({ kind, message, page, article, device: `${navigator.userAgent} (${window.innerWidth} x ${window.innerHeight})` })
    setError(failed || ''); setState(failed ? 'writing' : 'sent')
  }

  if (state === 'sent') return (
    <FormSheet title="Message sent" onClose={onClose}>
      <div role="status" style={{ display: 'flex', gap: 14, alignItems: 'flex-start', margin: '4px 0 22px' }}>
        <span aria-hidden="true" style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 99, display: 'grid', placeItems: 'center', background: 'var(--ok-bg)', color: 'var(--ok-text)' }}><Icon name="check" size={22} /></span>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: 'var(--text2)' }}>
          Thank you. It has gone to the LaunchSession team{kind === 'idea' ? '.' : email ? <>, and the reply will come to <strong style={{ color: 'var(--text)', overflowWrap: 'anywhere' }}>{email}</strong>.</> : '.'}
        </p>
      </div>
      <button type="button" onClick={onClose} style={{ ...BTN_BRAND, width: '100%', minHeight: 48 }}>Done</button>
    </FormSheet>
  )

  return (
    <FormSheet title={label} onClose={onClose} maxWidth={520}>
      <form onSubmit={submit}>
        <label htmlFor="help-message" style={{ display: 'block', fontSize: 14.5, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>{ASK[kind]}</label>
        <textarea id="help-message" value={message} onChange={e => setMessage(e.target.value)} rows={6} maxLength={MESSAGE_MAX}
          aria-describedby="help-message-note"
          style={{ width: '100%', boxSizing: 'border-box', padding: 14, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface2)', color: 'var(--text)', fontSize: 16, lineHeight: 1.5, fontFamily: 'inherit', resize: 'vertical' }} />
        <p id="help-message-note" style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.55, color: 'var(--text3)' }}>
          Please leave out children’s names and personal details. We include your name, your organisation and the device you are using.
        </p>
        {error && <div role="alert" style={{ marginTop: 14, padding: '11px 14px', borderRadius: 11, background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)', fontSize: 14, fontWeight: 600, lineHeight: 1.45 }}>{error}</div>}
        <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
          <button type="button" onClick={onClose} style={{ ...BTN, minHeight: 48 }}>Cancel</button>
          <button type="submit" disabled={state === 'sending'} style={{ ...BTN_BRAND, flex: 1, minHeight: 48, opacity: state === 'sending' ? 0.65 : 1 }}>{state === 'sending' ? 'Sending…' : 'Send message'}</button>
        </div>
      </form>
    </FormSheet>
  )
}

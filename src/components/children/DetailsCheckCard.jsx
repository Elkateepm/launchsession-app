import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { readableDbError } from '../../lib/dbErrors'
import { requestDetailsCheck } from '../../lib/detailsCheckApi'
import { canEmailCheck, changeRows, checkLine, checkState, dayWords } from '../../lib/detailsCheck'

// On a young person's record: when the family last checked their details,
// a button that emails them a pre-filled form, and any changes they sent back
// to accept or dismiss. Changes never apply by themselves.

const TONES = {
  ok: ['var(--ok-bg)', 'var(--ok-text)'],
  warn: ['var(--warn-bg)', 'var(--warn-text)'],
  info: ['var(--info-bg, var(--org-a10))', 'var(--info-text, var(--org-ink))'],
  muted: ['var(--border-soft)', 'var(--text3)'],
}
const btn = { minHeight: 44, padding: '0 14px', borderRadius: 10, fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }

export default function DetailsCheckCard({ child, requests = [], canSend = true, onChanged }) {
  const state = checkState(requests)
  const line = checkLine(state)
  const [sending, setSending] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const hasEmail = canEmailCheck(child)
  const [tone, ink] = TONES[line.tone]

  const send = async () => {
    if (sending) return
    setSending(true); setError(''); setNote('')
    try {
      await requestDetailsCheck([child.id])
      setNote(`Sent to ${String(child.parent_email).trim()}. The link works for 30 days.`)
      onChanged?.()
    } catch (e) {
      setError(e.message)
    }
    setSending(false)
  }

  return (
    <div style={{ background: 'var(--surface2)', borderRadius: 14, padding: 16, gridColumn: '1 / -1' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)' }}><Icon name="📋" /> Details check</div>
        <span style={{ fontSize: 11.5, fontWeight: 800, background: tone, color: ink, borderRadius: 99, padding: '3px 10px' }}>{line.text}</span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 6, lineHeight: 1.5 }}>
        Emails {child.parent_email ? <strong style={{ color: 'var(--text2)' }}>{child.parent_email}</strong> : 'the contact on file'} a form filled in with these details to check and update. It also goes out once a year by itself. Any changes come back here for you to accept first.
      </div>

      {state.waiting && <WaitingChanges request={state.waiting} onDone={onChanged} />}

      {canSend && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12, alignItems: 'center' }}>
          <button type="button" onClick={send} disabled={sending || !hasEmail}
            style={{ ...btn, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', opacity: sending || !hasEmail ? 0.55 : 1 }}>
            {sending ? 'Sending…' : state.open ? 'Send a new link' : 'Request updated details'}
          </button>
          {!hasEmail && <span style={{ fontSize: 12, color: 'var(--warn-text)' }}>Add an email address to send this.</span>}
          {state.open && hasEmail && <span style={{ fontSize: 11.5, color: 'var(--text3)' }}>A new link replaces the one sent {dayWords(state.open.sent_at || state.open.created_at)}.</span>}
        </div>
      )}
      {note && <div role="status" style={{ fontSize: 12.5, color: 'var(--ok-text)', marginTop: 8 }}>{note}</div>}
      {error && <div role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', marginTop: 8 }}>{error}</div>}
    </div>
  )
}

function WaitingChanges({ request, onDone }) {
  const [rows, setRows] = useState(null)
  const [hidden, setHidden] = useState(false)
  const [picked, setPicked] = useState(() => new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    supabase.from('details_check_answers').select('changes').eq('request_id', request.id).maybeSingle()
      .then(({ data, error: e }) => {
        if (!live) return
        // Row-level security returns nothing to someone without both
        // personal and medical access: say so rather than show "no changes".
        if (e || !data) { setHidden(true); setRows([]); return }
        const list = changeRows(data.changes)
        setRows(list)
        setPicked(new Set(list.map(r => r.key)))
      })
    return () => { live = false }
  }, [request.id])

  const decide = async accept => {
    setBusy(true); setError('')
    const { error: e } = await supabase.rpc('apply_details_check', { p_request: request.id, p_accept: accept })
    setBusy(false)
    if (e) { setError(readableDbError(e, 'Could not save that.')); return }
    onDone?.()
  }
  const toggle = key => setPicked(p => { const n = new Set(p); n.has(key) ? n.delete(key) : n.add(key); return n })

  return (
    <div style={{ marginTop: 12, border: '1.5px solid var(--warn-border)', background: 'var(--surface)', borderRadius: 12, padding: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>
        {request.changed_count} change{request.changed_count === 1 ? '' : 's'} sent back {dayWords(request.submitted_at)}
      </div>
      {rows === null && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 6 }}>Loading…</div>}
      {hidden && <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 6 }}>Only staff who can see personal and medical details can review these. Ask an admin.</div>}
      {rows && rows.length > 0 && <>
        <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>Untick anything you don't want to save.</div>
        <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
          {rows.map(r => (
            <label key={r.key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 10, background: 'var(--surface2)', cursor: 'pointer', minHeight: 44, boxSizing: 'border-box' }}>
              <input type="checkbox" checked={picked.has(r.key)} onChange={() => toggle(r.key)} style={{ width: 20, height: 20, marginTop: 2, flexShrink: 0, accentColor: 'var(--org-solid)' }} />
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: 12, fontWeight: 800, color: 'var(--text2)' }}>{r.label}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', textDecoration: 'line-through', overflowWrap: 'anywhere' }}>{r.from}</span>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text)', overflowWrap: 'anywhere' }}>{r.to}</span>
              </span>
            </label>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <button type="button" disabled={busy || picked.size === 0} onClick={() => decide([...picked])}
            style={{ ...btn, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', opacity: busy || picked.size === 0 ? 0.55 : 1 }}>
            {busy ? 'Saving…' : picked.size === rows.length ? 'Accept all' : `Accept ${picked.size}`}
          </button>
          <button type="button" disabled={busy} onClick={() => decide([])}
            style={{ ...btn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }}>Dismiss all</button>
        </div>
      </>}
      {error && <div role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', marginTop: 8 }}>{error}</div>}
    </div>
  )
}

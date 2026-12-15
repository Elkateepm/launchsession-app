import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import OverlayPortal from '../shared/OverlayPortal'
import { readableDbError } from '../../lib/dbErrors'
import { requestDetailsCheck } from '../../lib/detailsCheckApi'
import { BULK_MAX, canEmailCheck, checkLine, checkState, isCheckDue } from '../../lib/detailsCheck'

// Send the details check to many people at once, and the yearly switch.
// "Due" is anyone not checked in the last year with no link already out.

const chip = on => ({ minHeight: 40, padding: '0 14px', borderRadius: 99, border: `1.5px solid ${on ? 'var(--org-solid)' : 'var(--border)'}`, background: on ? 'var(--org-a10)' : 'var(--surface)', color: on ? 'var(--org-ink)' : 'var(--text2)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' })

export default function DetailsCheckBulkSheet({ records = [], requestsByChild = {}, onClose, onSent }) {
  const terms = useTerms()
  const mobile = useIsMobile()
  const [view, setView] = useState('due')
  const [picked, setPicked] = useState(null)
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  const [yearly, setYearly] = useState(null)
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    supabase.rpc('details_check_yearly_on').then(({ data, error: e }) => setYearly(e ? null : data === true))
    // Only owners and admins may turn the yearly email off (the database checks too).
    supabase.rpc('is_org_admin').then(({ data }) => setIsAdmin(data === true))
  }, [])

  const rows = useMemo(() => records.map(c => {
    const state = checkState(requestsByChild[c.id])
    return { c, state, email: canEmailCheck(c), due: isCheckDue(state, c.created_at) && !state.open && !state.waiting }
  }), [records, requestsByChild])
  const withEmail = rows.filter(r => r.email)
  const list = (view === 'due' ? withEmail.filter(r => r.due) : withEmail)
    .sort((a, b) => `${a.c.first_name} ${a.c.last_name}`.localeCompare(`${b.c.first_name} ${b.c.last_name}`, 'en-GB'))
  const noEmail = rows.length - withEmail.length

  // Starts with the first BULK_MAX of the list ticked; changes with the view.
  const chosen = picked ?? new Set(list.slice(0, BULK_MAX).map(r => r.c.id))
  useEffect(() => { setPicked(null) }, [view])
  const toggle = id => {
    const next = new Set(chosen)
    if (next.has(id)) next.delete(id)
    else if (next.size < BULK_MAX) next.add(id)
    setPicked(next)
  }

  const send = async () => {
    if (!chosen.size || sending) return
    setSending(true); setError(''); setResult('')
    try {
      const r = await requestDetailsCheck([...chosen])
      setResult(`Sent ${r.sent}${r.failed ? `, ${r.failed} could not be sent` : ''}${r.skipped ? `, ${r.skipped} skipped` : ''}.`)
      setPicked(new Set())
      onSent?.()
    } catch (e) {
      setError(e.message)
    }
    setSending(false)
  }

  const flipYearly = async () => {
    const next = !yearly
    const { error: e } = await supabase.rpc('set_details_check_yearly', { p_on: next })
    if (e) { setError(readableDbError(e, 'Could not change that.')); return }
    setYearly(next)
  }

  return (
    <OverlayPortal>
    <div onClick={() => !sending && onClose()} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(4px)', zIndex: 10700, display: 'flex', alignItems: mobile ? 'stretch' : 'center', justifyContent: 'center', padding: mobile ? 0 : 20 }}>
      <div role="dialog" aria-modal="true" aria-labelledby="dc-bulk-title" onClick={e => e.stopPropagation()}
        style={{ background: 'var(--bg, var(--surface))', width: '100%', maxWidth: 640, maxHeight: mobile ? '100%' : '90vh', height: mobile ? '100%' : undefined, borderRadius: mobile ? 0 : 22, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 24px 60px rgba(15,23,42,0.25)' }}>
        <header style={{ padding: mobile ? '16px 16px 12px' : '20px 24px 14px', background: 'var(--surface)', borderBottom: '1px solid var(--border-soft)', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="dc-bulk-title" style={{ margin: 0, fontSize: 19, fontWeight: 900, color: 'var(--text)' }}>Check details</h2>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 3, lineHeight: 1.45 }}>Each family gets a form filled in with what you hold, to check and update. Changes come back for you to accept.</div>
          </div>
          <button type="button" onClick={onClose} disabled={sending} aria-label="Close" style={{ width: 44, height: 44, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', cursor: 'pointer', flexShrink: 0 }}><Icon name="✕" /></button>
        </header>

        <div style={{ flex: 1, overflowY: 'auto', padding: mobile ? '14px' : '16px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>Yearly check</div>
              <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2, lineHeight: 1.45 }}>
                {yearly === null ? 'Loading…' : yearly
                  ? `On: each ${terms.person}'s family is emailed a year after their last check, or a year after they joined.`
                  : 'Off: nobody is emailed unless you send it here.'}
                {!isAdmin && ' Only an owner or admin can change this.'}
              </div>
            </div>
            {isAdmin && yearly !== null && (
              <button type="button" role="switch" aria-checked={yearly} aria-label="Yearly check" onClick={flipYearly}
                style={{ width: 56, height: 44, border: 'none', background: 'none', cursor: 'pointer', padding: 0, flexShrink: 0 }}>
                <span style={{ display: 'block', width: 48, height: 28, borderRadius: 99, background: yearly ? 'var(--org-solid)' : 'var(--border)', position: 'relative', margin: '0 auto' }}>
                  <span style={{ position: 'absolute', top: 3, left: yearly ? 23 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', transition: 'left 0.15s' }} />
                </span>
              </button>
            )}
          </div>

          <div role="tablist" style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <button type="button" role="tab" aria-selected={view === 'due'} onClick={() => setView('due')} style={chip(view === 'due')}>Due for a check ({withEmail.filter(r => r.due).length})</button>
            <button type="button" role="tab" aria-selected={view === 'all'} onClick={() => setView('all')} style={chip(view === 'all')}>Everyone with an email ({withEmail.length})</button>
          </div>
          {noEmail > 0 && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 8 }}>{noEmail} {noEmail === 1 ? terms.person : terms.people} with no email on file can't be sent this.</div>}

          {list.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, fontSize: 12.5, color: 'var(--text3)' }}>
              <span>{chosen.size} chosen{list.length > BULK_MAX ? ` (up to ${BULK_MAX} at a time)` : ''}</span>
              <button type="button" onClick={() => setPicked(chosen.size ? new Set() : new Set(list.slice(0, BULK_MAX).map(r => r.c.id)))}
                style={{ minHeight: 40, border: 'none', background: 'none', color: 'var(--org-ink)', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5 }}>
                {chosen.size ? 'Clear' : 'Choose all'}
              </button>
            </div>
          )}
          <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
            {list.length === 0 && <div style={{ fontSize: 13, color: 'var(--text3)', padding: '18px 0', textAlign: 'center' }}>{view === 'due' ? 'Nobody is due a check.' : 'Nobody has an email on file.'}</div>}
            {list.map(({ c, state }) => {
              const on = chosen.has(c.id)
              const line = checkLine(state)
              return (
                <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 52, padding: '6px 12px', borderRadius: 12, background: 'var(--surface)', border: `1px solid ${on ? 'var(--org-solid)' : 'var(--border)'}`, cursor: 'pointer' }}>
                  <input type="checkbox" checked={on} onChange={() => toggle(c.id)} style={{ width: 20, height: 20, accentColor: 'var(--org-solid)', flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{c.first_name} {c.last_name}</span>
                    <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{line.text}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </div>

        <footer style={{ padding: mobile ? '12px 14px calc(12px + env(safe-area-inset-bottom, 0px))' : '14px 24px', background: 'var(--surface)', borderTop: '1px solid var(--border-soft)' }}>
          {result && <div role="status" style={{ fontSize: 12.5, color: 'var(--ok-text)', marginBottom: 10 }}>{result}</div>}
          {error && <div role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 10, padding: '8px 12px', marginBottom: 10 }}>{error}</div>}
          <button type="button" onClick={send} disabled={sending || !chosen.size}
            style={{ width: '100%', minHeight: 48, borderRadius: 12, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 14.5, fontWeight: 800, cursor: sending || !chosen.size ? 'default' : 'pointer', opacity: sending || !chosen.size ? 0.55 : 1, fontFamily: 'inherit' }}>
            {sending ? 'Sending…' : `Email ${chosen.size} ${chosen.size === 1 ? 'family' : 'families'}`}
          </button>
        </footer>
      </div>
    </div>
    </OverlayPortal>
  )
}

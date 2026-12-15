import React, { useState, useEffect, useCallback } from 'react'
import { withAlpha } from '../../lib/withAlpha'
import { supabase } from '../../lib/supabase'
import NewsletterPreview from './NewsletterPreview'
import { sendAll } from './newsletterApi'
import { deliverySummary, formatWhen, STATUS_STYLE } from './newsletterShared'

// What happened to one newsletter after it went out: how many it reached,
// who it failed for and why, who unsubscribed from it, and the email itself.
//
// Delivery here means "the mail service accepted it". Opens and clicks are
// not tracked: that needs a tracking pixel and rewritten links, which is a
// privacy decision for each organisation and not one to make by default.

const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, padding: 16, marginBottom: 14 }
const miniLabel = { fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 8, display: 'block' }

function Ring({ pct, colour }) {
  const r = 34, c = 2 * Math.PI * r
  return (
    <svg width="92" height="92" viewBox="0 0 92 92" role="img" aria-label={`${pct}% delivered`}>
      <circle cx="46" cy="46" r={r} fill="none" stroke="var(--border)" strokeWidth="10" />
      <circle cx="46" cy="46" r={r} fill="none" stroke={colour} strokeWidth="10" strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 46 46)" />
      <text x="46" y="52" textAnchor="middle" fontSize="19" fontWeight="900" fill="var(--text)">{pct}%</text>
    </svg>
  )
}

export default function NewsletterReport({ newsletter: initial, org, onBack, onCopy }) {
  const [nl, setNl] = useState(initial)
  const [recipients, setRecipients] = useState(null)
  const [unsubs, setUnsubs] = useState([])
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [showEmail, setShowEmail] = useState(false)

  const load = useCallback(async () => {
    const [{ data: n }, { data: r }, u] = await Promise.all([
      supabase.from('newsletters').select('*').eq('id', initial.id).single(),
      supabase.from('newsletter_recipients').select('id, email, first_name, status, error, sent_at')
        .eq('newsletter_id', initial.id).order('email').limit(5000),
      // newsletter_id arrived with the suite's migration; before it, this
      // simply finds nothing.
      supabase.from('newsletter_unsubscribes').select('email, created_at').eq('newsletter_id', initial.id),
    ])
    if (n) setNl(n)
    setRecipients(r || [])
    setUnsubs(u?.error ? [] : (u?.data || []))
  }, [initial.id])

  useEffect(() => { load() }, [load])

  const sum = deliverySummary(nl, recipients)
  const st = STATUS_STYLE[nl.status] || STATUS_STYLE.sent
  const primary = org?.primary_color || '#3B82F6'

  const retry = async () => {
    setBusy(true); setMsg(null)
    try {
      const r = await sendAll(nl.id, { retryFailed: sum.failed > 0 })
      setMsg({ ok: r.failed === 0, text: r.failed ? `${r.sent} more sent, ${r.failed} still failing. Check the addresses below.` : `Done — ${r.sent} more sent.` })
      await load()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
    setBusy(false)
  }

  const shown = (recipients || []).filter(r =>
    (filter === 'all' || r.status === filter) &&
    (!query.trim() || `${r.email} ${r.first_name || ''}`.toLowerCase().includes(query.trim().toLowerCase())))

  const tiles = [
    { label: 'Delivered', value: sum.sent, colour: '#16A34A', emoji: '📬' },
    { label: 'Failed', value: sum.failed, colour: '#F43F5E', emoji: '⚠️' },
    { label: 'Still to send', value: sum.pending, colour: '#F59E0B', emoji: '⏳' },
    { label: 'Unsubscribed', value: unsubs.length, colour: '#8B5CF6', emoji: '👋' },
  ]

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <button type="button" onClick={onBack} aria-label="Back to newsletters" style={{
          width: 44, height: 44, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontSize: 18, color: 'var(--text2)', flexShrink: 0,
        }}>←</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nl.subject}</div>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ padding: '2px 9px', borderRadius: 99, background: `${withAlpha(st.colour, '22')}`, color: st.colour, fontWeight: 800, fontSize: 11 }}>{st.label}</span>
            {nl.sent_at && <span>{formatWhen(nl.sent_at)}</span>}
          </div>
        </div>
      </div>

      {msg && <div role="status" style={{ padding: '12px 15px', borderRadius: 14, fontSize: 13.5, fontWeight: 700, marginBottom: 14, background: msg.ok ? 'var(--ok-bg)' : 'var(--danger-bg)', color: msg.ok ? 'var(--ok-text)' : 'var(--danger-text)' }}>{msg.text}</div>}

      <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', background: `linear-gradient(135deg, var(--org-a10), var(--surface))` }}>
        <Ring pct={sum.rate} colour={sum.failed ? '#F59E0B' : '#16A34A'} />
        <div style={{ flex: 1, minWidth: 180 }}>
          <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text)' }}>{sum.sent} of {sum.total} delivered</div>
          <div style={{ fontSize: 13, color: 'var(--text3)', lineHeight: 1.5, marginTop: 3 }}>
            {sum.failed ? `${sum.failed} couldn't be delivered — usually a mistyped or closed address.` : sum.pending ? 'Some are still waiting to go.' : 'Every email was accepted by the mail service.'}
          </div>
        </div>
        {(sum.failed > 0 || sum.pending > 0) && (
          <button type="button" onClick={retry} disabled={busy} style={{
            minHeight: 46, padding: '11px 18px', borderRadius: 12, border: 'none', background: primary, color: '#fff',
            fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', opacity: busy ? 0.5 : 1,
          }}>{busy ? 'Sending…' : sum.failed ? `Try the ${sum.failed} again` : `Send the ${sum.pending} left`}</button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 14 }}>
        {tiles.map(t => (
          <div key={t.label} style={{ borderRadius: 16, padding: '14px 14px', background: `${withAlpha(t.colour, '14')}`, border: `1.5px solid ${withAlpha(t.colour, '33')}` }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text3)' }}><span aria-hidden="true">{t.emoji}</span> {t.label}</div>
            <div style={{ fontSize: 26, fontWeight: 900, color: t.colour, marginTop: 4 }}>{t.value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <button type="button" onClick={() => setShowEmail(x => !x)} style={{ minHeight: 44, padding: '10px 16px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }}>
          {showEmail ? 'Hide the email' : '👀 See the email'}
        </button>
        <button type="button" onClick={() => onCopy(nl)} style={{ minHeight: 44, padding: '10px 16px', borderRadius: 12, border: '1.5px solid var(--org-primary)', background: 'var(--org-a10)', color: 'var(--org-ink)', fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }}>
          ⧉ Use as a starting point
        </button>
      </div>
      {showEmail && <div style={{ marginBottom: 14 }}><NewsletterPreview subject={nl.subject} preheader={nl.preheader} blocks={nl.blocks || []} design={nl.design} org={org} /></div>}

      <div style={card}>
        <span style={miniLabel}>Who it went to</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {[['all', `All ${sum.total}`], ['sent', `Delivered ${sum.sent}`], ['failed', `Failed ${sum.failed}`], ['pending', `Waiting ${sum.pending}`]].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} style={{
              minHeight: 40, padding: '7px 13px', borderRadius: 99, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 800,
              border: `1.5px solid ${filter === k ? primary : 'var(--border)'}`, background: filter === k ? primary : 'transparent', color: filter === k ? '#fff' : 'var(--text3)',
            }}>{l}</button>
          ))}
        </div>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Find someone" aria-label="Find a recipient" style={{
          width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 13px', borderRadius: 12, border: '1.5px solid var(--border)',
          fontSize: 14, fontFamily: 'inherit', background: 'var(--surface)', color: 'var(--text)', marginBottom: 10,
        }} />
        {recipients === null ? <div style={{ fontSize: 13, color: 'var(--text3)' }}>Loading…</div> : (
          <div style={{ border: '1px solid var(--border)', borderRadius: 12, maxHeight: 420, overflowY: 'auto' }}>
            {shown.length === 0 && <div style={{ padding: 16, fontSize: 13, color: 'var(--text3)', textAlign: 'center' }}>Nobody here.</div>}
            {shown.slice(0, 500).map(r => {
              const c = r.status === 'sent' ? '#16A34A' : r.status === 'failed' ? '#F43F5E' : '#F59E0B'
              const gone = unsubs.some(u => u.email?.toLowerCase() === r.email?.toLowerCase())
              return (
                <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderBottom: '1px solid var(--border)', minHeight: 44 }}>
                  <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: '50%', background: c, flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.first_name ? `${r.first_name} · ` : ''}{r.email}</span>
                    {r.status === 'failed' && r.error && <span style={{ display: 'block', fontSize: 11.5, color: 'var(--danger-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.error}</span>}
                  </span>
                  {gone && <span style={{ fontSize: 10.5, fontWeight: 800, color: '#8B5CF6', textTransform: 'uppercase' }}>Unsubscribed</span>}
                  <span style={{ fontSize: 10.5, fontWeight: 800, color: c, textTransform: 'uppercase', letterSpacing: 0.4 }}>{r.status === 'sent' ? 'Delivered' : r.status}</span>
                </div>
              )
            })}
          </div>
        )}
        {shown.length > 500 && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 8 }}>Showing the first 500. Search to find someone.</div>}
      </div>
    </div>
  )
}

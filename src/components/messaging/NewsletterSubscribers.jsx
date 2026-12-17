import React, { useState, useEffect, useCallback } from 'react'
import { withAlpha } from '../../lib/withAlpha'
import { supabase } from '../../lib/supabase'
import { AUDIENCE_ROLES, countBySource, formatDay } from './newsletterShared'
import { FIXED_COLOURS } from '../../lib/newsletterRender'

// Who can be reached, and who has asked not to be.
//
// An unsubscribe is someone's decision, so it is only ever undone here when
// they ask to come back -- the button says so and asks again. Adding someone
// by hand is for the parent who rings up and says "please stop".

const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, padding: 16, marginBottom: 14 }
const miniLabel = { fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 8, display: 'block' }
const inp = { width: '100%', boxSizing: 'border-box', minHeight: 46, padding: '11px 13px', borderRadius: 12, border: '1.5px solid var(--border)', fontSize: 15, fontFamily: 'inherit', background: 'var(--surface)', color: 'var(--text)', outline: 'none' }
const SOURCE = { link: 'Used the link', manual: 'Added by your team', bounce: 'Address bounced' }

export default function NewsletterSubscribers({ org, terms = {}, onBack }) {
  const [counts, setCounts] = useState(null)
  const [rows, setRows] = useState(null)
  const [email, setEmail] = useState('')
  const [query, setQuery] = useState('')
  const [msg, setMsg] = useState(null)
  const [waiting, setWaiting] = useState(0)
  const [copied, setCopied] = useState(false)
  const signUpUrl = org?.slug ? `${window.location.origin}/subscribe/${org.slug}` : ''

  const load = useCallback(async () => {
    const [{ data: everyone }, { data: u }] = await Promise.all([
      supabase.rpc('resolve_newsletter_audience', {
        p_org_id: org?.id, p_roles: AUDIENCE_ROLES.map(r => r.key), p_group_names: [], p_project_ids: [], p_manual_emails: [], p_excluded_emails: [],
      }),
      supabase.from('newsletter_unsubscribes').select('*').eq('org_id', org?.id).order('created_at', { ascending: false }),
    ])
    setCounts(countBySource(everyone || []))
    setRows(u || [])
    // Sign-ups still waiting for the person to click the emailed link. Apart
    // from the list above, which never waits on it or fails with it.
    try {
      const { count } = await supabase.from('newsletter_subscribers').select('id', { count: 'exact', head: true })
        .eq('org_id', org?.id).is('confirmed_at', null)
      setWaiting(count || 0)
    } catch {
      setWaiting(0)
    }
  }, [org?.id])

  useEffect(() => { if (org?.id) load() }, [load, org?.id])

  const add = async () => {
    const e = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { setMsg({ ok: false, text: 'That does not look like an email address.' }); return }
    if ((rows || []).some(r => r.email?.toLowerCase() === e)) { setMsg({ ok: true, text: `${e} is already unsubscribed.` }); return }
    const { error } = await supabase.from('newsletter_unsubscribes').insert([{ org_id: org?.id, email: e, source: 'manual' }])
    if (error) { setMsg({ ok: false, text: error.message }); return }
    setEmail(''); setMsg({ ok: true, text: `${e} won't get any more newsletters.` }); load()
  }

  const restore = async (r) => {
    if (!window.confirm(`Only do this if ${r.email} has asked to get newsletters again.\n\nStart sending to them again?`)) return
    const { error } = await supabase.from('newsletter_unsubscribes').delete().eq('id', r.id)
    if (error) { setMsg({ ok: false, text: error.message }); return }
    setMsg({ ok: true, text: `${r.email} will get newsletters again.` }); load()
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(signUpUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setMsg({ ok: false, text: 'Could not copy. Select the link and copy it instead.' })
    }
  }

  const shown = (rows || []).filter(r => !query.trim() || r.email?.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <button type="button" onClick={onBack} aria-label="Back to newsletters" style={{ width: 44, height: 44, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontSize: 18, color: 'var(--text2)', flexShrink: 0 }}>←</button>
        <div>
          <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)' }}>Your mailing list</div>
          <div style={{ fontSize: 12.5, color: 'var(--text3)' }}>Built from your records, so it stays up to date by itself.</div>
        </div>
      </div>

      {msg && <div role="status" style={{ padding: '12px 15px', borderRadius: 14, fontSize: 13.5, fontWeight: 700, marginBottom: 14, background: msg.ok ? 'var(--ok-bg)' : 'var(--danger-bg)', color: msg.ok ? 'var(--ok-text)' : 'var(--danger-text)' }}>{msg.text}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 14 }}>
        {AUDIENCE_ROLES.map(r => {
          const c = FIXED_COLOURS[r.colour]?.hex
          return (
            <div key={r.key} style={{ borderRadius: 16, padding: 14, background: `${withAlpha(c, '14')}`, border: `1.5px solid ${withAlpha(c, '33')}` }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text3)' }}><span aria-hidden="true">{r.emoji}</span> {r.key === 'parent' ? 'Parents & carers' : r.label}</div>
              <div style={{ fontSize: 26, fontWeight: 900, color: c, marginTop: 4 }}>{counts ? counts[r.key] : '…'}</div>
            </div>
          )
        })}
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 16, lineHeight: 1.5 }}>
        Parents come from the contact email on each {terms.person || 'young person'}'s record; archived records drop off. Volunteers and staff come from your team. Sign-ups come from your sign-up page, once they confirm by email. Each address is counted once.
      </div>

      {signUpUrl && (
        <div style={card}>
          <span style={miniLabel}>Your sign-up page</span>
          <div style={{ fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.5, marginBottom: 10 }}>
            Share this link on your website, posters or social media so anyone can ask for your newsletter. They join once they click the link we email them.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input readOnly value={signUpUrl} aria-label="Your mailing list sign-up link" onFocus={e => e.target.select()} style={{ ...inp, flex: '1 1 240px', width: 'auto', minWidth: 0 }} />
            <button type="button" onClick={copyLink} style={{ minHeight: 46, padding: '10px 16px', borderRadius: 12, border: 'none', background: '#8B5CF6', color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>{copied ? 'Copied' : 'Copy link'}</button>
            <a href={signUpUrl} target="_blank" rel="noopener noreferrer" style={{ minHeight: 46, boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', padding: '10px 16px', borderRadius: 12, border: '1.5px solid var(--border)', color: 'var(--text2)', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>Open</a>
          </div>
          {waiting > 0 && (
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 10, lineHeight: 1.5 }}>
              {waiting} {waiting === 1 ? 'person has' : 'people have'} signed up but not clicked their email link yet. Sign-ups nobody confirms are removed after 30 days.
            </div>
          )}
        </div>
      )}

      <div style={card}>
        <span style={miniLabel}>Someone asked to stop?</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <input style={inp} value={email} onChange={e => setEmail(e.target.value)} placeholder="their@email.com" inputMode="email" aria-label="Email to unsubscribe"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
          <button type="button" onClick={add} style={{ minHeight: 46, padding: '10px 16px', borderRadius: 12, border: 'none', background: '#8B5CF6', color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>Unsubscribe</button>
        </div>
      </div>

      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <span style={{ ...miniLabel, marginBottom: 0, flex: 1 }}>Unsubscribed ({rows ? rows.length : '…'})</span>
        </div>
        {rows && rows.length > 6 && <input style={{ ...inp, marginBottom: 10 }} value={query} onChange={e => setQuery(e.target.value)} placeholder="Find an address" aria-label="Find an unsubscribed address" />}
        {rows === null && <div style={{ fontSize: 13, color: 'var(--text3)' }}>Loading…</div>}
        {rows && rows.length === 0 && (
          <div style={{ textAlign: 'center', padding: '18px 10px', color: 'var(--text3)', fontSize: 13.5 }}>
            <div aria-hidden="true" style={{ fontSize: 28 }}>🎉</div>Nobody has unsubscribed.
          </div>
        )}
        {shown.map(r => (
          <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.email}</span>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)' }}>{SOURCE[r.source] || r.source} · {formatDay(r.created_at)}</span>
            </span>
            <button type="button" onClick={() => restore(r)} style={{ minHeight: 40, padding: '7px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'transparent', color: 'var(--text3)', fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>They asked back in</button>
          </div>
        ))}
      </div>
    </div>
  )
}

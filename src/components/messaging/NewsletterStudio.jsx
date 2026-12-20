import React, { useState, useEffect, useCallback } from 'react'
import { withAlpha } from '../../lib/withAlpha'
import { supabase } from '../../lib/supabase'
import { useTerms } from '../../context/OrgContext'
import { useIsMobile } from '../../hooks/useIsMobile'
import NewsletterComposer from './NewsletterComposer'
import NewsletterReport from './NewsletterReport'
import NewsletterSubscribers from './NewsletterSubscribers'
import { FIXED_COLOURS, paletteFor, renderEmailPreview } from '../../lib/newsletterRender'
import { templates, overallStats, deliverySummary, formatWhen, formatDay, STATUS_STYLE } from './newsletterShared'

// Newsletter Studio: plan, write, send and look back, in one place.
//
// Home is the plan -- what is scheduled, what is half written, what went out
// and how it did -- with templates to start from. Writing happens in
// NewsletterComposer, results in NewsletterReport, and the mailing list
// (who can be reached, who has unsubscribed) in NewsletterSubscribers.

const section = { fontSize: 12, fontWeight: 900, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.8, margin: '22px 0 10px', display: 'flex', alignItems: 'center', gap: 8 }

function templateColour(t, pal) {
  if (t.colour === 'primary') return pal.main
  return FIXED_COLOURS[t.colour]?.hex || t.colour
}

// A tiny live render of the template, so the gallery shows the real look in
// the organisation's colours rather than a stock picture.
function TemplateThumb({ t, org }) {
  const html = renderEmailPreview({ subject: t.subject, blocks: t.blocks(), org, design: { theme: t.theme }, unsubscribe: false, baseUrl: window.location.origin })
  return (
    <div aria-hidden="true" style={{ height: 120, overflow: 'hidden', borderRadius: 12, background: '#f4f6f9', position: 'relative', pointerEvents: 'none' }}>
      <iframe title={`${t.name} template preview`} tabIndex={-1} srcDoc={html} sandbox="" scrolling="no"
        style={{ width: 600, height: 700, border: 'none', transform: 'scale(0.36)', transformOrigin: '0 0', position: 'absolute', left: 0, top: 0 }} />
    </div>
  )
}

function Row({ n, onOpen, onDelete }) {
  const st = STATUS_STYLE[n.status] || STATUS_STYLE.draft
  const sum = deliverySummary(n)
  const sub = n.status === 'scheduled' ? `Goes out ${formatWhen(n.scheduled_at)}`
    : n.status === 'draft' ? `Started ${formatDay(n.created_at)}${n.last_error ? ' · ⚠️ ' + n.last_error : ''}`
      : `${sum.sent} delivered${sum.failed ? ` · ${sum.failed} failed` : ''} · ${formatDay(n.sent_at || n.created_at)}`
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', gap: 6, marginBottom: 9 }}>
      <button type="button" onClick={() => onOpen(n)} style={{
        flex: 1, minWidth: 0, textAlign: 'left', display: 'flex', alignItems: 'center', gap: 12, minHeight: 64,
        padding: '11px 14px', borderRadius: 16, cursor: 'pointer', fontFamily: 'inherit',
        border: '1.5px solid var(--border)', borderLeft: `6px solid ${st.colour}`, background: 'var(--surface)',
      }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.subject || 'Untitled'}</span>
          <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</span>
          {(n.status === 'sent' || n.status === 'sending') && sum.total > 0 && (
            <span aria-hidden="true" style={{ display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 7, background: 'var(--border)', maxWidth: 260 }}>
              <span style={{ width: `${(sum.sent / sum.total) * 100}%`, background: '#16A34A' }} />
              <span style={{ width: `${(sum.failed / sum.total) * 100}%`, background: '#F43F5E' }} />
            </span>
          )}
        </span>
        <span style={{ padding: '4px 10px', borderRadius: 99, fontSize: 11, fontWeight: 800, background: `${withAlpha(st.colour, '1f')}`, color: st.colour, flexShrink: 0 }}>{st.label}</span>
      </button>
      {onDelete && (
        <button type="button" onClick={() => onDelete(n)} aria-label={`Delete draft ${n.subject || ''}`} style={{
          width: 48, borderRadius: 16, border: '1.5px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', color: 'var(--text3)', fontSize: 15,
        }}>🗑</button>
      )}
    </div>
  )
}

export default function NewsletterStudio({ org, session, openView = null }) {
  const terms = useTerms()
  const isMobile = useIsMobile()
  const [view, setView] = useState({ name: 'home' }) // home | compose | report | list
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [composeKey, setComposeKey] = useState(0)

  const pal = paletteFor({ primary: org?.primary_color, secondary: org?.secondary_color })

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('newsletters').select('*')
      .eq('org_id', org?.id).order('created_at', { ascending: false }).limit(200)
    if (err) setError('Could not load your newsletters.')
    setItems(data || [])
  }, [org?.id])

  useEffect(() => { if (org?.id) load() }, [load, org?.id])

  const goHome = () => { setView({ name: 'home' }); load() }
  const compose = (initial) => { setComposeKey(k => k + 1); setView({ name: 'compose', initial }) }

  const startTemplate = (t, roles = t.roles) => compose({
    subject: t.subject, preheader: t.preheader, blocks: t.blocks(), design: { theme: t.theme },
    audience_roles: roles, template_key: t.key, fromTemplate: true,
  })

  // Another page can open the mailing list directly: the Website tab's
  // "See your mailing list" does. Broadcast Station's "Write to your mailing
  // list" opens a blank newsletter addressed only to the mailing list. A new
  // token opens it again.
  useEffect(() => {
    if (openView?.name === 'list') setView({ name: 'list' })
    if (openView?.name === 'compose_subscribers') {
      const blank = templates(terms).find(t => t.key === 'blank')
      if (blank) startTemplate(blank, ['subscriber'])
    }
  }, [openView?.name, openView?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  const copyOf = (n) => compose({
    ...n, id: undefined, status: 'draft', scheduled_at: null,
    notice: 'This is a copy. Change what you like — sending it creates a new newsletter.',
  })
  const open = (n) => {
    if (n.status === 'draft' || n.status === 'scheduled') compose(n)
    else setView({ name: 'report', newsletter: n })
  }
  const removeDraft = async (n) => {
    if (!window.confirm(`Delete the draft "${n.subject || 'Untitled'}"? This cannot be undone.`)) return
    await supabase.from('newsletters').delete().eq('id', n.id).eq('status', 'draft')
    load()
  }

  // Keyed by view so moving between home, a newsletter and a report starts
  // at the top rather than wherever the last screen was scrolled to.
  const wrap = (child) => (
    <div key={`${view.name}-${composeKey}`} data-nl-scroll="" style={{ flex: 1, overflowY: 'auto', padding: isMobile ? '14px 14px 28px' : '20px 22px 36px' }}>{child}</div>
  )

  if (view.name === 'compose') {
    return wrap(
      <NewsletterComposer
        key={composeKey}
        org={org} session={session} terms={terms}
        initial={view.initial}
        onExit={goHome}
        onChanged={load}
        onSent={(id) => setView({ name: 'report', newsletter: { id, subject: '', status: 'sending' } })}
      />,
    )
  }
  if (view.name === 'report') return wrap(<NewsletterReport newsletter={view.newsletter} org={org} onBack={goHome} onCopy={copyOf} />)
  if (view.name === 'list') return wrap(<NewsletterSubscribers org={org} terms={terms} onBack={goHome} />)

  const list = items || []
  const stats = overallStats(list)
  const scheduled = list.filter(n => n.status === 'scheduled').sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)))
  const drafts = list.filter(n => n.status === 'draft')
  const sent = list.filter(n => n.status === 'sent' || n.status === 'sending')
  const tpls = templates(terms)

  return wrap(
    <div style={{ maxWidth: 980, margin: '0 auto' }}>
      {/* Header in the organisation's own colours. */}
      <div style={{
        borderRadius: 24, padding: isMobile ? '20px 18px' : '26px 26px', color: '#fff', position: 'relative', overflow: 'hidden',
        background: `linear-gradient(135deg, var(--org-hero-start, ${pal.main}), var(--org-hero-end, ${pal.second}))`,
      }}>
        <div aria-hidden="true" style={{ position: 'absolute', right: -30, top: -30, width: 160, height: 160, borderRadius: '50%', background: 'rgba(255,255,255,0.12)' }} />
        <div aria-hidden="true" style={{ position: 'absolute', right: 60, bottom: -50, width: 110, height: 110, borderRadius: '50%', background: 'rgba(255,255,255,0.08)' }} />
        <div style={{ position: 'relative' }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1.2, textTransform: 'uppercase', opacity: 0.85 }}>📨 Newsletter Studio</div>
          <div style={{ fontSize: isMobile ? 24 : 30, fontWeight: 900, letterSpacing: -0.6, margin: '6px 0 6px' }}>Tell everyone what's happening</div>
          <div style={{ fontSize: 14, opacity: 0.9, maxWidth: 520, lineHeight: 1.5 }}>
            Bright, branded emails to parents, volunteers and staff. Pick a template, add your news and {terms.sessions}, and send it now or later.
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => startTemplate(tpls[1])} style={{
              minHeight: 48, padding: '12px 20px', borderRadius: 14, border: 'none', background: '#fff', color: '#0F172A',
              fontWeight: 900, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit', boxShadow: '0 8px 20px rgba(0,0,0,0.18)',
            }}>✨ New newsletter</button>
            <button type="button" onClick={() => setView({ name: 'list' })} style={{
              minHeight: 48, padding: '12px 18px', borderRadius: 14, border: '1.5px solid rgba(255,255,255,0.55)', background: 'rgba(255,255,255,0.12)',
              color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit',
            }}>👥 Mailing list</button>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 2 : 4}, 1fr)`, gap: 10, marginTop: 14 }}>
        {[
          { label: 'Sent this year', value: stats.sentCount, colour: '#16A34A', emoji: '🚀' },
          { label: 'Emails delivered', value: stats.reached, colour: '#0EA5E9', emoji: '📬' },
          { label: 'Scheduled', value: stats.scheduled, colour: '#8B5CF6', emoji: '⏰' },
          { label: 'Drafts', value: stats.drafts, colour: '#F59E0B', emoji: '✏️' },
        ].map(s => (
          <div key={s.label} style={{ borderRadius: 18, padding: '14px 14px', background: `${withAlpha(s.colour, '14')}`, border: `1.5px solid ${withAlpha(s.colour, '30')}` }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text3)' }}><span aria-hidden="true">{s.emoji}</span> {s.label}</div>
            <div style={{ fontSize: 28, fontWeight: 900, color: s.colour, marginTop: 2 }}>{items === null ? '…' : s.value.toLocaleString('en-GB')}</div>
          </div>
        ))}
      </div>

      {error && <div style={{ marginTop: 12, fontSize: 13, color: 'var(--danger-text)' }}>{error}</div>}

      <div style={section}>Start with a template</div>
      <div style={{
        display: isMobile ? 'flex' : 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12,
        overflowX: isMobile ? 'auto' : 'visible', scrollSnapType: 'x mandatory', paddingBottom: 6, margin: isMobile ? '0 -14px' : 0, padding: isMobile ? '0 14px 6px' : 0,
      }}>
        {tpls.map(t => {
          const c = templateColour(t, pal)
          return (
            <button key={t.key} type="button" onClick={() => startTemplate(t)} style={{
              flex: isMobile ? '0 0 72%' : undefined, scrollSnapAlign: 'start', textAlign: 'left', padding: 10, borderRadius: 18,
              border: '1.5px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontFamily: 'inherit',
              boxShadow: '0 2px 10px rgba(15,23,42,0.05)',
            }}>
              {t.key === 'blank' ? (
                <div aria-hidden="true" style={{ height: 120, borderRadius: 12, border: '2px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 34 }}>✏️</div>
              ) : <TemplateThumb t={t} org={org} />}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                <span aria-hidden="true" style={{ width: 30, height: 30, borderRadius: 10, background: c, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}>{t.emoji}</span>
                <span style={{ fontSize: 14, fontWeight: 900, color: 'var(--text)' }}>{t.name}</span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 5, lineHeight: 1.45 }}>{t.blurb}</div>
            </button>
          )
        })}
      </div>

      {scheduled.length > 0 && (
        <>
          <div style={section}><span style={{ width: 10, height: 10, borderRadius: '50%', background: '#8B5CF6' }} /> Coming up</div>
          {scheduled.map(n => <Row key={n.id} n={n} onOpen={open} />)}
        </>
      )}

      {drafts.length > 0 && (
        <>
          <div style={section}><span style={{ width: 10, height: 10, borderRadius: '50%', background: '#64748B' }} /> Drafts</div>
          {drafts.map(n => <Row key={n.id} n={n} onOpen={open} onDelete={removeDraft} />)}
        </>
      )}

      <div style={section}><span style={{ width: 10, height: 10, borderRadius: '50%', background: '#16A34A' }} /> Sent</div>
      {items === null && <div style={{ fontSize: 13, color: 'var(--text3)' }}>Loading…</div>}
      {items && sent.length === 0 && (
        <div style={{ borderRadius: 18, border: '2px dashed var(--border)', padding: '26px 18px', textAlign: 'center', color: 'var(--text3)', fontSize: 14, lineHeight: 1.6 }}>
          <div aria-hidden="true" style={{ fontSize: 32 }}>💌</div>
          Nothing sent yet. Your first newsletter and how it did will show up here.
        </div>
      )}
      {sent.map(n => <Row key={n.id} n={n} onOpen={open} />)}
    </div>,
  )
}

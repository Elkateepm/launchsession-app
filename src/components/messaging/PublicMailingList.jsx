import React, { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { privacyUrl } from '../../lib/privacyLink'
import { applyBrandPalette } from '../../lib/brandColors'
import { applyBrandTheme } from '../../lib/brandTheme'
import { LINK_DAYS } from '../../lib/mailingListEmail'

// An organisation's public mailing-list page, in its own brand.
//   /subscribe/<slug>                   leave a first name and an email address
//   /subscribe/<slug>/confirm/<token>   the link from the confirmation email
//
// Joining goes through api/send-form-email, which emails the link; nobody is
// on the list until they click it. Confirming takes a tap on this page rather
// than happening as the page opens, because mail scanners open links in
// emails, and a scanner should not be able to say yes for somebody.

export function parseSubscribePath(pathname) {
  const parts = String(pathname || '').split('/subscribe/')[1]?.split('/').filter(Boolean) || []
  const [slug = '', action, token] = parts
  const isToken = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token || '')
  return { slug, token: action === 'confirm' && isToken ? token : '' }
}

// What the person agrees to. join_mailing_list() stores this same sentence
// with their sign-up as the record of consent: change the two together.
export const consentWording = (orgName) =>
  `Yes, I would like news and updates from ${orgName} by email. I can unsubscribe at any time.`

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const inp = { width: '100%', boxSizing: 'border-box', minHeight: 48, padding: '12px 14px', borderRadius: 12, border: '1.5px solid var(--border)', fontSize: 15, fontFamily: 'inherit', outline: 'none', background: 'var(--surface)', color: 'var(--text)' }
const label = { fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', display: 'block', marginBottom: 6 }
const pageBg = 'linear-gradient(180deg, var(--org-a10) 0%, transparent 420px), var(--surface2)'
const cardFrame = { background: 'var(--surface)', border: '1px solid var(--org-a20)', borderRadius: 20, overflow: 'hidden', boxShadow: '0 24px 48px -32px var(--org-a60)' }
const solidBtn = { width: '100%', minHeight: 50, padding: '13px 18px', borderRadius: 12, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontWeight: 800, fontSize: 15, fontFamily: 'inherit', cursor: 'pointer' }

const BRAND_CSS = `
.pml-card { animation: pml-rise .45s cubic-bezier(.2,.7,.2,1) both; }
.pml-badge { animation: pml-pop .5s cubic-bezier(.2,.9,.3,1.3) .1s both; }
.pml-get { animation: pml-rise .45s cubic-bezier(.2,.7,.2,1) both; }
.pml-orb { position: absolute; border-radius: 50%; filter: blur(2px); opacity: .35; animation: pml-drift 9s ease-in-out infinite alternate; pointer-events: none; }
@keyframes pml-drift { from { transform: translate3d(0, 0, 0) scale(1); } to { transform: translate3d(14px, -10px, 0) scale(1.12); } }
.pml-field:focus { border-color: var(--org-solid) !important; box-shadow: 0 0 0 3px var(--org-a20); }
.pml-btn { transition: transform .15s ease, filter .15s ease; }
.pml-btn:not(:disabled):hover { filter: brightness(1.06); transform: translateY(-1px); }
.pml-btn:focus-visible, .pml-check:focus-visible { outline: 3px solid var(--org-a35); outline-offset: 2px; }
@keyframes pml-rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes pml-pop { from { opacity: 0; transform: scale(.6); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .pml-card, .pml-badge, .pml-get, .pml-orb { animation: none; } .pml-btn { transition: none; } .pml-btn:not(:disabled):hover { transform: none; } }
`

function Badge({ icon }) {
  return (
    <div aria-hidden="true" className="pml-badge" style={{ width: 60, height: 60, borderRadius: '50%', background: 'var(--org-solid)', color: 'var(--org-on-solid)', display: 'grid', placeItems: 'center', margin: '0 auto 14px', fontSize: 27, boxShadow: '0 0 0 7px var(--org-a10)' }}>
      <Icon name={icon} strokeWidth={2.2} />
    </div>
  )
}

export default function PublicMailingList() {
  const [{ slug, token }] = useState(() => parseSubscribePath(window.location.pathname))
  const [org, setOrg] = useState(undefined) // undefined = loading, null = not found
  const [form, setForm] = useState({ first_name: '', email: '', consent: false, website: '' })
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [confirm, setConfirm] = useState({ state: 'idle' })
  const doneRef = useRef(null)

  useEffect(() => {
    if (!slug) { setOrg(null); return }
    supabase.from('organisations_public').select('*').eq('slug', slug).maybeSingle().then(({ data }) => {
      // Before the first render with the organisation, so the page never
      // shows in LaunchSession's colours first.
      if (data) {
        applyBrandPalette(data.primary_color || '#1B9AAA')
        applyBrandTheme(data)
        document.title = `${data.name} · Mailing list`
      }
      setOrg(data || null)
    })
  }, [slug])

  // Whatever replaced the form is announced and focused.
  useEffect(() => { if ((sentTo || confirm.state === 'done') && doneRef.current) doneRef.current.focus() }, [sentTo, confirm.state])

  const set = (k) => (e) => {
    setError('')
    setForm(f => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  }

  const submit = async (e) => {
    e.preventDefault()
    const first = form.first_name.trim()
    const email = form.email.trim()
    if (!first) { setError('Please add your first name.'); return }
    if (!EMAIL_RE.test(email)) { setError('Please check your email address.'); return }
    if (!form.consent) { setError('Please tick the box to say you would like our emails.'); return }
    setError('')
    setSending(true)
    try {
      const res = await fetch('/api/send-form-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'mailing_list_join', slug, first_name: first, email, consent: true, website: form.website }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(body.error || 'Something went wrong. Please try again.'); return }
      setSentTo(email)
    } catch {
      setError('We could not reach the server. Check your connection and try again.')
    } finally {
      setSending(false)
    }
  }

  const confirmJoin = async () => {
    setConfirm({ state: 'working' })
    const { data, error: err } = await supabase.rpc('confirm_mailing_list', { p_token: token })
    if (err) {
      const expired = /expired|already been used/i.test(err.message || '')
      setConfirm({ state: expired ? 'expired' : 'failed', message: err.message })
      return
    }
    const row = Array.isArray(data) ? data[0] : data
    setConfirm({ state: 'done', firstName: (row?.first_name || '').split(/\s+/)[0] })
  }

  if (org === undefined) return <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-faint)', fontFamily: 'system-ui' }}>Loading…</div>
  if (org === null) return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'system-ui', textAlign: 'center', padding: 20 }}>
      <div><div style={{ fontSize: 40, marginBottom: 10 }}><Icon name="🔍" /></div><div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text2)' }}>We couldn't find that mailing list.</div></div>
    </div>
  )

  const primary = org.primary_color || '#1B9AAA'
  const secondary = org.secondary_color || '#123B30'
  const stripe = `linear-gradient(90deg, ${primary} 0%, ${secondary} 100%)`
  const signUpHref = `/subscribe/${slug}`

  let body
  if (token) {
    if (confirm.state === 'done') {
      body = (
        <div role="status" style={{ textAlign: 'center' }}>
          <Badge icon="🎉" />
          <h2 ref={doneRef} tabIndex={-1} style={{ margin: '0 0 8px', fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--text)', outline: 'none' }}>You're on the list</h2>
          <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text3)', lineHeight: 1.6 }}>
            Thanks{confirm.firstName ? ` ${confirm.firstName}` : ''}. You'll get news and updates from {org.name} by email. Every email has an unsubscribe link if you change your mind.
          </p>
        </div>
      )
    } else if (confirm.state === 'expired') {
      body = (
        <div role="alert" style={{ textAlign: 'center' }}>
          <Badge icon="📬" />
          <h2 style={{ margin: '0 0 8px', fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 800, color: 'var(--text)' }}>This link has already been used or has expired</h2>
          <p style={{ margin: '0 0 18px', fontSize: 14.5, color: 'var(--text3)', lineHeight: 1.6 }}>
            If you've already confirmed, you're on the list and there's nothing more to do. If not, sign up again and we'll send you a new link.
          </p>
          <a href={signUpHref} className="pml-btn" style={{ ...solidBtn, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 'auto', textDecoration: 'none' }}>Sign up again</a>
        </div>
      )
    } else {
      body = (
        <div style={{ textAlign: 'center' }}>
          <Badge icon="📬" />
          <h2 style={{ margin: '0 0 8px', fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--text)' }}>One last step</h2>
          <p style={{ margin: '0 0 20px', fontSize: 14.5, color: 'var(--text3)', lineHeight: 1.6 }}>
            Confirm you'd like news and updates from {org.name} by email.
          </p>
          {confirm.state === 'failed' && <div role="alert" style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 13.5, fontWeight: 600 }}>{confirm.message || 'Something went wrong. Please try again.'}</div>}
          <button type="button" className="pml-btn" onClick={confirmJoin} disabled={confirm.state === 'working'}
            style={{ ...solidBtn, opacity: confirm.state === 'working' ? 0.7 : 1, cursor: confirm.state === 'working' ? 'default' : 'pointer' }}>
            {confirm.state === 'working' ? 'Confirming…' : 'Yes, add me to the mailing list'}
          </button>
        </div>
      )
    }
  } else if (sentTo) {
    body = (
      <div role="status" style={{ textAlign: 'center' }}>
        <Badge icon="📬" />
        <h2 ref={doneRef} tabIndex={-1} style={{ margin: '0 0 8px', fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--text)', outline: 'none' }}>Check your inbox</h2>
        <p style={{ margin: '0 0 12px', fontSize: 14.5, color: 'var(--text3)', lineHeight: 1.6 }}>
          We've sent an email to <strong style={{ color: 'var(--text)', wordBreak: 'break-all' }}>{sentTo}</strong>. Tap the link in it to confirm, and you're on {org.name}'s mailing list.
        </p>
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.6 }}>
          The link works for {LINK_DAYS} days. Nothing there? Check your spam or junk folder.
        </p>
      </div>
    )
  } else {
    body = (
      <form onSubmit={submit} noValidate>
        <div style={{ textAlign: 'center', marginBottom: 18 }}>
          <Badge icon="📬" />
          <h2 id="pml-title" style={{ margin: '0 0 6px', fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em' }}>Join the mailing list</h2>
          <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text3)', lineHeight: 1.6 }}>News, events and updates from {org.name}, straight to your inbox.</p>
        </div>

        <div style={{ marginBottom: 18 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: 12.5, fontWeight: 800, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: 0.7 }}>What you'll get</h3>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {[
              ['📅', 'Session and event news', 'What is on, and when, before places fill up.'],
              ['🎉', 'Stories and celebrations', 'The good stuff happening at ' + org.name + '.'],
              ['💬', 'Ways to get involved', 'Volunteering, fundraising and community news.'],
            ].map(([icon, title, text], i) => (
              <li key={title} className="pml-get" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 12px', borderRadius: 12, background: 'var(--org-a05)', border: '1px solid var(--org-a20)', animationDelay: `${0.08 * i}s` }}>
                <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 11, background: 'var(--org-solid)', color: 'var(--org-on-solid)', display: 'grid', placeItems: 'center', fontSize: 18, flexShrink: 0 }}><Icon name={icon} /></span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{title}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.45 }}>{text}</span>
                </span>
              </li>
            ))}
          </ul>
          <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.55 }}>
            Only when there's something worth sharing — no spam, and every email has an unsubscribe link.
          </p>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label htmlFor="pml-first" style={label}>First name</label>
          <input id="pml-first" className="pml-field" style={inp} value={form.first_name} onChange={set('first_name')} autoComplete="given-name" maxLength={80} required />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label htmlFor="pml-email" style={label}>Email address</label>
          <input id="pml-email" className="pml-field" style={inp} type="email" inputMode="email" value={form.email} onChange={set('email')} autoComplete="email" maxLength={254} required />
        </div>

        {/* Only a bot fills this in. Off-screen rather than display:none,
            which some bots know to skip. */}
        <div aria-hidden="true" style={{ position: 'absolute', left: -10000, top: 'auto', width: 1, height: 1, overflow: 'hidden' }}>
          <label htmlFor="pml-website">Leave this empty</label>
          <input id="pml-website" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
        </div>

        <label htmlFor="pml-consent" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, background: 'var(--org-a05)', border: `1.5px solid ${form.consent ? 'var(--org-solid)' : 'var(--org-a20)'}`, cursor: 'pointer', marginBottom: 16 }}>
          <input id="pml-consent" className="pml-check" type="checkbox" checked={form.consent} onChange={set('consent')}
            style={{ width: 22, height: 22, margin: '1px 0 0', flexShrink: 0, accentColor: 'var(--org-solid)', cursor: 'pointer' }} />
          <span style={{ fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.55 }}>{consentWording(org.name)}</span>
        </label>

        {error && <div role="alert" style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 13.5, fontWeight: 600 }}>{error}</div>}

        <button type="submit" className="pml-btn" disabled={sending} style={{ ...solidBtn, opacity: sending ? 0.7 : 1, cursor: sending ? 'default' : 'pointer' }}>
          {sending ? 'Sending…' : 'Join the mailing list'}
        </button>
        <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--text3)', textAlign: 'center', lineHeight: 1.5 }}>
          We'll email you a link to confirm. You're only added once you click it.
        </p>
      </form>
    )
  }

  return (
    <div style={{ minHeight: '100dvh', background: pageBg, fontFamily: 'var(--font)' }}>
      <style>{BRAND_CSS}</style>
      <div style={{ background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`, padding: '28px 20px 34px', color: '#fff', textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
        <span aria-hidden="true" className="pml-orb" style={{ width: 150, height: 150, left: -50, top: -70, background: 'rgba(255,255,255,0.5)' }} />
        <span aria-hidden="true" className="pml-orb" style={{ width: 110, height: 110, right: -34, bottom: -56, background: 'rgba(255,255,255,0.4)', animationDelay: '-4s' }} />
        <div style={{ position: 'relative' }}>
          {org.logo_url && <img src={org.logo_url} alt="" style={{ width: 56, height: 56, borderRadius: 14, objectFit: 'contain', background: 'var(--logo-backdrop)', padding: 6, boxSizing: 'border-box', marginBottom: 10 }} />}
          <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 900 }}>{org.name}</h1>
          <div style={{ fontSize: 13.5, opacity: 0.88, marginTop: 3 }}>News and updates by email</div>
        </div>
      </div>

      <main style={{ maxWidth: 460, margin: '-18px auto 0', padding: '0 16px 56px', position: 'relative' }}>
        <section aria-labelledby={token || sentTo ? undefined : 'pml-title'} className="pml-card" style={cardFrame}>
          <div aria-hidden="true" style={{ height: 6, background: stripe }} />
          <div style={{ padding: '26px 22px 24px' }}>{body}</div>
        </section>

        <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text3)', marginTop: 16 }}>
          <a href={privacyUrl(org)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--org-ink)', fontWeight: 700, display: 'inline-block', padding: '6px 8px' }}>How we use your information</a>
        </div>
        <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-faint)', marginTop: 4 }}><Icon name="🔒" /> Your details are only shared with {org.name}.</div>
        <div style={{ textAlign: 'center', fontSize: 10.5, color: 'var(--text-faint)', marginTop: 6 }}>Powered by LaunchSession</div>
      </main>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import {
  LEGAL_VERSIONS, LEGAL_DOCS, formatLegalVersion, legalPromptState,
  isLegalPromptSnoozed, snoozeLegalPrompt,
} from '../../lib/legalVersions'

// Asks an owner or admin to accept the current Terms of Service and Data
// Processing Agreement for their organisation: organisations created before
// acceptance was recorded, signups from a page older than the versions, and
// everyone again when a new version is published.
//
// Only people who can bind the organisation are asked. Staff, volunteers and
// LaunchSession support (switched in through support access) never see it;
// org_legal_status() decides, and accept_org_legal() enforces the same rule.
//
// It can be put off for this visit. It never blocks the app: a DSL must be
// able to open a concern during an incident whatever is outstanding here.
export default function LegalAcceptancePrompt({ userId, fetchStatus = defaultFetch, accept = defaultAccept }) {
  const isMobile = useIsMobile()
  const [status, setStatus] = useState(null)
  const [snoozed, setSnoozed] = useState(() => isLegalPromptSnoozed(userId))
  const [ticked, setTicked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    if (!userId || snoozed) return undefined
    fetchStatus().then(s => { if (live) setStatus(s) }).catch(() => {})
    return () => { live = false }
  }, [userId, snoozed, fetchStatus])

  const state = legalPromptState(status)
  if (snoozed || !state.show || !state.canAccept) return null

  const later = () => { snoozeLegalPrompt(userId); setSnoozed(true) }
  const submit = async () => {
    if (!ticked || busy) return
    setBusy(true); setError('')
    try {
      const next = await accept(LEGAL_VERSIONS.terms, LEGAL_VERSIONS.dpa)
      setStatus(next)
    } catch (e) {
      const raw = (e && e.message) || ''
      setError(raw.includes('LEGAL_VERSION_STALE')
        ? 'These documents were updated while this page was open. Reload the page to read the current version.'
        : 'That did not save. Please try again in a moment.')
    }
    setBusy(false)
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="ls-legal-title" style={{
      position: 'fixed', inset: 0, zIndex: 1190,
      background: 'rgba(8,12,22,0.6)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center',
      padding: isMobile ? 0 : 24, overflowY: 'auto',
    }}>
      <div style={{
        width: '100%', maxWidth: 500, background: 'var(--surface, #fff)',
        borderRadius: isMobile ? '18px 18px 0 0' : 18, border: '1px solid var(--border)',
        padding: isMobile ? '24px 20px calc(20px + env(safe-area-inset-bottom))' : '30px 28px',
        boxShadow: '0 30px 80px -20px rgba(0,0,0,0.5)',
      }}>
        <h2 id="ls-legal-title" style={{ margin: '0 0 8px', fontSize: isMobile ? 19 : 21, fontWeight: 900, color: 'var(--text, #0F172A)', lineHeight: 1.3 }}>
          Please confirm our terms for your organisation
        </h2>
        <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.6, color: 'var(--text3, #64748B)' }}>
          Your organisation keeps young people's records on LaunchSession, so the law
          needs a written agreement between us about how we look after them. As an
          owner or admin, you can confirm it on your organisation's behalf.
        </p>

        <ul style={{ listStyle: 'none', margin: '0 0 14px', padding: 0, display: 'grid', gap: 8 }}>
          {state.outstanding.map(d => (
            <li key={d.document}>
              <a href={LEGAL_DOCS[d.document]?.href || d.url} target="_blank" rel="noopener noreferrer" style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10,
                minHeight: 48, padding: '10px 14px', borderRadius: 12,
                border: '1px solid var(--border)', background: 'var(--bg, #F8FAFC)',
                color: 'var(--text, #0F172A)', textDecoration: 'none', fontSize: 14, fontWeight: 700,
              }}>
                <span>{LEGAL_DOCS[d.document]?.title || d.document}</span>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3, #64748B)', whiteSpace: 'nowrap' }}>
                  {formatLegalVersion(d.version)} ↗
                </span>
              </a>
              {d.summary && (
                <div style={{ fontSize: 12.5, color: 'var(--text3, #64748B)', margin: '4px 4px 0', lineHeight: 1.5 }}>{d.summary}</div>
              )}
            </li>
          ))}
        </ul>

        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', minHeight: 44, cursor: 'pointer', marginBottom: 12 }}>
          <input type="checkbox" checked={ticked} onChange={e => setTicked(e.target.checked)}
            style={{ width: 20, height: 20, marginTop: 2, flexShrink: 0, accentColor: 'var(--org-primary, #1B9AAA)' }} />
          <span style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--text, #0F172A)' }}>
            I have read them, and I agree to the Terms of Service and the Data
            Processing Agreement on behalf of my organisation, with its authority.
          </span>
        </label>

        {error && <div role="alert" style={{ fontSize: 13, color: '#B91C1C', margin: '0 0 10px' }}>{error}</div>}

        <button type="button" onClick={submit} disabled={!ticked || busy} style={{
          width: '100%', minHeight: 48, borderRadius: 12, border: 'none',
          background: !ticked || busy ? 'var(--text-faint, #94A3B8)' : 'var(--org-primary, #1B9AAA)',
          color: '#fff', fontSize: 15, fontWeight: 800, cursor: !ticked || busy ? 'default' : 'pointer',
          fontFamily: 'inherit', marginBottom: 8,
        }}>
          {busy ? 'Saving…' : 'Agree for my organisation'}
        </button>
        <button type="button" onClick={later} style={{
          width: '100%', minHeight: 44, borderRadius: 12, border: '1px solid var(--border)',
          background: 'transparent', color: 'var(--text3, #64748B)', fontSize: 14, fontWeight: 700,
          cursor: 'pointer', fontFamily: 'inherit',
        }}>
          Not now
        </button>
        <p style={{ margin: '12px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--text3, #64748B)' }}>
          We record your name, role and the date with the version you agree to.{' '}
          <a href={LEGAL_DOCS.legal.href} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>Every version</a>
          {' '}stays readable.
        </p>
      </div>
    </div>
  )
}

async function defaultFetch() {
  const { data, error } = await supabase.rpc('org_legal_status')
  if (error) throw error
  return data
}

async function defaultAccept(terms, dpa) {
  const { data, error } = await supabase.rpc('accept_org_legal', { p_terms_version: terms, p_dpa_version: dpa })
  if (error) throw error
  return data
}

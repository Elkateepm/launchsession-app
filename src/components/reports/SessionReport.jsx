import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import { loadSessionReport } from '../../lib/sessionReportData'
import { buildSessionReport, sessionReportText } from '../../lib/sessionReport'
import { DocShell, SpecSections } from './docShared'

// The report for one finished session, on the same paper as every other
// report: print it, save it as a PDF, or copy a short summary into a message.
//
// It opens as the shareable copy. The internal copy (names, owners, incident
// counts) is a deliberate switch, and the printed page says which copy it is.

const ctl = {
  padding: '9px 11px', borderRadius: 9, border: '1.5px solid var(--border)', fontSize: 13,
  fontFamily: 'inherit', minHeight: 40, background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', fontWeight: 700,
}

export default function SessionReport({ org, sessionId, onClose, onReflect }) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [internal, setInternal] = useState(false)
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setData(await loadSessionReport(org.id, sessionId)) }
    catch (e) { setError(e.message || 'Could not build the report.'); setData(null) }
    setLoading(false)
  }, [org.id, sessionId])

  useEffect(() => { load() }, [load])

  const spec = useMemo(() => (data ? buildSessionReport(data, { terms, includeNames: internal }) : null), [data, terms, internal])

  const copy = async () => {
    const text = sessionReportText(data, { terms })
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    catch { window.prompt('Copy this summary', text) }
  }

  const toolbar = <>
    <label style={{ ...ctl, display: 'inline-flex', alignItems: 'center', gap: 7 }} title="Adds names, owners and incident counts. Keep this copy inside your organisation.">
      <input type="checkbox" aria-label="Internal copy: show names" checked={internal} onChange={e => setInternal(e.target.checked)} style={{ width: 16, height: 16 }} />
      Internal copy
    </label>
    <button type="button" onClick={copy} disabled={!data} style={ctl}>{copied ? '✓ Copied' : 'Copy summary'}</button>
  </>

  return (
    <DocShell
      title={`${terms.Session} report`}
      docTitle={spec?.docTitle || `${terms.Session} report`}
      subtitle={spec?.subtitle || ''}
      org={org}
      onClose={onClose} onPrint={() => window.print()}
      loading={loading} error={error} generatedAt={data?.generatedAt}
      isMobile={isMobile}
      toolbar={toolbar}
      footerNote={internal
        ? 'INTERNAL COPY: contains names. Do not share outside the organisation.'
        : `Figures are drawn from the register, the ${terms.session} lead's reflection and feedback forms. No ${terms.people} are named.`}
    >
      {data && !data.reflection && onReflect && (
        <div className="ls-doc-noprint" style={{ marginTop: 22, padding: '12px 14px', borderRadius: 10, background: '#FFF7ED', border: '1px solid #FED7AA', fontSize: 13, color: '#9A3412', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 200 }}>The {terms.session} lead's reflection is missing, so this report has no “How it went” section yet.</span>
          <button type="button" onClick={() => onReflect(data.session)} style={{ ...ctl, background: '#9A3412', color: '#fff', border: 'none' }}>Add reflection</button>
        </div>
      )}
      <SpecSections sections={spec?.sections} isMobile={isMobile} org={org} />
    </DocShell>
  )
}

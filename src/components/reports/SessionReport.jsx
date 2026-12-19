import React, { useEffect, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import { loadSessionReport } from '../../lib/sessionReportData'
import { buildSessionReport, reportParticipants, sessionContent, sessionReportText } from '../../lib/sessionReport'
import { DocShell, SpecSections } from './docShared'

const ctl = {
  padding: '8px 11px', borderRadius: 10, border: '1px solid var(--border)', fontSize: 13,
  fontFamily: 'inherit', minHeight: 44, background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', fontWeight: 700,
}

// One small flourish as the preview arrives. It lives outside the printed paper.
function ReadyMark() {
  const still = useReducedMotion()
  return (
    <motion.svg width="29" height="29" viewBox="0 0 32 32" aria-hidden="true" style={{ flexShrink: 0 }}
      initial={still ? false : { scale: 0.5 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 320, damping: 14 }}>
      <circle cx="15" cy="17" r="12" fill="var(--ok-bg)" stroke="var(--ok-border)" />
      <motion.path d="M9 17l4 4 8-9" fill="none" stroke="var(--ok-text)" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round"
        initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.15, duration: 0.32 }} />
      <motion.path d="M26 0Q26 5 31 5Q26 5 26 10Q26 5 21 5Q26 5 26 0" fill="#F5AA27"
        animate={still ? undefined : { scale: [0, 1.35, 1] }} transition={{ delay: 0.42, duration: 0.4 }} />
    </motion.svg>
  )
}

function Choice({ label, hint, checked, onChange }) {
  return (
    <label style={{ ...ctl, display: 'flex', alignItems: 'center', gap: 10,
      ...(checked ? { border: '1px solid var(--org-ink)', background: 'var(--org-a05)' } : {}) }}>
      <input type="checkbox" aria-label={label} checked={checked} onChange={e => onChange(e.target.checked)}
        style={{ flexShrink: 0, width: 18, height: 18, accentColor: 'var(--org-solid)' }} />
      <span>{label}<span style={{ display: 'block', marginTop: 3, fontSize: 12, lineHeight: 1.35, color: 'var(--text3)', fontWeight: 500 }}>{hint}</span></span>
    </label>
  )
}

// Never carry a name selection or a previous organisation's preview into a new report.
export default function SessionReport(props) {
  return <Preview key={`${props.org.id}:${props.sessionId}`} {...props} />
}

function Preview({ org, sessionId, onClose, onReflect }) {
  const isMobile = useIsMobile()
  // The document opens over the whole dashboard, including its sidebar.
  const sideControls = !useIsMobile(1050)
  const terms = useTerms()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [participant, setParticipant] = useState('')
  const [includeFeedback, setFeedback] = useState(true)
  const [includeReflections, setReflections] = useState(false)
  const [includeNames, setInternal] = useState(false)
  const [copied, setCopied] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let stopped = false
    loadSessionReport(org.id, sessionId).then(result => {
      if (!stopped) setData(result)
    }).catch(e => { if (!stopped) setError(e.message || 'Could not build the report.') })
    return () => { stopped = true }
  }, [org.id, sessionId, retry])

  const attendees = useMemo(() => reportParticipants(data?.attendance), [data])
  const options = useMemo(() => ({ terms, participant, includeFeedback, includeReflections, includeNames }),
    [terms, participant, includeFeedback, includeReflections, includeNames])
  const spec = useMemo(() => data && buildSessionReport(data, options), [data, options])
  const internal = includeNames || !!participant
  const individual = participant && participant !== 'all'
  const { feedbackCount, teamCount } = sessionContent(data || {}, options)
  const reflectionHint = [data?.reflection && 'Lead reflection', teamCount && `${teamCount} from the team`].filter(Boolean).join(' · ')

  const copy = async () => {
    const text = sessionReportText(data, options)
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    catch { window.prompt('Copy this summary', text) }
  }

  const controls = data && (
    <div style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 16, padding: isMobile ? 14 : 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {!data.feedbackUnavailable && !data.reflectionUnavailable && <ReadyMark />}
        <h2 style={{ flex: '1 1 180px', margin: 0, fontSize: 16, fontWeight: 850 }}>Include in this report</h2>
        {sideControls && <span style={{ width: '100%', fontSize: 12.5, fontWeight: 700, marginTop: 9, color: 'var(--text2)' }}>Attendance</span>}
        <select aria-label={`${terms.Person} names`} value={participant}
          onChange={e => setParticipant(e.target.value)} disabled={!attendees.length}
          style={{ ...ctl, maxWidth: '100%', width: isMobile || sideControls ? '100%' : undefined, minWidth: 0 }}>
          <option value="">{attendees.length ? 'No names from the register' : 'No named attendees'}</option>
          {attendees.length > 0 && <option value="all">All {terms.people} who attended ({attendees.length})</option>}
          {attendees.length > 0 && <optgroup label={`One ${terms.person}`}>
            {attendees.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </optgroup>}
        </select>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile || sideControls ? '1fr' : 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        <Choice label="Feedback" checked={includeFeedback} onChange={setFeedback}
          hint={data.feedbackUnavailable ? 'Replies unavailable' : `${feedbackCount} ${feedbackCount === 1 ? 'reply' : 'replies'}${individual ? ' linked to this ' + terms.person : ' from forms and QR codes'}`} />
        <Choice label="Reflections" checked={includeReflections} onChange={setReflections}
          hint={reflectionHint || 'No reflections available'} />
        <Choice label="Internal details" checked={includeNames} onChange={setInternal} hint="Staff, reply authors, action owners and incident counts" />
      </div>
      <div style={{ color: internal ? 'var(--warn-text)' : 'var(--text3)', fontSize: 12.5, lineHeight: 1.5, marginTop: 10 }}>
        {internal ? 'Internal copy. Keep this report within your organisation.' : 'Check written comments for personal details before sharing.'}
        {individual && ` Totals and reflections cover the whole ${terms.session}.`}
        {individual && includeFeedback && ` Only feedback linked to this ${terms.person} appears. To see shared link and QR replies, choose “No names from the register”.`}
      </div>
      {(data.feedbackUnavailable || data.reflectionUnavailable) && (
        <div role="alert" style={{ marginTop: 8, fontSize: 13, color: 'var(--warn-text)' }}>
          {[data.feedbackUnavailable && 'Form replies', data.reflectionUnavailable && 'Lead reflection'].filter(Boolean).join(' and ')} could not be loaded. This report may be incomplete.
        </div>
      )}
      {includeReflections && !data.reflection && !data.reflectionUnavailable && onReflect &&
        <button type="button" onClick={() => onReflect(data.session)} style={{ ...ctl, marginTop: 8 }}>Add reflection</button>}
    </div>
  )

  return (
    <DocShell
      title={`${terms.Session} report`}
      docTitle={spec?.docTitle || `${terms.Session} report`}
      subtitle={spec?.subtitle || ''}
      org={org}
      onClose={onClose} onPrint={() => window.print()}
      loading={!data && !error} error={error} generatedAt={data?.generatedAt}
      isMobile={isMobile} controls={controls} sideControls={sideControls}
      toolbar={error
        ? <button type="button" onClick={() => { setError(''); setRetry(n => n + 1) }} style={ctl}>Try again</button>
        : <button type="button" onClick={copy} disabled={!data} style={ctl}>{copied ? '✓ Copied' : 'Copy summary'}</button>}
      footerNote={internal ? 'INTERNAL COPY. Do not share outside the organisation.'
        : `Based on ${terms.session} records. Register names are omitted.`}
    >
      <SpecSections sections={spec?.sections} isMobile={isMobile} org={org} />
    </DocShell>
  )
}

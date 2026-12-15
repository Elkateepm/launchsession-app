import React, { useMemo, useState } from 'react'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import { londonDate } from '../../lib/sessionPhase'
import {
  ALL_FEEDBACK, reportableForms, reportReplies, defaultPeriod, buildFeedbackReport, feedbackSheets, feedbackFileName,
} from '../../lib/feedbackReport'
import { audienceOf, sessionDay } from '../forms/sessionFeedback'
import { DocShell, Section, Prose, Figures, Distribution, Table, Caveats, SpecChart, INK, MUTED, RULE_SOFT, docBrand } from './docShared'

// Survey feedback as the organisation's own document: logo, brand colour,
// figures, every question's answers and what people wrote. Print it or save
// it as a PDF, or download the replies as a spreadsheet with the same heading.
//
// It works from what the Forms page already loaded, so it opens at once and
// changing the form, session or dates redraws it without a round trip.

const ctl = {
  padding: '9px 11px', borderRadius: 9, border: '1.5px solid var(--border)', fontSize: 13,
  fontFamily: 'inherit', minHeight: 40, background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', fontWeight: 700, maxWidth: '100%',
}

export default function FeedbackReport({ org, forms = [], submissions = [], sessions = [], reflections = [], initialFormId, initialSessionId, onClose }) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const brand = docBrand(org)
  const choosable = useMemo(() => reportableForms(forms, submissions), [forms, submissions])
  const hasFeedback = choosable.some(f => audienceOf(f))
  const [formId, setFormId] = useState(() => (initialFormId && choosable.some(f => f.id === initialFormId) ? initialFormId : hasFeedback || !choosable.length ? ALL_FEEDBACK : choosable[0].id))
  const [sessionId, setSessionId] = useState(initialSessionId || 'all')
  const [internal, setInternal] = useState(false)
  const [period, setPeriod] = useState(() => {
    const p = defaultPeriod(reportReplies({ forms, submissions, formId: initialFormId || ALL_FEEDBACK, sessionId: initialSessionId || 'all' }))
    // One session's feedback opens on everything about it, whenever it came in.
    const s = initialSessionId && sessions.find(x => x.id === initialSessionId)
    return s?.session_date && s.session_date < p.from ? { ...p, from: s.session_date } : p
  })
  const [busy, setBusy] = useState(false)

  const inForm = useMemo(() => reportReplies({ forms, submissions, formId, from: period.from, to: period.to }), [forms, submissions, formId, period])
  const replies = useMemo(() => (sessionId === 'all' ? inForm : inForm.filter(r => r.session_id === sessionId)), [inForm, sessionId])
  const sessionChoices = useMemo(() => {
    const ids = new Set(inForm.map(r => r.session_id).filter(Boolean))
    if (sessionId !== 'all') ids.add(sessionId)
    return sessions.filter(s => ids.has(s.id))
  }, [inForm, sessions, sessionId])

  const report = useMemo(() => buildFeedbackReport({
    replies, forms, sessions, reflections, formId, sessionId, from: period.from, to: period.to, includeNames: internal, terms,
  }), [replies, forms, sessions, reflections, formId, sessionId, period, internal, terms])

  const download = async () => {
    setBusy(true)
    try {
      const XLSX = await import('xlsx')
      const sheets = feedbackSheets({ report, replies, forms, sessions, org })
      const wb = XLSX.utils.book_new()
      const summary = XLSX.utils.aoa_to_sheet(sheets.summary)
      summary['!cols'] = [{ wch: 52 }, { wch: 12 }, { wch: 14 }]
      const rows = XLSX.utils.aoa_to_sheet(sheets.replies)
      rows['!cols'] = sheets.columns.map((c, i) => ({ wch: i < 2 ? 12 : i < 5 ? 26 : Math.min(48, Math.max(14, c.length + 2)) }))
      const last = XLSX.utils.encode_cell({ r: sheets.replies.length - 1, c: sheets.columns.length - 1 })
      rows['!autofilter'] = { ref: `A${sheets.headerRow + 1}:${last}` }
      wb.Props = { Title: report.title, Author: org?.name || 'LaunchSession', Company: org?.name || '' }
      XLSX.utils.book_append_sheet(wb, summary, 'Summary')
      XLSX.utils.book_append_sheet(wb, rows, 'Replies')
      XLSX.writeFile(wb, feedbackFileName(org, report, period.from, period.to))
    } catch (e) {
      window.alert(`Could not make the spreadsheet: ${e.message || e}`)
    }
    setBusy(false)
  }

  const toolbar = <>
    <select aria-label="Which forms" value={formId} onChange={e => { setFormId(e.target.value); setSessionId('all') }} style={{ ...ctl, flex: isMobile ? '1 1 100%' : '0 1 230px' }}>
      {hasFeedback && <option value={ALL_FEEDBACK}>All feedback forms</option>}
      {choosable.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select>
    {sessionChoices.length > 0 && (
      <select aria-label={`Which ${terms.session}`} value={sessionId} onChange={e => setSessionId(e.target.value)} style={{ ...ctl, flex: isMobile ? '1 1 100%' : '0 1 220px' }}>
        <option value="all">Every {terms.session}</option>
        {sessionChoices.map(s => <option key={s.id} value={s.id}>{s.title}, {sessionDay(s)}</option>)}
      </select>
    )}
    <label style={{ ...ctl, display: 'inline-flex', alignItems: 'center', gap: 7 }} title="Adds names to quotes and the spreadsheet. Keep this copy inside your organisation.">
      <input type="checkbox" aria-label="Internal copy: show names" checked={internal} onChange={e => setInternal(e.target.checked)} style={{ width: 16, height: 16 }} />
      Internal copy
    </label>
    <button type="button" onClick={download} disabled={busy || !replies.length} style={{ ...ctl, background: brand.primary, color: brand.onPrimary, border: 'none', display: 'inline-flex', alignItems: 'center', gap: 7, opacity: busy || !replies.length ? 0.6 : 1 }}>
      {busy ? 'Making…' : <><Icon name="⬇" /> Download Excel</>}
    </button>
  </>

  const sessionTable = report.sessions.length > 1 && {
    columns: [
      { key: 'title', label: terms.Session || 'Session' }, { key: 'day', label: 'Date' },
      { key: 'replies', label: 'Replies' }, { key: 'mood', label: 'Mood /10', strong: true },
    ],
    rows: report.sessions.slice(0, 40).map(s => ({
      title: s.title, day: s.date ? new Date(`${s.date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—',
      replies: s.replies, mood: s.mood == null ? '—' : `${s.mood} · ${s.tone}`,
    })),
  }

  return (
    <DocShell
      title="Feedback report"
      docTitle={report.title}
      subtitle={report.subtitle}
      org={org}
      onClose={onClose} onPrint={() => window.print()}
      from={period.from} to={period.to}
      onFrom={v => setPeriod(p => ({ ...p, from: v || p.from }))}
      onTo={v => setPeriod(p => ({ ...p, to: v || londonDate() }))}
      isMobile={isMobile}
      toolbar={toolbar}
      footerNote={internal
        ? 'INTERNAL COPY: contains names. Do not share outside the organisation.'
        : 'Drawn from replies to the organisation’s own feedback forms. Nobody is named.'}
    >
      <Section title="At a glance">
        <Prose lines={report.summary} />
        {report.figures.length > 0 && <div style={{ height: 16 }} />}
        <Figures items={report.figures} isMobile={isMobile} />
      </Section>

      {report.scoredCount > 0 && (
        <Section title="How people felt" hint="Each reply’s first scale question, with the best answer counting as 10.">
          {report.moodLine.length > 0 && <>
            <SpecChart org={org} chart={{ type: 'line', title: `Average mood by ${report.moodBy}`, points: report.moodLine, maxValue: 10, format: v => `${v}/10` }} />
            <div style={{ height: 18 }} />
          </>}
          <Distribution rows={report.tones} total={report.scoredCount} />
        </Section>
      )}

      {report.audiences.length > 1 && (
        <Section title="Who answered">
          <Distribution rows={report.audiences} total={replies.length} />
        </Section>
      )}

      {sessionTable && (
        <Section title={`By ${terms.session || 'session'}`} hint={report.sessions.length > 40 ? `The 40 most recent of ${report.sessions.length}.` : null}>
          <Table columns={sessionTable.columns} rows={sessionTable.rows} />
        </Section>
      )}

      {report.groups.map(g => (
        <React.Fragment key={g.name}>
          {g.counts.length > 0 && (
            <Section title={report.groups.length > 1 ? `${g.name}: the answers` : 'The answers'} hint={`${g.replies} ${g.replies === 1 ? 'reply' : 'replies'}. Each bar is the share of people who answered that question.`}>
              {g.counts.map((q, i) => (
                <div key={q.question} className="ls-doc-section" style={{ marginTop: i ? 20 : 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: INK, marginBottom: 8 }}>{q.question} <span style={{ fontWeight: 600, color: MUTED, fontSize: 12 }}>· {q.answered} answered</span></div>
                  <Distribution rows={q.rows} total={q.answered} />
                </div>
              ))}
            </Section>
          )}
          {g.quotes.length > 0 && (
            <Section title={report.groups.length > 1 ? `${g.name}: in their words` : 'In their words'}>
              <Quotes quotes={g.quotes} brand={brand} />
            </Section>
          )}
        </React.Fragment>
      ))}

      {replies.length > 0 && (
        <Section title="About these figures">
          <Caveats items={[
            `Covers replies received ${report.period || 'in the period chosen'}.`,
            'The mood is read from the first scale question on each form; replies without one are counted but not scored.',
            internal ? 'This internal copy names people who gave their name.' : 'Names and name questions are left out of this copy.',
          ]} />
        </Section>
      )}
    </DocShell>
  )
}

// Written answers grouped under their question, set as pull quotes in the
// brand colour so the voice of the page is theirs.
function Quotes({ quotes, brand }) {
  const byQuestion = []
  quotes.forEach(q => {
    let g = byQuestion.find(x => x.question === q.question)
    if (!g) { g = { question: q.question, list: [] }; byQuestion.push(g) }
    g.list.push(q)
  })
  return byQuestion.map((g, gi) => (
    <div key={g.question} className="ls-doc-section" style={{ marginTop: gi ? 18 : 0 }}>
      <div style={{ fontSize: 13.5, fontWeight: 800, color: INK, marginBottom: 8 }}>{g.question}</div>
      {g.list.slice(0, 25).map((q, i) => (
        <blockquote key={i} style={{ margin: '0 0 8px', padding: '7px 0 7px 13px', borderLeft: `3px solid ${brand.primary}`, background: i % 2 ? 'transparent' : RULE_SOFT, fontSize: 13, lineHeight: 1.55, color: '#1F2937', breakInside: 'avoid' }}>
          “{q.text}”{q.who ? <span style={{ color: MUTED, fontWeight: 700 }}> · {q.who}</span> : null}
        </blockquote>
      ))}
      {g.list.length > 25 && <div style={{ fontSize: 11.5, color: MUTED }}>And {g.list.length - 25} more in the spreadsheet.</div>}
    </div>
  ))
}

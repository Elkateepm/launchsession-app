import React, { useEffect, useState } from 'react'
import { useTerms } from '../../context/OrgContext'
import { londonDate } from '../../lib/sessionPhase'
import { reportSessionPage, SESSION_PAGE_SIZE } from '../../lib/sessionReportData'
import { FormSheet, BTN } from '../forms/FormsLibrary'
import Icon from '../../lib/icons'
import SessionReport from './SessionReport'

const field = { ...BTN, minWidth: 0, fontWeight: 500, fontSize: 16, padding: '0 10px', cursor: 'text' }
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })

export default function SessionReportPicker({ org, onClose, onReflect }) {
  const terms = useTerms()
  const [search, setSearch] = useState('')
  const [date, setDate] = useState('')
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState(null)
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState(null)

  useEffect(() => {
    let cancelled = false
    setPage(null)
    const timer = setTimeout(async () => {
      try {
        const result = await reportSessionPage(org.id, { search: search.trim(), date, offset })
        if (!cancelled) setPage(result)
      } catch {
        if (!cancelled) setPage({ error: true })
      }
    }, search ? 250 : 0)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [org.id, search, date, offset, retry])

  if (selected) return <SessionReport org={org} sessionId={selected} onClose={() => setSelected(null)} onReflect={onReflect} />

  return (
    <FormSheet title={`${terms.Session} report`} subtitle={`Choose a finished ${terms.session} to preview its report.`} onClose={onClose} maxWidth={540}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <input type="search" value={search} aria-label={`Search ${terms.sessions}`} placeholder="Search by title"
          onChange={e => { setSearch(e.target.value); setOffset(0) }} style={{ ...field, flex: '2 1 145px' }} />
        <input type="date" aria-label={`${terms.Session} date`} value={date} max={londonDate()}
          onChange={e => { setDate(e.target.value); setOffset(0) }} style={{ ...field, flex: '1 1 146px' }} />
      </div>
      {!page ? <div role="status">Loading…</div> : page.error ? (
        <div role="alert">Could not load {terms.sessions}. <button type="button" style={BTN} onClick={() => setRetry(n => n + 1)}>Try again</button></div>
      ) : (
        <>
          <div key={offset} style={{ maxHeight: '50vh', overflowY: 'auto' }}>
            {!page.rows.length && <div role="status" style={{ padding: '20px 0', color: 'var(--text3)' }}>
              No finished {terms.sessions} {page.more || offset ? 'on this page' : 'found'}.
              {(date || search) && <button type="button" style={BTN} onClick={() => { setSearch(''); setDate(''); setOffset(0) }}>Clear search</button>}
            </div>}
            {page.rows.map(s => (
              <button key={s.id} type="button" onClick={() => setSelected(s.id)}
                style={{ ...BTN, width: '100%', border: 'none', borderTop: '1px solid var(--border)', borderRadius: 0, gap: 12, padding: '13px 5px', textAlign: 'left', whiteSpace: 'normal' }}>
                <Icon name="calendar" size={19} style={{ color: 'var(--org-ink)' }} />
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                  <span style={{ display: 'block', color: 'var(--text)', fontSize: 15, fontWeight: 800 }}>{s.title || terms.Session}</span>
                  <span style={{ display: 'block', marginTop: 4, color: 'var(--text3)', fontWeight: 500 }}>
                    {[dateFormat.format(new Date(`${s.session_date}T12:00:00Z`)), s.start_time?.slice(0, 5), s.location].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <Icon name="chevron" size={16} />
              </button>
            ))}
          </div>
          {(offset > 0 || page.more) && <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            {offset > 0 && <button type="button" style={BTN} onClick={() => setOffset(n => n - SESSION_PAGE_SIZE)}>Newer</button>}
            {page.more && <button type="button" style={BTN} onClick={() => setOffset(n => n + SESSION_PAGE_SIZE)}>Older</button>}
          </div>}
        </>
      )}
    </FormSheet>
  )
}

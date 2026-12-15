import React, { useCallback, useEffect, useRef, useState } from 'react'
import { afterTap, headcountTotal, loadHeadcount, showTally, tally } from '../../lib/headcount'

// The headcount at the door, on the live register: two big buttons, New and
// Returning, each with a − to take back a mistap. For sessions that count
// people in rather than sign each one in by name (rules: lib/headcount.js).
//
// Taps show at once and are sent one by one; the database adds them up, so
// two phones at the door never overwrite each other. Every 15 seconds it
// re-reads, so each phone sees the other's taps. Once the register is closed
// it only shows the numbers; corrections are made from the session card.

const POLL_MS = 15000

export default function HeadcountTally({ orgId, session, isMobile }) {
  const [counts, setCounts] = useState(null)
  const [problem, setProblem] = useState('')
  const pending = useRef(0)
  const queue = useRef(Promise.resolve())
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])
  const closed = !!session?.closed_at

  const read = useCallback(async () => {
    if (!orgId || !session?.id) return
    const h = await loadHeadcount(orgId, session.id)
    // A read must not undo taps still on their way.
    if (alive.current && pending.current === 0) setCounts(h)
  }, [orgId, session?.id])

  useEffect(() => {
    read()
    if (closed) return undefined
    const t = setInterval(read, POLL_MS)
    return () => clearInterval(t)
  }, [read, closed])

  const tap = (kind, delta) => {
    if (closed || !counts || (delta < 0 && !counts[kind])) return
    setProblem('')
    setCounts(c => afterTap(c, kind, delta))
    pending.current += 1
    queue.current = queue.current.then(async () => {
      const { headcount, error } = await tally(session.id, kind, delta)
      pending.current -= 1
      if (!alive.current) return
      if (error) { setProblem(error.message); setCounts(c => afterTap(c, kind, -delta)); return }
      if (pending.current === 0) setCounts(headcount)
    })
  }

  if (!counts || !showTally(session, counts)) return null
  const total = headcountTotal(counts)

  const big = { minHeight: 64, flex: 1, borderRadius: 14, border: 'none', cursor: closed ? 'default' : 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '0 12px' }
  const minus = { width: 48, minHeight: 64, borderRadius: 14, border: '1px solid var(--rg-line2)', background: 'transparent', color: 'var(--rg-text)', fontSize: 24, fontWeight: 900, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }
  const kinds = [
    { key: 'new', label: 'New', hint: 'First time here', color: 'var(--rg-ok)' },
    { key: 'returning', label: 'Returning', hint: 'Been before', color: 'var(--rg-info)' },
  ]

  return (
    <section aria-label="Headcount at the door" style={{ marginBottom: 14, padding: 12, borderRadius: 16, background: 'var(--rg-fill)', border: '1px solid var(--rg-line)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 13, fontWeight: 900, color: 'var(--rg-text)' }}>Headcount at the door</span>
        <span role="status" aria-live="polite" style={{ fontSize: 13, fontWeight: 800, color: 'var(--rg-text2)' }}>{total} counted{total ? ` · ${counts.new} new · ${counts.returning} returning` : ''}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 8 }}>
        {kinds.map(k => (
          <div key={k.key} style={{ display: 'flex', gap: 6 }}>
            <button type="button" onClick={() => tap(k.key, 1)} disabled={closed} aria-label={`Count one ${k.label.toLowerCase()}. ${counts[k.key]} so far`}
              style={{ ...big, background: closed ? 'var(--rg-fill2)' : 'var(--rg-cta-bg)', color: closed ? 'var(--rg-text)' : 'var(--rg-cta-text)' }}>
              <span style={{ fontSize: 28, fontWeight: 900, lineHeight: 1, fontFamily: 'var(--font-display, sans-serif)' }}>{counts[k.key]}</span>
              <span style={{ textAlign: 'left', lineHeight: 1.2 }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 900 }}>{closed ? k.label : `+ ${k.label}`}</span>
                <span style={{ display: 'block', fontSize: 11.5, fontWeight: 700, opacity: 0.8 }}>{k.hint}</span>
              </span>
            </button>
            {!closed && <button type="button" onClick={() => tap(k.key, -1)} disabled={!counts[k.key]} aria-label={`Take one ${k.label.toLowerCase()} off`}
              style={{ ...minus, opacity: counts[k.key] ? 1 : 0.4, cursor: counts[k.key] ? 'pointer' : 'default' }}>−</button>}
          </div>
        ))}
      </div>
      {problem && <p role="alert" style={{ margin: '10px 0 0', fontSize: 12.5, fontWeight: 700, color: 'var(--rg-danger)' }}>{problem}</p>}
      <p style={{ margin: '8px 0 0', fontSize: 11.5, color: 'var(--rg-text3)', lineHeight: 1.45 }}>
        {closed ? 'The register is closed. To correct these numbers, open Who’s coming on the session card.'
          : 'Ask “first time here?” and tap. For people you don’t sign in by name: anyone signed in below is already counted.'}
      </p>
    </section>
  )
}

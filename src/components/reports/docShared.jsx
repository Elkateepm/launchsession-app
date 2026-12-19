import React from 'react'
import { createPortal } from 'react-dom'
import { brandPalette } from '../../lib/brandColors'
import { ColumnChart, LineChart } from './charts'

// The shared look of every report document.
//
// A report is not a dashboard. It is printed, attached to an email, and read by
// somebody with no access to this app -- a trustee, a funder, a local authority
// commissioner -- so it is black on white, prose and tables, and every figure
// carries the words that say what it counts.
//
// One set of primitives rather than one per report, because nine documents that
// each invent their own heading weight is how a report pack stops looking like
// it came from one organisation.

export const PAPER = '#FFFFFF'
export const INK = '#111827'
export const MUTED = '#5D6472'
export const RULE = '#E5E7EB'
export const RULE_SOFT = '#F3F4F6'

/**
 * The organisation's identity, resolved for a white page.
 *
 * `brandPalette` is asked for the LIGHT palette explicitly, whatever the app
 * theme is: `ink` is the brand colour darkened until it clears 4.5:1 on white,
 * and the sheet is always white.
 */
export function docBrand(org) {
  const primary = org?.primary_color || '#1B9AAA'
  const palette = brandPalette(primary, false)
  return {
    primary: palette.primary,
    ink: palette.ink,
    onPrimary: palette.onPrimary,
    logo: org?.logo_url || org?.icon_url || '',
    name: org?.name || 'Your organisation',
    slogan: org?.slogan || '',
    initials: (org?.name || 'Your organisation').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase(),
  }
}

/** Chart colours for a white page: the brand ink, which clears 4.5:1 on white. */
export function docPalette(org) {
  const b = docBrand(org)
  return { mark: b.ink, grid: RULE_SOFT, axis: RULE, text: INK, muted: MUTED, surface: '#FFFFFF', track: '#F1F2F4' }
}

/**
 * The masthead every document opens with.
 *
 * A report leaves this app: it is printed, attached to an email, and read by a
 * trustee, a funder or a commissioner who has never seen the software. It has
 * to be unmistakably the organisation's document at a glance, which the old
 * header -- the org name set in 11px grey capitals above the title -- did not
 * manage. Logo, name at reading size, and the brand colour carried across the
 * page as a rule under both.
 */
export function DocMasthead({ org, docTitle, subtitle, isMobile }) {
  const b = docBrand(org)
  return (
    <header>
      <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 11 : 14 }}>
        {b.logo ? (
          <img
            src={b.logo}
            alt={`${b.name} logo`}
            style={{ height: isMobile ? 38 : 50, maxWidth: isMobile ? 130 : 200, objectFit: 'contain', objectPosition: 'left center', display: 'block', flexShrink: 0 }}
          />
        ) : (
          <div style={{
            width: isMobile ? 38 : 50, height: isMobile ? 38 : 50, borderRadius: 10, flexShrink: 0,
            background: b.primary, color: b.onPrimary, display: 'grid', placeItems: 'center',
            fontSize: isMobile ? 15 : 19, fontWeight: 900, letterSpacing: 0.5,
          }}>{b.initials}</div>
        )}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: isMobile ? 17 : 21, fontWeight: 900, color: b.ink, letterSpacing: -0.4, lineHeight: 1.15 }}>{b.name}</div>
          {b.slogan && <div style={{ fontSize: isMobile ? 11 : 12, color: MUTED, marginTop: 3, lineHeight: 1.4 }}>{b.slogan}</div>}
        </div>
      </div>

      <div style={{ height: 4, background: b.primary, borderRadius: 2, margin: isMobile ? '13px 0 0' : '16px 0 0' }} />

      <h1 style={{ margin: isMobile ? '16px 0 0' : '20px 0 0', fontSize: isMobile ? 24 : 30, fontWeight: 900, letterSpacing: -0.8, lineHeight: 1.15, color: INK }}>{docTitle}</h1>
      {subtitle && <div style={{ fontSize: 13, color: MUTED, marginTop: 6 }}>{subtitle}</div>}
    </header>
  )
}

/** The matching close: who produced it, when, and on what basis. */
export function DocFooter({ org, generatedAt, note }) {
  const b = docBrand(org)
  return (
    <footer style={{ marginTop: 34, paddingTop: 14, borderTop: `3px solid ${b.primary}`, fontSize: 11, color: MUTED, lineHeight: 1.6 }}>
      Produced by <strong style={{ color: b.ink, fontWeight: 800 }}>{b.name}</strong> on{' '}
      {new Date(generatedAt || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.
      {' '}{note || 'Figures are drawn directly from records kept at the point of delivery.'}
    </footer>
  )
}

/**
 * Mounts a printable document directly under <body>.
 *
 * PRINT_CSS hides every child of <body> except #ls-doc-print-root. Rendered in
 * place, that root sat inside the app's own #root -- which the rule hides --
 * so "Print or save as PDF" produced a blank page. A portal makes it the
 * direct child the rule expects.
 */
export const toBody = (node) => (typeof document !== 'undefined' && document.body ? createPortal(node, document.body) : node)

export const PRINT_CSS = `
@media print {
  /* Colour is the branding. Without this the brand rule, the fallback logo
     plate and every tint print as blank white, so the document that reaches a
     funder is the one piece of it nobody checked. */
  #ls-doc-print-root, #ls-doc-print-root * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  /* Everything except the document. The old Print button printed the
     dashboard, the nav and the modal chrome along with the report. */
  /* The app pins html and body to one screen with overflow hidden (index.css),
     which cut every printed document off after its first page (Livity's
     funder report, 9 Dec 2026). Let the page grow to the document. */
  html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; background: #fff !important; }
  body > * { display: none !important; }
  body > #ls-doc-print-root { display: block !important; }
  #ls-doc-print-root { position: static !important; inset: auto !important;
    background: #fff !important; overflow: visible !important; }
  #ls-doc-toolbar, .ls-doc-noprint { display: none !important; }
  .ls-doc-layout { display: block !important; margin: 0 !important; padding: 0 !important; max-width: none !important; }
  #ls-doc-paper { box-shadow: none !important; border: none !important;
    margin: 0 !important; padding: 0 !important; max-width: none !important; }
  .ls-doc-section { break-inside: avoid; page-break-inside: avoid; }
  a[href]:after { content: "" !important; }
}
@page { margin: 18mm 16mm; }
`

/** One signed-number format for every document, with a typographic minus. */
export const signedTenth = (n) => {
  const v = Number(n)
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`
}

export const formatPeriod = (from, to) => {
  const o = { day: 'numeric', month: 'long', year: 'numeric' }
  return `${new Date(`${from}T12:00:00`).toLocaleDateString('en-GB', o)} to ${new Date(`${to}T12:00:00`).toLocaleDateString('en-GB', o)}`
}

export function Section({ title, hint, children }) {
  return (
    <section className="ls-doc-section" style={{ marginTop: 30 }}>
      <h2 style={{ margin: 0, fontSize: 13, fontWeight: 900, color: INK, letterSpacing: 0.6, textTransform: 'uppercase' }}>{title}</h2>
      {hint && <div style={{ fontSize: 11.5, color: MUTED, marginTop: 3, lineHeight: 1.5 }}>{hint}</div>}
      <div style={{ height: 1, background: RULE, margin: '10px 0 14px' }} />
      {children}
    </section>
  )
}

export function Figures({ items, isMobile }) {
  // Tolerates a missing list, not only an empty one: a section that declares no
  // figures at all passes undefined, and every other primitive here already
  // survives that.
  const shown = (items || []).filter(Boolean)
  if (!shown.length) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : `repeat(${Math.min(shown.length, 4)},1fr)`, gap: 16 }}>
      {shown.map(f => (
        <div key={f.label}>
          <div style={{ fontSize: 26, fontWeight: 900, color: INK, letterSpacing: -0.6, lineHeight: 1.1 }}>{f.value}</div>
          <div style={{ fontSize: 11.5, color: MUTED, marginTop: 3, lineHeight: 1.35 }}>{f.label}</div>
          {/* The change on the period before, in words as well as an arrow so
              it survives a black-and-white printer. */}
          {f.note && <div style={{ fontSize: 10.5, color: MUTED, marginTop: 3, lineHeight: 1.35, fontWeight: 600 }}>{f.note}</div>}
        </div>
      ))}
    </div>
  )
}

/**
 * A labelled distribution.
 *
 * `total` is passed rather than summed from the rows, because these lists are
 * often the top ten of something longer and a percentage of the visible rows
 * would quietly overstate every one of them.
 */
export function Distribution({ rows, total, suffix = '' }) {
  const list = (rows || []).filter(r => r && r.n > 0)
  if (!list.length) return null
  const denom = total || list.reduce((s, r) => s + r.n, 0)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {list.map(r => {
        const pct = denom > 0 ? Math.round((r.n / denom) * 100) : 0
        return (
          <div key={r.label} style={{ display: 'grid', gridTemplateColumns: '132px 1fr 82px', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 12, color: INK, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
            <span style={{ height: 9, background: RULE, borderRadius: 2, overflow: 'hidden', display: 'block' }}>
              <span style={{ display: 'block', height: '100%', width: `${pct}%`, background: INK, borderRadius: 2 }} />
            </span>
            <span style={{ fontSize: 12, color: MUTED, fontWeight: 700, textAlign: 'right' }}>{r.n}{suffix} · {pct}%</span>
          </div>
        )
      })}
    </div>
  )
}

/** Plain ranked list, for things where a bar would imply a proportion. */
export function RankedList({ rows, unit = '' }) {
  const list = (rows || []).filter(Boolean)
  if (!list.length) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {list.map((r, i) => (
        <div key={`${r.label}-${i}`} style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '6px 0', borderBottom: i === list.length - 1 ? 'none' : `1px solid ${RULE_SOFT}` }}>
          <span style={{ fontSize: 12.5, color: INK, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
          <span style={{ marginLeft: 'auto', fontSize: 12.5, color: MUTED, fontWeight: 800, flexShrink: 0 }}>{r.value}{unit}</span>
        </div>
      ))}
    </div>
  )
}

export function Table({ columns, rows }) {
  if (!rows || !rows.length) return null
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th key={c.key} style={{
                textAlign: i === 0 ? 'left' : 'right', padding: '0 0 7px', whiteSpace: 'nowrap',
                fontSize: 11, fontWeight: 800, color: MUTED, textTransform: 'uppercase',
                letterSpacing: 0.4, borderBottom: `1px solid ${RULE}`,
              }}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>
              {columns.map((c, i) => (
                <td key={c.key} style={{
                  padding: '8px 0', borderBottom: `1px solid ${RULE_SOFT}`,
                  textAlign: i === 0 ? 'left' : 'right',
                  fontWeight: i === 0 ? 700 : c.strong ? 900 : 400,
                  color: i === 0 || c.strong ? INK : MUTED,
                  whiteSpace: 'nowrap',
                }}>{r[c.key] ?? '—'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Prose({ lines }) {
  const list = (lines || []).filter(Boolean)
  if (!list.length) return null
  return list.map((p, i) => (
    <p key={i} style={{ margin: i ? '9px 0 0' : 0, fontSize: 13.5, lineHeight: 1.65, color: '#1F2937' }}>{p}</p>
  ))
}

/** Findings: a list in the document's own ink, unlike the muted caveats. */
export function Bullets({ items }) {
  const list = (items || []).filter(Boolean)
  if (!list.length) return null
  return (
    <ul style={{ margin: 0, paddingLeft: 18 }}>
      {list.map((c, i) => (
        <li key={i} style={{ fontSize: 13.5, color: '#1F2937', lineHeight: 1.6, marginBottom: 6 }}>{c}</li>
      ))}
    </ul>
  )
}

/** A chart inside a section: one series over the period, with its table beneath if asked. */
export function SpecChart({ chart, org }) {
  if (!chart?.points?.some(p => p.value != null)) return null
  const palette = docPalette(org)
  const props = { points: chart.points, format: chart.format || String, height: 180, palette, title: chart.title || 'Chart' }
  return chart.type === 'line'
    ? <LineChart {...props} maxValue={chart.maxValue} />
    : <ColumnChart {...props} integer={chart.integer} />
}

export function Caveats({ items }) {
  const list = (items || []).filter(Boolean)
  if (!list.length) return null
  return (
    <ul style={{ margin: 0, paddingLeft: 18 }}>
      {list.map((c, i) => (
        <li key={i} style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.6, marginBottom: 6 }}>{c}</li>
      ))}
    </ul>
  )
}

/**
 * The sections of a report spec (reportDocs.js), drawn as a document.
 *
 * Shared by the ready-made reports and the report studio's in-depth sections,
 * so a section reads the same wherever it appears.
 */
export function SpecSections({ sections, isMobile, org }) {
  return (sections || []).map((s, i) => (
    <Section key={`${s.title}-${i}`} title={s.title} hint={s.hint}>
      <Prose lines={s.prose} />
      {/* One gap after the words, whatever follows them: figures, a chart,
          a distribution or a table each sat flush against a sentence. */}
      {(s.prose || []).filter(Boolean).length > 0 && ((s.bullets || []).filter(Boolean).length > 0 || (s.figures || []).filter(Boolean).length > 0
        || s.chart || ((s.distribution?.rows) || []).some(r => r && r.n > 0) || (s.table?.rows || []).length > 0) && <div style={{ height: 16 }} />}
      <Bullets items={s.bullets} />
      {s.chart && <><SpecChart chart={s.chart} org={org} />{(s.figures || s.table || s.distribution) && <div style={{ height: 16 }} />}</>}
      <Figures items={s.figures} isMobile={isMobile} />
      {(s.figures || []).filter(Boolean).length > 0 && s.distribution && <div style={{ height: 20 }} />}
      {s.distribution && <Distribution rows={s.distribution.rows} total={s.distribution.total} suffix={s.distribution.suffix} />}
      {s.ranked && <RankedList rows={s.ranked.rows} unit={s.ranked.unit} />}
      {s.table && (
        <>
          {((s.distribution?.rows) || []).length > 0 && <div style={{ height: 20 }} />}
          <Table columns={s.table.columns} rows={s.table.rows} />
        </>
      )}
      <Caveats items={s.caveats} />
    </Section>
  ))
}

/**
 * The page a document sits on: sticky toolbar, date pickers, print, and the
 * sheet itself. Shared so a report cannot end up with its own idea of what a
 * printed page looks like.
 */
export function DocShell({
  title, org, docTitle, from, to, onFrom, onTo, onClose, onPrint,
  loading, error, generatedAt, children, isMobile, footerNote,
  subtitle, toolbar, controls, sideControls = false,
}) {
  const split = sideControls && !!controls
  const ctl = {
    padding: '9px 11px', borderRadius: 9, border: '1.5px solid var(--border)',
    fontSize: 13, fontFamily: 'inherit', minHeight: 44, background: 'var(--surface)', color: 'var(--text)',
  }
  return toBody(
    <div id="ls-doc-print-root" style={{ position: 'fixed', inset: 0, zIndex: 10500, background: 'var(--surface-hover)', overflowY: 'auto' }}>
      <style>{PRINT_CSS}</style>

      <div id="ls-doc-toolbar" style={{
        position: 'sticky', top: 0, zIndex: 2, background: 'var(--surface)', borderBottom: '1px solid var(--border)',
        padding: isMobile ? '10px 14px' : '12px 20px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
      }}>
        <button onClick={onClose} style={{ ...ctl, cursor: 'pointer', fontWeight: 800, border: 'none', background: 'var(--surface-hover)' }}>← Back</button>
        <div style={{ fontSize: 13.5, fontWeight: 900, color: INK, marginRight: 'auto' }}>{title}</div>
        {/* A one-session report has no period to pick. */}
        {onFrom && <input type="date" value={from} onChange={e => onFrom(e.target.value)} style={ctl} aria-label="Period start" />}
        {onTo && <input type="date" value={to} onChange={e => onTo(e.target.value)} style={ctl} aria-label="Period end" />}
        {toolbar}
        <button onClick={onPrint} disabled={loading || !!error} style={{
          ...ctl, cursor: loading || error ? 'default' : 'pointer', fontWeight: 800, border: 'none',
          background: loading || error ? 'var(--text-faint)' : INK, color: '#fff',
        }}>Print or save as PDF</button>
      </div>

      <div className="ls-doc-layout" style={split ? {
        display: 'grid', gridTemplateColumns: 'minmax(284px, 320px) minmax(0, 820px)', alignItems: 'start',
        gap: 24, maxWidth: 1164, margin: '24px auto', padding: '0 24px', boxSizing: 'content-box',
      } : { display: 'contents' }}>
      {controls && <div className="ls-doc-noprint" role="region" aria-label="Report options" style={split
        ? { position: 'sticky', top: 93, maxHeight: 'calc(100dvh - 114px)', overflowY: 'auto', borderRadius: 16 }
        : { maxWidth: 820, margin: isMobile ? '14px 10px' : '22px auto' }}>{controls}</div>}
      <div id="ls-doc-paper" role="region" aria-label="Report preview" style={{
        maxWidth: 820, minWidth: 0, margin: split ? 0 : isMobile ? '14px 10px' : '22px auto', background: PAPER,
        padding: isMobile ? '26px 20px' : '46px 52px', borderRadius: isMobile ? 12 : 4,
        boxShadow: '0 10px 40px rgba(15,23,42,0.10)', color: INK, boxSizing: 'border-box',
      }}>
        {loading ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: MUTED, fontSize: 13 }}>Building the report…</div>
        ) : error ? (
          <div style={{ padding: '40px 0', textAlign: 'center' }}>
            <div style={{ fontSize: 14, fontWeight: 800 }}>Could not build the report</div>
            <div style={{ fontSize: 12.5, color: MUTED, marginTop: 6 }}>{error}</div>
          </div>
        ) : (
          <>
            <DocMasthead org={org} docTitle={docTitle} subtitle={subtitle ?? formatPeriod(from, to)} isMobile={isMobile} />
            {children}
            <DocFooter org={org} generatedAt={generatedAt} note={footerNote} />
          </>
        )}
      </div>
      </div>
    </div>,
  )
}

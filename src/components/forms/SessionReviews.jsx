import React, { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import { feedbackSummary } from '../../lib/sessionReport'
import { CARD, BTN, BTN_BRAND, FormSheet } from './FormsLibrary'
import { sessionDay } from './sessionFeedback'
import { TONES, toneOf, outOfTen, reviewPulse, commonWords, reviewChips } from './reviewRules'
import ReviewChips from './ReviewChips'
import MoodFace from './MoodFace'
import Hint from '../shared/Hint'

// Forms → Reviews: how each session that has run went, as people told it.
//
// The top is the pulse: the mood across recent sessions as a line, and how many
// have been reviewed at all. Below, one card per session, coloured by its mood,
// with who answered and a line worth reading. A card opens the whole review:
// every question as a bar, every written answer as a quote, and the lead's own
// reflection beside them.

export const WHO = {
  staff: { label: 'Team', color: '#7C3AED' },
  young: { label: terms => terms.People || 'Young people', color: '#BE185D' },
  parents: { label: 'Parents', color: '#0369A1' },
  volunteers: { label: 'Volunteers', color: '#B45309' },
  quick: { label: 'Quick review', color: '#0D9488' },
  lead: { label: 'Lead', color: '#334155' },
  other: { label: 'Other forms', color: '#475569' },
}
const whoLabel = (key, terms) => { const l = (WHO[key] || WHO.other).label; return typeof l === 'function' ? l(terms) : l }

const STATE = {
  in: { label: 'Reviewed', icon: '✓' },
  waiting: { label: 'Waiting for replies', icon: 'clock' },
  todo: { label: 'Not asked yet', icon: '📤' },
}

// A bar split by how replies felt, best on the left.
function ToneBar({ tones, height = 8 }) {
  const total = TONES.reduce((n, t) => n + (tones[t.key] || 0), 0)
  if (!total) return <div style={{ height, borderRadius: 99, background: 'var(--surface-hover)' }} />
  return (
    <div role="img" aria-label={TONES.filter(t => tones[t.key]).map(t => `${tones[t.key]} ${t.label.toLowerCase()}`).join(', ')}
      style={{ display: 'flex', gap: 2, height, borderRadius: 99, overflow: 'hidden' }}>
      {TONES.filter(t => tones[t.key]).map(t => (
        <motion.span key={t.key} initial={{ flexGrow: 0 }} animate={{ flexGrow: tones[t.key] }} transition={{ duration: 0.6, ease: 'easeOut' }}
          style={{ flexBasis: 0, background: t.color }} />
      ))}
    </div>
  )
}

// ─── the pulse ───────────────────────────────────────────────────────

function MoodLine({ line, onPick }) {
  const W = 560; const H = 150; const P = 18
  if (line.length < 2) {
    return <div style={{ height: H, display: 'grid', placeItems: 'center', fontSize: 13, opacity: 0.85, textAlign: 'center', padding: '0 20px' }}>The mood line starts once two sessions have replies.</div>
  }
  const x = i => P + (i * (W - P * 2)) / (line.length - 1)
  const y = s => P + (1 - s) * (H - P * 2)
  const path = line.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r.score).toFixed(1)}`).join(' ')
  const area = `${path} L${x(line.length - 1).toFixed(1)} ${H - P} L${x(0).toFixed(1)} ${H - P} Z`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label={`Mood over the last ${line.length} reviewed sessions`} style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id="mood-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map(g => <line key={g} x1={P} x2={W - P} y1={y(g)} y2={y(g)} stroke="currentColor" strokeOpacity="0.16" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />)}
      <motion.path d={area} fill="url(#mood-fill)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} />
      <motion.path d={path} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, ease: 'easeOut' }} />
      {line.map((r, i) => (
        <g key={r.session.id} onClick={() => onPick(r)} style={{ cursor: 'pointer' }}>
          <title>{`${r.session.title}, ${sessionDay(r.session)}: ${toneOf(r.score).label} (${outOfTen(r.score)}/10)`}</title>
          <circle cx={x(i)} cy={y(r.score)} r="12" fill="transparent" />
          <motion.circle cx={x(i)} cy={y(r.score)} r="6" fill={toneOf(r.score).color} stroke="#fff" strokeWidth="2.5"
            initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 + i * 0.05, type: 'spring', stiffness: 400, damping: 18 }} />
        </g>
      ))}
    </svg>
  )
}

function Pulse({ pulse, words, onPick, isMobile }) {
  const terms = useTerms()
  const tone = toneOf(pulse.score)
  const change = pulse.change == null || Math.abs(pulse.change) < 0.02 ? null : pulse.change
  const tiles = [
    { n: `${pulse.reviewed}/${pulse.sessions}`, label: `${terms.sessions} reviewed`, hint: 'last 30 days' },
    { n: pulse.replies, label: pulse.replies === 1 ? 'reply' : 'replies', hint: 'last 30 days' },
    { n: pulse.toAsk, label: 'not asked yet', hint: pulse.toAsk ? 'ask while it is fresh' : 'all caught up' },
  ]
  return (
    <section aria-labelledby="reviews-pulse" style={{ borderRadius: 22, padding: isMobile ? 18 : 22, marginBottom: 20, background: 'var(--org-solid)', color: 'var(--org-on-solid)', position: 'relative', overflow: 'hidden' }}>
      <span aria-hidden="true" style={{ position: 'absolute', right: -60, top: -80, width: 260, height: 260, borderRadius: '50%', border: '2px solid currentColor', opacity: 0.12 }} />
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(230px, 300px) minmax(0, 1fr)', gap: isMobile ? 16 : 28, alignItems: 'center', position: 'relative' }}>
        <div>
          <h2 id="reviews-pulse" style={{ margin: 0, fontSize: 13, fontWeight: 900, letterSpacing: 1.2, textTransform: 'uppercase', opacity: 0.85 }}>Post-session pulse · last 30 days</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 12 }}>
            <MoodFace score={pulse.score} size={68} ring />
            <div>
              <div style={{ fontSize: 40, fontWeight: 900, letterSpacing: -1.5, lineHeight: 1 }}>
                {pulse.score == null ? '–' : outOfTen(pulse.score)}<span style={{ fontSize: 17, opacity: 0.75, letterSpacing: 0 }}>/10</span>
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 800, marginTop: 4 }}>
                {tone ? tone.label : 'No replies yet'}
                {change != null && (
                  <span style={{ marginLeft: 8, fontSize: 12.5, fontWeight: 900, padding: '2px 8px', borderRadius: 99, background: 'rgba(255,255,255,0.2)' }}>
                    {change > 0 ? '▲' : '▼'} {Math.abs(outOfTen(change))} on last month
                  </span>
                )}
              </div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginTop: 16 }}>
            {tiles.map(t => (
              <div key={t.label} style={{ borderRadius: 13, padding: '9px 10px', background: 'rgba(255,255,255,0.14)' }}>
                <div style={{ fontSize: 20, fontWeight: 900 }}>{t.n}</div>
                <div style={{ fontSize: 11.5, fontWeight: 800, lineHeight: 1.25 }}>{t.label}</div>
                <div style={{ fontSize: 10.5, opacity: 0.8, marginTop: 2 }}>{t.hint}</div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ minWidth: 0 }}>
          <MoodLine line={pulse.line} onPick={onPick} />
          {words.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 800, opacity: 0.85, marginBottom: 6 }}>Words people keep using</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {words.map((w, i) => (
                  <motion.span key={w.word} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.5 + i * 0.04 }}
                    style={{ fontSize: Math.min(12 + w.n * 1.2, 17), fontWeight: 800, padding: '4px 10px', borderRadius: 99, background: 'rgba(255,255,255,0.16)' }}>
                    {w.word} <span style={{ opacity: 0.7, fontSize: 11 }}>×{w.n}</span>
                  </motion.span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

// ─── one session ─────────────────────────────────────────────────────

function AudienceChips({ audiences, terms, small }) {
  const keys = Object.keys(audiences).filter(k => audiences[k] > 0)
  if (!keys.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
      {keys.map(k => (
        <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: small ? 11.5 : 12.5, fontWeight: 800, padding: small ? '3px 8px' : '5px 10px', borderRadius: 99, background: withAlpha((WHO[k] || WHO.other).color, '1F'), color: 'var(--text)' }}>
          <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 99, background: (WHO[k] || WHO.other).color }} />
          {whoLabel(k, terms)} {audiences[k]}
        </span>
      ))}
    </div>
  )
}

function ReviewCard({ review, index, terms, onOpen, onAsk, onQuick }) {
  const { session, score, state, replies, reflection, quote, tones, audiences } = review
  const tone = toneOf(score)
  const accent = tone?.color || 'var(--border)'
  const status = STATE[state]
  return (
    <motion.article aria-label={`${session.title}, ${sessionDay(session)}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: -3 }}
      transition={{ duration: 0.26, delay: Math.min(index * 0.04, 0.3) }}
      style={{ ...CARD, borderTop: `5px solid ${accent}`, display: 'flex', flexDirection: 'column', padding: 14, gap: 10 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <MoodFace score={score} size={46} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{session.title}</h3>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>{sessionDay(session)}{session.start_time ? ` · ${String(session.start_time).slice(0, 5)}` : ''}</div>
        </div>
        {score != null && (
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: tone.color, lineHeight: 1 }}>{outOfTen(score)}</div>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)' }}>{tone.label}</div>
          </div>
        )}
      </div>

      <ReviewChips chips={reviewChips(review).filter(c => c.key !== 'mood')} />

      {state === 'in' ? (
        <>
          <ToneBar tones={tones} />
          <AudienceChips audiences={{ ...audiences, ...(reflection ? { lead: 1 } : {}) }} terms={terms} small />
          {quote && (
            <blockquote style={{ margin: 0, padding: '8px 12px', borderLeft: `3px solid ${(WHO[quote.who] || WHO.other).color}`, borderRadius: '0 10px 10px 0', background: 'var(--surface-hover)', fontSize: 13, lineHeight: 1.5, color: 'var(--text)', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }}>
              “{quote.text}”
            </blockquote>
          )}
        </>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: state === 'waiting' ? 'var(--warn-text)' : 'var(--text3)', padding: '8px 10px', borderRadius: 10, background: state === 'waiting' ? 'var(--warn-bg)' : 'var(--surface-hover)' }}>
          <Icon name={status.icon} /> {state === 'waiting' ? 'Replies appear here as they come in.' : `Nobody has said how this ${terms.session} went yet.`}
        </div>
      )}

      <div style={{ flex: 1 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
        {state === 'in'
          ? <button type="button" onClick={() => onOpen(review)} style={{ ...BTN_BRAND, gridColumn: '1 / -1' }}><Icon name="📊" /> See the review{replies.length ? ` · ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}` : ''}</button>
          : <button type="button" onClick={() => onAsk(session)} style={{ ...BTN_BRAND, gridColumn: '1 / -1' }}><Icon name="📤" /> Ask how it went</button>}
        {state === 'in' && <button type="button" onClick={() => onAsk(session)} aria-label={`Ask more people about ${session.title}`} style={{ ...BTN, padding: '0 8px' }}><Icon name="📤" /> Ask people</button>}
        <button type="button" onClick={() => onQuick(session)} aria-label={`Quick review QR code for ${session.title}`} style={{ ...BTN, padding: '0 8px', ...(state === 'in' ? {} : { gridColumn: '1 / -1' }) }}><Icon name="📱" /> QR code</button>
      </div>
    </motion.article>
  )
}

// ─── the whole review ────────────────────────────────────────────────

// Colours down a scale, best first; a question that is not a scale keeps one hue.
const shade = (i, n) => (n <= 1 ? TONES[0].color : TONES[Math.round((i * (TONES.length - 1)) / (n - 1))].color)

function QuestionBars({ q, field }) {
  const options = field?.options
  const order = options?.length ? options : q.rows.map(r => r.label)
  const max = Math.max(...q.rows.map(r => r.n), 1)
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', marginBottom: 7 }}>{q.question} <span style={{ fontWeight: 600, color: 'var(--text3)', fontSize: 12 }}>· {q.answered}</span></div>
      <div style={{ display: 'grid', gap: 5 }}>
        {q.rows.map(r => {
          const i = order.indexOf(r.label)
          const color = field?.quickReview === 'outcome' ? 'var(--org-solid)' : /not sure/i.test(r.label) ? '#94A3B8' : shade(i < 0 ? 0 : i, order.length)
          return (
            <div key={r.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(80px, 34%) minmax(0, 1fr) 28px', gap: 8, alignItems: 'center', fontSize: 12.5 }}>
              <span style={{ color: 'var(--text2, var(--text))', fontWeight: 700, overflowWrap: 'anywhere' }}>{r.label}</span>
              <span style={{ height: 14, borderRadius: 99, background: 'var(--surface-hover)', overflow: 'hidden' }}>
                <motion.span initial={{ width: 0 }} animate={{ width: `${(r.n / max) * 100}%` }} transition={{ duration: 0.6, ease: 'easeOut' }}
                  style={{ display: 'block', height: '100%', borderRadius: 99, background: color }} />
              </span>
              <span style={{ fontWeight: 900, color: 'var(--text)', textAlign: 'right' }}>{r.n}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const Dots = ({ value, label }) => (
  <div>
    <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text3)', marginBottom: 4 }}>{label}</div>
    <div role="img" aria-label={value ? `${value} out of 5` : 'Not rated'} style={{ display: 'flex', gap: 4 }}>
      {[1, 2, 3, 4, 5].map(n => <span key={n} style={{ width: 14, height: 14, borderRadius: 99, background: value >= n ? toneOf((value - 1) / 4).color : 'var(--surface-hover)' }} />)}
    </div>
  </div>
)

export function ReviewSheet({ review, forms, onClose, onAsk, onQuick, onReport, onReflect, onReplies }) {
  const terms = useTerms()
  const isMobile = useIsMobile()
  const { session, reflection, replies, score, tones, audiences } = review
  const tone = toneOf(score)
  const groups = useMemo(() => feedbackSummary(replies, forms), [replies, forms])
  const quotes = groups.flatMap(g => g.quotes.map(q => ({ ...q, form: g.name })))

  return (
    <FormSheet title={session.title} subtitle={`Post-session review · ${sessionDay(session)} · ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}${reflection ? ' · lead reflection' : ''}`} onClose={onClose} maxWidth={780}>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', padding: 14, borderRadius: 16, background: tone ? withAlpha(tone.color, '1A') : 'var(--surface-hover)', marginBottom: 14, flexWrap: 'wrap' }}>
        <MoodFace score={score} size={64} />
        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
          <div style={{ fontSize: 28, fontWeight: 900, color: tone?.color || 'var(--text)', lineHeight: 1 }}>{score == null ? 'No mood yet' : <>{outOfTen(score)}<span style={{ fontSize: 14, color: 'var(--text3)' }}>/10 · {tone.label}</span></>}</div>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 5 }}>From {review.voices} {review.voices === 1 ? 'voice' : 'voices'}: the first scale question on each form{reflection?.overall_rating ? ', and the lead’s rating' : ''}.</div>
          <div style={{ marginTop: 9 }}><ToneBar tones={tones} height={10} /></div>
        </div>
      </div>

      <AudienceChips audiences={audiences} terms={terms} />

      <div style={{ display: 'grid', gridTemplateColumns: isMobile || !reflection ? '1fr' : 'minmax(0, 1fr) 250px', gap: 14, marginTop: 14 }}>
        <div style={{ minWidth: 0 }}>
          {groups.length === 0 && !reflection && <p style={{ fontSize: 13.5, color: 'var(--text3)' }}>No replies yet.</p>}
          {groups.map(g => {
            const form = forms.find(f => f.name === g.name && replies.some(r => r.form_id === f.id))
            return (
              <section key={g.name} style={{ ...CARD, padding: 14, marginBottom: 12 }}>
                <h3 style={{ margin: '0 0 12px', fontSize: 14.5, fontWeight: 900, color: 'var(--text)' }}>{g.name} <span style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--text3)' }}>· {g.replies} {g.replies === 1 ? 'reply' : 'replies'}</span></h3>
                {g.counts.map(q => <QuestionBars key={q.question} q={q} field={(form?.fields || []).find(f => f.label === q.question)} />)}
                {g.counts.length === 0 && <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text3)' }}>Only written answers on this form.</p>}
              </section>
            )
          })}
        </div>
        {reflection && (
          <aside style={{ ...CARD, padding: 14, alignSelf: 'start', background: withAlpha(WHO.lead.color, '0D') }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 14.5, fontWeight: 900, color: 'var(--text)' }}>The lead’s reflection</h3>
            <div style={{ display: 'grid', gap: 9, marginBottom: 10 }}>
              <Dots label="Overall" value={reflection.overall_rating} />
              <Dots label="Engagement" value={reflection.engagement_rating} />
              <Dots label="Inclusion" value={reflection.inclusion_rating} />
            </div>
            {reflection.what_went_well && <p style={{ margin: '0 0 8px', fontSize: 13, lineHeight: 1.5, color: 'var(--text)' }}><b>Went well:</b> {reflection.what_went_well}</p>}
            {reflection.what_could_improve && <p style={{ margin: '0 0 8px', fontSize: 13, lineHeight: 1.5, color: 'var(--text)' }}><b>To change:</b> {reflection.what_could_improve}</p>}
            {reflection.would_repeat != null && <p style={{ margin: 0, fontSize: 12.5, fontWeight: 800, color: 'var(--text3)' }}>{reflection.would_repeat ? 'Would run it again as it was' : 'Would run it again with changes'}</p>}
          </aside>
        )}
      </div>

      {quotes.length > 0 && (
        <section style={{ marginTop: 6 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: 14.5, fontWeight: 900, color: 'var(--text)' }}>In their words</h3>
          <div style={{ columns: isMobile ? 1 : 2, columnGap: 10 }}>
            {quotes.map((q, i) => (
              <motion.figure key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.4) }}
                style={{ breakInside: 'avoid', margin: '0 0 10px', padding: '11px 13px', borderRadius: 14, background: withAlpha(TONES[i % 2 ? 1 : 0].color, '14') }}>
                <blockquote style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'var(--text)' }}>“{q.text}”</blockquote>
                <figcaption style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 5, fontWeight: 700 }}>{q.question}</figcaption>
              </motion.figure>
            ))}
          </div>
        </section>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, minmax(0, 1fr))', gap: 8, marginTop: 14 }}>
        {onReport && <button type="button" onClick={() => onReport(session)} style={BTN_BRAND}><Icon name="📄" /> Full report</button>}
        <button type="button" onClick={() => onAsk(session)} style={BTN}><Icon name="📤" /> Ask more people</button>
        <button type="button" onClick={() => onQuick(session)} style={BTN}><Icon name="📱" /> Quick review QR</button>
        {!reflection && onReflect && <button type="button" onClick={() => onReflect(session.id)} style={BTN}><Icon name="✏️" /> Write reflection</button>}
        {onReplies && replies.length > 0 && <button type="button" onClick={() => onReplies(session)} style={{ ...BTN, gridColumn: '1 / -1' }}><Icon name="📬" /> Read replies</button>}
      </div>
    </FormSheet>
  )
}

// ─── the page ────────────────────────────────────────────────────────

const FILTERS = [['all', 'All'], ['in', 'Reviewed'], ['waiting', 'Waiting for replies'], ['todo', 'Not asked yet']]

export default function SessionReviews({ reviews, forms, loading, onAsk, onQuick, onReport, onReflect, onReplies, openId }) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(null)
  const [shown, setShown] = useState(24)
  const pulse = useMemo(() => reviewPulse(reviews), [reviews])
  const words = useMemo(() => commonWords(reviews.slice(0, 40), forms), [reviews, forms])
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k]) => [k, k === 'all' ? reviews.length : reviews.filter(r => r.state === k).length])), [reviews])

  // Opened from somewhere else (the QR sheet's "See the review").
  const openedFor = React.useRef(null)
  React.useEffect(() => {
    if (!openId || openedFor.current === openId.token) return
    const r = reviews.find(x => x.session.id === openId.id)
    if (r) { openedFor.current = openId.token; setOpen(r.session.id) }
  }, [openId, reviews])

  const q = query.trim().toLowerCase()
  const list = reviews.filter(r => (filter === 'all' || r.state === filter) && (!q || r.session.title.toLowerCase().includes(q)))
  const current = open ? reviews.find(r => r.session.id === open) : null

  if (loading) return <div role="status" style={{ ...CARD, padding: 40, textAlign: 'center', color: 'var(--text3)' }}>Loading reviews…</div>

  if (!reviews.length) {
    return (
      <div style={{ ...CARD, padding: '44px 20px', textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}><MoodFace score={null} size={56} /></div>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>No {terms.sessions} have run yet</h2>
        <p style={{ fontSize: 13.5, color: 'var(--text3)', margin: '6px auto 0', maxWidth: 400, lineHeight: 1.6 }}>Once one finishes, it appears here. Put the Quick review QR code up at the end and the replies land on its review.</p>
      </div>
    )
  }

  return (
    <div>
      <Pulse pulse={pulse} words={words} onPick={r => setOpen(r.session.id)} isMobile={isMobile} />

      <Hint id="reviews-how-the-mood-works" title="Where the mood comes from" style={{ marginBottom: 16 }}>
        Each reply's first scale question (such as "How was today?") gives a mark, with the best answer counting as 10. The lead's reflection rating counts as one more. For more replies, put the Quick review QR code up at the end of a {terms.session}.
      </Hint>

      <h2 style={{ margin: '0 2px 10px', fontSize: 17, fontWeight: 900, color: 'var(--text)', letterSpacing: -0.2 }}>
        Finished {terms.sessions} <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text3)' }}>{reviews.length}</span>
      </h2>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <div role="group" aria-label="Show reviews" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 13, background: 'var(--surface-hover)', overflowX: 'auto', maxWidth: '100%', boxSizing: 'border-box' }}>
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
              style={{ minHeight: 40, padding: '0 12px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 800, whiteSpace: 'nowrap', background: filter === key ? 'var(--surface)' : 'transparent', color: filter === key ? 'var(--text)' : 'var(--text3)', boxShadow: filter === key ? '0 1px 3px rgba(15,23,42,0.12)' : 'none' }}>
              {label} <span style={{ fontSize: 11.5, color: 'var(--text3)', fontWeight: 700 }}>{counts[key]}</span>
            </button>
          ))}
        </div>
        <input type="search" aria-label={`Find a ${terms.session}`} value={query} onChange={e => setQuery(e.target.value)} placeholder={`Find a ${terms.session}`}
          style={{ flex: '1 1 200px', minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' }} />
        <div aria-hidden={isMobile} style={{ display: isMobile ? 'none' : 'flex', gap: 10, fontSize: 11.5, fontWeight: 700, color: 'var(--text3)' }}>
          {TONES.map(t => <span key={t.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: t.color }} />{t.label}</span>)}
        </div>
      </div>

      {list.length === 0 ? (
        <div style={{ ...CARD, padding: '30px 20px', textAlign: 'center', color: 'var(--text3)', fontSize: 13.5 }}>Nothing here.</div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: 12 }}>
            {list.slice(0, shown).map((r, i) => (
              <ReviewCard key={r.session.id} review={r} index={i} terms={terms} onOpen={x => setOpen(x.session.id)} onAsk={onAsk} onQuick={onQuick} />
            ))}
          </div>
          {list.length > shown && <div style={{ textAlign: 'center', marginTop: 14 }}><button type="button" onClick={() => setShown(n => n + 24)} style={BTN}>Show more</button></div>}
        </>
      )}

      {current && (
        <ReviewSheet review={current} forms={forms} onClose={() => setOpen(null)}
          onAsk={s => { setOpen(null); onAsk(s) }} onQuick={s => { setOpen(null); onQuick(s) }}
          onReport={onReport && (s => { setOpen(null); onReport(s) })}
          onReflect={onReflect} onReplies={onReplies && (s => { setOpen(null); onReplies(s) })} />
      )}
    </div>
  )
}

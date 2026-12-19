import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Avatar } from './vh_shared'
import Icon from '../../lib/icons'

// The top of the Volunteers overview when someone has applied: who, when, and
// a plain read of the application (reviewApplication) with the buttons to
// approve, look closer or decline. The newest is open; any others sit under it.

export const VERDICT = {
  ready: { label: 'Ready to approve', ink: 'var(--ok-text)', bg: 'var(--ok-bg)', border: 'var(--ok-border)', icon: '✓' },
  check: { label: 'Approve with follow-up', ink: 'var(--warn-text)', bg: 'var(--warn-bg)', border: 'var(--warn-border)', icon: '!' },
  hold: { label: 'Check first', ink: 'var(--danger-text)', bg: 'var(--danger-bg)', border: 'var(--danger-border)', icon: '✕' },
}
const POINT = {
  ok: { ink: 'var(--ok-text)', bg: 'var(--ok-bg)', mark: '✓' },
  warn: { ink: 'var(--warn-text)', bg: 'var(--warn-bg)', mark: '!' },
  stop: { ink: 'var(--danger-text)', bg: 'var(--danger-bg)', mark: '✕' },
}

/** The verdict and its reasons: shared by the spotlight and the Sign-ups tab. */
export function ApplicationVerdict({ review, compact = false }) {
  const v = VERDICT[review.verdict]
  return (
    <div data-testid="application-verdict" data-verdict={review.verdict} style={{ borderRadius: 14, border: `1px solid ${v.border}`, background: v.bg, padding: compact ? '10px 12px' : '12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: compact ? 13 : 14, fontWeight: 900, color: v.ink }}>
        <span aria-hidden style={{ width: 22, height: 22, borderRadius: 99, background: v.ink, color: 'var(--surface)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, flexShrink: 0 }}>{v.icon}</span>
        <span>{review.headline}</span>
      </div>
      <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
        {review.points.map(p => {
          const t = POINT[p.tone]
          return (
            <li key={p.key} data-tone={p.tone} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5, color: 'var(--text)', lineHeight: 1.4 }}>
              <span aria-hidden style={{ marginTop: 1, width: 16, height: 16, borderRadius: 99, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 9.5, fontWeight: 900, color: t.ink, background: 'var(--surface)' }}>{t.mark}</span>
              <span>{p.text}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const btn = { minHeight: 44, padding: '0 16px', borderRadius: 12, fontSize: 13.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }

export default function NewApplicationSpotlight({ items = [], unseen = new Set(), primary, mobile = false, onApprove, onAccept, onOpen, onDecline }) {
  const [adding, setAdding] = useState(null)
  const [confirmDecline, setConfirmDecline] = useState(null)
  if (!items.length) return null
  const [lead, ...rest] = items
  const r = lead.review
  const app = lead.app
  const isNew = unseen.has(app.id)
  const newCount = items.filter(i => unseen.has(i.app.id)).length
  const quote = (app.volunteer_motivation || app.notes || '').trim()

  return (
    <motion.section aria-label="New volunteer applications" data-testid="application-spotlight"
      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}
      style={{ position: 'relative', overflow: 'hidden', marginBottom: 20, borderRadius: 22, background: 'var(--surface)', border: '1.5px solid var(--org-solid)', boxShadow: '0 18px 40px -26px var(--org-a60, rgba(0,0,0,0.3))' }}>
      {/* Brand band across the top, so it reads as news, not another card. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: mobile ? '10px 14px' : '10px 18px', background: 'var(--org-solid)', color: 'var(--org-on-solid)' }}>
        <span aria-hidden style={{ position: 'relative', width: 10, height: 10, flexShrink: 0 }}>
          <span style={{ position: 'absolute', inset: 0, borderRadius: 99, background: 'currentColor' }} />
          {newCount > 0 && <span className="ls-app-ping" style={{ position: 'absolute', inset: -4, borderRadius: 99, border: '2px solid currentColor' }} />}
        </span>
        <span style={{ fontSize: 12, fontWeight: 900, letterSpacing: 0.8, textTransform: 'uppercase' }}>
          {items.length === 1 ? 'New volunteer application' : `${items.length} volunteer applications`}
          {newCount > 0 && items.length > 1 ? ` · ${newCount} new` : ''}
        </span>
        <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, opacity: 0.85 }}>{r.ago && `Latest ${r.ago}`}</span>
      </div>
      <style>{`@keyframes lsAppPing{0%{transform:scale(.6);opacity:.9}100%{transform:scale(1.8);opacity:0}}.ls-app-ping{animation:lsAppPing 1.6s ease-out infinite}@media (prefers-reduced-motion: reduce){.ls-app-ping{animation:none;opacity:0}}`}</style>

      <div style={{ padding: mobile ? 14 : 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <Avatar name={r.name} size={mobile ? 46 : 52} color={primary} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: mobile ? 18 : 20, fontWeight: 900, color: 'var(--text)' }}>{r.name}</span>
              {isNew && <span data-testid="new-pill" style={{ fontSize: 10.5, fontWeight: 900, letterSpacing: 0.6, padding: '3px 8px', borderRadius: 99, background: '#DC2626', color: '#fff' }}>NEW</span>}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>
              {[r.age !== null ? `${r.age}` : null, app.home_town || app.postcode, `applied ${r.ago}`].filter(Boolean).join(' · ')}
            </div>
            {(app.availability || []).length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                {app.availability.map(a => <span key={a} style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: 'var(--org-a10, var(--surface2))', color: 'var(--org-ink)' }}>{a}</span>)}
              </div>
            )}
          </div>
        </div>

        <ApplicationVerdict review={r} />

        {quote && (
          <blockquote style={{ margin: '12px 0 0', padding: '8px 12px', borderLeft: '3px solid var(--org-solid)', fontSize: 13, color: 'var(--text2)', fontStyle: 'italic', overflowWrap: 'anywhere' }}>
            "{quote.length > 220 ? `${quote.slice(0, 217)}…` : quote}"
          </blockquote>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
          {onAccept && (
            <button onClick={async () => { setAdding(app.id); try { await onAccept(app) } finally { setAdding(null) } }} disabled={adding === app.id}
              title="Puts them on your directory. Nothing is sent to them."
              style={{ ...btn, flex: mobile ? '1 1 100%' : undefined, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', opacity: adding === app.id ? 0.6 : 1 }}>
              <Icon name="✓" /> {adding === app.id ? 'Adding…' : 'Add to directory'}
            </button>
          )}
          <button onClick={() => onApprove?.(app)} disabled={!app.email}
            style={onAccept
              ? { ...btn, flex: mobile ? '1 1 100%' : undefined, border: '1.5px solid var(--org-solid)', background: 'var(--surface)', color: app.email ? 'var(--org-ink)' : 'var(--text-faint)', borderColor: app.email ? 'var(--org-solid)' : 'var(--border)', cursor: app.email ? 'pointer' : 'not-allowed' }
              : { ...btn, flex: mobile ? '1 1 100%' : undefined, border: 'none', background: app.email ? 'var(--org-solid)' : 'var(--surface3)', color: app.email ? 'var(--org-on-solid)' : 'var(--text-faint)', cursor: app.email ? 'pointer' : 'not-allowed' }}>
            {onAccept ? <>✉️ Add &amp; invite {r.first}</> : <><Icon name="✓" /> Approve &amp; invite {r.first}</>}
          </button>
          <button onClick={() => onOpen?.(app)} style={{ ...btn, flex: mobile ? 1 : undefined, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>See full application</button>
          {confirmDecline === app.id ? (
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flex: mobile ? '1 1 100%' : undefined }}>
              <button onClick={() => { setConfirmDecline(null); onDecline?.(app) }} style={{ ...btn, border: 'none', background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>Yes, decline</button>
              <button onClick={() => setConfirmDecline(null)} style={{ ...btn, border: 'none', background: 'none', color: 'var(--text3)' }}>Keep</button>
            </span>
          ) : (
            <button onClick={() => setConfirmDecline(app.id)} style={{ ...btn, flex: mobile ? 1 : undefined, border: 'none', background: 'none', color: 'var(--danger-text)' }}>Decline</button>
          )}
        </div>

        <AnimatePresence initial={false}>
          {rest.length > 0 && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ marginTop: 16, borderTop: '1px solid var(--border-soft, var(--border))', paddingTop: 10 }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>Also waiting</div>
              {rest.map(({ app: a, review: rv }) => {
                const v = VERDICT[rv.verdict]
                return (
                  <button key={a.id} onClick={() => onOpen?.(a)} data-testid={`waiting-${a.id}`}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 52, padding: '6px 4px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                    <Avatar name={rv.name} size={34} color={primary} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>
                        {rv.name}{unseen.has(a.id) && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 900, color: '#DC2626' }}>NEW</span>}
                      </span>
                      <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Applied {rv.ago} · {rv.headline}</span>
                    </span>
                    <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 99, background: v.bg, color: v.ink }}>{v.label}</span>
                  </button>
                )
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  )
}

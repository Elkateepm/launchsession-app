import React, { useState, useEffect, useCallback, useRef } from 'react'
import { withAlpha } from '../../lib/withAlpha'
import { supabase } from '../../lib/supabase'
import shrinkImage from '../../lib/shrinkImage'
import { useIsMobile } from '../../hooks/useIsMobile'
import AudienceBuilder from './AudienceBuilder'
import NewsletterPreview from './NewsletterPreview'
import { callNewsletterRoute, sendAll } from './newsletterApi'
import {
  FIXED_COLOURS, THEMES, IMAGE_SIZES, paletteFor, accentHex, blockHasContent, safeUrl,
  formatEventDate,
} from '../../lib/newsletterRender'
import {
  BLOCK_TYPES, blankBlock, summariseBlock, uid, sessionsToEventItems, londonToday, addDays,
  quickTimes, londonLocalToIso, scheduleProblem, formatWhen, newsletterIssues,
} from './newsletterShared'

// The writing side of Newsletter Studio. Three steps -- write, who gets it,
// send -- with the preview always one tap away. On a phone the preview is a
// tab rather than a column, because a 375px email squeezed beside an editor
// is unreadable.

const inp = {
  width: '100%', boxSizing: 'border-box', padding: '12px 13px', borderRadius: 12, minHeight: 46,
  border: '1.5px solid var(--border)', fontSize: 15, fontFamily: 'inherit', outline: 'none',
  background: 'var(--surface)', color: 'var(--text)',
}
const miniLabel = {
  fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase',
  letterSpacing: 0.7, marginBottom: 7, display: 'block',
}
const card = {
  background: 'var(--surface)', border: '1px solid var(--border)',
  borderRadius: 18, padding: 16, marginBottom: 14,
}
const pill = (on, colour) => ({
  minHeight: 44, padding: '9px 15px', borderRadius: 99, cursor: 'pointer', fontFamily: 'inherit',
  fontSize: 13, fontWeight: 800, border: `1.5px solid ${on ? colour : 'var(--border)'}`,
  background: on ? colour : 'transparent', color: on ? '#fff' : 'var(--text2)',
})

const STAGES = [
  { key: 'write', label: 'Write', emoji: '✏️' },
  { key: 'audience', label: 'Who gets it', emoji: '👥' },
  { key: 'send', label: 'Send', emoji: '🚀' },
]

function useUpload(orgId) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const measure = (file) => new Promise(resolve => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve({ w: img.naturalWidth, h: img.naturalHeight }) }
    img.onerror = () => { URL.revokeObjectURL(url); resolve({ w: 0, h: 0 }) }
    img.src = url
  })
  const upload = async (file) => {
    if (!file) return null
    setBusy(true); setErr('')
    try {
      const up = await shrinkImage(file, { maxDimension: 1200 })
      const dims = await measure(up)
      const path = `${orgId}/${Date.now()}-${(up.name || 'image').replace(/[^a-z0-9.]/gi, '_')}`
      const { error } = await supabase.storage.from('newsletter-images').upload(path, up, { contentType: up.type })
      if (error) { setErr('Could not upload that image.'); return null }
      // A public URL, not a signed one. An email lives in an inbox for years
      // and a signed URL would stop resolving an hour after sending.
      const { data } = supabase.storage.from('newsletter-images').getPublicUrl(path)
      return { url: data.publicUrl, ...dims }
    } finally { setBusy(false) }
  }
  return { upload, busy, err }
}

function AccentPicker({ value, onChange, pal }) {
  const opts = [
    { key: 'main', label: 'Main colour', hex: pal.main },
    { key: 'second', label: 'Second colour', hex: pal.second },
    ...Object.entries(FIXED_COLOURS).map(([key, c]) => ({ key, label: c.label, hex: c.hex })),
  ]
  const current = value || 'main'
  return (
    <div style={{ marginTop: 12 }}>
      <span style={miniLabel}>Colour</span>
      <div role="radiogroup" aria-label="Block colour" style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {opts.map(o => {
          const on = o.key === current
          return (
            <button key={o.key} type="button" role="radio" aria-checked={on} aria-label={o.label} title={o.label}
              onClick={() => onChange(o.key)} style={{
                width: 44, height: 44, borderRadius: '50%', border: 'none', background: 'transparent',
                cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
              <span style={{
                width: 30, height: 30, borderRadius: '50%', background: o.hex,
                boxShadow: on ? `0 0 0 3px var(--surface), 0 0 0 5px ${o.hex}` : 'inset 0 0 0 1px rgba(0,0,0,0.1)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13, fontWeight: 900,
              }}>{on ? '✓' : ''}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function FirstNameButton({ onClick }) {
  return (
    <button type="button" onClick={onClick} style={{
      marginTop: 8, minHeight: 36, padding: '6px 12px', borderRadius: 99, border: '1.5px dashed var(--border)',
      background: 'transparent', cursor: 'pointer', fontSize: 12, fontWeight: 800, color: 'var(--org-ink)', fontFamily: 'inherit',
    }}>+ Their first name</button>
  )
}

function ImagePicker({ url, orgId, onPicked, label = 'Choose a photo' }) {
  const { upload, busy, err } = useUpload(orgId)
  const ref = useRef(null)
  return (
    <div>
      {url && (
        <div style={{ background: 'var(--surface2)', borderRadius: 12, marginBottom: 10, maxHeight: 180, overflow: 'hidden', display: 'flex', justifyContent: 'center' }}>
          {/* Capped so a tall photo doesn't push the controls off screen. */}
          <img src={url} alt="" style={{ maxHeight: 180, maxWidth: '100%', objectFit: 'contain', display: 'block' }} />
        </div>
      )}
      <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={async e => { const r = await upload(e.target.files?.[0]); e.target.value = ''; if (r) onPicked(r) }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => ref.current?.click()} disabled={busy} style={{
          minHeight: 44, padding: '10px 16px', borderRadius: 12, border: '1.5px solid var(--org-primary)',
          background: 'var(--org-soft)', color: 'var(--org-ink)', fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit',
        }}>{busy ? 'Uploading…' : url ? 'Change photo' : label}</button>
        {url && (
          <button type="button" onClick={() => onPicked({ url: '', w: 0, h: 0 })} style={{
            minHeight: 44, padding: '10px 14px', borderRadius: 12, border: '1.5px solid var(--border)',
            background: 'transparent', color: 'var(--text3)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit',
          }}>Remove</button>
        )}
      </div>
      {err && <div style={{ fontSize: 12.5, color: 'var(--danger-text)', marginTop: 6 }}>{err}</div>}
      <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 10, lineHeight: 1.5, paddingLeft: 9, borderLeft: '2px solid var(--border)' }}>
        Newsletter images are public so they still load in an inbox a year from now. Only use photos of young people you have consent to publish.
      </div>
    </div>
  )
}

function EventsEditor({ block, set, sessions, terms }) {
  const chosen = new Set((block.items || []).map(i => i.ref).filter(Boolean))
  const toggle = (item) => {
    const items = block.items || []
    set('items', chosen.has(item.ref)
      ? items.filter(i => i.ref !== item.ref)
      : [...items, item].sort((a, b) => String(a.date).localeCompare(String(b.date))))
  }
  const [manual, setManual] = useState({ title: '', date: '', start: '', location: '' })
  const addManual = () => {
    if (!manual.title.trim() || !manual.date) return
    set('items', [...(block.items || []), { ...manual, ref: `m-${uid()}`, title: manual.title.trim() }]
      .sort((a, b) => String(a.date).localeCompare(String(b.date))))
    setManual({ title: '', date: '', start: '', location: '' })
  }
  return (
    <>
      <input style={{ ...inp, marginBottom: 12 }} value={block.title || ''} placeholder="Block title, e.g. Coming up"
        onChange={e => set('title', e.target.value)} />
      <span style={miniLabel}>Upcoming {terms.sessions}</span>
      {sessions === null && <div style={{ fontSize: 13, color: 'var(--text3)' }}>Loading the calendar…</div>}
      {sessions && sessions.length === 0 && (
        <div style={{ fontSize: 13, color: 'var(--text3)', marginBottom: 8 }}>Nothing in the calendar for the next eight weeks. Add a date by hand below.</div>
      )}
      {sessions && sessions.length > 0 && (
        <div style={{ border: '1px solid var(--border)', borderRadius: 12, maxHeight: 260, overflowY: 'auto', marginBottom: 10 }}>
          {sessions.map(s => {
            const on = chosen.has(s.ref)
            return (
              <label key={s.ref} style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', minHeight: 44,
                borderBottom: '1px solid var(--border)', cursor: 'pointer', background: on ? 'var(--org-a10)' : 'transparent',
              }}>
                <input type="checkbox" checked={on} onChange={() => toggle(s)} style={{ width: 20, height: 20, accentColor: 'var(--org-primary)' }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{s.title}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)' }}>{formatEventDate(s.date)}{s.start ? ` · ${s.start}` : ''}{s.location ? ` · ${s.location}` : ''}</span>
                </span>
              </label>
            )
          })}
        </div>
      )}
      {sessions && sessions.length > 0 && (
        <button type="button" onClick={() => set('items', sessions.slice(0, 4))} style={{
          minHeight: 40, padding: '8px 13px', borderRadius: 99, border: '1.5px solid var(--border)', background: 'transparent',
          color: 'var(--org-ink)', fontWeight: 800, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit', marginBottom: 12,
        }}>Use the next four</button>
      )}
      <span style={miniLabel}>Or add a date by hand</span>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <input style={{ ...inp, gridColumn: '1 / -1' }} value={manual.title} placeholder="What is it?" onChange={e => setManual({ ...manual, title: e.target.value })} />
        <input style={inp} type="date" aria-label="Date" value={manual.date} onChange={e => setManual({ ...manual, date: e.target.value })} />
        <input style={inp} type="time" aria-label="Start time" value={manual.start} onChange={e => setManual({ ...manual, start: e.target.value })} />
        <input style={{ ...inp, gridColumn: '1 / -1' }} value={manual.location} placeholder="Where (optional)" onChange={e => setManual({ ...manual, location: e.target.value })} />
      </div>
      <button type="button" onClick={addManual} disabled={!manual.title.trim() || !manual.date} style={{
        marginTop: 8, minHeight: 44, padding: '10px 16px', borderRadius: 12, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
        background: 'var(--org-primary)', color: 'var(--org-on-primary)', fontWeight: 800, fontSize: 13.5,
        opacity: !manual.title.trim() || !manual.date ? 0.45 : 1,
      }}>Add date</button>
      {(block.items || []).some(i => String(i.ref || '').startsWith('m-')) && (
        <div style={{ marginTop: 10 }}>
          {(block.items || []).filter(i => String(i.ref || '').startsWith('m-')).map(i => (
            <div key={i.ref} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '6px 0' }}>
              <span style={{ flex: 1 }}>{i.title} · {formatEventDate(i.date)}</span>
              <button type="button" onClick={() => set('items', block.items.filter(x => x.ref !== i.ref))} aria-label={`Remove ${i.title}`}
                style={{ width: 40, height: 40, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text3)' }}>✕</button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function BlockEditor({ block, orgId, pal, terms, sessions, open, onOpen, onChange, onRemove, onMove, onDuplicate, isFirst, isLast }) {
  const set = (k, v) => onChange({ ...block, [k]: v })
  const meta = BLOCK_TYPES.find(b => b.type === block.type)
  const colour = accentHex(block.accent, pal)
  const empty = !blockHasContent(block)
  const tool = (disabled) => ({
    width: 40, height: 40, borderRadius: 10, border: 'none', background: 'none', flexShrink: 0,
    cursor: disabled ? 'default' : 'pointer', color: disabled ? 'var(--border)' : 'var(--text3)', fontSize: 15,
  })
  const hasAccent = ['hero', 'heading', 'callout', 'button', 'stats', 'events', 'quote'].includes(block.type)

  return (
    <div style={{
      border: `1.5px solid ${open ? colour : 'var(--border)'}`, borderRadius: 16, marginBottom: 10,
      background: 'var(--surface)', overflow: 'hidden', boxShadow: open ? `0 6px 20px ${withAlpha(colour, '22')}` : 'none',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 6px 6px 10px' }}>
        <button type="button" onClick={onOpen} aria-expanded={open} style={{
          flex: 1, minWidth: 0, minHeight: 44, display: 'flex', alignItems: 'center', gap: 10,
          background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
        }}>
          <span aria-hidden="true" style={{
            width: 34, height: 34, borderRadius: 11, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 15, fontWeight: 900, background: hasAccent ? colour : 'var(--org-a10)', color: hasAccent ? '#fff' : 'var(--org-ink)',
          }}>{meta?.icon}</span>
          <span style={{ minWidth: 0, flex: 1 }}>
            <span style={{ display: 'block', fontSize: 10.5, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{meta?.label}</span>
            <span style={{
              display: 'block', fontSize: 13.5, fontWeight: 700, color: empty ? 'var(--text3)' : 'var(--text)',
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontStyle: empty ? 'italic' : 'normal',
            }}>{summariseBlock(block)}</span>
          </span>
        </button>
        <button type="button" onClick={() => onMove(-1)} disabled={isFirst} aria-label="Move up" style={tool(isFirst)}>↑</button>
        <button type="button" onClick={() => onMove(1)} disabled={isLast} aria-label="Move down" style={tool(isLast)}>↓</button>
        <button type="button" onClick={onDuplicate} aria-label="Duplicate" style={tool(false)}>⧉</button>
        <button type="button" onClick={onRemove} aria-label={`Remove ${meta?.label || 'block'}`} style={tool(false)}>✕</button>
      </div>

      {open && block.type !== 'divider' && (
        <div style={{ padding: '12px 12px 14px', borderTop: '1px solid var(--border)' }}>
          {block.type === 'hero' && (
            <>
              <input style={{ ...inp, marginBottom: 9 }} value={block.kicker || ''} placeholder="Small label, e.g. Autumn newsletter" onChange={e => set('kicker', e.target.value)} />
              <input style={{ ...inp, marginBottom: 9, fontWeight: 800, fontSize: 17 }} value={block.title || ''} placeholder="Big title" autoFocus onChange={e => set('title', e.target.value)} />
              <textarea style={{ ...inp, minHeight: 70, resize: 'vertical' }} value={block.subtitle || ''} placeholder="A line underneath" onChange={e => set('subtitle', e.target.value)} />
              <FirstNameButton onClick={() => set('subtitle', `${block.subtitle || ''}{{first_name}}`)} />
              <div style={{ marginTop: 12 }}>
                <span style={miniLabel}>Banner photo · optional</span>
                <ImagePicker url={block.url} orgId={orgId} onPicked={r => onChange({ ...block, url: r.url })} />
              </div>
            </>
          )}

          {block.type === 'heading' && (
            <input style={{ ...inp, fontWeight: 700 }} value={block.text} placeholder="Section heading" autoFocus onChange={e => set('text', e.target.value)} />
          )}

          {block.type === 'text' && (
            <>
              <textarea style={{ ...inp, minHeight: 140, resize: 'vertical', lineHeight: 1.6 }} value={block.text} autoFocus
                placeholder="Write your paragraph. Leave a blank line to start a new one."
                onChange={e => set('text', e.target.value)} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <FirstNameButton onClick={() => set('text', `${block.text || ''}{{first_name}}`)} />
                <span style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 8 }}>Tip: **two stars** makes words bold, and web links work.</span>
              </div>
            </>
          )}

          {block.type === 'image' && (
            <>
              <ImagePicker url={block.url} orgId={orgId}
                onPicked={r => onChange({ ...block, url: r.url, w: r.w, h: r.h, size: r.h > r.w * 1.1 ? 'small' : (block.size || 'full') })} />
              {block.url && (
                <>
                  <span style={{ ...miniLabel, marginTop: 12 }}>Size in the email</span>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 11 }}>
                    {IMAGE_SIZES.map(sz => {
                      const active = (block.size || 'full') === sz.key
                      return <button key={sz.key} type="button" onClick={() => set('size', sz.key)} style={{ ...pill(active, 'var(--org-primary)'), flex: 1, color: active ? 'var(--org-on-primary)' : 'var(--text3)' }}>{sz.label}</button>
                    })}
                  </div>
                  {block.w > 0 && block.h > block.w * 1.1 && (block.size || 'full') === 'full' && (
                    <div style={{ fontSize: 12, color: 'var(--warn-text)', marginBottom: 10, lineHeight: 1.5 }}>
                      Tall photo — at full width it'll be about {Math.round(496 * block.h / block.w)}px high in the email.
                    </div>
                  )}
                </>
              )}
              <span style={{ ...miniLabel, marginTop: 10 }}>Caption · optional</span>
              <input style={{ ...inp, marginBottom: 9 }} value={block.caption || ''} onChange={e => set('caption', e.target.value)} placeholder="Shown under the photo" />
              <span style={miniLabel}>Describe it for screen readers</span>
              <input style={{ ...inp, marginBottom: 9 }} value={block.alt || ''} onChange={e => set('alt', e.target.value)} placeholder="e.g. Children building a raft by the lake" />
              <span style={miniLabel}>Link when tapped · optional</span>
              <input style={inp} value={block.link || ''} onChange={e => set('link', e.target.value)} placeholder="https://…" inputMode="url" />
            </>
          )}

          {block.type === 'callout' && (
            <>
              <div style={{ display: 'flex', gap: 8, marginBottom: 9 }}>
                <input style={{ ...inp, width: 64, textAlign: 'center', fontSize: 20 }} value={block.emoji || ''} aria-label="Emoji" placeholder="⭐"
                  onChange={e => set('emoji', Array.from(e.target.value).slice(-2).join(''))} />
                <input style={inp} value={block.title} placeholder="Highlight title" autoFocus onChange={e => set('title', e.target.value)} />
              </div>
              <textarea style={{ ...inp, minHeight: 80, resize: 'vertical' }} value={block.text}
                placeholder="What you want to stand out" onChange={e => set('text', e.target.value)} />
            </>
          )}

          {block.type === 'quote' && (
            <>
              <textarea style={{ ...inp, minHeight: 80, resize: 'vertical', fontStyle: 'italic' }} value={block.text} autoFocus
                placeholder="What did they say?" onChange={e => set('text', e.target.value)} />
              <input style={{ ...inp, marginTop: 9 }} value={block.who || ''} placeholder="Who said it, e.g. A parent" onChange={e => set('who', e.target.value)} />
              <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 8 }}>Use a first name or a role, never a young person's full name.</div>
            </>
          )}

          {block.type === 'stats' && (
            <>
              <input style={{ ...inp, marginBottom: 10 }} value={block.title || ''} placeholder="Title, e.g. This term in numbers" onChange={e => set('title', e.target.value)} />
              {(block.items || []).map((it, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 8, marginBottom: 8 }}>
                  <input style={{ ...inp, fontWeight: 900, textAlign: 'center' }} value={it.value} placeholder="42" aria-label={`Number ${i + 1}`}
                    onChange={e => set('items', block.items.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                  <input style={inp} value={it.label} placeholder={['sessions run', 'young people', 'trips'][i] || 'what it counts'} aria-label={`Label ${i + 1}`}
                    onChange={e => set('items', block.items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                </div>
              ))}
              <div style={{ fontSize: 11.5, color: 'var(--text3)' }}>Up to three. Leave one empty to show two.</div>
            </>
          )}

          {block.type === 'events' && <EventsEditor block={block} set={set} sessions={sessions} terms={terms} />}

          {block.type === 'button' && (
            <>
              <input style={{ ...inp, marginBottom: 9 }} value={block.label} placeholder="Button text, e.g. Book a place" autoFocus onChange={e => set('label', e.target.value)} />
              <input style={inp} value={block.url} placeholder="https://…" inputMode="url" onChange={e => set('url', e.target.value)} />
              {block.url && !safeUrl(block.url) && (
                <div style={{ fontSize: 12, color: 'var(--warn-text)', marginTop: 7 }}>Needs to start with https:// or it won't be linked in the email.</div>
              )}
            </>
          )}

          {hasAccent && <AccentPicker value={block.accent} pal={pal} onChange={v => set('accent', v)} />}
        </div>
      )}
    </div>
  )
}

export default function NewsletterComposer({ org, session, terms, initial, onExit, onSent, onChanged }) {
  const isMobile = useIsMobile()
  // Side-by-side only when both a usable editor and a 600px email fit.
  const wide = !useIsMobile(1080)
  const [stage, setStage] = useState('write')
  const [tab, setTab] = useState('edit') // phone only: edit | preview

  const [subject, setSubject] = useState(initial?.subject || '')
  const [preheader, setPreheader] = useState(initial?.preheader || '')
  const [blocks, setBlocks] = useState(() => (initial?.blocks || []).map(b => ({ ...b, id: b.id || uid() })))
  const [design, setDesign] = useState(initial?.design || { theme: 'brand' })
  const [openBlock, setOpenBlock] = useState(null)

  const [roles, setRoles] = useState(initial?.audience_roles || ['parent'])
  const [groupNames, setGroupNames] = useState(initial?.audience?.group_names || [])
  const [projectIds, setProjectIds] = useState(initial?.audience?.project_ids || [])
  const [manualEmails, setManualEmails] = useState(initial?.manual_emails || [])
  const [excludedEmails, setExcludedEmails] = useState(initial?.excluded_emails || [])
  const [resolved, setResolved] = useState([])
  const audienceCount = resolved.filter(r => !r.suppressed).length
  const suppressedCount = resolved.filter(r => r.suppressed).length

  const [draftId, setDraftId] = useState(initial?.status === 'draft' || initial?.status === 'scheduled' ? initial.id : null)
  const [status, setStatus] = useState(initial?.status === 'scheduled' ? 'scheduled' : 'draft')
  const [scheduledAt, setScheduledAt] = useState(initial?.status === 'scheduled' ? initial.scheduled_at : null)
  const [when, setWhen] = useState('now') // now | later
  const [laterLocal, setLaterLocal] = useState(() => quickTimes()[0].local)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(null)
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState(initial?.notice ? { ok: true, text: initial.notice } : null)
  const [savedAt, setSavedAt] = useState(null)
  const [sessions, setSessions] = useState(null)

  const pal = paletteFor({ primary: org?.primary_color, secondary: org?.secondary_color, design })

  // Upcoming sessions for dates blocks, eight weeks ahead, London dates.
  useEffect(() => {
    if (!org?.id) return
    const from = londonToday()
    supabase.from('sessions').select('id, title, session_date, start_time, end_time, location, status, cancelled_at')
      .eq('org_id', org.id).gte('session_date', from).lte('session_date', addDays(from, 56))
      .order('session_date').order('start_time').limit(40)
      .then(({ data }) => setSessions(sessionsToEventItems(data || [], from)))
  }, [org?.id])

  // The count for the checklist and the send button, whichever step you are
  // on. The audience step works it out itself (and reports back through
  // onResolved), so this only runs elsewhere -- skipping straight to Send must
  // not show "0 people".
  useEffect(() => {
    if (stage === 'audience' || !org?.id) return undefined
    let cancelled = false
    const t = setTimeout(() => {
      supabase.rpc('resolve_newsletter_audience', {
        p_org_id: org.id, p_roles: roles, p_group_names: groupNames, p_project_ids: projectIds,
        p_manual_emails: manualEmails, p_excluded_emails: excludedEmails,
      }).then(({ data }) => { if (!cancelled) setResolved(data || []) })
    }, 250)
    return () => { cancelled = true; clearTimeout(t) }
  }, [stage, org?.id, roles, groupNames, projectIds, manualEmails, excludedEmails])

  // A template's empty dates block is filled from the calendar once, so
  // "What's on" arrives with the real next sessions already in it.
  const filledRef = useRef(!initial?.fromTemplate)
  useEffect(() => {
    if (filledRef.current || !sessions) return
    filledRef.current = true
    if (!sessions.length) return
    setBlocks(bs => bs.map(b => (b.type === 'events' && !(b.items || []).length ? { ...b, items: sessions.slice(0, 4) } : b)))
  }, [sessions])

  const addBlock = (type) => {
    const b = blankBlock(type)
    if (type === 'events' && sessions?.length) b.items = sessions.slice(0, 4)
    setBlocks(x => {
      // Add under the block being edited, which is where you are looking.
      const at = x.findIndex(y => y.id === openBlock)
      return at < 0 ? [...x, b] : [...x.slice(0, at + 1), b, ...x.slice(at + 1)]
    })
    setOpenBlock(b.id)
  }
  const updateBlock = (i, next) => setBlocks(b => b.map((x, j) => (j === i ? next : x)))
  const removeBlock = (i) => setBlocks(b => b.filter((_, j) => j !== i))
  const duplicateBlock = (i) => setBlocks(b => [...b.slice(0, i + 1), { ...b[i], id: uid() }, ...b.slice(i + 1)])
  const moveBlock = (i, dir) => setBlocks(b => {
    const j = i + dir
    if (j < 0 || j >= b.length) return b
    const next = [...b]
    ;[next[i], next[j]] = [next[j], next[i]]
    return next
  })

  const issues = newsletterIssues({ subject, blocks, audienceCount })
  const blockers = issues.filter(i => i.level === 'block')
  const canSend = blockers.length === 0 && roles.length + manualEmails.length > 0 && !busy

  const row = useCallback(() => ({
    org_id: org?.id,
    subject: subject.trim(),
    preheader: preheader.trim() || null,
    blocks,
    design,
    template_key: initial?.template_key || null,
    audience_roles: roles,
    audience: { group_names: groupNames, project_ids: projectIds },
    manual_emails: manualEmails,
    excluded_emails: excludedEmails,
    created_by: session?.user?.id || null,
  }), [org?.id, subject, preheader, blocks, design, initial?.template_key, roles, groupNames, projectIds, manualEmails, excludedEmails, session])

  const save = useCallback(async (extra = {}) => {
    const r = { ...row(), ...extra }
    if (draftId) {
      // Never write over a newsletter that has started going out.
      const { error } = await supabase.from('newsletters').update(r).eq('id', draftId).in('status', ['draft', 'scheduled'])
      if (error) throw new Error(error.message)
      return draftId
    }
    const { data, error } = await supabase.from('newsletters').insert([{ status: 'draft', ...r }]).select().single()
    if (error || !data) throw new Error(error?.message || 'Could not save the newsletter')
    setDraftId(data.id)
    return data.id
  }, [row, draftId])

  // Autosave, once there is a subject to save under. A sent newsletter is
  // reopened as a copy, so this never writes over what actually went out.
  const dirtyRef = useRef(false)
  useEffect(() => { dirtyRef.current = true }, [subject, preheader, blocks, design, roles, groupNames, projectIds, manualEmails, excludedEmails])
  useEffect(() => {
    if (!subject.trim() || busy) return undefined
    const t = setTimeout(async () => {
      if (!dirtyRef.current) return
      try { await save(); dirtyRef.current = false; setSavedAt(new Date()); if (onChanged) onChanged() } catch { /* autosave stays quiet */ }
    }, 2500)
    return () => clearTimeout(t)
  }, [subject, preheader, blocks, design, roles, groupNames, projectIds, manualEmails, excludedEmails, busy, save, onChanged])

  const sendTest = async () => {
    if (testing || !subject.trim()) return
    setTesting(true); setResult(null)
    try {
      const id = await save()
      const { data: { session: s } } = await supabase.auth.getSession()
      const r = await callNewsletterRoute({ newsletterId: id, testTo: s?.user?.email || session?.user?.email })
      setResult({ ok: true, text: `Test sent to ${r.to}. Check your inbox (and spam) in a minute.` })
    } catch (err) { setResult({ ok: false, text: err.message }) }
    setTesting(false)
  }

  const sendNow = async () => {
    if (!canSend) return
    if (!window.confirm(`Send "${subject.trim()}" to ${audienceCount} ${audienceCount === 1 ? 'person' : 'people'} now? It cannot be unsent.`)) return
    setBusy(true); setResult(null); setProgress({ sent: 0, failed: 0 })
    try {
      const id = await save()
      const r = await sendAll(id, { onProgress: setProgress })
      if (onSent) onSent(id, r)
    } catch (err) { setResult({ ok: false, text: err.message }) }
    setBusy(false); setProgress(null)
  }

  const laterIso = londonLocalToIso(laterLocal)
  const laterProblem = scheduleProblem(laterIso)

  const schedule = async () => {
    if (!canSend || laterProblem) return
    setBusy(true); setResult(null)
    try {
      await save({ status: 'scheduled', scheduled_at: laterIso })
      setStatus('scheduled'); setScheduledAt(laterIso)
      setResult({ ok: true, text: `Scheduled for ${formatWhen(laterIso)}. It goes out by itself — you can still edit it until then.` })
      if (onChanged) onChanged()
    } catch (err) {
      setResult({ ok: false, text: /status_check|scheduled/.test(err.message) ? 'Scheduling is not switched on yet for your organisation. Send it now instead, or try again later.' : err.message })
    }
    setBusy(false)
  }

  const unschedule = async () => {
    setBusy(true)
    try {
      const { error } = await supabase.from('newsletters').update({ status: 'draft', scheduled_at: null })
        .eq('id', draftId).eq('status', 'scheduled')
      if (error) throw new Error(error.message)
      setStatus('draft'); setScheduledAt(null)
      setResult({ ok: true, text: 'No longer scheduled. It is a draft again.' })
      if (onChanged) onChanged()
    } catch (err) { setResult({ ok: false, text: err.message }) }
    setBusy(false)
  }

  const rootRef = useRef(null)
  const goStage = (k) => {
    setStage(k)
    rootRef.current?.closest('[data-nl-scroll]')?.scrollTo?.({ top: 0 })
  }

  // On the send step the message sits next to the buttons that caused it:
  // at the top of the page it would be off screen on a phone.
  const resultBanner = result && (
    <div role="status" style={{
      padding: '12px 15px', borderRadius: 14, fontSize: 13.5, fontWeight: 700, marginBottom: 14,
      background: result.ok ? 'var(--ok-bg, rgba(34,197,94,0.12))' : 'var(--danger-bg, rgba(239,68,68,0.12))',
      color: result.ok ? 'var(--ok-text)' : 'var(--danger-text)',
    }}>{result.text}</div>
  )

  // ------------------------------------------------------------ pieces
  const stageIssue = {
    write: !subject.trim() ? 'Needs a subject' : !blocks.some(blockHasContent) ? 'Needs content' : null,
    audience: audienceCount === 0 ? 'Nobody chosen' : null,
    send: null,
  }

  const stepper = (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 16 }}>
      {STAGES.map((st, i) => {
        const active = stage === st.key
        const done = STAGES.findIndex(x => x.key === stage) > i && !stageIssue[st.key]
        return (
          <button key={st.key} type="button" onClick={() => goStage(st.key)} aria-current={active ? 'step' : undefined} style={{
            minHeight: 52, display: 'flex', flexDirection: isMobile ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: isMobile ? 2 : 8,
            padding: '8px 6px', borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit',
            border: `1.5px solid ${active ? 'var(--org-primary)' : 'var(--border)'}`,
            background: active ? 'var(--org-primary)' : done ? 'var(--org-a10)' : 'var(--surface)',
            color: active ? 'var(--org-on-primary)' : 'var(--text2)',
          }}>
            <span aria-hidden="true" style={{ fontSize: 16 }}>{done ? '✅' : st.emoji}</span>
            <span style={{ fontSize: 12.5, fontWeight: 800 }}>{st.label}</span>
            {stageIssue[st.key] && !active && <span aria-label={stageIssue[st.key]} title={stageIssue[st.key]} style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--warn-text)' }} />}
          </button>
        )
      })}
    </div>
  )

  const themeCard = (
    <div style={card}>
      <span style={miniLabel}>Colour theme</span>
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
        {Object.entries(THEMES).map(([key, th]) => {
          const p = paletteFor({ primary: org?.primary_color, secondary: org?.secondary_color, design: { theme: key } })
          const on = (design?.theme || 'brand') === key
          return (
            <button key={key} type="button" aria-pressed={on} onClick={() => setDesign({ ...design, theme: key })} style={{
              flexShrink: 0, minWidth: 92, minHeight: 64, borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit', padding: 6,
              border: `2px solid ${on ? p.main : 'var(--border)'}`, background: 'var(--surface)',
            }}>
              <span aria-hidden="true" style={{ display: 'block', height: 26, borderRadius: 9, background: `linear-gradient(135deg, ${p.main}, ${p.second})` }} />
              <span style={{ display: 'block', fontSize: 11.5, fontWeight: 800, color: on ? 'var(--text)' : 'var(--text3)', marginTop: 5 }}>{on ? '✓ ' : ''}{th.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )

  const writeStage = (
    <>
      <div style={card}>
        <label style={miniLabel} htmlFor="nl-subject">Subject line</label>
        <input id="nl-subject" style={{ ...inp, marginBottom: 6, fontSize: 16, fontWeight: 700 }} value={subject}
          onChange={e => setSubject(e.target.value)} placeholder="What's this newsletter about?" />
        <div style={{ fontSize: 11.5, color: subject.length > 70 ? 'var(--warn-text)' : 'var(--text3)', textAlign: 'right', marginBottom: 10 }}>{subject.length} characters</div>
        <label style={miniLabel} htmlFor="nl-pre">Inbox preview line <span style={{ fontWeight: 600, textTransform: 'none', letterSpacing: 0 }}>· optional</span></label>
        <input id="nl-pre" style={inp} value={preheader}
          onChange={e => setPreheader(e.target.value)} placeholder="The grey line people see after the subject" />
      </div>

      {themeCard}

      <div style={card}>
        <span style={miniLabel}>Content</span>
        {blocks.length === 0 && (
          <div style={{
            border: '2px dashed var(--border)', borderRadius: 14, padding: '24px 16px',
            textAlign: 'center', color: 'var(--text3)', fontSize: 14, lineHeight: 1.6, marginBottom: 14,
          }}>
            <div style={{ fontSize: 30 }} aria-hidden="true">🎨</div>
            Nothing here yet. A <strong>Banner</strong> makes a bright start.
          </div>
        )}
        {blocks.map((b, i) => (
          <BlockEditor
            key={b.id}
            block={b}
            orgId={org?.id}
            pal={pal}
            terms={terms}
            sessions={sessions}
            open={openBlock === b.id}
            onOpen={() => setOpenBlock(k => (k === b.id ? null : b.id))}
            onChange={next => updateBlock(i, next)}
            onRemove={() => removeBlock(i)}
            onDuplicate={() => duplicateBlock(i)}
            onMove={dir => moveBlock(i, dir)}
            isFirst={i === 0}
            isLast={i === blocks.length - 1}
          />
        ))}
        <span style={{ ...miniLabel, marginTop: 14 }}>Add a block</span>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 3 : 5}, 1fr)`, gap: 8 }}>
          {BLOCK_TYPES.map((t, i) => {
            const c = [pal.main, pal.second, '#F59E0B', '#F43F5E', '#0EA5E9', '#8B5CF6', '#16A34A'][i % 7]
            return (
              <button key={t.type} type="button" onClick={() => addBlock(t.type)} title={t.hint} style={{
                minHeight: 66, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4,
                padding: '9px 4px', borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit',
                border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 12, fontWeight: 800,
              }}>
                <span aria-hidden="true" style={{
                  width: 30, height: 30, borderRadius: 10, background: c, color: '#fff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 900,
                }}>{t.icon}</span>
                {t.label}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )

  const audienceStage = (
    <div style={card}>
      <AudienceBuilder
        org={org}
        terms={terms}
        primary={org?.primary_color || '#3B82F6'}
        roles={roles} setRoles={setRoles}
        groupNames={groupNames} setGroupNames={setGroupNames}
        projectIds={projectIds} setProjectIds={setProjectIds}
        manualEmails={manualEmails} setManualEmails={setManualEmails}
        excludedEmails={excludedEmails} setExcludedEmails={setExcludedEmails}
        onResolved={setResolved}
      />
    </div>
  )

  const checkRow = (ok, label, detail, warn) => (
    <div style={{ display: 'flex', gap: 11, padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
      <span aria-hidden="true" style={{
        width: 24, height: 24, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 12, fontWeight: 900, color: '#fff', background: ok ? (warn ? '#F59E0B' : '#16A34A') : '#F43F5E',
      }}>{ok ? (warn ? '!' : '✓') : '✕'}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{label}</span>
        {detail && <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', marginTop: 2, lineHeight: 1.5 }}>{detail}</span>}
      </span>
    </div>
  )

  const quick = quickTimes()
  const sendStage = (
    <>
      <div style={card}>
        <span style={miniLabel}>Checklist</span>
        {checkRow(!!subject.trim(), subject.trim() || 'No subject yet',
          preheader.trim() ? `Preview line: ${preheader.trim()}` : 'No inbox preview line — the first words of the newsletter show instead.', !preheader.trim())}
        {checkRow(blocks.some(blockHasContent), `${blocks.filter(blockHasContent).length} ${blocks.filter(blockHasContent).length === 1 ? 'block' : 'blocks'} of content`)}
        {checkRow(audienceCount > 0, `${audienceCount} ${audienceCount === 1 ? 'person' : 'people'} will get it`,
          suppressedCount > 0 ? `${suppressedCount} unsubscribed and will be skipped.` : 'Someone in two groups still only gets one email.')}
        {issues.filter(i => i.level === 'warn').map((w, i) => <React.Fragment key={i}>{checkRow(true, w.text, null, true)}</React.Fragment>)}
        {checkRow(true, 'Everyone gets an unsubscribe link', 'It applies to your organisation only and every future newsletter.')}
      </div>

      <div style={{ ...card, background: 'var(--org-a10)', borderColor: 'var(--org-border, var(--border))' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span aria-hidden="true" style={{ fontSize: 26 }}>📬</span>
          <span style={{ flex: 1, minWidth: 180 }}>
            <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, color: 'var(--text)' }}>Send a test to yourself</span>
            <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.5 }}>Only to your own address. It changes nothing and has no unsubscribe link.</span>
          </span>
          <button type="button" onClick={sendTest} disabled={!subject.trim() || testing} style={{
            minHeight: 46, padding: '11px 18px', borderRadius: 12, border: '1.5px solid var(--org-primary)',
            background: 'var(--surface)', color: 'var(--org-ink)', fontSize: 14, fontWeight: 800,
            cursor: !subject.trim() || testing ? 'default' : 'pointer', fontFamily: 'inherit', opacity: !subject.trim() || testing ? 0.5 : 1,
          }}>{testing ? 'Sending test…' : 'Send me a test'}</button>
        </div>
      </div>

      {resultBanner}

      {status === 'scheduled' ? (
        <div style={{ ...card, borderColor: '#8B5CF6', background: 'rgba(139,92,246,0.08)' }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>⏰ Scheduled for {formatWhen(scheduledAt)}</div>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', margin: '4px 0 12px', lineHeight: 1.5 }}>
            It goes out by itself within five minutes of that time, to whoever matches the audience then. Changes you make are saved into it.
          </div>
          <button type="button" onClick={unschedule} disabled={busy} style={{
            minHeight: 44, padding: '10px 16px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)',
            color: 'var(--text)', fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit',
          }}>Cancel the schedule</button>
        </div>
      ) : (
        <div style={card}>
          <span style={miniLabel}>When should it go?</span>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: when === 'later' ? 12 : 0 }}>
            {[{ k: 'now', l: '🚀 Right now' }, { k: 'later', l: '⏰ Schedule it' }].map(o => (
              <button key={o.k} type="button" aria-pressed={when === o.k} onClick={() => setWhen(o.k)} style={{ ...pill(when === o.k, 'var(--org-primary)'), borderRadius: 14, minHeight: 50, color: when === o.k ? 'var(--org-on-primary)' : 'var(--text2)' }}>{o.l}</button>
            ))}
          </div>
          {when === 'later' && (
            <>
              <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: 10 }}>
                {quick.map(q => (
                  <button key={q.key} type="button" onClick={() => setLaterLocal(q.local)} aria-pressed={laterLocal === q.local}
                    style={{ ...pill(laterLocal === q.local, '#8B5CF6'), minHeight: 40, padding: '7px 13px', fontSize: 12.5 }}>{q.label}</button>
                ))}
              </div>
              <label style={miniLabel} htmlFor="nl-when">Or pick a time (UK time)</label>
              <input id="nl-when" type="datetime-local" style={inp} value={laterLocal} onChange={e => setLaterLocal(e.target.value)} />
              {laterProblem
                ? <div style={{ fontSize: 12.5, color: 'var(--warn-text)', marginTop: 6 }}>{laterProblem}</div>
                : <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 6 }}>Goes out {formatWhen(laterIso)}.</div>}
            </>
          )}
        </div>
      )}
    </>
  )

  const primaryAction = stage !== 'send'
    ? { label: stage === 'write' ? 'Next: who gets it →' : 'Next: check and send →', onClick: () => goStage(stage === 'write' ? 'audience' : 'send'), enabled: true }
    : status === 'scheduled'
      ? { label: 'Back to newsletters', onClick: onExit, enabled: true }
      : when === 'later'
        ? { label: busy ? 'Scheduling…' : `Schedule for ${laterProblem ? '…' : formatWhen(laterIso)}`, onClick: schedule, enabled: canSend && !laterProblem }
        : { label: busy ? (progress ? `Sending… ${progress.sent} sent` : 'Sending…') : `Send to ${audienceCount} ${audienceCount === 1 ? 'person' : 'people'}`, onClick: sendNow, enabled: canSend }

  const composer = (
    <>
      {stepper}
      {stage === 'write' && writeStage}
      {stage === 'audience' && audienceStage}
      {stage === 'send' && sendStage}
      {stage === 'send' && blockers.length > 0 && (
        <div style={{ fontSize: 13, color: 'var(--danger-text)', marginBottom: 10 }}>Before sending: {blockers.map(b => b.text).join(' ')}</div>
      )}
      <div style={{
        position: 'sticky', bottom: 0, zIndex: 5, background: 'var(--bg, var(--surface))',
        padding: '10px 0 calc(12px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--border)',
      }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button type="button" onClick={primaryAction.onClick} disabled={!primaryAction.enabled || busy} style={{
            flex: 1, minHeight: 50, padding: '12px 20px', borderRadius: 14, border: 'none',
            background: `linear-gradient(135deg, ${pal.main}, ${pal.second})`, color: '#fff', fontSize: 15, fontWeight: 900,
            cursor: primaryAction.enabled && !busy ? 'pointer' : 'default', fontFamily: 'inherit',
            opacity: primaryAction.enabled && !busy ? 1 : 0.45, textShadow: '0 1px 2px rgba(0,0,0,0.25)',
            boxShadow: primaryAction.enabled ? `0 8px 20px ${withAlpha(pal.main, '40')}` : 'none',
          }}>{primaryAction.label}</button>
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 6, textAlign: 'center' }}>
          {savedAt ? `Saved ${savedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })}` : subject.trim() ? 'Saving as you go' : 'Add a subject and it saves as you go'}
        </div>
      </div>
    </>
  )

  const preview = <NewsletterPreview subject={subject} preheader={preheader} blocks={blocks} design={design} org={org} compact={!isMobile} />

  return (
    <div ref={rootRef}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <button type="button" onClick={onExit} aria-label="Back to newsletters" style={{
          width: 44, height: 44, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)',
          cursor: 'pointer', fontSize: 18, color: 'var(--text2)', flexShrink: 0,
        }}>←</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{subject || 'New newsletter'}</div>
          <div style={{ fontSize: 12, color: 'var(--text3)' }}>{status === 'scheduled' ? `Scheduled · ${formatWhen(scheduledAt)}` : 'Draft'}</div>
        </div>
      </div>

      {stage !== 'send' && resultBanner}

      {wide ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 22, alignItems: 'start' }}>
          <div>{composer}</div>
          <div style={{ position: 'sticky', top: 8 }}>{preview}</div>
        </div>
      ) : (
        <div style={{ maxWidth: 680, margin: '0 auto' }}>
          <div role="tablist" aria-label="Edit or preview" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, background: 'var(--surface2)', padding: 4, borderRadius: 14, marginBottom: 14 }}>
            {[{ k: 'edit', l: '✏️ Edit' }, { k: 'preview', l: '👀 Preview' }].map(o => (
              <button key={o.k} role="tab" aria-selected={tab === o.k} type="button" onClick={() => setTab(o.k)} style={{
                minHeight: 44, borderRadius: 11, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 800,
                background: tab === o.k ? 'var(--surface)' : 'transparent', color: tab === o.k ? 'var(--text)' : 'var(--text3)',
                boxShadow: tab === o.k ? '0 1px 4px rgba(15,23,42,0.12)' : 'none',
              }}>{o.l}</button>
            ))}
          </div>
          {tab === 'edit' ? composer : preview}
        </div>
      )}
    </div>
  )
}

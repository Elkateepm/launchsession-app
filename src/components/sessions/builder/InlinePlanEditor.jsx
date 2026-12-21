import React, { useMemo, useRef, useState } from 'react'
import { useTerms } from '../../../context/OrgContext'
import { useIsMobile } from '../../../hooks/useIsMobile'
import { newBlock, scaffold, toClock, toMinutes } from '../../../lib/sessionPlan'
import { areaByKey } from '../../impact/impact_shared'
import Icon from '../../../lib/icons'
import { fieldInput, toneOf } from './BlockFields'

const ink = 'var(--today-ink)'
const tint = 'var(--today-tint)'
const border = '1px solid var(--border)'
const row = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }
const button = { ...row, display: 'inline-flex', justifyContent: 'center', minHeight: 44, minWidth: 44, cursor: 'pointer', padding: '8px 12px', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 760, color: 'var(--text)', background: 'var(--surface)', border, borderRadius: 11, outlineOffset: 2 }
const primary = { ...button, background: 'var(--org-solid)', color: 'var(--org-on-solid)', borderColor: 'transparent' }
const link = { ...button, background: 'none', color: ink, border: 0, padding: '6px 4px' }
const hint = { fontSize: 12, lineHeight: 1.5, color: 'var(--text3)' }
const heading = { fontSize: 14, fontWeight: 800, color: 'var(--text)', margin: 0 }

// Allocate whole minutes in order, keeping enough room for every remaining
// activity. A plan can be resized without dropping blocks or changing the booking.
export function fitToTime(blocks, minutes) {
  if (!blocks.length || minutes < blocks.length || minutes > blocks.length * 600) return blocks
  // Keep five-minute slots when the whole order already uses them.
  const step = minutes % 5 === 0 && minutes >= blocks.length * 5 && blocks.every(b => b.minutes % 5 === 0) ? 5 : 1
  let left = minutes
  let weight = blocks.reduce((sum, b) => sum + Math.max(1, Number(b.minutes) || 0), 0)
  return blocks.map((b, i) => {
    const remaining = blocks.length - i - 1
    const share = Math.max(1, Number(b.minutes) || 0)
    const min = Math.max(step, left - remaining * 600)
    const max = Math.min(600, left - remaining * step)
    const duration = Math.max(min, Math.min(max, step * Math.round(left * share / weight / step)))
    left -= duration
    weight -= share
    return { ...b, minutes: duration }
  })
}

function TimeBar({ blocks, span }) {
  return <div aria-hidden="true" style={{ display: 'flex', height: 9, background: 'var(--surface3)', borderRadius: 8, overflow: 'hidden' }}>
    {blocks.map(b => <span key={b.id} style={{ width: 100 * b.minutes / span + '%', background: toneOf(b.kind).ink, boxShadow: 'inset -2px 0 var(--surface)' }} />)}
  </div>
}

function Outline({ session, length, onUse }) {
  const blocks = useMemo(() => {
    if (length && length < 5) return [newBlock({ title: 'Main activity', minutes: length })]
    const base = scaffold(length ? session : {})
    return length ? fitToTime(base, length) : base
  }, [length, session])
  return <section style={{ padding: 16, border: '1px solid var(--today-border)', borderRadius: 15, background: tint }}>
    <div style={{ ...row, justifyContent: 'space-between', marginBottom: 14 }}>
      <div style={{ flex: '1 1 160px' }}>
        <h4 style={{ ...row, ...heading, color: ink }}><Icon name="✨" size={17} />Suggested outline</h4>
        <div style={{ ...hint, marginTop: 4 }}>Start with {length || 90} {length === 1 ? 'minute' : 'minutes'} and edit any part.</div>
      </div>
      <button type="button" style={primary} onClick={() => onUse(blocks)}><Icon name="add" size={15} />Use outline</button>
    </div>
    <TimeBar blocks={blocks} span={length || 90} />
    <div style={{ ...row, gap: '8px 16px', marginTop: 12 }}>
      {blocks.map(b => <div key={b.id} style={{ ...row, gap: 5, fontSize: 12, color: 'var(--text2)' }}>
        <span style={{ width: 7, height: 7, borderRadius: 8, background: toneOf(b.kind).ink }} />
        {b.kind === 'welcome' ? 'Welcome' : b.title}<strong>{b.minutes}m</strong>
      </div>)}
    </div>
  </section>
}

function AddActivity({ start, free, onAdd, onLibrary, onTemplates }) {
  const phone = useIsMobile(500)
  const name = useRef(null)
  const [title, setTitle] = useState('')
  const [duration, setDuration] = useState(null)
  const minutes = duration ?? Math.min(15, free || 15)
  const field = { ...fieldInput, minWidth: 0, fontSize: phone ? 16 : 13.5, outline: undefined }
  const submit = e => {
    e.preventDefault()
    if (!title.trim()) { name.current.focus(); return }
    onAdd(newBlock({ title: title.trim(), minutes }))
    setTitle('')
    setDuration(null)
    name.current.focus({ preventScroll: true })
  }
  return <form onSubmit={submit} aria-label="Quick add">
    <div style={{ ...row, justifyContent: 'space-between', marginBottom: 9 }}>
      <label style={heading} htmlFor="today-new-activity">Add an activity</label>
      {start && <span style={hint}>Starts at <strong style={{ color: 'var(--text)' }}>{start}</strong></span>}
    </div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <input ref={name} id="today-new-activity" required value={title} onChange={e => setTitle(e.target.value)}
        maxLength={120} style={{ ...field, flex: '2 1 164px' }} placeholder="Activity name" />
      <div style={{ ...row, flexWrap: 'nowrap', flex: '1 1 176px' }}>
        <label style={{ position: 'relative', flex: '1 1 86px', minWidth: 86 }}>
          <input aria-label="Activity minutes" type="number" required min={1} max={600} inputMode="numeric" value={minutes}
            onChange={e => setDuration(e.target.value)} style={{ ...field, padding: '8px 32px 8px 10px' }} />
          <span style={{ ...hint, position: 'absolute', top: '50%', transform: 'translateY(-50%)', right: 10, pointerEvents: 'none' }}>min</span>
        </label>
        <button type="submit" style={{ ...primary, flex: '1 0 auto' }}><Icon name="add" size={15} />Add</button>
      </div>
    </div>
    <div style={{ ...row, marginTop: 6, gap: 6 }}>
      <button type="button" style={{ ...link, flex: '1 1 116px' }} onClick={onLibrary} aria-haspopup="dialog"><Icon name="📚" size={16} />Activity library</button>
      <button type="button" style={{ ...link, flex: '1 1 116px' }} onClick={onTemplates} aria-haspopup="dialog"><Icon name="templates" size={16} />Plan templates</button>
    </div>
  </form>
}

export default function InlinePlanEditor({ session, blocks, result, kit, outcomes, draft, saving, conflict, onSave, onChange, onRestore,
  onLibrary, onTemplates, onPrint, reordering, onReorder, onTogglePreview, preview, alerts, template, children }) {
  const terms = useTerms()
  const phone = useIsMobile(520)
  const { length, total, over, spare } = result
  const count = blocks.length
  const free = count ? spare : length
  const start = toMinutes(session.start_time)
  const canFit = length && length !== total && length >= count && length <= count * 600
  const status = over ? over + ' min over' : free ? free + ' min free' : length ? 'Time filled' : 'No finish time'
  const undo = () => {
    const history = draft.history.slice(0, -1)
    const previous = draft.history[draft.history.length - 1]
    onRestore(previous.initial ? null : { ...draft, history, blocks: previous.blocks })
  }
  const discard = () => {
    if (window.confirm('Discard your unsaved changes and use the saved plan?')) onRestore(null)
  }
  return <section aria-label="Running order editor">
    <fieldset disabled={saving} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <div style={{ ...row, justifyContent: 'space-between', marginBottom: 13 }}>
        <div>
          <h3 style={{ ...heading, fontSize: 17, letterSpacing: -0.3 }}>{preview ? 'Running order' : terms.Session + ' editor'}</h3>
          {!!count && <div style={{ ...hint, marginTop: 3 }}>{count} {count === 1 ? 'activity' : 'activities'} · {total}{length ? ' of ' + length : ''} min</div>}
        </div>
        <span role="status" style={{ ...row, gap: 6, fontSize: 12, fontWeight: 750, padding: '6px 10px', borderRadius: 9,
          background: over ? 'var(--warn-bg)' : free || !length ? tint : 'var(--ok-bg)',
          color: over ? 'var(--warn-text)' : free || !length ? ink : 'var(--ok-text)' }}>
          <Icon name={over ? 'risk' : length === total ? 'check' : 'clock'} size={14} />{status}
        </span>
      </div>
      {!!count && <>
        <TimeBar blocks={blocks} span={Math.max(length, total, 1)} />
        <div style={{ ...row, margin: '4px 0 8px' }}>
          <button type="button" style={link} onClick={onTogglePreview}><Icon name={preview ? 'edit' : 'view'} size={15} />{preview ? 'Edit plan' : 'Preview'}</button>
          {count > 1 && !preview && <button type="button" style={link} aria-pressed={reordering} onClick={onReorder}>
            <Icon name={reordering ? 'check' : '↑'} size={15} />{reordering ? 'Done' : 'Reorder'}
          </button>}
          {preview && <button type="button" style={link} onClick={onPrint}><Icon name="print" size={15} />Print</button>}
          {!!canFit && !preview && <button type="button" style={{ ...link, marginLeft: 'auto' }} onClick={() => onChange(fitToTime(blocks, length))}
            title="Resize all activities proportionally"><Icon name="clock" size={15} />Fit to {length} min</button>}
        </div>
      </>}
      {conflict && <p role="alert" style={{ ...hint, color: 'var(--warn-text)' }}>The saved plan changed while you were editing. Your draft is still here. Review it before discarding to load the latest version.</p>}
      {count ? children : <Outline session={session} length={length} onUse={onChange} />}
      {!preview && <div style={{ marginTop: 16, borderTop: count ? border : undefined, paddingTop: count ? 15 : 0 }}>
        <AddActivity start={start == null ? null : toClock(start + total)} free={free}
          onAdd={block => onChange([...blocks, block])} onLibrary={onLibrary} onTemplates={onTemplates} />
      </div>}
      <div style={{ position: 'sticky', bottom: 0, zIndex: 1, background: 'var(--surface)' }}>
        {alerts}
        {draft && <div style={{ ...row, marginTop: 8, padding: '9px 0', borderTop: border }}>
          {!phone && <span style={{ ...hint, fontWeight: 700, color: 'var(--warn-text)', marginRight: 'auto' }}>Unsaved changes</span>}
          {draft.history.length > 0 && <button type="button" style={link} onClick={undo}>Undo</button>}
          <button type="button" style={{ ...link, color: 'var(--text3)' }} onClick={discard}>Discard</button>
          <button type="button" style={{ ...primary, marginLeft: 'auto', opacity: conflict ? 0.5 : 1 }} disabled={conflict} onClick={onSave}>
            <Icon name="check" size={15} />{saving ? 'Saving…' : 'Save plan'}
          </button>
        </div>}
      </div>
      {!!count && <div style={{ ...hint, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 9, marginTop: 12 }}>
        {kit.length > 0 && <div><strong style={{ color: 'var(--text)' }}>What to bring</strong> · {kit.map(k => k.item).join(', ')}</div>}
        {outcomes.length > 0 && <div><strong style={{ color: 'var(--text)' }}>Outcomes</strong> · {outcomes.map(o => areaByKey(o.key).label + ' (' + o.minutes + ' min)').join(', ')}</div>}
        {!preview && template}
      </div>}
    </fieldset>
  </section>
}

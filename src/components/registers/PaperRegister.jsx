import React, { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { shrinkImage } from '../../lib/shrinkImage'
import { signMany } from '../../lib/storageUrl'
import { exactNameMatches, splitName } from '../../lib/walkIn'
import Icon from '../../lib/icons'
import OverlayPortal from '../shared/OverlayPortal'
import { OrgLogo } from '../shared/OrgPageHero'
import {
  defaultTimes, entryFromAttendance, paperChanges, paperEntries, paperSheetFolder, isTime,
} from '../../lib/paperRegister'

// Typing up a paper register taken at the door (lib/paperRegister). The photo
// of the sheet is kept with the register in the organisation's own folder of
// the private gallery bucket; the people are entered here by hand, beside it.
// Nothing reads the photo automatically: no children's names go to AI.

const KINDS = [
  { key: 'in_out', label: 'Attended' },
  { key: 'in', label: 'In only' },
  { key: 'absent', label: 'Absent' },
]

const name = c => `${c.first_name || ''} ${c.last_name || ''}`.trim()

export default function PaperRegister({ session: source, org, orgId, rows: initialRows, childList = [], onClose, onSaved }) {
  const isMobile = useIsMobile()
  // Hold the snapshot the user is editing across live polling. Only explicitly
  // changed rows are submitted, with their original values for conflict checks.
  const [session] = useState(source)
  const [rows] = useState(initialRows)
  const closed = !!session?.closed_at
  const [times, setTimes] = useState(() => defaultTimes(session))
  const [entries, setEntries] = useState(() => Object.fromEntries(rows.map(r => [r.child.id, entryFromAttendance(r.att)])))
  const [extra, setExtra] = useState([]) // people on the sheet but not on the register
  const [search, setSearch] = useState('')
  const [addSearch, setAddSearch] = useState('')
  const [choosing, setChoosing] = useState(false)
  const newId = useRef(0)
  const [photos, setPhotos] = useState([]) // { path, url }
  const [viewing, setViewing] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null) // { tone, text }
  const fileRef = useRef(null)
  const folder = paperSheetFolder(orgId, session.id)

  const allRows = useMemo(() => [...extra.map(child => ({ child, att: null })), ...rows], [rows, extra])
  const { changes, problems } = useMemo(() => paperChanges({ rows: allRows, entries, session }), [allRows, entries, session])
  const problemById = new Map(problems.map(p => [p.child.id, p.problem]))
  const changedIds = new Set(changes.map(c => c.child.id))

  const loadPhotos = async () => {
    const { data } = await supabase.storage.from('gallery').list(folder, { limit: 50, sortBy: { column: 'name', order: 'asc' } })
    const paths = (data || []).filter(f => f.name && !f.name.startsWith('.')).map(f => `${folder}/${f.name}`)
    const urls = paths.length ? await signMany('gallery', paths) : []
    setPhotos(paths.map((path, i) => ({ path, url: urls[i] })))
  }
  useEffect(() => { loadPhotos() // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder])

  const leave = React.useCallback(() => {
    if (saving) return
    if ((changes.length || problems.length) && !window.confirm('Discard unsaved attendance changes?')) return
    onClose()
  }, [saving, changes.length, problems.length, onClose])

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') { if (viewing) setViewing(null); else leave() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewing, leave])

  const upload = async e => {
    const files = [...(e.target.files || [])]
    if (fileRef.current) fileRef.current.value = ''
    if (!files.length) return
    setUploading(true); setMessage(null)
    let failed = 0
    for (const [i, file] of files.entries()) {
      if (!file.type?.startsWith('image/')) { failed++; continue }
      // Big enough to read handwriting when zoomed, small enough to upload at a venue.
      const up = await shrinkImage(file, { maxDimension: 2400, quality: 0.85 })
      const ext = (up.type?.split('/')[1] || 'jpg').replace('jpeg', 'jpg')
      const { error } = await supabase.storage.from('gallery').upload(`${folder}/paper-${Date.now()}-${i}.${ext}`, up, { contentType: up.type || 'image/jpeg' })
      if (error) failed++
    }
    setUploading(false)
    if (failed) setMessage({ tone: 'bad', text: `${failed} photo${failed === 1 ? '' : 's'} could not be added. Use a JPG or PNG and check your connection.` })
    loadPhotos()
  }

  const setEntry = (id, patch) => setEntries(prev => {
    const cur = prev[id] || { kind: null }
    const next = { ...cur, ...patch }
    if (patch.kind && patch.kind !== cur.kind && patch.kind !== 'absent') {
      next.in = cur.in || times.in
      next.out = patch.kind === 'in_out' ? (cur.out || times.out) : ''
    }
    if (patch.kind && patch.kind === cur.kind) {
      const att = allRows.find(r => r.child.id === id)?.att
      return att ? { ...prev, [id]: entryFromAttendance(att) } : prev
    }
    return { ...prev, [id]: next }
  })

  const markRest = kind => setEntries(prev => {
    const next = { ...prev }
    allRows.forEach(({ child }) => { if (!next[child.id]?.kind) next[child.id] = kind === 'absent' ? { kind } : { kind, in: times.in, out: times.out } })
    return next
  })

  const onRoster = new Set(allRows.map(r => r.child.id))
  const query = addSearch.trim().toLowerCase()
  const addable = childList.filter(c => !onRoster.has(c.id) && (c.active !== false || closed) && name(c).toLowerCase().includes(query)).slice(0, 8)
  const canAddNew = query.length >= 2 && !exactNameMatches([...childList, ...extra], query).length
  const add = child => {
    setExtra(prev => [child, ...prev])
    setEntries(prev => ({ ...prev, [child.id]: { kind: 'in_out', in: times.in, out: times.out } }))
    setSearch('')
    setAddSearch('')
    setChoosing(false)
  }

  const shown = allRows.filter(r => !search.trim() || name(r.child).toLowerCase().includes(search.trim().toLowerCase()))
  const unmarked = allRows.filter(r => !entries[r.child.id]?.kind).length

  const save = async () => {
    if (!changes.length || problems.length || saving) return
    setSaving(true); setMessage(null)
    try {
      const { data, error } = await supabase.rpc('save_paper_register', {
        p_org: orgId, p_session: session.id, p_date: session.session_date, p_closed: closed,
        p_entries: paperEntries(changes),
      })
      if (error) throw error
      if (data?.rows?.length !== changes.length) throw new Error('Incomplete response')
      onSaved?.(data.rows, data.session, changes.length, data.people || [])
    } catch (e) {
      setSaving(false)
      setMessage({ tone: 'bad', text: e?.code === '40001'
        ? 'This register changed on another device. No entries were saved. Reopen the sheet to check the latest marks.'
        : e?.code === '42501' ? 'You do not have permission to save these changes. Check your register and people permissions.'
        : 'Could not confirm the save. Your entries are still here. Check your connection and the register before retrying.' })
    }
  }

  const control = { minHeight: 44, boxSizing: 'border-box', padding: '0 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, fontFamily: 'inherit' }
  const quiet = { minHeight: 44, padding: '0 14px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }
  const label = { display: 'block', fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }

  const photoPanel = (
    <section aria-label="Photo of the paper register" style={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 16, padding: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: photos.length ? 10 : 0 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>The sheet</div>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{photos.length ? 'Kept with this register. Tap to read it larger.' : 'Optional. Attach a photo to keep with this register.'}</div>
        </div>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" multiple onChange={upload} style={{ display: 'none' }} />
        <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} style={{ ...quiet, flexShrink: 0, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', opacity: uploading ? 0.6 : 1 }}>
          <Icon name="📷" /> {uploading ? 'Adding…' : photos.length ? 'Add page' : 'Add photo'}
        </button>
      </div>
      {photos.length > 0 && (
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
          {photos.map((p, i) => (
            <button key={p.path} type="button" onClick={() => setViewing(p)} aria-label={`Open page ${i + 1} of the paper register`}
              style={{ flexShrink: 0, width: isMobile ? 96 : '100%', height: isMobile ? 120 : 'auto', padding: 0, border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', background: 'var(--surface)', cursor: 'zoom-in' }}>
              {p.url ? <img src={p.url} alt="" style={{ width: '100%', height: isMobile ? '100%' : 'auto', objectFit: 'cover', display: 'block' }} /> : <span style={{ fontSize: 12, color: 'var(--text3)' }}>Page {i + 1}</span>}
            </button>
          ))}
        </div>
      )}
    </section>
  )

  const list = (
    <section aria-label="People on this register">
      <div style={{ marginBottom: 14, color: 'var(--text2)', fontSize: 13, lineHeight: 1.5 }}>
        <strong>Check the times against your sheet.</strong> Attended uses both times below. You can edit them for each person. In only leaves them marked as signed in.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
        <label><span style={label}>Default arrival</span><input type="time" value={times.in} onChange={e => setTimes(t => ({ ...t, in: e.target.value }))} style={{ ...control, width: '100%' }} /></label>
        <label><span style={label}>Default departure</span><input type="time" value={times.out} onChange={e => setTimes(t => ({ ...t, out: e.target.value }))} style={{ ...control, width: '100%' }} /></label>
      </div>
      <div style={{ marginBottom: 16 }}>
        <label><span style={label}>{allRows.length ? 'Add someone from the sheet' : 'Start by adding names from your sheet'}</span>
          <input type="search" value={addSearch} onFocus={() => setChoosing(true)} onClick={() => setChoosing(true)} onChange={e => { setAddSearch(e.target.value); setChoosing(true) }}
            placeholder="Search or choose a name" style={{ ...control, width: '100%' }} />
        </label>
        {choosing && <div style={{ padding: 8, border: '1px solid var(--border)', borderRadius: 12 }}>
          {addable.map(c => (
            <button key={c.id} type="button" onClick={() => add(c)}
              style={{ ...quiet, width: '100%', marginBottom: 4, textAlign: 'left', display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
              <span>{name(c)}{c.group_name ? ' · ' + c.group_name : ''}</span><span style={{ color: 'var(--org-ink)' }}>+ Add</span>
            </button>
          ))}
          {!addable.length && <div style={{ fontSize: 13, color: 'var(--text3)', padding: 8 }}>{query ? 'No other matching names to add.' : 'Type a name to add a walk-in.'}</div>}
          {canAddNew && <button type="button" onClick={() => add({ id: 'new-' + (++newId.current), ...splitName(addSearch), newWalkIn: true })}
            style={{ ...quiet, width: '100%', color: 'var(--org-ink)' }}>+ New walk-in · {addSearch.trim()}</button>}
          <button type="button" style={{ ...quiet, marginTop: 4 }} onClick={() => { setChoosing(false); setAddSearch('') }}>Done</button>
        </div>}
      </div>
      {!!unmarked && !search.trim() && <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <strong style={{ color: 'var(--text2)', fontSize: 13 }}>{unmarked} unmarked</strong>
        <button type="button" onClick={() => markRest('in_out')} disabled={!isTime(times.in) || !isTime(times.out)} style={quiet}>Mark remaining attended</button>
        <button type="button" onClick={() => markRest('absent')} style={quiet}>Mark remaining absent</button>
      </div>}
      {allRows.length > 0 && <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Find someone on this register" aria-label="Find a name on this register" style={{ ...control, width: '100%', marginBottom: 10 }} />}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {shown.map(({ child, att }) => {
          const entry = entries[child.id] || { kind: null }
          const problem = problemById.get(child.id)
          const changed = changedIds.has(child.id)
          return (
            <div key={child.id} role="group" aria-label={name(child)} style={{ border: `1px solid ${problem ? 'var(--danger-border)' : changed ? 'var(--org-a35)' : 'var(--border)'}`, background: changed ? 'var(--org-a05)' : 'var(--surface)', borderRadius: 14, padding: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0, flex: '1 1 140px' }}>
                  <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text)' }}>{name(child)}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 1 }}>
                    {child.newWalkIn ? 'A new walk-in profile will be created on save' : !att ? 'Added from the directory' : att.status === 'expected' ? 'Not marked yet' : `On the register: ${{ signed_in: 'signed in', signed_out: 'signed out', absent: 'absent' }[att.status] || att.status}`}
                  </div>
                </div>
                {!att && <button type="button" style={quiet} onClick={() => setExtra(prev => prev.filter(c => c.id !== child.id))}>Remove</button>}
                <div role="radiogroup" aria-label={`What the sheet says for ${name(child)}`} style={{ display: 'flex', gap: 4, flexWrap: 'wrap', width: isMobile ? '100%' : undefined }}>
                  {KINDS.map(k => {
                    const on = entry.kind === k.key
                    return (
                      <button key={k.key} type="button" role="radio" aria-checked={on} onClick={() => setEntry(child.id, { kind: k.key })}
                        style={{ flex: isMobile ? 1 : undefined, minHeight: 44, padding: isMobile ? '0 9px' : '0 12px', borderRadius: 10, fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
                          border: on ? 'none' : '1px solid var(--border)',
                          background: on ? (k.key === 'absent' ? 'var(--danger-text, #DC2626)' : 'var(--org-solid, var(--org-primary))') : 'var(--surface)',
                          color: on ? (k.key === 'absent' ? '#fff' : 'var(--org-on-solid, #fff)') : 'var(--text2)' }}>
                        {k.label}
                      </button>
                    )
                  })}
                </div>
              </div>
              {(entry.kind === 'in' || entry.kind === 'in_out') && (
                <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                  <label style={{ flex: '1 1 120px' }}><span style={label}>In</span><input type="time" aria-label={`${name(child)} arrived`} value={entry.in || ''} onChange={e => setEntry(child.id, { in: e.target.value })} style={{ ...control, width: '100%' }} /></label>
                  {entry.kind === 'in_out' && <label style={{ flex: '1 1 120px' }}><span style={label}>Out</span><input type="time" aria-label={`${name(child)} left`} value={entry.out || ''} onChange={e => setEntry(child.id, { out: e.target.value })} style={{ ...control, width: '100%' }} /></label>}
                </div>
              )}
              {problem && <div role="alert" style={{ marginTop: 6, fontSize: 12, fontWeight: 700, color: 'var(--danger-text)' }}>{problem}</div>}
            </div>
          )
        })}
        {!!allRows.length && shown.length === 0 && <div style={{ padding: 16, textAlign: 'center', fontSize: 13, color: 'var(--text3)' }}>Nobody on this register matches.</div>}
      </div>

    </section>
  )

  return (
    <OverlayPortal>
      <div role="dialog" aria-modal="true" aria-label="Type up a paper register" style={{ position: 'fixed', inset: 0, zIndex: 10450, background: isMobile ? 'var(--surface)' : 'rgba(8,11,23,0.6)', display: 'flex', alignItems: isMobile ? 'stretch' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 24 }}
        onClick={isMobile ? undefined : e => { if (e.target === e.currentTarget) leave() }}>
        <div style={{ width: '100%', maxWidth: isMobile ? 'none' : 1000, maxHeight: isMobile ? 'none' : '92vh', background: 'var(--surface)', borderRadius: isMobile ? 0 : 22, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderBottom: '3px solid var(--org-solid, var(--org-primary))' }}>
            {org && <OrgLogo org={org} height={40} maxWidth={110} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text)' }}>Type up a paper register</div>
              <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', overflowWrap: 'anywhere' }}>
                {new Date(`${session.session_date}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · UK time · {session.title}
              </div>
            </div>
            <button type="button" onClick={leave} disabled={saving} aria-label="Close" style={{ width: 44, height: 44, borderRadius: '50%', border: '1px solid var(--border)', background: 'var(--surface2)', color: 'var(--text2)', fontSize: 16, cursor: 'pointer' }}><Icon name="✕" /></button>
          </header>

          <div inert={saving || undefined} style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
            {closed && (
              <div role="note" style={{ marginBottom: 12, fontSize: 12.5, color: 'var(--warn-text)', background: 'var(--warn-bg)', borderRadius: 12, padding: '10px 12px', lineHeight: 1.45 }}>
                This register is closed. Each change is kept in its history as a correction, “Typed up from the paper register”.
              </div>
            )}
            {isMobile ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>{list}{photoPanel}</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(190px, 30%) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
                <div style={{ position: 'sticky', top: 0 }}>{photoPanel}</div>
                {list}
              </div>
            )}
          </div>

          <footer style={{ padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div role="status" style={{ flex: isMobile ? '1 0 100%' : '1 1 180px', fontSize: 12.5, fontWeight: 700, color: message?.tone === 'bad' ? 'var(--danger-text)' : 'var(--text3)' }}>
              {message?.text || (problems.length ? `${problems.length} ${problems.length === 1 ? 'entry needs' : 'entries need'} a time.` : changes.length ? `${changes.length} ${changes.length === 1 ? 'change' : 'changes'} to save.` : 'Nothing changed yet.')}
            </div>
            <button type="button" onClick={leave} disabled={saving} style={quiet}>Cancel</button>
            <button type="button" onClick={save} disabled={!changes.length || !!problems.length || saving || uploading}
              style={{ ...quiet, flex: isMobile ? 1 : undefined, border: 'none', minWidth: 140, background: changes.length && !problems.length ? 'var(--org-solid, var(--org-primary))' : 'var(--text-faint)', color: 'var(--org-on-solid, #fff)', transition: 'none', cursor: changes.length && !problems.length && !saving ? 'pointer' : 'not-allowed' }}>
              {saving ? 'Saving…' : changes.length ? `Save ${changes.length}` : 'Save'}
            </button>
          </footer>
        </div>

        {viewing && (
          <div role="dialog" aria-label="Paper register page" onClick={() => setViewing(null)} style={{ position: 'fixed', inset: 0, zIndex: 10460, background: 'rgba(0,0,0,0.92)', overflow: 'auto', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 12 }}>
            <button type="button" onClick={() => setViewing(null)} aria-label="Close the photo" style={{ position: 'fixed', top: 12, right: 12, width: 44, height: 44, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.18)', color: '#fff', fontSize: 16, cursor: 'pointer' }}><Icon name="✕" /></button>
            {viewing.url && <img src={viewing.url} alt="Paper register page" onClick={e => e.stopPropagation()} style={{ maxWidth: '100%', height: 'auto', borderRadius: 8 }} />}
          </div>
        )}
      </div>
    </OverlayPortal>
  )
}

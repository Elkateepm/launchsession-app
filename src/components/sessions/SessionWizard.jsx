import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { format, parseISO } from 'date-fns'
import { supabase } from '../../lib/supabase'
import { useBreakpoint } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import FormBuilder from '../forms/FormBuilder'
import Icon from '../../lib/icons'
import { londonDate } from '../../lib/sessionPhase'
import { riskStateLabel } from '../../lib/riskMatch'
import { createSessions, loadSessionParts, newSeriesId, partsToCopy, saveSessionChanges } from '../../lib/sessionSave'
import {
  REQUIREMENTS, TYPE_PRESETS, changeLabels, earlierPlans, emptyForm, expectedIds, hhmm, missingToSave,
  nextDateFor, plannedDates, repeatHolidays, repeatPhrase, restoreDraft, sessionToForm, stillToDo, templateToForm, whenLine, withDate, worthKeeping,
} from '../../lib/sessionForm'
import { nationFor } from '../../lib/bankHolidays'
import { Fold } from './form/parts'
import Essentials from './form/Essentials'
import { FormsToSend, Notes, Safety, Team } from './form/Extras'
import { RISK_COLUMNS } from './form/RiskPicker'
import './form/sessionForm.css'

export { EVENT_TYPE_KEYS, EVENT_TYPE_META, TYPE_PRESETS } from '../../lib/sessionForm'

// Links elsewhere in the app still name the steps of the old five-step form.
const SECTION_FOR_STEP = { people: 'team', risk: 'safety', requirements: 'safety', review: 'essentials', type: 'essentials', details: 'essentials' }
const HISTORY = 'id, title, session_date, end_date, start_time, end_time, status, cancelled_at, session_type, location, venue_id, description, max_capacity, age_range, internal_notes, meeting_point, colour, bubbles, allow_walk_ins, lead_staff_id, min_staff, staff_ratio, ' + REQUIREMENTS.flatMap(g => g.items.map(i => i.key)).join(', ')

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const shortDate = d => format(parseISO(d), 'EEE d MMM')
const listed = dates => (dates.length > 5 ? [...dates.slice(0, 4), `${dates.length - 4} more`] : dates).join(', ').replace(/, ([^,]*)$/, ' and $1')
// The database's own message for this starts with a code.
const plain = message => String(message || 'That could not be saved. Please try again.').replace(/^COMPLIANCE_EXPIRED:\s*/, '')

/**
 * Planning a session, and changing one: a single page, not steps. What an
 * ordinary session needs is at the top, everything rarer is folded underneath,
 * and it can be saved from anywhere.
 */
export default function SessionWizard({ org, session, bubbleDefs, onCancel, onPublished, onNavigate, onGroupsChanged, initialType, initialTemplate, initialPlan, copyFrom, editSession: editProp, initialStep }) {
  // Held from when it opened: the page behind reloads after a save, and this
  // must not turn from editing one session into creating another.
  const [editSession] = useState(editProp)
  const isEditing = !!editSession?.id
  const editingDraft = isEditing && editSession.status === 'draft'
  const { isDesktop } = useBreakpoint()
  const compact = !isDesktop
  const terms = useTerms()
  const userId = session?.user?.id
  const today = londonDate()
  const draftKey = `ls_session_draft_${org?.id}`

  const [start] = useState(() => {
    const base = emptyForm()
    if (isEditing) return { ...base, ...sessionToForm(editSession) }
    if (initialPlan) return { ...base, ...sessionToForm(initialPlan) }
    if (initialTemplate) return { ...base, ...templateToForm(initialTemplate) }
    if (initialType) return { ...base, session_type: initialType, ...(TYPE_PRESETS[initialType] || {}) }
    return base
  })
  const startsBlank = !isEditing && !initialPlan && !initialTemplate && !copyFrom
  const [draft] = useState(() => {
    if (!startsBlank) return null
    try { const saved = JSON.parse(localStorage.getItem(draftKey)); return saved && worthKeeping(restoreDraft(saved), emptyForm()) ? restoreDraft(saved) : null } catch { return null }
  })
  const [form, setForm] = useState(draft || start)
  const [original, setOriginal] = useState(isEditing ? start : null)
  const [notice, setNotice] = useState(draft ? { kind: 'draft' } : null)
  const [templateId, setTemplateId] = useState(initialTemplate?.id || null)

  const [staff, setStaff] = useState([]), [people, setPeople] = useState([]), [orgForms, setOrgForms] = useState([])
  const [venues, setVenues] = useState([]), [assessments, setAssessments] = useState([]), [templates, setTemplates] = useState([]), [history, setHistory] = useState([])
  const [parts, setParts] = useState(isEditing ? 'loading' : 'ready')

  const [open, setOpen] = useState([])
  const [makingForm, setMakingForm] = useState(false), [leaving, setLeaving] = useState(false)
  const [tried, setTried] = useState(null) // 'draft' | 'live' once a save was refused
  const [saving, setSaving] = useState(null), [error, setError] = useState(''), [done, setDone] = useState(null)
  const [progress, setProgress] = useState(null) // { done, total } while a weekly repeat is saved
  // Whose bank holidays a weekly repeat leaves out (England and Wales unless the organisation is elsewhere).
  const nation = nationFor(org)
  const heading = useRef(null), peopleReady = useRef(null), staffReady = useRef(null), copying = useRef(0), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [done])
  useEffect(() => {
    if (!compact) return
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = before }
  }, [compact])

  // ─── Loading ──────────────────────────────────────────────────
  const loadPeople = useCallback(() => {
    const loading = supabase.from('children').select('id, first_name, last_name, group_name, parent_email, parent_phone').eq('org_id', org.id).eq('active', true).then(({ data, error: e }) => {
      if (e) throw e
      if (alive.current) setPeople(data || [])
      return data || []
    })
    // Forgotten if it fails, so trying again really does try again.
    loading.catch(() => { peopleReady.current = null })
    peopleReady.current = loading
    return loading
  }, [org?.id])
  const loadParts = useCallback(async () => {
    setParts('loading')
    try {
      const loaded = await loadSessionParts(editSession, await (peopleReady.current || loadPeople()))
      if (!alive.current) return
      setForm(f => ({ ...f, ...loaded })); setOriginal(o => ({ ...o, ...loaded })); setParts('ready')
    } catch (e) { if (alive.current) setParts('failed') }
  }, [editSession, loadPeople])

  useEffect(() => {
    if (!org?.id) return
    const rows = (query, use) => query.then(({ data }) => { if (alive.current) use(data || []) })
    const from = (table, columns) => supabase.from(table).select(columns).eq('org_id', org.id)
    // session_assignable_staff() rather than user_profiles: HR can hold staff
    // with no login, who are listed here but cannot be put on a session. It
    // returns a compliance state only, never the DBS or training dates.
    staffReady.current = supabase.rpc('session_assignable_staff').then(({ data }) => {
      const team = (data || []).filter(s => s.is_active).map(s => ({
        id: s.user_id, full_name: s.full_name || 'Unnamed', job_title: s.job_title, assignable: !!s.user_id, compliance: s.compliance, on_leave_today: s.on_leave_today,
      })).sort((a, b) => (b.assignable - a.assignable) || a.full_name.localeCompare(b.full_name))
      if (alive.current) setStaff(team)
      return team.filter(s => s.assignable).map(s => s.id)
    })
    loadPeople()
    rows(from('org_forms', 'id, name').eq('is_active', true), setOrgForms)
    rows(from('venues', '*').eq('is_active', true).order('name'), setVenues)
    // Archived assessments are retired, and templates are where a new one starts.
    rows(from('risk_assessments', RISK_COLUMNS).eq('archived', false).eq('is_template', false).order('created_at', { ascending: false }), setAssessments)
    if (isEditing) loadParts()
    else {
      rows(from('session_templates', '*').order('use_count', { ascending: false }), setTemplates)
      const since = new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10)
      rows(from('sessions', HISTORY).gte('session_date', since).order('session_date', { ascending: false }).limit(1000), data => { setHistory(data); if (copyFrom) startLike(copyFrom, data) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org?.id])

  // You are leading it unless you say otherwise. Only for one being planned:
  // opening an old session with no lead must not make you its lead.
  const leadable = staff.some(s => s.id === userId)
  useEffect(() => {
    if (leadable && (!isEditing || editingDraft)) setForm(f => (f.lead_staff_id ? f : { ...f, lead_staff_id: userId }))
  }, [leadable, isEditing, editingDraft, userId])

  // ─── Starting from an earlier one ─────────────────────────────
  function startLike(source, sessions = history) {
    const filled = { ...emptyForm(), ...sessionToForm(source) }
    const next = withDate(filled, initialPlan?.session_date || nextDateFor(source, sessions))
    setNotice({ kind: 'copy', name: source.title, before: form })
    setForm(f => ({ ...next, lead_staff_id: next.lead_staff_id || f.lead_staff_id })); setTemplateId(null)
    // The people come a moment later. Saving waits for them, and Undo stops them.
    const run = ++copying.current
    setParts('loading')
    Promise.all([peopleReady.current || loadPeople(), staffReady.current]).then(async ([list, team]) => {
      const copied = await partsToCopy(source, list)
      if (!alive.current || run !== copying.current) return
      copied.supporting_staff_ids = copied.supporting_staff_ids.filter(id => team.includes(id))
      // Whoever led it may have left since.
      setForm(f => ({ ...f, ...copied, ...(team.length && !team.includes(f.lead_staff_id) ? { lead_staff_id: team.includes(userId) ? userId : '' } : {}) }))
      setParts('ready')
    }).catch(() => {
      if (!alive.current || run !== copying.current) return
      setParts('ready'); setError('The staff and young people could not be copied. Add them before you create this.')
    })
  }
  const startFromTemplate = t => {
    setNotice({ kind: 'copy', name: t.name, before: form })
    setForm(f => ({ ...f, ...templateToForm(t) })); setTemplateId(t.id)
  }
  const undoStart = () => { copying.current++; setParts('ready'); setError(''); setForm(notice.kind === 'draft' ? start : notice.before); setTemplateId(initialTemplate?.id || null); setNotice(null); if (notice.kind === 'draft') clearDraft() }

  // ─── The draft kept on this device ────────────────────────────
  const clearDraft = () => { try { localStorage.removeItem(draftKey) } catch { /* private mode */ } }
  const keepDraft = useCallback(() => { try { localStorage.setItem(draftKey, JSON.stringify(form)) } catch { /* private mode */ } }, [draftKey, form])
  const touched = !isEditing && worthKeeping(form, notice?.kind === 'draft' ? emptyForm() : start)
  useEffect(() => {
    if (!touched || done) return
    const timer = setTimeout(keepDraft, 800)
    return () => clearTimeout(timer)
  }, [touched, done, keepDraft])

  // ─── Getting around ───────────────────────────────────────────
  const goTo = useCallback((section, focusId) => {
    if (section !== 'essentials') setOpen(o => (o.includes(section) ? o : [...o, section]))
    setTimeout(() => {
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      const target = document.getElementById(focusId) || document.getElementById(`sf-${section}`)
      target?.scrollIntoView?.({ block: focusId ? 'center' : 'start', behavior: still ? 'auto' : 'smooth' })
      if (focusId) target?.focus({ preventScroll: true })
    }, 60)
  }, [])
  // "Add staff" on a Home card, or the risk chip, opens that part of the plan.
  useEffect(() => {
    const section = SECTION_FOR_STEP[initialStep] || initialStep
    if (section && section !== 'essentials') goTo(section)
  }, [initialStep, goTo])

  // ─── What it adds up to ───────────────────────────────────────
  const ids = useMemo(() => expectedIds(form, people), [form, people])
  const expectedPeople = useMemo(() => people.filter(c => ids.includes(c.id)), [people, ids])
  const places = useMemo(() => [...new Set(history.map(s => s.location).filter(Boolean))].slice(0, 30), [history])
  // Nothing counts as missing until it has loaded.
  const todo = useMemo(() => (parts === 'ready' ? stillToDo(form, { staff, assessments, expected: ids.length, past: !!form.session_date && form.session_date < today }) : []), [form, staff, assessments, ids, today, parts])
  const changes = changeLabels(form, original)
  const missing = tried ? missingToSave(form, { draft: tried === 'draft', original: editingDraft && tried === 'live' ? null : original }) : []
  const errors = Object.fromEntries(missing.map(m => [m.field, `This needs ${m.label}.`]))

  const badge = section => { const items = todo.filter(t => t.section === section); return items.length ? { text: items.length === 1 ? items[0].label.length < 26 && !compact ? items[0].label : 'To do' : `${items.length} to do`, urgent: items[0].urgent } : null }
  const onTeam = form.supporting_staff_ids.filter(id => id !== form.lead_staff_id).length
  const volunteers = form.volunteer_slots.reduce((n, v) => n + (parseInt(v.spaces_required, 10) || 0), 0)
  const asked = REQUIREMENTS.flatMap(g => g.items).filter(i => form[i.key]).map(i => i.short)
  const limit = parseInt(form.max_capacity, 10)
  const summaries = {
    team: [onTeam ? `${onTeam} more on the team` : 'Just the lead', volunteers && plural(volunteers, 'volunteer place', 'volunteer places')].filter(Boolean).join(', '),
    safety: asked.length ? asked.join(', ') : 'Nothing asked for',
    forms: form.form_ids.length ? `${plural(form.form_ids.length, 'form', 'forms')} attached` : 'Consent, information and anything else to send',
    notes: [limit > 0 && `Limit ${limit}`, form.age_range && `Ages ${form.age_range}`, form.meeting_point, plural(form.outcome_areas.length, 'outcome', 'outcomes'), form.internal_notes && 'Staff notes'].filter(x => x && x !== '0 outcomes').join(', ') || 'Limit on numbers, ages, meeting point, purpose',
  }

  // ─── Saving ───────────────────────────────────────────────────
  const refuse = (status, list) => {
    setTried(status === 'draft' ? 'draft' : 'live')
    goTo(list[0].section, `sf-${list[0].field}`)
  }

  const saveEdit = async status => {
    const blocked = missingToSave(form, { draft: status === 'draft' || (editingDraft && !status), original: status ? null : original })
    if (blocked.length) return refuse(status, blocked)
    setSaving(status || 'edit'); setError('')
    const result = await saveSessionChanges({ org, sessionId: editSession.id, form, original, children: people, status, userId })
    if (result.error) { setSaving(null); setError(plain(result.error.message)); return }
    const saved = { ...editSession, ...result.columns }
    if (result.problems.length) {
      // The rest is in. Read back what was saved, so trying again only repeats what failed.
      const fresh = await loadSessionParts(saved, people).catch(() => null)
      setOriginal(o => ({ ...o, ...sessionToForm(saved), ...fresh }))
      if (fresh) setForm(f => ({ ...f, ...Object.fromEntries(result.saved.filter(k => k in fresh).map(k => [k, fresh[k]])) }))
      setSaving(null); setError(`Saved, apart from ${result.problems.join(' and ')}. You may not have edit access to that.`)
      if (onPublished) onPublished(saved)
      return
    }
    // notify_session_created_or_edited tells the staff booked on it when the
    // date, time or place moves. Say so, so nobody texts them as well.
    const moved = ['session_date', 'end_date', 'start_time', 'end_time', 'location', 'meeting_point'].some(k => k in result.columns)
    const booked = new Set([form.lead_staff_id, ...form.supporting_staff_ids].filter(id => id && id !== userId)).size
    const said = status === 'ready' || status === 'scheduled' ? `${form.title} is ready to run.` : `${form.title} is saved.`
    if (onPublished) onPublished(saved, moved && booked && !editingDraft ? `${said} The ${booked === 1 ? 'other person' : `${booked} others`} booked on it ${booked === 1 ? 'has' : 'have'} been told.` : said)
    onCancel()
  }

  // A weekly repeat is one call per date, and the dates share a series id so
  // the team is told about the series once (create_session_in_series).
  const saveDates = async (status, dates, series) => {
    setProgress(dates.length > 1 ? { done: 0, total: dates.length } : null)
    const result = await createSessions(form, status, dates, series, n => { if (alive.current) setProgress({ done: n, total: dates.length }) })
    setProgress(null)
    return result
  }

  const create = async status => {
    const blocked = missingToSave(form, { draft: status === 'draft' })
    if (blocked.length) return refuse(status, blocked)
    const dates = plannedDates(form, nation)
    if (!dates.length) { setError('None of the days picked come before the end date. Pick a later one.'); goTo('essentials', 'sf-repeat_until'); return }
    const skipped = form.repeat_keep_holidays ? [] : repeatHolidays(form, nation)
    setSaving(status); setError('')
    const series = dates.length > 1 ? newSeriesId() : null
    const { made, missed } = await saveDates(status, dates, series)
    if (!made.length) { setSaving(null); setError(plain(missed[0]?.message)); return }
    clearDraft()
    const used = templates.find(t => t.id === templateId)
    if (used) supabase.from('session_templates').update({ use_count: (used.use_count || 0) + 1, last_used_at: new Date().toISOString() }).eq('id', templateId).then(() => {})
    setSaving(null); setDone({ sessions: made, dates, missed, series, status, skipped })
    setHistory(h => [...made, ...h])
    if (onPublished) onPublished(made[0])
  }

  // Only the dates that were missed, into the same series.
  const retryMissed = async () => {
    if (saving || !done?.missed.length) return
    setSaving(done.status)
    const { made, missed } = await saveDates(done.status, done.missed.map(m => m.date), done.series)
    if (!alive.current) return
    setSaving(null)
    setDone(d => ({ ...d, sessions: [...d.sessions, ...made].sort((a, b) => String(a.session_date).localeCompare(String(b.session_date))), missed }))
    setHistory(h => [...made, ...h])
    if (made.length && onPublished) onPublished(made[0])
  }

  const run = async (save, status) => {
    if (saving) return
    try { await save(status) } catch (e) { setSaving(null); setError(plain(e?.message)) }
  }
  const copyingPeople = !isEditing && parts === 'loading'
  const live = form.still_planning ? 'scheduled' : 'ready'

  const close = () => {
    if (isEditing && changes.length) { setLeaving(true); return }
    if (!isEditing && !done && touched) keepDraft()
    onCancel()
  }
  const screen = content => (compact ? createPortal(content, document.body) : content)
  const shell = `sf ${compact ? 'sf--full' : ''}`

  // ─── Planned ──────────────────────────────────────────────────
  if (done) {
    const s = done.sessions[0], isToday = s.session_date === today, isDraft = done.status === 'draft'
    const weekly = done.dates.length > 1
    const assessment = assessments.find(r => r.id === form.pending_risk_assessment_id)
    const again = nextDateFor(s, history)
    const planAgain = () => { setForm(f => withDate({ ...f, form_ids: [] }, again)); setDone(null); setTried(null); setNotice(null); setOpen([]) }
    const times = form.start_time ? `${hhmm(form.start_time)}${form.end_time ? `–${hhmm(form.end_time)}` : ''}${form.location ? ` at ${form.location}` : ''}.` : form.location ? `At ${form.location}.` : ''
    const series = weekly && `${done.missed.length ? `Created ${done.sessions.length} of ${done.dates.length} ${terms.sessions}` : `${done.sessions.length} ${terms.sessions} planned`}${repeatPhrase(done.dates)}.`
    const missedReason = done.missed[0]?.message
    const leftOut = done.skipped?.length ? `Left out for bank holidays: ${listed(done.skipped.map(d => shortDate(d).replace(/ /g, '\u00a0')))}.` : ''
    return screen(
      <div className={`${shell} sf-done`}><div>
        <div className="sf-tick"><Icon name="✓" /></div>
        <h1 ref={heading} tabIndex={-1}>{s.title}</h1>
        <p>{weekly
          ? [series, isDraft ? 'They’re in Drafts for when you’re ready to finish them.' : times, leftOut].filter(Boolean).join(' ')
          : isDraft ? 'Saved in Drafts for when you’re ready to finish it.' : `${whenLine(form)}${form.location ? ` at ${form.location}` : ''}. The register is ready.`}</p>
        {done.missed.length > 0 && <div className="sf-note sf-note--warn" role="alert" style={{ marginBottom: 22, textAlign: 'left' }}>
          <span>{listed(done.missed.map(m => shortDate(m.date)))} {done.missed.length === 1 ? 'was' : 'were'} not saved{missedReason ? `: ${plain(missedReason)}` : '.'}</span>
          <button type="button" className="sf-link" style={{ minHeight: 44, color: 'inherit', textDecoration: 'underline' }} disabled={!!saving} onClick={retryMissed}>{saving ? 'Trying again…' : 'Try again'}</button>
        </div>}
        <nav>
          {isToday && !isDraft && onNavigate && <button className="sf-btn sf-btn--main" onClick={() => onNavigate('registers', { sessionId: s.id, returnTo: 'planner' })}>Open register</button>}
          <button className={`sf-btn ${isToday && !isDraft ? '' : 'sf-btn--main'}`} onClick={onCancel}>Back to {terms.sessions}</button>
          {!isDraft && !weekly && <button className="sf-btn" onClick={planAgain}>Plan the next one for {format(parseISO(again), 'EEE d MMM')}</button>}
          {!isDraft && onNavigate && assessment && riskStateLabel(assessment).state !== 'ready' && <button className="sf-btn" onClick={() => onNavigate('risk_assessments', { openAssessmentId: assessment.id })}>Finish the risk assessment</button>}
        </nav>
      </div></div>)
  }

  if (makingForm) {
    const made = async created => {
      setMakingForm(false)
      if (!created?.id) return
      // Read back rather than trusting the builder's copy.
      const { data } = await supabase.from('org_forms').select('id, name').eq('id', created.id).eq('org_id', org.id).maybeSingle()
      const row = data || created
      setOrgForms(list => [...list.filter(f => f.id !== row.id), row])
      setForm(f => ({ ...f, form_ids: [...new Set([...f.form_ids, row.id])] }))
    }
    return screen(<div className={shell}><div className="sf-body"><FormBuilder org={org} initial={null} onSave={made} onCancel={() => setMakingForm(false)} /></div></div>)
  }

  // ─── The page ─────────────────────────────────────────────────
  const typed = form.title.trim().toLowerCase()
  const match = name => !typed || String(name || '').toLowerCase().includes(typed)
  const usual = !isEditing && !notice ? [
    ...templates.filter(t => match(t.name)).slice(0, 4).map(t => ({ key: t.id, name: t.name, about: `Template${t.start_time ? `, ${hhmm(t.start_time)}` : ''}`, pick: () => startFromTemplate(t) })),
    ...earlierPlans(history).filter(p => match(p.source.title) && !templates.some(t => t.name === p.source.title)).map(({ source }) => ({
      key: source.id, name: source.title, about: [`${format(parseISO(source.session_date), 'EEE')} ${hhmm(source.start_time)}`, source.location].filter(Boolean).join(', '), pick: () => startLike(source),
    })),
  ] : []
  const startFrom = <>
    {usual.length > 0 && <div role="group" aria-labelledby="sf-again" style={{ marginTop: 14 }}>
      <span id="sf-again" className="sf-label">Same as before? <small>Fills in the rest</small></span>
      <div className="sf-again-row">{usual.map(u => <button key={u.key} type="button" className="sf-again" onClick={u.pick}><strong>{u.name}</strong><span>{u.about}</span></button>)}</div>
    </div>}
    {notice && <div className={`sf-note ${notice.kind === 'draft' ? 'sf-note--info' : ''}`} role="status" style={{ marginTop: 12 }}>
      <span>{notice.kind === 'draft' ? 'This is what you were planning last time.' : `Filled in from ${notice.name}. Check the date.`}</span>
      <button type="button" className="sf-link" style={{ minHeight: 44, color: 'inherit', textDecoration: 'underline' }} onClick={undoStart}>{notice.kind === 'draft' ? 'Start again' : 'Undo'}</button>
    </div>}
  </>

  const todoList = todo.length > 0 && <div className="sf-todo">
    <h2>Before the day</h2>
    <ul>{todo.map(t => <li key={t.label}><button type="button" onClick={() => goTo(t.section, t.focus)}><i data-urgent={t.urgent || undefined} />{t.label}</button></li>)}</ul>
  </div>
  const lead = staff.find(s => s.id === form.lead_staff_id)?.full_name
  const dates = isEditing ? [] : plannedDates(form, nation)
  const many = dates.length > 1
  const savingLabel = progress ? `Saving ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : 'Saving…'
  const fold = (id, icon, title, children, needsParts = true) => (
    <Fold id={id} icon={icon} title={title} open={open.includes(id)} onToggle={() => setOpen(o => (o.includes(id) ? o.filter(x => x !== id) : [...o, id]))}
      summary={parts === 'loading' ? 'Loading…' : summaries[id]} badge={badge(id)}>
      {needsParts && parts !== 'ready' ? parts === 'loading' ? <p className="sf-hint">Loading…</p> : <button type="button" className="sf-btn" onClick={loadParts}>Couldn’t load this. Try again</button> : children}
    </Fold>
  )

  return screen(
    <div className={shell}>
      <header className="sf-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 ref={heading} tabIndex={-1}>{isEditing ? `Edit ${editSession.title}` : `New ${terms.session}`}</h1>
          {isEditing && <p>{whenLine({ ...emptyForm(), ...sessionToForm(editSession) })}{editSession.location ? ` · ${editSession.location}` : ''}</p>}
        </div>
        <button className="sf-btn sf-btn--plain" onClick={close} disabled={!!saving}>Close</button>
      </header>

      <div className="sf-body"><div className="sf-cols">
        <div className="sf-main">
          {parts === 'failed' && <div className="sf-note sf-note--warn" role="status"><span>Some of this session couldn’t be loaded. What’s there is safe, and you can still change the rest.</span><button type="button" className="sf-link" style={{ color: 'inherit' }} onClick={loadParts}>Try again</button></div>}
          <Essentials form={form} setForm={setForm} errors={errors} startFrom={startFrom} isEditing={isEditing} venues={venues} places={places} staff={staff} people={people}
            groups={bubbleDefs || []} expected={ids.length} org={org} onGroupsChanged={onGroupsChanged} locked={parts !== 'ready'} />
          {fold('team', '👥', 'Staff and volunteers', <Team form={form} setForm={setForm} staff={staff} />)}
          {fold('safety', '🛡️', 'Safety', <Safety form={form} setForm={setForm} org={org} assessments={assessments} userId={userId} onCreated={ra => setAssessments(list => [ra, ...list])} />)}
          {fold('forms', '📎', 'Forms for parents', <FormsToSend form={form} setForm={setForm} orgForms={orgForms} org={org} expected={expectedPeople} onMake={() => setMakingForm(true)} />)}
          {fold('notes', '📝', 'Notes and limits', <Notes form={form} setForm={setForm} canPlan={!isEditing || editingDraft} />)}
          {compact && todoList && <div className="sf-card">{todoList}</div>}
        </div>
        {!compact && <aside className="sf-side sf-card">
          <ul className="sf-facts" style={todoList ? undefined : { margin: 0, padding: 0, border: 0 }}>
            <li><strong>{form.title || `New ${terms.session}`}</strong></li>
            <li><Icon name="📅" /><span>{whenLine(form)}{many && <><br />{dates.length} in all{repeatPhrase(dates)}</>}</span></li>
            <li><Icon name="📍" /><span>{form.location || 'No place yet'}</span></li>
            <li><Icon name="👤" /><span>{lead ? `Led by ${lead}` : 'No lead yet'}</span></li>
            {parts === 'ready' && <li><Icon name="👥" /><span>{ids.length ? `${ids.length} expected${limit > 0 ? ` of ${limit}` : ''}` : form.allow_walk_ins ? 'Open to walk-ins' : 'Nobody expected yet'}</span></li>}
          </ul>
          {todoList}
        </aside>}
      </div></div>

      <footer className="sf-foot">
        {error && <div role="alert">{error}</div>}
        {many && !leaving && <p className="sf-foot-note">{dates.length} {terms.sessions}{repeatPhrase(dates)}</p>}
        {leaving ? <div className="sf-foot-row">
          <p>Leave without saving your changes?</p>
          <button className="sf-btn" onClick={onCancel}>Leave</button>
          <button className="sf-btn sf-btn--main" onClick={() => setLeaving(false)}>Stay</button>
        </div> : <div className="sf-foot-row">
          {isEditing && !editingDraft ? <>
            <p role="status">{changes.length ? `Changed: ${changes.join(', ')}` : 'No changes yet'}</p>
            <button className="sf-btn sf-btn--main" disabled={!changes.length || !!saving} onClick={() => run(saveEdit)}>{saving ? 'Saving…' : 'Save changes'}</button>
          </> : <>
            {!compact && <p>{touched && 'Kept on this device as you go'}</p>}
            <button className="sf-btn" disabled={!!saving || copyingPeople} onClick={() => run(isEditing ? saveEdit : create, 'draft')}>{saving === 'draft' ? savingLabel : many ? `Save ${dates.length} drafts` : 'Save draft'}</button>
            <button className="sf-btn sf-btn--main sf-btn--grow" disabled={!!saving || copyingPeople} onClick={() => run(isEditing ? saveEdit : create, live)}>{saving && saving !== 'draft' ? savingLabel : many ? `Create ${dates.length} ${terms.sessions}` : `${isEditing ? 'Publish' : 'Create'} ${terms.session}`}</button>
          </>}
        </div>}
      </footer>
    </div>)
}

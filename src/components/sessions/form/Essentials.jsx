import React, { useState } from 'react'
import { addDays, format, parseISO } from 'date-fns'
import Icon from '../../../lib/icons'
import { useTerms } from '../../../context/OrgContext'
import { GroupsQuickSetupModal } from '../../registers/Registers'
import { Check, Chip, Field, toggled } from './parts'
import {
  REQUIREMENTS, SESSION_TYPES, TYPE_PRESETS, WEEK, canRepeat, canSpanDays, defaultUntil, durationLabel, endDateFor, isOvernight, lastRepeat,
  plannedDates, repeatCut, repeatDays, repeatHolidays, repeatPhrase, repeatSkip, withDate, withStart, withType,
} from '../../../lib/sessionForm'
import { NATIONS, nationFor } from '../../../lib/bankHolidays'

const COMMON = ['activity', 'sports', 'workshop', 'trip']

function Kind({ form, setForm, isEditing }) {
  const [all, setAll] = useState(false)
  const [picked, setPicked] = useState(false)
  const shown = SESSION_TYPES.filter(t => all || COMMON.includes(t.key) || t.key === form.session_type)
  const pick = key => {
    setPicked(true)
    // On a saved session the usual extras are added; nothing already asked for is dropped.
    const extras = Object.fromEntries(Object.entries(TYPE_PRESETS[key] || {}).filter(([, on]) => on))
    setForm(f => (isEditing ? { ...f, session_type: key, ...extras } : withType(f, key)))
  }
  const added = REQUIREMENTS.flatMap(g => g.items).filter(i => TYPE_PRESETS[form.session_type]?.[i.key])
  return (
    <div role="group" aria-labelledby="sf-kind">
      <span id="sf-kind" className="sf-label">Type</span>
      <div className="sf-chips">
        {shown.map(t => <Chip key={t.key} on={form.session_type === t.key} onClick={() => pick(t.key)}><Icon name={t.icon} />{t.short}</Chip>)}
        {!all && <button type="button" className="sf-chip sf-chip--add" onClick={() => setAll(true)}>More types</button>}
      </div>
      {picked && added.length > 0 && <p className="sf-hint" role="status">Switched on what this usually needs: {added.map(i => i.short.toLowerCase()).join(', ')}.</p>}
    </div>
  )
}

/** A weekly club planned in one go: the same session on the days picked, every week until a date. */
function Repeat({ form, setForm, org }) {
  const terms = useTerms()
  if (!canRepeat(form)) return null
  // Bank holidays are left out unless kept: Christmas Day is not a club night.
  const nation = nationFor(org)
  const dates = plannedDates(form, nation)
  const days = repeatDays(form)
  const holidays = repeatHolidays(form, nation)
  const toggle = () => setForm(f => ({ ...f, repeat_weekly: !f.repeat_weekly, repeat_until: f.repeat_until > f.session_date ? f.repeat_until : defaultUntil(f.session_date) }))
  // One day always stays on: a repeat with no days would make nothing.
  const pick = n => setForm(f => { const next = toggled(repeatDays(f), n); return next.length ? { ...f, repeat_days: next } : f })
  const on = d => format(parseISO(d), 'EEE d\u00a0MMM')
  // "Fri 25 Dec" never splits across lines.
  const whole = d => format(parseISO(d), 'EEE\u00a0d\u00a0MMM')
  const named = list => {
    const parts = list.length > 5 ? [...list.slice(0, 4).map(whole), `${list.length - 4} more`] : list.map(whole)
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]
  }
  return (
    <div className="sf-repeat">
      <Check checked={form.repeat_weekly} onChange={toggle}><span>Repeat every week</span></Check>
      {form.repeat_weekly && <>
        <div className="sf-repeat-days" role="group" aria-labelledby="sf-repeat-days">
          <span id="sf-repeat-days" className="sf-label">Days</span>
          <div className="sf-days">
            {WEEK.map(w => <Chip key={w.n} on={days.includes(w.n)} aria-label={w.long} onClick={() => pick(w.n)}>{w.short}</Chip>)}
          </div>
        </div>
        <div className="sf-row sf-row--pair">
          <Field id="sf-repeat_until" type="date" label="Until" min={format(addDays(parseISO(form.session_date), 1), 'yyyy-MM-dd')} max={lastRepeat(form.session_date)}
            value={form.repeat_until} aria-describedby="sf-repeat-count" onChange={e => setForm(f => ({ ...f, repeat_until: e.target.value }))} />
        </div>
        <p id="sf-repeat-count" className="sf-hint" role="status">
          {dates.length > 1 ? <>
            <strong>{dates.length} {terms.sessions}</strong>{repeatPhrase(dates)}.
            {dates[0] !== form.session_date && ` The first is on ${on(dates[0])}.`}
            {repeatCut(dates, form.repeat_until, days, repeatSkip(form, nation)) && ' That’s the most in one go.'}
          </> : dates.length ? `Only one ${terms.session} fits. Pick a later end date.` : 'None of those days come before the end date. Pick a later one.'}
          {holidays.length > 0 && ` ${form.repeat_keep_holidays ? 'Includes' : 'Leaves out'} ${named(holidays)}: ${holidays.length === 1 ? 'a bank holiday' : 'bank holidays'} in ${NATIONS[nation]}.`}
        </p>
        {holidays.length > 0 && <Check checked={!!form.repeat_keep_holidays} onChange={() => setForm(f => ({ ...f, repeat_keep_holidays: !f.repeat_keep_holidays }))}><span>Keep bank holidays</span></Check>}
      </>}
    </div>
  )
}

function Place({ form, setForm, venues, places }) {
  const [oneOff, setOneOff] = useState(false)
  const known = venues.find(v => v.id === form.venue_id) || venues.find(v => v.name === form.location)
  if (!venues.length || oneOff || (form.location && !known)) {
    return (
      <div>
        <Field id="sf-location" label="Where" value={form.location} placeholder="e.g. Riverside Park" list="sf-places" autoComplete="off"
          onChange={e => setForm(f => ({ ...f, location: e.target.value, venue_id: null }))} />
        <datalist id="sf-places">{places.map(p => <option key={p} value={p} />)}</datalist>
        {venues.length > 0 && <button type="button" className="sf-link" onClick={() => { setOneOff(false); setForm(f => ({ ...f, location: '', venue_id: null })) }}>Choose a saved venue</button>}
      </div>
    )
  }
  return (
    <div>
      <Field id="sf-location" as="select" label="Where" value={known?.id || ''} onChange={e => {
        const v = venues.find(x => x.id === e.target.value)
        setForm(f => ({ ...f, venue_id: v?.id || null, location: v?.name || '', meeting_point: v?.default_meeting_point || f.meeting_point }))
      }}>
        <option value="">Choose a venue</option>
        {venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
      </Field>
      <button type="button" className="sf-link" onClick={() => { setOneOff(true); setForm(f => ({ ...f, location: '', venue_id: null })) }}>Somewhere else</button>
    </div>
  )
}

function Lead({ form, setForm, staff, error }) {
  const people = staff.filter(s => s.assignable)
  const gone = form.lead_staff_id && staff.length > 0 && !people.some(s => s.id === form.lead_staff_id)
  return (
    <Field id="sf-lead_staff_id" as="select" label="Led by" value={form.lead_staff_id} error={error} onChange={e => setForm(f => ({ ...f, lead_staff_id: e.target.value }))}>
      <option value="">Choose who’s leading</option>
      {gone && <option value={form.lead_staff_id}>Someone no longer on the team</option>}
      {people.map(s => <option key={s.id} value={s.id}>{s.full_name}{s.compliance === 'expired' ? ' (checks expired)' : ''}</option>)}
    </Field>
  )
}

function WhoIsComing({ form, setForm, people, groups, expected, org, onGroupsChanged, locked }) {
  const terms = useTerms()
  const [picking, setPicking] = useState(false), [search, setSearch] = useState(''), [groupSetup, setGroupSetup] = useState(false)
  const q = search.trim().toLowerCase()
  const shown = q ? people.filter(c => `${c.first_name} ${c.last_name} ${c.group_name || ''}`.toLowerCase().includes(q)) : people
  const inGroup = c => form.bubbles.includes(c.group_name)
  const free = shown.filter(c => !inGroup(c)).map(c => c.id)
  const allPicked = free.length > 0 && free.every(id => form.child_ids.includes(id))
  // A group that has since been renamed still belongs to this session.
  const chips = [...groups, ...form.bubbles.filter(b => !groups.some(g => g.label === b)).map(b => ({ key: b, label: b }))]
  return (
    <div role="group" aria-labelledby="sf-who">
      <span id="sf-who" className="sf-label">Who’s coming {expected > 0 && <small>{expected} expected</small>}</span>
      {locked ? <p className="sf-hint">Loading the register…</p> : <div className="sf-chips">
        {chips.map(g => <Chip key={g.key} on={form.bubbles.includes(g.label)} onClick={() => setForm(f => ({ ...f, bubbles: toggled(f.bubbles, g.label) }))}>{g.color && <span className="sf-dot" style={{ background: g.color }} />}{g.label}</Chip>)}
        <Chip on={form.allow_walk_ins} onClick={() => setForm(f => ({ ...f, allow_walk_ins: !f.allow_walk_ins }))}>Walk-ins</Chip>
        <button type="button" className="sf-chip sf-chip--add" aria-expanded={picking} onClick={() => setPicking(v => !v)}>{picking ? 'Done' : form.child_ids.length ? `${form.child_ids.length} by name` : 'Add by name'}</button>
      </div>}
      {!locked && !picking && !form.bubbles.length && !form.child_ids.length && (
        <p className="sf-hint">{chips.length ? `Pick a group and everyone in it goes on the register. ` : ''}Walk-ins lets you add people on the day; you can also add {terms.people} by name.</p>
      )}
      {picking && !locked && (
        <div className="sf-pop" style={{ marginTop: 10 }}>
          {people.length > 8 && <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input className="sf-input" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Name or group" aria-label={`Search ${terms.people}`} />
            <button type="button" className="sf-btn" style={{ whiteSpace: 'nowrap' }} disabled={!free.length}
              onClick={() => setForm(f => ({ ...f, child_ids: allPicked ? f.child_ids.filter(id => !free.includes(id)) : [...new Set([...f.child_ids, ...free])] }))}>{allPicked ? 'Clear' : q ? `Add ${free.length}` : 'Add all'}</button>
          </div>}
          <div className="sf-list">
            {shown.map(c => <Check key={c.id} checked={inGroup(c) || form.child_ids.includes(c.id)} disabled={inGroup(c)} onChange={() => setForm(f => ({ ...f, child_ids: toggled(f.child_ids, c.id) }))}>
              <span>{c.first_name} {c.last_name} {c.group_name && <small>{inGroup(c) ? `coming with ${c.group_name}` : c.group_name}</small>}</span>
            </Check>)}
            {!shown.length && <p className="sf-hint" style={{ padding: 10, margin: 0 }}>{people.length ? 'Nobody matches that.' : `No ${terms.people} added yet.`}</p>}
          </div>
          <button type="button" className="sf-link" onClick={() => setGroupSetup(true)}>Set up groups</button>
        </div>
      )}
      {groupSetup && <GroupsQuickSetupModal org={org} initialGroups={groups.map(g => ({ id: g.key, label: g.label, color: g.color }))} onClose={() => setGroupSetup(false)} onSaved={() => { setGroupSetup(false); if (onGroupsChanged) onGroupsChanged() }} />}
    </div>
  )
}

/** What, when, where and who: enough to plan an ordinary session. */
export default function Essentials({ form, setForm, errors, startFrom, isEditing, venues, places, staff, people, groups, expected, org, onGroupsChanged, locked }) {
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const length = durationLabel(form)
  return (
    <section id="sf-essentials" className="sf-card sf-fields">
      {!isEditing && <p className="sf-hint" style={{ margin: 0 }}>Only a name, date and times are needed. Everything else can be added now or later, and the register is ready on the day.</p>}
      <div>
        <Field id="sf-title" label="Name" className="sf-input--title" value={form.title} error={errors.title} placeholder="e.g. Friday youth night" autoComplete="off" enterKeyHint="next" onChange={e => set('title', e.target.value)} />
        {startFrom}
      </div>
      <Kind form={form} setForm={setForm} isEditing={isEditing} />
      <div>
        <div className={`sf-row sf-row--when ${canSpanDays(form) ? 'sf-row--days' : ''}`}>
          <Field id="sf-session_date" type="date" label={canSpanDays(form) ? 'First day' : 'Date'} value={form.session_date} error={errors.session_date} onChange={e => setForm(f => withDate(f, e.target.value))} />
          {canSpanDays(form) && <Field type="date" label="Last day" min={form.session_date} value={endDateFor(form) || ''} onChange={e => set('end_date', e.target.value)} />}
          <Field id="sf-start_time" type="time" label="Starts" value={form.start_time} error={errors.start_time} onChange={e => setForm(f => withStart(f, e.target.value))} />
          <Field id="sf-end_time" type="time" label="Ends" value={form.end_time} error={errors.end_time} onChange={e => set('end_time', e.target.value)} />
        </div>
        {isOvernight(form) && !(canSpanDays(form) && form.end_date > form.session_date)
          ? <p className="sf-hint" role="status" style={{ color: 'var(--warn-text)' }}>Finishes the next day, after {length}. Check the times if that’s not right.</p>
          : form.start_time && form.start_time === form.end_time && endDateFor(form) === form.session_date && <p className="sf-hint" style={{ color: 'var(--warn-text)' }}>It starts and ends at the same time.</p>}
        {!isEditing && <Repeat form={form} setForm={setForm} org={org} />}
      </div>
      <div className="sf-row">
        <Place form={form} setForm={setForm} venues={venues} places={places} />
        <Lead form={form} setForm={setForm} staff={staff} error={errors.lead_staff_id} />
      </div>
      <WhoIsComing form={form} setForm={setForm} people={people} groups={groups} expected={expected} org={org} onGroupsChanged={onGroupsChanged} locked={locked} />
    </section>
  )
}

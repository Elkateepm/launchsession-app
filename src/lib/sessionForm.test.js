import {
  addedByName, canRepeat, changeLabels, changedColumns, earlierPlans, emptyForm, endDateFor, expectedIds, missingToSave, nextDateFor,
  restoreDraft, sessionToForm, stillToDo, templateToForm, whenLine, withDate, withStart, withType, worthKeeping,
  defaultUntil, lastWeekly, plannedDates, weeklyDates,
} from './sessionForm'

const today = '2026-12-03' // a Thursday
const blank = () => emptyForm(today)
// How most sessions look in the database: no capacity, and often no lead.
const bare = { id: 's1', title: 'Friday Youth Night', session_date: '2026-12-04', end_date: '2026-12-04', start_time: '17:30:00', end_time: '19:30:00', location: null, max_capacity: null, lead_staff_id: null, bubbles: null, sign_out_required: true }
const editing = row => ({ ...blank(), ...sessionToForm(row) })

describe('what a save insists on', () => {
  test('a new session needs a name, a date, times and a lead, and nothing else', () => {
    const form = { ...blank(), title: '', session_date: '', start_time: '', end_time: '' }
    expect(missingToSave(form).map(m => m.field)).toEqual(['title', 'session_date', 'start_time', 'end_time', 'lead_staff_id'])
    expect(missingToSave({ ...blank(), title: 'Football', lead_staff_id: 'u1' })).toEqual([])
  })
  test('a draft needs only a name and a date', () => {
    expect(missingToSave(blank(), { draft: true }).map(m => m.field)).toEqual(['title'])
  })
  test('an existing session is never blocked by something it never had', () => {
    const original = editing(bare)
    expect(missingToSave({ ...original, title: 'Youth Night' }, { original })).toEqual([])
  })
  test('but taking the lead away from a session that had one is refused', () => {
    const original = editing({ ...bare, lead_staff_id: 'u1' })
    expect(missingToSave({ ...original, lead_staff_id: '' }, { original }).map(m => m.field)).toEqual(['lead_staff_id'])
  })
})

describe('what is saved', () => {
  test('only what was changed, so a change of name does not rewrite the times', () => {
    const original = editing(bare)
    expect(changedColumns(original, original)).toEqual({})
    expect(changedColumns({ ...original, title: 'Youth Night ' }, original)).toEqual({ title: 'Youth Night' })
    expect(changedColumns({ ...original, max_capacity: '24' }, original)).toEqual({ max_capacity: 24 })
  })
  test('names what changed', () => {
    const original = editing(bare)
    expect(changeLabels({ ...original, start_time: '18:00', form_ids: ['f1'] }, original)).toEqual(['time', 'forms'])
  })
  test('a starting point that never mentions sign-out leaves it switched on', () => {
    expect({ ...blank(), ...sessionToForm({ session_date: '2026-12-10', session_type: 'activity' }) }).toMatchObject({ sign_out_required: true, reflection_required: true, start_time: '09:00' })
    expect({ ...blank(), ...templateToForm({ title: 'Football', start_time: null, sign_out_required: null }) }).toMatchObject({ title: 'Football', sign_out_required: true, start_time: '09:00' })
  })
})

describe('dates and times', () => {
  test('the end date follows the date instead of staying where it started', () => {
    expect(endDateFor(withDate(blank(), '2027-02-01'))).toBe('2027-02-01')
  })
  test('moving a residential keeps it as long as it was', () => {
    const trip = { ...blank(), session_type: 'residential', session_date: '2026-12-04', end_date: '2026-12-06' }
    expect(endDateFor(withDate(trip, '2026-12-11'))).toBe('2026-12-13')
    expect(whenLine(trip)).toBe('Fri 4 Dec to Sun 6 Dec, 09:00–11:00')
  })
  test('a session past midnight ends the next day', () => {
    expect(endDateFor({ ...blank(), session_date: '2026-12-04', start_time: '20:00', end_time: '01:00' })).toBe('2026-12-05')
  })
  test('moving the start keeps the length', () => {
    expect(withStart(blank(), '17:30').end_time).toBe('19:30')
  })
  test('times are shown without seconds', () => {
    expect(whenLine(editing(bare))).toBe('Fri 4 Dec, 17:30–19:30')
  })
})

describe('type', () => {
  test('a trip brings its requirements, and changing your mind takes them off again', () => {
    const trip = withType(blank(), 'trip')
    expect(trip).toMatchObject({ risk_assessment_required: true, consent_required: true })
    expect(withType(trip, 'activity')).toMatchObject({ risk_assessment_required: false, consent_required: false, sign_out_required: true })
  })
})

describe('who is coming', () => {
  const people = [{ id: 'a', group_name: 'Juniors' }, { id: 'b', group_name: 'Juniors' }, { id: 'c', group_name: 'Teens' }]
  test('groups and people added by name count together, once each', () => {
    expect(expectedIds({ bubbles: ['Juniors'], child_ids: ['b', 'c'] }, people)).toEqual(['a', 'b', 'c'])
  })
  test('a saved register splits back into group and by name, keeping people who have left', () => {
    expect(addedByName(['a', 'c', 'left'], ['Juniors'], people)).toEqual(['c', 'left'])
  })
})

describe('starting from an earlier one', () => {
  const week = (id, date, extra) => ({ id, title: 'Friday Youth Night', session_date: date, status: 'scheduled', ...extra })
  test('the next one lands on the same day of the week, past those already planned', () => {
    const planned = [week('1', '2026-11-27'), week('2', '2026-12-04'), week('3', '2026-12-11')]
    expect(nextDateFor(planned[0], planned, today)).toBe('2026-12-18')
    expect(nextDateFor(planned[0], [planned[0], week('2', '2026-12-04', { status: 'cancelled' })], today)).toBe('2026-12-04')
  })
  test('offers each plan once, the most used first, from its latest run', () => {
    const plans = earlierPlans([week('1', '2026-11-20'), week('2', '2026-11-27'), { id: '3', title: 'One-off', session_date: '2026-11-30' }, week('4', '2026-12-30', { status: 'draft' })])
    expect(plans.map(p => [p.source.id, p.times])).toEqual([['2', 2], ['3', 1]])
  })
})

describe('the draft kept on this device', () => {
  test('an untouched page is not worth keeping', () => {
    expect(worthKeeping({ ...blank(), lead_staff_id: 'u1' }, blank())).toBe(false)
    expect(worthKeeping({ ...blank(), title: 'F' }, blank())).toBe(true)
  })
  test('an old draft moves out of the past and drops what the old form had hidden', () => {
    const draft = restoreDraft({ title: 'Football', session_date: '2026-11-01', end_date: '2026-11-01', participant_mode: 'group', bubbles: ['Juniors'], child_ids: ['x'] }, today)
    expect(draft).toMatchObject({ title: 'Football', session_date: '2026-12-04', end_date: '2026-12-04', bubbles: ['Juniors'], child_ids: [] })
    expect(draft.participant_mode).toBeUndefined()
  })
})

describe('before the day', () => {
  const ready = { ...emptyForm(), title: 'Football', lead_staff_id: 'u1', location: 'Hall' }
  const labels = (form, ctx) => stillToDo(form, { expected: 3, ...ctx }).map(t => t.label)
  test('an ordinary session has nothing left to do, with no capacity set', () => {
    expect(labels(ready)).toEqual([])
  })
  test('what keeps people safe comes first', () => {
    const staff = [{ id: 'u1', full_name: 'Sam', compliance: 'expired' }]
    expect(labels({ ...ready, location: '', risk_assessment_required: true }, { staff })).toEqual(['Checks expired: Sam', 'Add a risk assessment', 'Add the place'])
  })
  test('says when more are expected than the limit', () => {
    expect(labels({ ...ready, max_capacity: '2' })).toEqual(['3 expected, but the limit is 2'])
  })
  test('a session that has been and gone is left alone', () => {
    expect(labels({ ...ready, lead_staff_id: '' }, { past: true })).toEqual([])
  })
})

describe('every week', () => {
  test('the same weekday, seven days apart, up to and including the end date', () => {
    expect(weeklyDates('2026-12-04', '2027-01-08')).toEqual(['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25', '2027-01-01', '2027-01-08'])
  })
  test('an end date between two weeks stops at the week before it', () => {
    expect(weeklyDates('2026-12-04', '2026-12-17')).toEqual(['2026-12-04', '2026-12-11'])
  })
  test('the clocks changing does not move a date', () => {
    // UK clocks go forward on Sunday 28 March 2027 and back on Sunday 31 October.
    expect(weeklyDates('2027-03-19', '2027-04-02')).toEqual(['2027-03-19', '2027-03-26', '2027-04-02'])
    expect(weeklyDates('2027-10-22', '2027-11-05')).toEqual(['2027-10-22', '2027-10-29', '2027-11-05'])
  })
  test('no end date, or one before the next week, is only the first', () => {
    expect(weeklyDates('2026-12-04', '')).toEqual(['2026-12-04'])
    expect(weeklyDates('2026-12-04', '2026-12-10')).toEqual(['2026-12-04'])
    expect(weeklyDates('2026-12-04', '2026-11-01')).toEqual(['2026-12-04'])
    expect(weeklyDates('', '2027-01-08')).toEqual([])
  })
  test('never more than half a year', () => {
    const dates = weeklyDates('2026-12-04', '2028-01-01')
    expect(dates).toHaveLength(26)
    expect(dates[25]).toBe('2027-05-28')
    expect(lastWeekly('2026-12-04')).toBe('2027-05-28')
  })
  test('a new repeat runs to ten', () => {
    expect(defaultUntil('2026-12-04')).toBe('2027-02-05')
    expect(weeklyDates('2026-12-04', defaultUntil('2026-12-04'))).toHaveLength(10)
  })
  test('repeats only when asked, and only a session on one day', () => {
    const form = { ...blank(), session_date: '2026-12-04', end_date: '2026-12-04', repeat_until: '2026-12-18' }
    expect(plannedDates(form)).toEqual(['2026-12-04'])
    expect(plannedDates({ ...form, repeat_weekly: true })).toEqual(['2026-12-04', '2026-12-11', '2026-12-18'])
    // A weekend away is not a weekly club; a day trip can be.
    const away = { ...withType({ ...form, repeat_weekly: true }, 'trip'), end_date: '2026-12-06' }
    expect(canRepeat(away)).toBe(false)
    expect(plannedDates(away)).toEqual(['2026-12-04'])
    expect(plannedDates({ ...away, end_date: '2026-12-04' })).toHaveLength(3)
    // Running past midnight is still one evening a week.
    expect(plannedDates({ ...form, repeat_weekly: true, start_time: '22:00', end_time: '01:00' })).toHaveLength(3)
    expect(plannedDates({ ...form, session_date: '' })).toEqual([])
  })
  test('a repeat is kept with the draft on this device', () => {
    const planned = { ...blank(), repeat_weekly: true, repeat_until: '2027-02-05' }
    expect(worthKeeping(planned, blank())).toBe(true)
    expect(restoreDraft({ ...planned, title: 'Youth club' }, today)).toMatchObject({ repeat_weekly: true, repeat_until: '2027-02-05' })
    // A draft from before there was a repeat starts without one.
    expect(restoreDraft({ title: 'Youth club', session_date: '2026-12-11' }, today)).toMatchObject({ repeat_weekly: false, repeat_until: '' })
  })
})

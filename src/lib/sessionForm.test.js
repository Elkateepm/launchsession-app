import {
  addedByName, canRepeat, changeLabels, changedColumns, displayTitle, earlierPlans, emptyForm, endDateFor, expectedIds, missingToSave, nextDateFor,
  restoreDraft, sessionToForm, stillToDo, templateToForm, whenLine, withDate, withStart, withType, worthKeeping,
  MAX_REPEATS, defaultUntil, lastRepeat, plannedDates, repeatCut, repeatDates, repeatDays, repeatHolidays, repeatPhrase, repeatPlan, repeatSkip,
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

describe('every week, on the days picked', () => {
  // 7 December 2026 is a Monday. Days are Date#getDay(): Sunday 0, Monday 1 … Saturday 6.
  test('several weekdays: each one, every week, up to and including the end date', () => {
    expect(repeatDates('2026-12-07', '2026-12-20', [1, 3, 5])).toEqual(['2026-12-07', '2026-12-09', '2026-12-11', '2026-12-14', '2026-12-16', '2026-12-18'])
  })
  test('a start date that is not one of the days picked starts on the next one that is', () => {
    expect(repeatDates('2026-12-07', '2026-12-20', [3, 5])).toEqual(['2026-12-09', '2026-12-11', '2026-12-16', '2026-12-18'])
  })
  test('no more than 60 in one go', () => {
    const dates = repeatDates('2026-12-07', '2027-12-31', [0, 1, 2, 3, 4, 5, 6])
    expect(dates).toHaveLength(MAX_REPEATS)
    expect(dates[59]).toBe('2027-02-04')
  })
  test('and no further than 26 weeks ahead', () => {
    const dates = repeatDates('2026-12-04', '2028-01-01', [5])
    expect(dates).toHaveLength(26)
    expect(dates[25]).toBe('2027-05-28')
    expect(lastRepeat('2026-12-04')).toBe('2027-06-03')
  })
  test('with no days picked, the start date\u2019s own weekday', () => {
    expect(repeatDates('2026-12-04', '2027-01-08', [])).toEqual(['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25', '2027-01-01', '2027-01-08'])
  })
  test('no end date is only the start date; an end before the first day picked is nothing', () => {
    expect(repeatDates('2026-12-04', '', [5])).toEqual(['2026-12-04'])
    expect(repeatDates('2026-12-04', '2026-11-01', [5])).toEqual(['2026-12-04'])
    expect(repeatDates('2026-12-07', '2026-12-08', [3, 5])).toEqual([])
    expect(repeatDates('', '2027-01-08', [5])).toEqual([])
  })
  test('the clocks changing does not move a date', () => {
    // UK clocks go forward on Sunday 28 March 2027 and back on Sunday 31 October.
    expect(repeatDates('2027-03-26', '2027-04-02', [1, 5])).toEqual(['2027-03-26', '2027-03-29', '2027-04-02'])
    expect(repeatDates('2027-10-22', '2027-11-05', [5])).toEqual(['2027-10-22', '2027-10-29', '2027-11-05'])
  })
  test('says when a limit cut the dates short', () => {
    expect(repeatCut(repeatDates('2026-12-04', '2028-01-01', [5]), '2028-01-01', [5])).toBe(true)
    expect(repeatCut(repeatDates('2026-12-07', '2027-12-31', [1, 3]), '2027-12-31', [1, 3])).toBe(true)
    expect(repeatCut(repeatDates('2026-12-07', '2026-12-20', [1, 3, 5]), '2026-12-20', [1, 3, 5])).toBe(false)
    expect(repeatCut(repeatDates('2026-12-07', '2026-12-18', [1, 3, 5]), '2026-12-18', [1, 3, 5])).toBe(false)
  })
  test('names what it makes, Monday first', () => {
    expect(repeatPhrase(repeatDates('2026-12-04', '2027-01-08', [5]))).toBe(', every Friday until 8\u00a0Jan')
    expect(repeatPhrase(repeatDates('2026-12-07', '2026-12-20', [5, 1, 3]))).toBe(': Mon, Wed and Fri until 18\u00a0Dec')
    expect(repeatPhrase(repeatDates('2026-12-05', '2026-12-13', [0, 6]))).toBe(': Sat and Sun until 13\u00a0Dec')
    expect(repeatPhrase(repeatDates('2026-12-07', '2026-12-13', [0, 1, 2, 3, 4, 5, 6]))).toBe(', every day until 13\u00a0Dec')
    expect(repeatPhrase(['2026-12-04'])).toBe('')
  })
  test('a new repeat runs for ten weeks', () => {
    expect(defaultUntil('2026-12-04')).toBe('2027-02-05')
    expect(repeatDates('2026-12-04', defaultUntil('2026-12-04'), [5])).toHaveLength(10)
  })
  test('the days follow the start date until some are picked', () => {
    expect(repeatDays({ session_date: '2026-12-08', repeat_days: [] })).toEqual([2])
    expect(repeatDays({ session_date: '2026-12-08', repeat_days: [1, 3] })).toEqual([1, 3])
    expect(repeatDays({ session_date: '', repeat_days: [] })).toEqual([])
  })
  test('repeats only when asked, on the days picked, and only a session on one day', () => {
    const form = { ...blank(), session_date: '2026-12-07', end_date: '2026-12-07', repeat_until: '2026-12-20' }
    expect(plannedDates(form)).toEqual(['2026-12-07'])
    expect(plannedDates({ ...form, repeat_weekly: true })).toEqual(['2026-12-07', '2026-12-14'])
    expect(plannedDates({ ...form, repeat_weekly: true, repeat_days: [1, 3, 5] })).toHaveLength(6)
    // A weekend away is not a weekly club; a day trip can be.
    const away = { ...withType({ ...form, repeat_weekly: true }, 'trip'), end_date: '2026-12-09' }
    expect(canRepeat(away)).toBe(false)
    expect(plannedDates(away)).toEqual(['2026-12-07'])
    expect(plannedDates({ ...away, end_date: '2026-12-07' })).toHaveLength(2)
    // Running past midnight is still one evening a week.
    expect(plannedDates({ ...form, repeat_weekly: true, start_time: '22:00', end_time: '01:00' })).toHaveLength(2)
    expect(plannedDates({ ...form, session_date: '' })).toEqual([])
  })
  test('a repeat and its days are kept with the draft on this device', () => {
    const planned = { ...blank(), repeat_weekly: true, repeat_until: '2027-02-05', repeat_days: [1, 3] }
    expect(worthKeeping(planned, blank())).toBe(true)
    expect(restoreDraft({ ...planned, title: 'Youth club' }, today)).toMatchObject({ repeat_weekly: true, repeat_until: '2027-02-05', repeat_days: [1, 3] })
    // A draft from before there was a repeat starts without one.
    expect(restoreDraft({ title: 'Youth club', session_date: '2026-12-11' }, today)).toMatchObject({ repeat_weekly: false, repeat_until: '', repeat_days: [] })
  })
})

describe('bank holidays in a weekly repeat', () => {
  // Fridays from 11 December 2026: Christmas Day and New Year's Day are Fridays too.
  const fridays = { ...emptyForm(today), title: 'Youth club', session_date: '2026-12-11', end_date: '2026-12-11', repeat_weekly: true, repeat_until: '2027-02-12' }
  test('are left out, and come back when kept', () => {
    expect(plannedDates(fridays)).toEqual(['2026-12-11', '2026-12-18', '2027-01-08', '2027-01-15', '2027-01-22', '2027-01-29', '2027-02-05', '2027-02-12'])
    expect(repeatHolidays(fridays)).toEqual(['2026-12-25', '2027-01-01'])
    const kept = { ...fridays, repeat_keep_holidays: true }
    expect(plannedDates(kept)).toHaveLength(10)
    expect(repeatHolidays(kept)).toEqual(['2026-12-25', '2027-01-01'])
    expect(repeatSkip(kept)).toBeNull()
  })
  test('the date picked stays, even on a bank holiday', () => {
    // 4 May 2026 is the early May bank holiday, 25 May the spring one.
    const mondays = { ...fridays, session_date: '2026-05-04', end_date: '2026-05-04', repeat_until: '2026-06-01' }
    expect(plannedDates(mondays)).toEqual(['2026-05-04', '2026-05-11', '2026-05-18', '2026-06-01'])
    expect(repeatHolidays(mondays)).toEqual(['2026-05-25'])
  })
  test('a one-off on a bank holiday is just that', () => {
    expect(plannedDates({ ...fridays, repeat_weekly: false, session_date: '2026-12-25', end_date: '2026-12-25' })).toEqual(['2026-12-25'])
    expect(repeatHolidays({ ...fridays, repeat_weekly: false })).toEqual([])
  })
  test('a day left out does not count towards the 60', () => {
    const plan = repeatPlan('2026-12-14', '2027-06-01', [0, 1, 2, 3, 4, 5, 6], { skip: new Set(['2026-12-25', '2026-12-26', '2026-12-28', '2027-01-01']) })
    expect(plan.dates).toHaveLength(MAX_REPEATS)
    expect(plan.dates[plan.dates.length - 1]).toBe('2027-02-15')
    expect(plan.skipped).toEqual(['2026-12-25', '2026-12-26', '2026-12-28', '2027-01-01'])
  })
  test('a bank holiday after the last date is not the limit cutting it short', () => {
    expect(repeatCut(['2026-12-11', '2026-12-18'], '2026-12-25', [5], new Set(['2026-12-25']))).toBe(false)
    expect(repeatCut(['2026-12-11', '2026-12-18'], '2026-12-25', [5])).toBe(true)
    expect(repeatCut(['2026-12-11', '2026-12-18'], '2027-01-08', [5], new Set(['2026-12-25', '2027-01-01']))).toBe(true)
  })
  test('each nation its own: Scotland leaves out 2 January', () => {
    // Mondays: 28 December is Boxing Day's substitute everywhere, 4 January the 2nd of January's in Scotland.
    const mondays = { ...fridays, session_date: '2026-12-21', end_date: '2026-12-21', repeat_until: '2027-01-11' }
    expect(plannedDates(mondays, 'england-and-wales')).toEqual(['2026-12-21', '2027-01-04', '2027-01-11'])
    expect(plannedDates(mondays, 'scotland')).toEqual(['2026-12-21', '2027-01-11'])
    expect(repeatHolidays(mondays, 'scotland')).toEqual(['2026-12-28', '2027-01-04'])
  })
  test('the tick is kept with the draft, and an older draft leaves holidays out', () => {
    expect(restoreDraft({ ...fridays, repeat_keep_holidays: true }, today)).toMatchObject({ repeat_keep_holidays: true })
    expect(restoreDraft({ title: 'Youth club', session_date: '2026-12-11', repeat_weekly: true }, today)).toMatchObject({ repeat_keep_holidays: false })
  })
})

describe('displayTitle', () => {
  test('a recurring session shows without its stored Day number', () => {
    expect(displayTitle({ title: 'Running Group — Day 1', session_type: 'activity' })).toBe('Running Group')
    expect(displayTitle({ title: 'Venchie Youth Sessions — Day 46', session_type: 'activity' })).toBe('Venchie Youth Sessions')
    expect(displayTitle({ title: 'Football', session_type: 'activity' })).toBe('Football')
    expect(displayTitle(null)).toBe('')
  })
  test('a multi-day session keeps its Day number', () => {
    expect(displayTitle({ title: 'PGL Summer Residential — Day 2', session_type: 'residential' })).toBe('PGL Summer Residential — Day 2')
    expect(displayTitle({ title: 'Trip to London — Day 3', session_type: 'trip' })).toBe('Trip to London — Day 3')
  })
})

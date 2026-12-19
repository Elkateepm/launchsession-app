import { attendanceSummary, teamList, feedbackSummary, buildSessionReport, sessionReportText, reportParticipants, sessionContent } from './sessionReport'

const kid = (first, last) => ({ first_name: first, last_name: last })

const data = {
  session: {
    id: 's1', title: 'Friday football', session_date: '2026-11-28', start_time: '18:00:00', end_time: '20:00:00',
    location: 'Westway', lead_staff_id: 'u1',
    plan: [{ id: 'b1', kind: 'warmup', title: 'Rondo', minutes: 15 }, { id: 'b2', kind: 'activity', title: 'Small-sided games', minutes: 60 }],
  },
  project: { id: 'p1', name: 'Winter league' },
  attendance: [
    { status: 'signed_out', signed_in_at: '2026-11-28T18:00:00Z', signed_out_at: '2026-11-28T19:30:00Z', children: kid('Amira', 'Khan') },
    { status: 'signed_in', signed_in_at: '2026-11-28T18:10:00Z', signed_out_at: null, children: kid('Ben', 'Ode') },
    { status: 'absent', absence_reason: 'Ill', children: kid('Cal', 'Ray') },
    { status: 'absent', absence_reason: 'No reason provided', children: kid('Dee', 'Fox') },
  ],
  staff: [{ user_id: 'u1', role: 'Coach' }, { user_id: 'u2', role: 'Coach' }, { volunteer_id: 'v1' }, { user_id: 'u3', attended: false }],
  people: [{ id: 'u1', full_name: 'Sam Lead' }, { id: 'u2', full_name: 'Jo Coach' }, { id: 'u3', full_name: 'Not There' }],
  volunteers: [{ id: 'v1', first_name: 'Val', last_name: 'Unteer' }],
  reflection: {
    overall_rating: 4, engagement_rating: 5, inclusion_rating: null, would_repeat: true,
    what_went_well: 'Everyone joined the games', what_could_improve: 'Start on time',
    participant_voice: '"Best Friday yet"', outcomes_observed: ['Teamwork'], evidence_notes: 'Two quieter players captained',
    safeguarding_flag: true, learning_tags: ['Strong engagement'],
  },
  actions: [
    { title: 'Book the hall earlier', owner_id: 'u2', due_date: '2026-11-30', status: 'open' },
    { title: 'Order bibs', owner_id: 'u1', due_date: '2026-12-10', status: 'open' },
    { title: 'Text parents', owner_id: 'u1', status: 'completed' },
  ],
  outcomes: ['Teamwork', 'Confidence'],
  submissions: [
    { form_id: 'f1', submitted_name: 'Amira', data: { 'Your name (optional)': 'Amira', 'How much did you enjoy it?': 'Loved it', 'What was the best bit?': 'Scoring' } },
    { form_id: 'f1', data: { 'How much did you enjoy it?': 'Liked it', 'What was the best bit?': '' } },
  ],
  forms: [{ id: 'f1', name: 'How was it?', fields: [
    { type: 'text', label: 'Your name (optional)' },
    { type: 'select', label: 'How much did you enjoy it?', options: ['Loved it', 'Liked it', 'It was OK', 'Not for me'] },
    { type: 'textarea', label: 'What was the best bit?' },
  ] }],
  injuries: 1,
  concerns: 0,
}

const allText = spec => JSON.stringify(spec.sections)

describe('attendanceSummary', () => {
  it('counts present, absent and unmarked, and averages stays with both times', () => {
    const a = attendanceSummary([...data.attendance, { status: 'expected' }])
    expect(a).toMatchObject({ booked: 5, present: 2, absent: 2, unmarked: 1, rate: 40, avgStay: 90 })
    expect(a.absenceReasons).toEqual([{ label: 'Ill', n: 1 }])
    expect(a.presentNames).toEqual(['Amira Khan', 'Ben Ode'])
  })
  it('has no rate without a register', () => {
    expect(attendanceSummary([]).rate).toBeNull()
  })
})

describe('teamList', () => {
  it('puts the lead first, skips people marked not attending and duplicates', () => {
    expect(teamList(data)).toEqual([
      { name: 'Sam Lead', role: 'Lead' },
      { name: 'Jo Coach', role: 'Coach' },
      { name: 'Val Unteer', role: 'Volunteer' },
    ])
  })
})

describe('feedbackSummary', () => {
  it('counts choices in the form order and quotes written answers without names', () => {
    const [f] = feedbackSummary(data.submissions, data.forms)
    expect(f.replies).toBe(2)
    expect(f.counts[0].rows).toEqual([{ label: 'Loved it', n: 1 }, { label: 'Liked it', n: 1 }])
    expect(f.quotes).toEqual([{ question: 'What was the best bit?', text: 'Scoring', who: '' }])
  })
  it('names the person only in the internal copy', () => {
    const [f] = feedbackSummary(data.submissions, data.forms, { includeNames: true })
    expect(f.quotes[0].who).toBe('Amira')
  })
})

describe('buildSessionReport', () => {
  const today = '2026-12-03'

  it('builds the shareable copy with no names, owners or incidents', () => {
    const spec = buildSessionReport(data, { today })
    const text = allText(spec)
    expect(spec.docTitle).toBe('Friday football')
    expect(spec.subtitle).toContain('Westway')
    expect(spec.subtitle).toContain('Winter league')
    expect(text).not.toContain('Amira')
    expect(text).not.toContain('Ben Ode')
    expect(text).not.toMatch(/safeguarding/i)
    expect(text).not.toContain('accident book')
    const next = spec.sections.find(s => s.title === 'Next steps')
    expect(next.table.columns.map(c => c.key)).not.toContain('owner')
    expect(next.table.rows.map(r => r.status)).toEqual(['Overdue', 'Open', 'Done'])
  })

  it('adds names, owners and incidents to the internal copy', () => {
    const spec = buildSessionReport(data, { today, includeNames: true })
    const text = allText(spec)
    expect(text).toContain('Amira Khan')
    expect(text).toContain('Jo Coach')
    expect(spec.sections.find(s => s.title === 'Incidents and safeguarding').bullets.filter(Boolean)).toHaveLength(2)
  })

  it('shows planned against observed outcomes and the running order', () => {
    const spec = buildSessionReport(data, { today })
    const outcomes = spec.sections.find(s => s.title === 'Outcomes')
    expect(outcomes.table.rows).toEqual([
      { label: 'Teamwork', planned: 'Yes', seen: 'Seen' },
      { label: 'Confidence', planned: 'Yes', seen: 'Not seen' },
    ])
    const ran = spec.sections.find(s => s.title === 'What ran')
    expect(ran.table.rows[1]).toMatchObject({ label: 'Small-sided games', time: '18:15–19:15' })
  })

  it('says plainly when there is no reflection or register', () => {
    const spec = buildSessionReport({ session: data.session }, { today })
    const glance = spec.sections[0].prose.join(' ')
    expect(glance).toContain('No register was taken')
    expect(glance).toContain('has not written a reflection yet')
    expect(spec.sections.find(s => s.title === 'How it went')).toBeUndefined()
  })

  it('uses the organisation’s own words', () => {
    const spec = buildSessionReport(data, { today, terms: { session: 'class', Session: 'Class', person: 'member', people: 'members', People: 'Members' } })
    expect(spec.sections[0].prose[0]).toMatch(/^Class held/)
    expect(spec.sections[0].prose[1]).toContain('2 members attended')
  })
})

describe('sessionReportText', () => {
  it('never names anyone and lists only open actions', () => {
    const text = sessionReportText(data)
    expect(text).toContain('Attendance: 2 of 4')
    expect(text).toContain('They said: “Best Friday yet”')
    expect(text).toContain('Next steps: Book the hall earlier; Order bibs')
    expect(text).not.toContain('Text parents')
    expect(text).not.toContain('Amira')
  })
})

describe('headcounts at the door', () => {
  const today = '2026-12-03'
  const glance = spec => spec.sections.find(s => s.title === 'At a glance')

  it('a headcount-only session reports who was counted, not "no register"', () => {
    const spec = buildSessionReport({ ...data, attendance: [], headcount: { new: 15, returning: 27, correctedAt: null } }, { today })
    const g = glance(spec)
    expect(g.prose.join(' ')).toContain('42 counted at the door without names (15 new, 27 returning).')
    expect(g.prose.join(' ')).not.toContain('No register was taken')
    expect(g.figures.filter(Boolean)).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Young People attended', value: '42' }),
      expect.objectContaining({ label: 'New at the door', value: '15', note: '27 returning' }),
    ]))
  })

  it('names and a headcount add up, and a correction is said', () => {
    const spec = buildSessionReport({ ...data, headcount: { new: 1, returning: 2, correctedAt: '2026-11-29T10:00:00Z' } }, { today })
    const g = glance(spec)
    expect(g.figures.find(f => f && f.label === 'Young People attended')).toMatchObject({ value: '5', note: '3 counted at the door' })
    expect(g.prose.join(' ')).toContain('as well as the 2 signed in by name. The headcount was corrected after the session.')
    expect(sessionReportText({ ...data, headcount: { new: 1, returning: 2 } })).toContain('Counted at the door: 3 (1 new · 2 returning)')
  })

  it('without a headcount nothing changes', () => {
    const g = glance(buildSessionReport(data, { today }))
    expect(g.figures.find(f => f && f.label === 'Young People attended')).toMatchObject({ value: '2' })
    expect(g.figures.find(f => f && f.label === 'New at the door')).toBeUndefined()
  })
})

describe('choosing what to include for one session', () => {
  const reply = (form_id, text, linked_child_id = null, session_id = 's1') => ({
    session_id, form_id, linked_child_id, submitted_name: 'Amira Khan', data: { Comment: text },
  })
  const scoped = {
    ...data,
    attendance: data.attendance.map((a, i) => ({ ...a, child_id: `p${i}` })),
    forms: ['Quick review', 'Parent feedback', 'Team reflection', 'Consent'].map((purpose, i) => ({
      id: `f${i}`, purpose, name: `Feedback ${i}`, fields: [{ type: 'textarea', label: 'Comment' }],
    })),
    submissions: [
      reply('f0', 'Own answer', 'p0'), reply('f0', 'Same name, unlinked'), reply('f1', 'Other answer', 'p1'),
      reply('f2', 'Team view'), reply('f3', 'Consent answer', 'p0'), reply('f0', 'Other week', 'p0', 's2'),
      reply('unknown', 'Unknown form'), reply('f0', 'Missing link', 'p0', null),
    ],
    actions: [...data.actions, { title: 'From reflection', reflection_id: 'ref1' }],
  }
  it('selects attendees only and never guesses from a typed name', () => {
    expect(reportParticipants(scoped.attendance)).toEqual([{ id: 'p0', name: 'Amira Khan' }, { id: 'p1', name: 'Ben Ode' }])
    const options = { participant: 'p0', includeReflections: false }
    const spec = buildSessionReport(scoped, options)
    expect(spec.subtitle).toContain('INTERNAL COPY')
    expect(allText(spec)).toContain('Amira Khan attended')
    expect(allText(spec)).toContain('Signed in at 18:00 · Signed out at 19:30 · 1h 30m')
    expect(allText(spec)).not.toContain('18:10')
    expect(allText(spec)).toContain('Own answer')
    expect(allText(spec)).not.toMatch(/Ben Ode|Same name|Other answer|Team view|Consent answer|Other week|Unknown form|Missing link|From reflection|Everyone joined|Sam Lead/)
    expect(sessionReportText(scoped, options)).toContain('linked to the selected participant: 1')
    expect(sessionReportText(scoped, options)).not.toMatch(/Amira|Everyone joined|From reflection|Team reflections/)
    expect(sessionContent({ ...scoped, attendance: [] }, options).replies).toEqual([])
  })

  it('counts anonymous feedback once across the session and keeps names and reflections optional', () => {
    const spec = buildSessionReport(scoped, { includeReflections: false })
    expect(allText(spec)).toContain('3 feedback replies received')
    expect(allText(spec)).toContain('Same name, unlinked')
    expect(allText(spec)).not.toMatch(/Amira|Jo Coach|Ben Ode|Team view|Best Friday|Consent answer|Other week/)
    const everyone = allText(buildSessionReport(scoped, { participant: 'all', includeFeedback: false, includeReflections: true }))
    expect(everyone).toContain('Amira Khan, Ben Ode')
    expect(everyone).toContain('Team view')
    expect(everyone).toContain('Everyone joined')
    expect(everyone).not.toMatch(/Own answer|Same name|Other answer|Best Friday|Cal Ray/)
  })

  it('keeps the group quote out of an individual report even with reflections on', () => {
    const options = { participant: 'p1', includeReflections: true }
    const spec = buildSessionReport(scoped, options)
    expect(allText(spec)).toContain('Other answer')
    expect(allText(spec)).toContain('Team view')
    expect(allText(spec)).not.toMatch(/Own answer|Amira|Best Friday/)
    expect(sessionReportText(scoped, options)).not.toContain('Best Friday')
  })
})

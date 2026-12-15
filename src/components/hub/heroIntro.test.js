import { greetingFor, heroDate, heroFacts, personalLine, seasonFor } from './heroIntro'

const terms = { session: 'session', sessions: 'sessions' }

describe('seasonFor', () => {
  it('counts down to Christmas through December', () => {
    expect(seasonFor('2026-12-10')).toEqual({ key: 'christmas', tag: '15 days to Christmas', decor: 'snow' })
    expect(seasonFor('2026-12-23').tag).toBe('2 days to Christmas')
  })
  it('names the Christmas days themselves', () => {
    expect(seasonFor('2026-12-24').tag).toBe('Christmas Eve')
    expect(seasonFor('2026-12-25').tag).toBe('Merry Christmas')
    expect(seasonFor('2026-12-26').tag).toBe('Boxing Day')
  })
  it('counts to the New Year after Boxing Day, then wishes one', () => {
    expect(seasonFor('2026-12-27')).toMatchObject({ key: 'newyear', tag: '5 days to the New Year', decor: 'sparkle' })
    expect(seasonFor('2026-12-31').tag).toBe('New Year tomorrow')
    expect(seasonFor('2027-01-03').tag).toBe('Happy New Year')
  })
  it('falls back to the calendar season', () => {
    expect(seasonFor('2027-01-20')).toMatchObject({ key: 'winter', decor: 'snow' })
    expect(seasonFor('2027-04-02')).toMatchObject({ key: 'spring', decor: 'blossom' })
    expect(seasonFor('2027-07-15')).toMatchObject({ key: 'summer', decor: 'sun' })
    expect(seasonFor('2027-09-30')).toMatchObject({ key: 'autumn', decor: 'leaves' })
  })
  it('marks Halloween, Bonfire Night and Valentine’s Day', () => {
    expect(seasonFor('2027-10-31').tag).toBe('Halloween')
    expect(seasonFor('2027-11-05')).toMatchObject({ tag: 'Bonfire Night', decor: 'sparkle' })
    expect(seasonFor('2027-02-14').tag).toBe("Valentine's Day")
  })
})

describe('greetingFor and heroDate', () => {
  it('greets by the hour', () => {
    expect(greetingFor(8)).toBe('Good morning')
    expect(greetingFor(14)).toBe('Good afternoon')
    expect(greetingFor(19)).toBe('Good evening')
  })
  it('writes the date in full', () => {
    expect(heroDate('2026-12-10')).toBe('Thursday 10 December')
  })
})

describe('personalLine', () => {
  const swim = { title: 'Swimming', start_time: '16:00:00', end_time: '17:30:00', location: 'Latymer pool, London' }
  const football = { title: 'Football', start_time: '18:00:00', end_time: '19:00:00' }

  it('says what you are on next, where and how many more', () => {
    expect(personalLine({ mine: [swim, football], nowMinutes: 14 * 60, terms }))
      .toBe("You're on Swimming at 16:00 at Latymer pool, then 1 more.")
  })
  it('says you are on it right now once it has started', () => {
    expect(personalLine({ mine: [swim], nowMinutes: 16 * 60 + 10, terms })).toBe("You're on Swimming at Latymer pool right now.")
  })
  it('thanks you once your sessions are over', () => {
    expect(personalLine({ mine: [swim], nowMinutes: 18 * 60, terms })).toBe('Your 1 session today is done. Thank you.')
  })
  it('suggests planning on a quiet December day', () => {
    expect(personalLine({ mine: [], todayCount: 0, season: { key: 'christmas' }, terms })).toMatch(/planning the new year/)
  })
  it('says nothing when there is nothing personal to say', () => {
    expect(personalLine({ mine: [], todayCount: 2, season: { key: 'winter' }, terms })).toBeNull()
  })
})

describe('heroFacts', () => {
  const today = '2026-12-10'
  const swim = { id: 's1', title: 'Swimming', session_date: today, start_time: '16:00:00', location: 'Latymer pool' }

  it('puts a live session first', () => {
    const [first] = heroFacts({ today, live: swim })
    expect(first).toMatchObject({ key: 'now', label: 'Live now', value: 'Swimming', opens: 'register' })
  })
  it('counts down to the next session today when it is close', () => {
    const [first] = heroFacts({ today, next: swim, nowMinutes: 14 * 60 + 12 })
    expect(first).toMatchObject({ label: 'Next', value: '16:00 Swimming', hint: 'in 1h 48m' })
  })
  it('gives the countdown, not the title again, when the personal line already names it', () => {
    const [first] = heroFacts({ today, next: swim, mineId: 's1', nowMinutes: 14 * 60 + 12 })
    expect(first).toMatchObject({ label: 'Your session starts', value: 'in 1h 48m', hint: null })
  })
  it('names the place instead when it is hours away', () => {
    const [first] = heroFacts({ today, next: swim, nowMinutes: 9 * 60 })
    expect(first.hint).toBe('Latymer pool')
  })
  it('puts the day on a session after today', () => {
    const [first] = heroFacts({ today, next: { ...swim, session_date: '2026-12-11' }, nowMinutes: 15 * 60 + 50 })
    expect(first).toMatchObject({ label: 'Next · Fri 11 Dec', hint: 'Latymer pool' })
  })
  it('adds the weather and birthdays', () => {
    const facts = heroFacts({
      today, weather: { city: 'Edinburgh', temp: 7 }, weatherLabel: 'Light rain',
      birthdays: [{ person: { first_name: 'Aisha' }, age: 12, isToday: true }],
    })
    expect(facts.map(f => f.key)).toEqual(['weather', 'birthday'])
    expect(facts[0].value).toBe('7° · Light rain')
    expect(facts[1].value).toBe('Aisha turns 12 today')
  })
  it('counts the week’s birthdays when none is today', () => {
    const facts = heroFacts({ today, birthdays: [{ person: {}, isToday: false }, { person: {}, isToday: false }] })
    expect(facts[0]).toMatchObject({ label: 'Birthdays', value: '2 this week' })
  })
  it('leaves out weather it does not have', () => {
    expect(heroFacts({ today, weather: { temp: null } })).toEqual([])
  })
})

import { sessionIcon, orbitIconForSession, NEUTRAL_ICON } from './sessionIcon'

test('the title says what the session is', () => {
  expect(sessionIcon({ title: 'Running Group — Day 1', session_type: 'activity' })).toBe('🏃')
  expect(sessionIcon({ title: 'Jack Kane Saturday Football session', session_type: 'activity' })).toBe('⚽')
  expect(sessionIcon({ title: 'YE TV Film-making — Day 1', session_type: 'activity' })).toBe('🎬')
  expect(sessionIcon({ title: 'Cook and Create' })).toBe('🍳')
  expect(sessionIcon({ title: 'Table tennis club' })).toBe('🏓')
  expect(sessionIcon({ title: 'Street Art workshop' })).toBe('🎨')
})

test('words inside other words do not count', () => {
  // "start", "party" and "smart" hold "art"; "Saturday" holds no sport.
  expect(sessionIcon({ title: 'Smart start Saturday', session_type: 'activity' })).toBe(NEUTRAL_ICON)
})

test('with nothing in the title, the type decides; a plain session gets the neutral picture', () => {
  expect(sessionIcon({ title: 'Day out', session_type: 'trip' })).toBe('🚌')
  expect(sessionIcon({ title: 'Big weekend', session_type: 'residential' })).toBe('🏕️')
  expect(sessionIcon({ title: 'Venchie Youth Sessions — Day 46', session_type: 'activity' })).toBe(NEUTRAL_ICON)
  expect(sessionIcon({ title: 'Thursday club', session_type: 'custom' })).toBe(NEUTRAL_ICON)
  expect(sessionIcon({})).toBe(NEUTRAL_ICON)
})

test('Orbit icons cover journeys, celebrations and study sessions only', () => {
  expect(orbitIconForSession({ title: 'Seaside trip', session_type: 'activity' })).toBe('travel')
  expect(orbitIconForSession({ title: 'Big weekend', session_type: 'residential' })).toBe('travel')
  expect(orbitIconForSession({ title: 'Day out', session_type: 'trip' })).toBe('travel')
  expect(orbitIconForSession({ title: 'End of term awards', session_type: 'celebration' })).toBe('trophy')
  expect(orbitIconForSession({ title: 'Winter party', session_type: 'activity' })).toBe('celebrating')
  expect(orbitIconForSession({ title: 'Christmas crafts', session_type: 'activity' })).toBe('christmas')
  expect(orbitIconForSession({ title: 'Homework club', session_type: 'activity' })).toBe('learning')
  expect(orbitIconForSession({ title: 'Coach training', session_type: 'training' })).toBe('learning')
  expect(orbitIconForSession({ title: 'Cup final', session_type: 'competition' })).toBe('trophy')
})

test('ordinary sessions keep their emoji (no Orbit icon)', () => {
  expect(orbitIconForSession({ title: 'Saturday Football', session_type: 'sports' })).toBeNull()
  expect(orbitIconForSession({ title: 'Venchie Youth Sessions — Day 46', session_type: 'activity' })).toBeNull()
  expect(orbitIconForSession({ title: 'Thursday club', session_type: 'custom' })).toBeNull()
  expect(orbitIconForSession({})).toBeNull()
  expect(orbitIconForSession(null)).toBeNull()
})

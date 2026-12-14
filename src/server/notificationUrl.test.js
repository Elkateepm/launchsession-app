import { buildNotificationUrl, isUuid, SESSION_SCOPED_EVENTS } from './notificationUrl'

const SESSION_ID = 'd55e0e68-5b70-44cc-ac6f-9b7646d8b466'
const THREAD_ID = '76dff5ae-cfda-456a-9eba-066e0d333b46'

describe('buildNotificationUrl', () => {
  it('adds the session id for session-scoped events', () => {
    expect(buildNotificationUrl('/?tab=registers', 'SESSION_STARTING_SOON', { sessionId: SESSION_ID }))
      .toBe(`/?tab=registers&session=${SESSION_ID}`)
    expect(buildNotificationUrl('/?tab=registers', 'REFLECTION_DUE', { sessionId: SESSION_ID }))
      .toBe(`/?tab=registers&session=${SESSION_ID}`)
    expect(buildNotificationUrl('/?tab=planner', 'SESSION_CANCELLED', { sessionId: SESSION_ID }))
      .toBe(`/?tab=planner&session=${SESSION_ID}`)
  })

  it('adds the thread id for new-message events', () => {
    expect(buildNotificationUrl('/?tab=messaging', 'NEW_MESSAGE', { threadId: THREAD_ID }))
      .toBe(`/?tab=messaging&thread=${THREAD_ID}`)
  })

  it('rejects ids that are not UUIDs, leaving the catalog url untouched', () => {
    // The client must never be able to smuggle path or query content in
    // through an id — junk ids simply don't make it into the url.
    expect(buildNotificationUrl('/?tab=registers', 'SESSION_CREATED', { sessionId: 'x&tab=settings' }))
      .toBe('/?tab=registers')
    expect(buildNotificationUrl('/?tab=messaging', 'NEW_MESSAGE', { threadId: '../../admin' }))
      .toBe('/?tab=messaging')
    expect(buildNotificationUrl('/?tab=registers', 'SESSION_CREATED', { sessionId: 42 }))
      .toBe('/?tab=registers')
  })

  it('does not attach a session id to events that are not session-scoped', () => {
    expect(buildNotificationUrl('/?tab=settings', 'TEST_NOTIFICATION', { sessionId: SESSION_ID }))
      .toBe('/?tab=settings')
    expect(buildNotificationUrl('/?tab=safeguarding', 'SAFEGUARDING_ACTION_REQUIRED', { sessionId: SESSION_ID }))
      .toBe('/?tab=safeguarding')
  })

  it('preserves catalog params such as sub=requests', () => {
    expect(buildNotificationUrl('/?tab=children&sub=requests', 'CHILD_REGISTRATION_SUBMITTED', { sessionId: SESSION_ID }))
      .toBe('/?tab=children&sub=requests')
  })

  it('falls back to the root for a missing catalog url', () => {
    expect(buildNotificationUrl(null, 'SESSION_CREATED', { sessionId: SESSION_ID }))
      .toBe(`/?session=${SESSION_ID}`)
    expect(buildNotificationUrl(undefined, 'TEST_NOTIFICATION')).toBe('/')
  })

  it('covers every session/register event the catalog sends', () => {
    for (const eventType of ['SESSION_STARTING_SOON', 'SESSION_CANCELLED', 'SESSION_CREATED', 'SESSION_EDITED', 'STAFF_ADDED_TO_SESSION', 'REGISTER_INCOMPLETE', 'REGISTER_LEFT_OPEN', 'REFLECTION_DUE']) {
      expect(SESSION_SCOPED_EVENTS.has(eventType)).toBe(true)
    }
  })
})

describe('isUuid', () => {
  it('accepts canonical UUIDs only', () => {
    expect(isUuid(SESSION_ID)).toBe(true)
    expect(isUuid('not-a-uuid')).toBe(false)
    expect(isUuid('')).toBe(false)
    expect(isUuid(null)).toBe(false)
    expect(isUuid(undefined)).toBe(false)
  })
})

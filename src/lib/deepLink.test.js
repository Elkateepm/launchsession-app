import { parseDeepLink, hasEntityParams, resolveDeepLinkTab, decideSessionOpen, isUuid } from './deepLink'

const SESSION_ID = 'd55e0e68-5b70-44cc-ac6f-9b7646d8b466'
const THREAD_ID = '76dff5ae-cfda-456a-9eba-066e0d333b46'

describe('parseDeepLink', () => {
  it('parses a server-built session link', () => {
    const link = parseDeepLink(`/?tab=registers&session=${SESSION_ID}`)
    expect(link).toEqual({ tab: 'registers', sub: null, section: null, sessionId: SESSION_ID, registerId: null, threadId: null })
  })

  it('parses a full dashboard url', () => {
    const link = parseDeepLink(`https://app.launchsession.co.uk/dashboard?org=riverside-youth-club&tab=messaging&thread=${THREAD_ID}`)
    expect(link.tab).toBe('messaging')
    expect(link.threadId).toBe(THREAD_ID)
  })

  it('parses sub=requests and section params', () => {
    expect(parseDeepLink('/?tab=children&sub=requests').sub).toBe('requests')
    expect(parseDeepLink('/?tab=forms&section=inbox').section).toBe('inbox')
  })

  it('drops entity ids that are not UUIDs instead of trusting them', () => {
    const link = parseDeepLink('/?tab=registers&session=../../etc&register=not-an-id&thread=123')
    expect(link.sessionId).toBeNull()
    expect(link.registerId).toBeNull()
    expect(link.threadId).toBeNull()
    expect(link.tab).toBe('registers')
  })

  it('ignores unknown params and survives junk input', () => {
    expect(parseDeepLink('/?tab=home&utm_source=push&admin=1').tab).toBe('home')
    expect(parseDeepLink('')).toEqual({ tab: null, sub: null, section: null, sessionId: null, registerId: null, threadId: null })
    expect(parseDeepLink(null).tab).toBeNull()
    expect(parseDeepLink(undefined).tab).toBeNull()
    expect(parseDeepLink(42).tab).toBeNull()
  })
})

describe('hasEntityParams', () => {
  it('is true for record-level params and false for tab-only links', () => {
    expect(hasEntityParams(parseDeepLink(`/?tab=registers&session=${SESSION_ID}`))).toBe(true)
    expect(hasEntityParams(parseDeepLink('/?tab=children&sub=requests'))).toBe(true)
    expect(hasEntityParams(parseDeepLink('/?tab=registers'))).toBe(false)
    expect(hasEntityParams(parseDeepLink(''))).toBe(false)
  })
})

describe('resolveDeepLinkTab', () => {
  it('prefers the explicit tab', () => {
    expect(resolveDeepLinkTab(parseDeepLink(`/?tab=planner&session=${SESSION_ID}`))).toBe('planner')
  })

  it('infers the tab from the record when none is named', () => {
    expect(resolveDeepLinkTab(parseDeepLink(`/?session=${SESSION_ID}`))).toBe('registers')
    expect(resolveDeepLinkTab(parseDeepLink(`/?register=${SESSION_ID}`))).toBe('registers')
    expect(resolveDeepLinkTab(parseDeepLink(`/?thread=${THREAD_ID}`))).toBe('messaging')
    expect(resolveDeepLinkTab(parseDeepLink('/?sub=requests'))).toBe('children')
  })

  it('returns null when the link has no opinion', () => {
    expect(resolveDeepLinkTab(parseDeepLink('/'))).toBeNull()
    expect(resolveDeepLinkTab(null)).toBeNull()
  })
})

describe('decideSessionOpen', () => {
  it('opens the live register sheet for an open session', () => {
    expect(decideSessionOpen({ id: SESSION_ID, closed_at: null })).toBe('sheet')
  })

  it('opens the closed register page for a closed session', () => {
    expect(decideSessionOpen({ id: SESSION_ID, closed_at: '2026-12-10T20:00:00Z' })).toBe('past')
  })

  it('opens nothing when the org-scoped fetch found no session', () => {
    // A foreign org's id and a deleted session both land here: tab-only.
    expect(decideSessionOpen(null)).toBe('none')
    expect(decideSessionOpen(undefined)).toBe('none')
  })
})

describe('isUuid', () => {
  it('accepts canonical UUIDs and rejects everything else', () => {
    expect(isUuid(SESSION_ID)).toBe(true)
    expect(isUuid(SESSION_ID.toUpperCase())).toBe(true)
    expect(isUuid('d55e0e68-5b70-44cc-ac6f')).toBe(false)
    expect(isUuid('')).toBe(false)
    expect(isUuid(null)).toBe(false)
  })
})

import { capabilitiesFrom, fundraisingTabs, buildFundraisingPrompts } from './fundraisingAccess'

describe('fundraising capabilities', () => {
  test('admins get everything', () => {
    const caps = capabilitiesFrom({ role: 'admin', level: 'edit', onlineGivingPlan: true })
    expect(caps.donor_details).toBe(true)
    expect(caps.export_gift_aid).toBe(true)
    expect(caps.payments_refunds).toBe(true)
    expect(caps.record_donations).toBe(true)
  })
  test('managers get aggregates and grants, never donor details', () => {
    const caps = capabilitiesFrom({ role: 'manager', level: 'view' })
    expect(caps.aggregates).toBe(true)
    expect(caps.manage_grants).toBe(true)
    expect(caps.donor_details).toBe(false)
    expect(caps.record_donations).toBe(false)
    expect(caps.export_gift_aid).toBe(false)
    expect(caps.payments_refunds).toBe(false)
    expect(caps.manage_campaigns).toBe(false)
  })
  test('managers at full access manage campaigns but still cannot see donors', () => {
    const caps = capabilitiesFrom({ role: 'manager', level: 'edit' })
    expect(caps.manage_campaigns).toBe(true)
    expect(caps.donor_details).toBe(false)
  })
  test('staff full access records cash only', () => {
    const caps = capabilitiesFrom({ role: 'staff', level: 'edit' })
    expect(caps.record_donations).toBe(true)
    expect(caps.aggregates).toBe(false)
    expect(caps.donor_details).toBe(false)
    expect(caps.grants_read).toBe(false)
  })
  test('staff at view and volunteers get nothing', () => {
    expect(capabilitiesFrom({ role: 'staff', level: 'view' }).record_donations).toBe(false)
    const vol = capabilitiesFrom({ role: 'volunteer', level: 'edit' })
    expect(vol.aggregates).toBe(false)
    expect(vol.record_donations).toBe(false)
  })
  test('tabs follow capabilities', () => {
    expect(fundraisingTabs(capabilitiesFrom({ role: 'admin', level: 'edit' }))).toContain('supporters')
    expect(fundraisingTabs(capabilitiesFrom({ role: 'manager', level: 'view' }))).not.toContain('supporters')
    expect(fundraisingTabs(capabilitiesFrom({ role: 'staff', level: 'edit' }))).toEqual(['record'])
    expect(fundraisingTabs(capabilitiesFrom({ role: 'volunteer', level: 'edit' }))).toEqual([])
  })
})

describe('fundraising prompts', () => {
  const today = new Date('2026-12-07T12:00:00')
  test('flags a campaign behind pace in its final 60 days', () => {
    const prompts = buildFundraisingPrompts({
      campaigns: [{ name: 'Winter appeal', status: 'active', raised: 100, target_amount: 1000, end_date: '2027-01-15', last_gift_at: '2026-12-01' }],
      today,
    })
    expect(prompts[0].severity).toBe('urgent')
    expect(prompts[0].title).toContain('behind pace')
  })
  test('surfaces Gift Aid ready and missing declarations', () => {
    const prompts = buildFundraisingPrompts({
      aggregates: {
        gift_aid_ready: { count: 4, amount: 400, reclaim: 100 },
        gift_aid_missing: 2,
        gift_aid_missing_amount: 80,
        unthanked_count: 0,
        awaiting_payout: { count: 0, amount: 0 },
      },
      givingLive: true,
      today,
    })
    expect(prompts.some(p => p.title.includes('£100.00 ready to reclaim'))).toBe(true)
    expect(prompts.some(p => p.title.includes('missing a declaration'))).toBe(true)
  })
  test('caps at six prompts, urgent first', () => {
    const campaigns = Array.from({ length: 10 }, (_, i) => ({
      name: `Campaign ${i}`, status: 'active', raised: 0, target_amount: 100, end_date: '2026-12-20',
    }))
    const prompts = buildFundraisingPrompts({ campaigns, today })
    expect(prompts).toHaveLength(6)
    expect(prompts[0].severity).toBe('urgent')
  })
})

import {
  ACCESS_GROUPS, PRESETS, effectiveAccess, roleAccess, orgHasModule, accessSummary, matchingPreset,
  presetGrantRows, presetDefaultRows, describeChange, personalCount,
} from './accessModel'
import { ACCESS_MODULES } from './moduleAccess'

const trialOrg = { plan: 'trial', trial_expires_at: '2999-01-01T00:00:00Z', modules: [] }
const paidOrg = { plan: 'platform', modules: ['registers', 'volunteers'] }
const staff = { id: 'u1', role: 'staff' }
const admin = { id: 'a1', role: 'admin' }

test('every access module sits in exactly one group', () => {
  const grouped = ACCESS_GROUPS.flatMap(g => g.modules).sort()
  expect(grouped).toEqual(ACCESS_MODULES.map(m => m.key).sort())
})

test('Young People is never "not on plan"; paid modules can be', () => {
  expect(orgHasModule(paidOrg, 'people')).toBe(true)
  expect(orgHasModule(paidOrg, 'hr_sensitive')).toBe(true)
  expect(orgHasModule(paidOrg, 'registers')).toBe(true)
  expect(orgHasModule(paidOrg, 'payments')).toBe(false)
  expect(orgHasModule(trialOrg, 'payments')).toBe(true)
})

test('where a level comes from, in the database order', () => {
  const ctx = { org: paidOrg, grants: { 'u1:registers': 'view' }, defaults: { 'staff:volunteers': 'none' } }
  expect(effectiveAccess(admin, 'payments', ctx)).toEqual({ level: 'edit', source: 'admin' })
  expect(effectiveAccess(staff, 'payments', ctx)).toEqual({ level: 'none', source: 'plan' })
  expect(effectiveAccess(staff, 'registers', ctx)).toEqual({ level: 'view', source: 'person' })
  expect(effectiveAccess(staff, 'volunteers', ctx)).toEqual({ level: 'none', source: 'role' })
  expect(effectiveAccess(staff, 'planner', ctx)).toEqual({ level: 'edit', source: 'standard' })
  expect(effectiveAccess(staff, 'hr', ctx)).toEqual({ level: 'none', source: 'plan' })
  expect(effectiveAccess(staff, 'hr', { org: trialOrg })).toEqual({ level: 'none', source: 'standard' })
})

test('disciplinary records only open with a setting for that person', () => {
  expect(roleAccess('manager', 'hr_sensitive', { 'manager:hr_sensitive': 'edit' })).toEqual({ level: 'none', source: 'standard' })
  expect(effectiveAccess({ id: 'm', role: 'manager' }, 'hr_sensitive', { grants: { 'm:hr_sensitive': 'view' } }).level).toBe('view')
})

test('summary reads like a sentence', () => {
  expect(accessSummary(admin, { org: trialOrg })).toBe('Everything')
  expect(accessSummary(staff, { org: trialOrg })).toBe('Everything except sensitive information')
  // Managers: HR closed, Fundraising at View (totals + grants pipeline).
  expect(accessSummary({ id: 'm', role: 'manager' }, { org: trialOrg })).toBe('18 full · 1 view only · 2 none')
  expect(accessSummary(staff, { org: trialOrg, grants: { 'u1:payments': 'none', 'u1:reports': 'view' } })).toBe('13 full · 1 view only · 7 none')
})

test('presets cover every area except sensitive information, and are recognised', () => {
  const { SENSITIVE_KEYS } = require('./accessModel')
  PRESETS.forEach(p => {
    ACCESS_MODULES.filter(m => !SENSITIVE_KEYS.includes(m.key)).forEach(m => expect(['none', 'view', 'edit']).toContain(p.levels[m.key]))
    SENSITIVE_KEYS.forEach(k => expect(p.levels[k]).toBeUndefined())
  })
  expect(matchingPreset(staff, { org: trialOrg })?.key).toBe('full')
  const grants = Object.fromEntries(presetGrantRows(PRESETS[2], { orgId: 'o', userId: 'u1' }).map(r => [`u1:${r.module_key}`, r.level]))
  expect(matchingPreset(staff, { org: trialOrg, grants })?.key).toBe('view')
  expect(personalCount(staff, grants)).toBe(ACCESS_MODULES.length - SENSITIVE_KEYS.length)
})

test('sensitive information is closed to staff until an admin opens it; managers keep theirs', () => {
  const ctx = { org: trialOrg }
  ;['safeguarding', 'medical_alerts', 'payments', 'fundraising', 'hr', 'hr_sensitive'].forEach(k =>
    expect(effectiveAccess(staff, k, ctx)).toEqual({ level: 'none', source: 'standard' }))
  expect(effectiveAccess({ id: 'm', role: 'manager' }, 'safeguarding', ctx).level).toBe('edit')
  // Fundraising: managers default to View (totals + grants pipeline; donor
  // details stay admin-only in the database at every level).
  expect(effectiveAccess({ id: 'm', role: 'manager' }, 'fundraising', ctx)).toEqual({ level: 'view', source: 'standard' })
  expect(effectiveAccess(staff, 'safeguarding', { ...ctx, grants: { 'u1:safeguarding': 'view' } })).toEqual({ level: 'view', source: 'person' })
  expect(effectiveAccess(staff, 'medical_alerts', { ...ctx, defaults: { 'staff:medical_alerts': 'view' } })).toEqual({ level: 'view', source: 'role' })
  expect(ACCESS_GROUPS[ACCESS_GROUPS.length - 1]).toMatchObject({ key: 'sensitive', sensitive: true })
})

test('role presets never write per-person-only rows', () => {
  const rows = presetDefaultRows(PRESETS[0], { orgId: 'o', role: 'staff' })
  expect(rows.some(r => r.module_key === 'hr_sensitive')).toBe(false)
  expect(rows[0]).toMatchObject({ org_id: 'o', role: 'staff' })
})

test('history lines', () => {
  const names = { a1: 'Edviges', u1: 'Emilio' }
  expect(describeChange({ actor_id: 'a1', target_user: 'u1', module_key: 'payments', new_level: 'none', action: 'INSERT' }, names))
    .toBe("Edviges set Emilio's Payments to no access")
  expect(describeChange({ actor_id: 'a1', target_user: 'u1', module_key: 'payments', action: 'DELETE' }, names))
    .toBe("Edviges put Emilio's Payments back to their role")
})

test('invite choices: role or a preset, and only admins choose for managers and staff', () => {
  const { inviteAccessChoices, inviteAccessBody, canChooseInviteAccess: can } = require('./accessModel')
  expect(inviteAccessChoices('manager').map(c => c.key)).toEqual(['role', 'full', 'sessions', 'view'])
  expect(inviteAccessChoices('manager')[0].label).toBe('What every manager gets')
  expect(inviteAccessBody('role')).toEqual({})
  expect(inviteAccessBody('view')).toMatchObject({ access_preset: 'View only', access: { registers: 'view' } })
  expect(inviteAccessBody('full').access.safeguarding).toBeUndefined()
  expect(can('admin', 'staff')).toBe(true)
  expect(can('manager', 'staff')).toBe(false)
})

test('changes made together read as one line', () => {
  const { groupHistory, describeGroup } = require('./accessModel')
  const names = { a: 'Edviges', u: 'Julia' }
  const at = '2026-12-02T10:00:00.123+00:00'
  const rows = [
    { id: 1, actor_id: 'a', target_user: 'u', module_key: 'registers', new_level: 'view', action: 'INVITE', created_at: at },
    { id: 2, actor_id: 'a', target_user: 'u', module_key: 'payments', new_level: 'none', action: 'INVITE', created_at: at },
    { id: 3, actor_id: 'a', target_user: 'u', module_key: 'reports', new_level: 'view', action: 'UPDATE', created_at: '2026-12-01T09:00:00Z' },
  ]
  const groups = groupHistory(rows)
  expect(groups.map(g => g.rows.length)).toEqual([2, 1])
  expect(describeGroup(groups[0], names)).toBe('Julia joined with 2 areas set when Edviges invited them')
  expect(describeGroup(groups[1], names)).toBe("Edviges set Julia's Reports to view only")
})

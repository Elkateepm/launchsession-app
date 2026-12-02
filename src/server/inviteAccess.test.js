import { canChooseInviteAccess, cleanInviteAccess, cleanPresetLabel, inviteAccessRows, applyInviteAccess } from './inviteAccess'

test('only admins choose, and only for managers and staff', () => {
  expect(canChooseInviteAccess('admin', 'staff')).toBe(true)
  expect(canChooseInviteAccess('owner', 'manager')).toBe(true)
  expect(canChooseInviteAccess('manager', 'staff')).toBe(false)
  expect(canChooseInviteAccess('admin', 'admin')).toBe(false)
  expect(canChooseInviteAccess('admin', 'volunteer')).toBe(false)
})

test('unknown areas and levels are dropped', () => {
  expect(cleanInviteAccess({ registers: 'view', payments: 'none', bogus: 'edit', hr: 'superuser' })).toEqual({ registers: 'view', payments: 'none' })
  expect(cleanInviteAccess({ bogus: 'edit' })).toBe(null)
  expect(cleanInviteAccess(['registers'])).toBe(null)
  expect(cleanInviteAccess(null)).toBe(null)
  expect(cleanPresetLabel('  Runs sessions  ')).toBe('Runs sessions')
  expect(cleanPresetLabel('x'.repeat(80))).toHaveLength(60)
})

test('rows are the person\'s own settings, logged as an invite by the inviter', async () => {
  const rows = inviteAccessRows({ orgId: 'o', userId: 'u', access: { registers: 'view' }, actorId: 'a' })
  expect(rows.grants).toEqual([{ org_id: 'o', user_id: 'u', module_key: 'registers', level: 'view', granted_by: 'a', note: 'Chosen when invited' }])
  expect(rows.audit[0]).toMatchObject({ actor_id: 'a', target_user: 'u', action: 'INVITE', new_level: 'view' })
  const calls = []
  const client = { from: t => ({ upsert: (r, o) => { calls.push([t, 'upsert', r.length, o]); return Promise.resolve({ error: null }) }, insert: r => { calls.push([t, 'insert', r.length]); return Promise.resolve({ error: null }) } }) }
  expect(await applyInviteAccess(client, { orgId: 'o', userId: 'u', access: { registers: 'view', payments: 'none' }, actorId: 'a' })).toBe('')
  expect(calls).toEqual([['module_access_grants', 'upsert', 2, { onConflict: 'org_id,user_id,module_key' }], ['module_access_audit', 'insert', 2]])
})

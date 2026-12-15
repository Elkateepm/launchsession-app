import { deliverInvite } from './inviteDelivery'

function mockClient(result) {
  const query = { update: jest.fn(() => query), eq: jest.fn(() => query) }
  return { query, from: jest.fn(() => query), functions: { invoke: jest.fn(async () => result) } }
}

test.each([['user_profiles', 'pending_invite'], ['admin_invites', 'pending']])('records a confirmed send only against the pending %s in that organisation', async (table, pending) => {
  const client = mockClient({ data: { success: true } })
  expect(await deliverInvite(client, 'org', table, 'person', {})).toBe(true)
  expect(client.from).toHaveBeenCalledWith(table)
  expect(client.query.update).toHaveBeenCalledWith({ invite_email_status: 'sent', invite_sent_at: expect.any(String) })
  expect(client.query.eq.mock.calls).toEqual([['org_id', 'org'], ['id', 'person'], ['status', pending]])
})

test.each([{ error: 'failure' }, { data: { success: false } }, { data: null }])('a missing or negative acknowledgement records a failed attempt', async response => {
  const client = mockClient(response)
  expect(await deliverInvite(client, 'org', 'user_profiles', 'person', {})).toBe(false)
  expect(client.query.update).toHaveBeenCalledWith({ invite_email_status: 'failed' })
})

test('a thrown mail error is recorded too', async () => {
  const client = mockClient()
  client.functions.invoke.mockRejectedValue(new Error('network'))
  expect(await deliverInvite(client, 'org', 'admin_invites', 'person', {})).toBe(false)
  expect(client.query.update).toHaveBeenCalledWith({ invite_email_status: 'failed' })
})

test('warns before a repeat send if saving the receipt failed', async () => {
  const client = mockClient({ data: { success: true } })
  client.query.error = { message: 'write failed' }
  await expect(deliverInvite(client, 'org', 'admin_invites', 'person', {})).rejects.toThrow(/Email sent, but/)
})

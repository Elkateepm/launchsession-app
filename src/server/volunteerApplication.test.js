import { sendVolunteerApplication } from './volunteerApplication'

function clients({ enquiry, sendOk = true }) {
  const updates = []
  const invokes = []
  const userClient = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: enquiry, error: null }) }) }),
      update: (patch) => ({ eq: async () => { updates.push(patch); return { error: null } } }),
    }),
  }
  const adminClient = {
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { name: 'Livity', slug: 'livity-youth-edinburgh', primary_color: '#EC5428' } }) }) }) }),
    functions: { invoke: async (name, { body }) => { invokes.push(body); return { data: { results: [{ ok: sendOk }] }, error: null } } },
  }
  return { userClient, adminClient, updates, invokes }
}

const profile = { org_id: 'org-1', full_name: 'Mo' }
const enquiry = { id: 'e1', org_id: 'org-1', name: 'Sam Lee', email: 'sam@example.com', topic: 'Volunteering', status: 'new', assigned_to: null, note: null }

test('emails the applicant the full application and notes it on the enquiry', async () => {
  const c = clients({ enquiry })
  const out = await sendVolunteerApplication(c.adminClient, c.userClient, profile, 'user-1', { enquiryId: 'e1' })
  expect(out.status).toBe(200)
  expect(c.invokes[0].recipients).toEqual([{ email: 'sam@example.com', first_name: 'Sam' }])
  expect(c.invokes[0].subject).toBe('Your volunteer application for Livity')
  expect(c.invokes[0].body_html).toContain('/register-volunteer/livity-youth-edinburgh')
  expect(c.updates[0]).toMatchObject({ status: 'in_progress', assigned_to: 'user-1' })
  expect(c.updates[0].note).toMatch(/^Full application emailed /)
})

test('refuses other topics, other organisations and failed sends', async () => {
  let c = clients({ enquiry: { ...enquiry, topic: 'Donating' } })
  expect((await sendVolunteerApplication(c.adminClient, c.userClient, profile, 'u', { enquiryId: 'e1' })).status).toBe(400)
  c = clients({ enquiry: { ...enquiry, org_id: 'org-2' } })
  expect((await sendVolunteerApplication(c.adminClient, c.userClient, profile, 'u', { enquiryId: 'e1' })).status).toBe(403)
  c = clients({ enquiry: null })
  expect((await sendVolunteerApplication(c.adminClient, c.userClient, profile, 'u', { enquiryId: 'e1' })).status).toBe(404)
  c = clients({ enquiry, sendOk: false })
  const out = await sendVolunteerApplication(c.adminClient, c.userClient, profile, 'u', { enquiryId: 'e1' })
  expect(out.status).toBe(502)
  expect(c.updates).toHaveLength(0)
})

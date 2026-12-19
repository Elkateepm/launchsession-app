import React from 'react'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import FormsLibrary from './FormsLibrary'
import { ResponseInbox, orderedAnswers } from './FormsOverview'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }))

const org = { id: 'org1', slug: 'solidarity-sports' }
const base = { tag: 'Other', fields: [{ label: 'Name' }], updated_at: '2026-10-16T10:00:00Z', created_at: '2026-10-01T10:00:00Z', is_active: true, status: 'active' }
const expense = { ...base, id: 'exp', name: 'Expense Claim', description: 'A simple claim with a receipt attached.', tag: 'Registration' }
const volLive = { ...base, id: 'vol1', name: 'Volunteer Application', purpose: 'register_volunteer' }
const volDraft = { ...base, id: 'vol2', name: 'Volunteer Application', purpose: 'register_volunteer', status: 'draft', is_active: false }
const injury = { ...base, id: 'inj', name: 'Report an injury', tag: 'Safety', creates_record: 'injury' }
const FORMS = [expense, volLive, volDraft, injury]
const SUBS = [
  { id: 's1', form_id: 'exp', created_at: new Date(Date.now() - 3600e3).toISOString(), viewed_at: null, submitted_name: 'Moe' },
  { id: 's2', form_id: 'exp', created_at: new Date(Date.now() - 7200e3).toISOString(), viewed_at: null, submitted_name: 'Ash' },
  { id: 's3', form_id: 'exp', created_at: new Date(Date.now() - 86400e3 * 20).toISOString(), viewed_at: '2026-11-01T10:00:00Z', submitted_name: 'Old' },
]

const handlers = () => ({
  onCreate: jest.fn(), onTemplates: jest.fn(), onEdit: jest.fn(), onReplies: jest.fn(), onEmail: jest.fn(),
  onSetStatus: jest.fn(), onDuplicate: jest.fn(), onDelete: jest.fn(), onAccess: jest.fn(),
})

function setup(props = {}) {
  const h = handlers()
  render(<FormsLibrary org={org} forms={FORMS} submissions={SUBS} isAdmin canViewSubmissions={() => true} {...h} {...props} />)
  return h
}
const row = name => screen.getAllByRole('article', { name })

beforeEach(() => { window.innerWidth = 1024 })

test('every button on a row says what it does', () => {
  setup()
  const [expRow] = row('Expense Claim')
  const names = within(expRow).getAllByRole('button').map(b => b.getAttribute('aria-label') || b.textContent.trim())
  expect(names).toEqual(['Replies to Expense Claim: 3 in all, 2 new', 'Share', 'Edit', 'More for Expense Claim'])
  for (const b of within(expRow).getAllByRole('button')) expect(b.textContent.trim()).not.toBe('')
})

test('new replies show on the row and open that form’s replies', () => {
  const h = setup()
  const [expRow] = row('Expense Claim')
  const replies = within(expRow).getByRole('button', { name: /Replies to Expense Claim/ })
  expect(replies).toHaveTextContent('2 new')
  fireEvent.click(replies)
  expect(h.onReplies).toHaveBeenCalledWith({ formId: 'exp' })
})

test('the strip leads with new replies and goes straight to them', () => {
  const h = setup()
  const strip = screen.getByRole('region', { name: 'Needs you' })
  expect(within(strip).getByText('2 new replies')).toBeInTheDocument()
  fireEvent.click(within(strip).getByRole('button', { name: 'Read them' }))
  expect(h.onReplies).toHaveBeenCalledWith({ filter: 'new' })
})

test('a draft cannot be shared, and asks to be finished', () => {
  setup()
  const draft = row('Volunteer Application').find(a => within(a).queryByText('Draft'))
  expect(within(draft).queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()
  expect(within(draft).getByRole('button', { name: /Edit draft/ })).toBeInTheDocument()
})

test('twin forms are pointed out, and Compare shows just the two', () => {
  setup()
  for (const a of row('Volunteer Application')) expect(within(a).getByRole('note')).toBeInTheDocument()
  const jobs = within(screen.getByRole('region', { name: 'Needs you' }))
  fireEvent.click(jobs.getByRole('button', { name: /more/ }))
  fireEvent.click(jobs.getByRole('button', { name: 'Compare' }))
  expect(screen.getAllByRole('article')).toHaveLength(2)
  expect(screen.getByText(/Showing the 2 forms called “Volunteer Application”/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show all forms' }))
  expect(screen.getAllByRole('article')).toHaveLength(4)
})

test('pick a type from one list, and All types to clear it', () => {
  setup()
  expect(screen.queryByRole('combobox', { name: 'Type of form' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
  const types = screen.getByRole('combobox', { name: 'Type of form' })
  expect([...types.options].map(o => o.textContent)).toEqual(['All types (4)', 'Safety & health (1)', 'Staff & volunteers (2)', 'Requests & claims (1)'])
  fireEvent.change(types, { target: { value: 'people' } })
  expect(screen.getAllByRole('article')).toHaveLength(2)
  fireEvent.change(types, { target: { value: 'all' } })
  expect(screen.getAllByRole('article')).toHaveLength(4)
})

test('one column: no side panels of sessions or replies beside the forms', () => {
  window.innerWidth = 1440
  setup()
  expect(screen.queryByRole('region', { name: 'Post-session reviews' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Latest replies' })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: /Your forms/ })).toBeInTheDocument()
})

test('unread replies to session feedback still show in Needs you, but its forms are not twins', () => {
  const fb1 = { ...base, id: 'fb1', name: 'How was volunteering?', purpose: 'Volunteer feedback' }
  const fb2 = { ...base, id: 'fb2', name: 'How was volunteering?', purpose: 'Volunteer feedback' }
  const subs = [{ id: 'x1', form_id: 'fb1', created_at: new Date().toISOString(), viewed_at: null }]
  setup({ forms: [expense], allForms: [expense, fb1, fb2], submissions: subs })
  const strip = screen.getByRole('region', { name: 'Needs you' })
  expect(within(strip).getByText('1 new reply')).toBeInTheDocument()
  expect(within(strip).queryByText(/forms called "How was volunteering\?"/)).not.toBeInTheDocument()
  expect(screen.getAllByRole('article')).toHaveLength(1)
})

test('More holds the rarer jobs, and Archive archives', () => {
  const h = setup()
  const [expRow] = row('Expense Claim')
  fireEvent.click(within(expRow).getByRole('button', { name: 'More for Expense Claim' }))
  const menu = screen.getByRole('menu', { name: 'More for Expense Claim' })
  expect(within(menu).getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Preview', 'Make a copy', 'Who can read replies', 'Move back to draft', 'Archive', 'Delete'])
  fireEvent.click(within(menu).getByRole('menuitem', { name: 'Archive' }))
  expect(h.onSetStatus).toHaveBeenCalledWith(expense, 'archived')
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})

test('Share puts the link, email, QR code and preview in one place', () => {
  const h = setup()
  fireEvent.click(within(row('Expense Claim')[0]).getByRole('button', { name: 'Share' }))
  const dialog = screen.getByRole('dialog', { name: 'Share this form' })
  expect(within(dialog).getByLabelText('Link to the form')).toHaveValue('http://localhost/forms/solidarity-sports/exp')
  fireEvent.click(within(dialog).getByRole('button', { name: /Email it/ }))
  expect(h.onEmail).toHaveBeenCalledWith(expense)
})

test('someone who may not read replies is told so, and cannot edit', () => {
  window.innerWidth = 1440
  setup({ isAdmin: false, canViewSubmissions: () => false })
  const [expRow] = row('Expense Claim')
  expect(within(expRow).getByText('Admins read replies')).toBeInTheDocument()
  expect(within(expRow).queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument()
  expect(within(expRow).queryByRole('button', { name: /More/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Needs you' })).not.toBeInTheDocument()
})

test('on a phone, More opens as a sheet with big targets', () => {
  window.innerWidth = 390
  setup()
  fireEvent.click(within(row('Expense Claim')[0]).getByRole('button', { name: 'More for Expense Claim' }))
  const items = within(screen.getByRole('menu')).getAllByRole('menuitem')
  for (const i of items) expect(parseInt(i.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
})

describe('the replies inbox', () => {
  const rows = [
    { id: 'r1', form_id: 'exp', created_at: '2026-11-30T10:00:00Z', viewed_at: null, review_status: 'new', submitted_name: 'Moe', data: { Amount: '£12', Name: 'Moe', Receipt: true } },
    { id: 'r2', form_id: 'inj', created_at: '2026-11-29T10:00:00Z', viewed_at: '2026-11-29T11:00:00Z', review_status: 'reviewed', submitted_name: 'Sam', data: {} },
  ]
  let update
  beforeEach(() => {
    update = jest.fn(() => ({ in: () => ({ is: () => Promise.resolve({ error: null }) }) }))
    supabase.from.mockImplementation(() => ({
      select: () => ({ eq: () => ({ order: () => ({ limit: () => Promise.resolve({ data: rows }) }) }) }),
      update,
    }))
  })

  test('desktop keeps the reply list in view and only marks an explicitly opened reply read', async () => {
    const { rerender } = render(<ResponseInbox wide org={org} forms={FORMS} />)
    const first = await screen.findByRole('button', { name: /Moe/ })
    expect(screen.getByText('Select a reply to read it here')).toBeInTheDocument()
    expect(update).not.toHaveBeenCalled()
    fireEvent.click(first)
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    expect(within(screen.getByRole('region', { name: 'Selected reply' })).getByText('£12')).toBeVisible()
    expect(screen.getByRole('button', { name: /Moe/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /Sam/ }))
    expect(screen.queryByText('£12')).not.toBeInTheDocument()
    rerender(<ResponseInbox org={org} forms={FORMS} />)
    expect(screen.getByRole('heading', { name: 'Sam' })).toBeVisible()
    expect(screen.getByRole('button', { name: /All replies/ })).toBeVisible()
    rerender(<ResponseInbox wide org={org} forms={FORMS} />)
    expect(screen.getByRole('button', { name: /Sam/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('Search replies'), { target: { value: 'Moe' } })
    expect(screen.queryByRole('region', { name: 'Selected reply' })).not.toBeInTheDocument()
    expect(update).toHaveBeenCalledTimes(1)
  })

  test('opens on one form when asked, and New means not opened yet', async () => {
    render(<ResponseInbox org={org} forms={FORMS} initialFormId="exp" />)
    expect(await screen.findByText('Moe')).toBeInTheDocument()
    expect(screen.queryByText('Sam')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^New/ })).toHaveTextContent('1')
  })

  test('opening replies from a review limits the query to that session and respects form access', async () => {
    const query = {
      select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({ data: rows.map(r => ({ ...r, session_id: 's1' })) }),
    }
    supabase.from.mockReturnValue(query)
    render(<ResponseInbox org={org} forms={[expense]} initialSessionId="s1"
      sessions={[{ id: 's1', title: 'Club', session_date: '2026-12-09' }]} />)
    await screen.findByText('Moe')
    expect(query.eq).toHaveBeenCalledWith('org_id', org.id)
    expect(query.eq).toHaveBeenCalledWith('session_id', 's1')
    expect(screen.getByLabelText('Replies about')).toHaveValue('s1')
    expect(screen.queryByText('Sam')).not.toBeInTheDocument()
  })

  test('opening a reply marks it read, and shows answers in the form’s order', async () => {
    const onChanged = jest.fn()
    const form = { ...expense, fields: [{ label: 'Name' }, { label: 'Amount' }, { label: 'Receipt' }] }
    render(<ResponseInbox org={org} forms={[form, injury]} onChanged={onChanged} />)
    fireEvent.click(await screen.findByRole('button', { name: /Moe/ }))
    await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ viewed_at: expect.any(String) })))
    expect(onChanged).toHaveBeenCalled()
    const terms = screen.getAllByRole('term').map(t => t.textContent)
    expect(terms).toEqual(['Name', 'Amount', 'Receipt'])
    expect(screen.getByText('Yes')).toBeInTheDocument()
  })
})

test('answers a form no longer asks still show, after the ones it does', () => {
  expect(orderedAnswers({ fields: [{ label: 'B' }, { label: 'A' }] }, { A: 1, Old: 2, B: 3 }).map(([k]) => k)).toEqual(['B', 'A', 'Old'])
  expect(orderedAnswers(undefined, null)).toEqual([])
})

test('flags, new replies and drafts come first without revealing restricted reply activity', () => {
  const flagged = { id: 's4', form_id: 'inj', review_status: 'needs_review', viewed_at: '2026-11-02T10:00:00Z' }
  setup({ submissions: [...SUBS, flagged] })
  const list = screen.getAllByRole('article')
  expect(list[0]).toBe(row('Report an injury')[0])
  expect(list[1]).toBe(row('Expense Claim')[0])
  expect(within(list[2]).getByRole('button', { name: 'Edit draft' })).toBeTruthy()
})

test('a hidden flag cannot promote a form above the visible draft', () => {
  const submissions = [{ id: 's4', form_id: 'inj', review_status: 'needs_review' }]
  setup({ submissions, canViewSubmissions: f => f.id !== 'inj' })
  expect(within(screen.getAllByRole('article')[0]).getByRole('button', { name: 'Edit draft' })).toBeTruthy()
})

test('desktop status shortcuts keep the current filters when the sidebar changes width', () => {
  const props = { org, forms: FORMS, submissions: SUBS, isAdmin: true, canViewSubmissions: () => true, ...handlers() }
  const { rerender } = render(<FormsLibrary wide {...props} />)
  fireEvent.click(screen.getByRole('button', { name: 'Drafts 1' }))
  expect(screen.getAllByRole('article')).toHaveLength(1)
  fireEvent.change(screen.getByLabelText('Find a form'), { target: { value: 'Volunteer' } })
  rerender(<FormsLibrary {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Filters/ }))
  expect(screen.getByLabelText('Form status')).toHaveValue('draft')
  expect(screen.getByLabelText('Find a form')).toHaveValue('Volunteer')
})

test('desktop limits last reply dates and counts to forms the viewer can read', () => {
  setup({ wide: true, isAdmin: false, canViewSubmissions: () => false })
  const [exp] = row('Expense Claim')
  expect(within(exp).getByText('Admins only')).toBeInTheDocument()
  expect(within(exp).queryByRole('time')).not.toBeInTheDocument()
  expect(within(exp).queryByRole('button', { name: /Replies/ })).not.toBeInTheDocument()
})

import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import '@testing-library/jest-dom'
import BrandingCentre from './BrandingCentre'
import { BrandMark } from './BrandPreview'
import { supabase } from '../../../lib/supabase'
import { prepareBrandImage } from '../../../lib/brandImage'
import { brandGuide, draftFromOrg, validateBrand } from './brandingModel'

jest.mock('../../../lib/supabase', () => ({ supabase: { from: jest.fn(), storage: { from: jest.fn() } } }))
jest.mock('../../../lib/brandImage', () => ({ BRAND_IMAGE_TYPES: ['image/png'], prepareBrandImage: jest.fn(), extensionFor: () => 'png' }))
jest.mock('./logoColours', () => ({ extractDominantColors: () => Promise.resolve([]) }))
const org = { id: 'org-a', name: 'Community Club', primary_color: '#315B46', branding_enabled: true }
let update, eq, select, upload, maybeSingle
beforeEach(() => {
  update = jest.fn(); eq = jest.fn(); select = jest.fn().mockResolvedValue({ data: [{ id: org.id }], error: null })
  maybeSingle = jest.fn().mockResolvedValue({ data: { brand_draft: null }, error: null })
  update.mockReturnValue({ eq }); eq.mockReturnValue({ select, maybeSingle })
  supabase.from.mockReturnValue({ update, select: jest.fn(() => ({ eq })) })
  upload = jest.fn().mockResolvedValue({ error: null })
  supabase.storage.from.mockReturnValue({ upload, getPublicUrl: path => ({ data: { publicUrl: `https://assets.example/${path}` } }) })
  URL.createObjectURL = jest.fn(() => 'blob:draft-logo'); URL.revokeObjectURL = jest.fn()
  if (!global.crypto) global.crypto = {}
  Object.defineProperty(global.crypto, 'randomUUID', { configurable: true, value: () => 'unique-version' })
  jest.clearAllMocks()
})
const clickPublish = () => { fireEvent.click(screen.getAllByRole('button', { name: /Publish brand/ })[0]); fireEvent.click(screen.getByRole('button', { name: 'Publish now' })) }
const openIdentity = () => fireEvent.click(screen.getByRole('button', { name: 'Identity', exact: true }))
const orgNameField = () => screen.getByRole('textbox', { name: /Organisation name/ })
const editName = () => { openIdentity(); fireEvent.change(orgNameField(), { target: { value: 'New Club' } }) }
test('drafts update previews without writing, and comparison restores published values', () => {
  render(<BrandingCentre org={org} />); editName()
  expect(within(screen.getByTestId('brand-preview')).getByText('New Club')).toBeInTheDocument()
  expect(update).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Compare with published' }))
  expect(within(screen.getByTestId('brand-preview')).getByText(org.name)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Revert to published' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirm revert' }))
  expect(orgNameField()).toHaveValue(org.name)
})
test('publishing is scoped to the current organisation and updates the published snapshot', async () => {
  const refreshOrg = jest.fn().mockResolvedValue()
  render(<BrandingCentre org={org} refreshOrg={refreshOrg} />); editName()
  clickPublish()
  await screen.findByText(/Your brand is published/)
  expect(supabase.from).toHaveBeenCalledWith('organisations')
  expect(eq).toHaveBeenCalledWith('id', 'org-a')
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Club', logo_url: null }))
  expect(refreshOrg).toHaveBeenCalledTimes(1)
  expect(screen.getAllByRole('button', { name: 'Publish brand' })[0]).toBeDisabled()
})
test.each([
  [{ data: [], error: null }, /not saved/],
  [{ data: null, error: { message: 'Permission denied' } }, /Permission denied/],
])('failed writes preserve the draft and do not report success', async (result, message) => {
  select.mockResolvedValue(result)
  render(<BrandingCentre org={org} />); editName()
  clickPublish()
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(orgNameField()).toHaveValue('New Club')
  expect(screen.queryByText(/Your brand is published/)).not.toBeInTheDocument()
})
test('a rejected network request exits saving and permits retry', async () => {
  select.mockRejectedValueOnce(new Error('Network unavailable'))
  render(<BrandingCentre org={org} />); editName()
  clickPublish()
  expect(await screen.findByRole('alert')).toHaveTextContent('Network unavailable')
  expect(screen.getAllByRole('button', { name: /Publish brand/ })[0]).toBeEnabled()
})
test('a failed organisation refresh does not misreport a successful publication', async () => {
  render(<BrandingCentre org={org} refreshOrg={() => Promise.reject(new Error('Offline'))} />); editName()
  clickPublish()
  await screen.findByText(/Refresh the app to load/)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
test('new image uploads use versioned org paths and stop the database update on failure', async () => {
  const image = new File(['png'], 'logo.png', { type: 'image/png' })
  prepareBrandImage.mockResolvedValue(image); upload.mockResolvedValue({ error: { message: 'Upload refused' } })
  render(<BrandingCentre org={{ ...org, logo_url: 'https://assets.example/old.png' }} />); openIdentity()
  fireEvent.change(screen.getByLabelText('Upload primary logo'), { target: { files: [image] } })
  await waitFor(() => expect(screen.getAllByRole('button', { name: /Publish brand/ })[0]).toBeEnabled())
  clickPublish()
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload refused')
  expect(upload).toHaveBeenCalledWith('org-a/logo-unique-version.png', image, { contentType: 'image/png', upsert: false })
  expect(update).not.toHaveBeenCalled()
})
test('presets update draft colours and typography; reset includes all brand fields', () => {
  render(<BrandingCentre org={{ ...org, brand_font: 'lora', email_sender_name: 'Custom sender' }} />)
  fireEvent.click(screen.getByRole('button', { name: 'Colours', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: /Studio/ }))
  expect(screen.getByLabelText('Primary hex colour')).toHaveValue('#5947A8')
  fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' })); fireEvent.click(screen.getByRole('button', { name: 'Confirm reset' }))
  expect(screen.getByLabelText('Primary hex colour')).toHaveValue('#1B9AAA')
  expect(update).not.toHaveBeenCalled()
})
test('invalid colours cannot be published', async () => {
  render(<BrandingCentre org={org} />)
  fireEvent.click(screen.getByRole('button', { name: 'Colours', exact: true }))
  fireEvent.change(screen.getByLabelText('Primary hex colour'), { target: { value: '#ZZZZZZ' } })
  clickPublish()
  expect(await screen.findByRole('alert')).toHaveTextContent('six-digit hex')
  expect(update).not.toHaveBeenCalled()
})
test('brand kit uses published data even when there are draft edits', () => {
  render(<BrandingCentre org={org} />); editName()
  fireEvent.click(screen.getByRole('button', { name: 'Brand kit', pressed: false }))
  expect(screen.getByRole('textbox', { name: 'Published brand details' }).value).toContain('Community Club')
  expect(screen.getByRole('textbox', { name: 'Published brand details' }).value).not.toContain('New Club')
})
test('downloadable guide escapes organisation text and rejects executable asset links', () => {
  const guide = brandGuide(draftFromOrg({ ...org, name: '<script>alert(1)</script>', logo_url: 'javascript:alert(1)' }))
  expect(guide).not.toContain('<script>'); expect(guide).not.toContain('javascript:')
  expect(guide).toContain('&lt;script&gt;')
  expect(validateBrand(draftFromOrg({ ...org, primary_color: '#12345z' }))).toMatch(/six-digit/)
})

test('state banner counts draft changes and the publish summary lists them before anything goes live', async () => {
  render(<BrandingCentre org={org} />)
  expect(screen.getByText('Published · live everywhere')).toBeInTheDocument()
  editName()
  expect(screen.getAllByText(/Draft changes — not live yet \(1\)/).length).toBeGreaterThan(0)
  expect(screen.getAllByText('Organisation name').length).toBeGreaterThan(0)
  fireEvent.click(screen.getAllByRole('button', { name: /Publish brand \(1\)/ })[0])
  const dialog = screen.getByRole('dialog', { name: 'Publish this brand' })
  expect(within(dialog).getByText('New Club')).toBeInTheDocument()
  expect(update).not.toHaveBeenCalled()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Not yet' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(update).not.toHaveBeenCalled()
})
test('publish sheet layers above the mobile bottom bar so its actions stay tappable', () => {
  render(<BrandingCentre org={org} />)
  editName()
  fireEvent.click(screen.getAllByRole('button', { name: /Publish brand \(1\)/ })[0])
  const dialog = screen.getByRole('dialog', { name: 'Publish this brand' })
  // Bottom bar is zIndex 9999 and its Launch disc 10003; the sheet must clear both.
  expect(Number(dialog.style.zIndex)).toBeGreaterThan(10003)
  expect(within(dialog).getByRole('button', { name: 'Publish now' })).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: 'Not yet' })).toBeInTheDocument()
})
test('a saved draft is restored on open and publishing clears it', async () => {
  maybeSingle.mockResolvedValue({ data: { brand_draft: { name: 'Saved Club', primary_color: '#315B46' } }, error: null })
  render(<BrandingCentre org={org} />)
  expect((await screen.findAllByText(/Draft changes — not live yet/)).length).toBeGreaterThan(0)
  openIdentity()
  expect(orgNameField()).toHaveValue('Saved Club')
  clickPublish()
  await screen.findByText(/Your brand is published/)
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ name: 'Saved Club', brand_draft: null }))
})
test('save draft persists without publishing', async () => {
  render(<BrandingCentre org={org} />); editName()
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await screen.findByText(/Draft saved\. It stays unpublished/)
  expect(update).toHaveBeenCalledWith({ brand_draft: expect.objectContaining({ name: 'New Club' }) })
  expect(screen.getAllByText(/Draft changes — not live yet/).length).toBeGreaterThan(0)
})
test('locked centre shows LaunchSession branding with editing disabled and no publish path', () => {
  render(<BrandingCentre org={org} locked />)
  expect(screen.getByText('Locked on LaunchSession branding')).toBeInTheDocument()
  expect(within(screen.getByTestId('brand-preview')).getByText('LaunchSession')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Publish brand/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
  openIdentity()
  expect(orgNameField()).toBeDisabled()
  expect(orgNameField()).toHaveValue('LaunchSession')
})
test('preview surfaces include Home, More, poster and email from the draft', () => {
  render(<BrandingCentre org={org} />)
  for (const label of ['Home', 'More & bottom bar', 'Sign-in', 'Sign-up poster', 'Broadcast email']) {
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(screen.getByTestId('brand-preview')).toBeInTheDocument()
  }
  expect(within(screen.getByTestId('brand-preview')).getByText(/From:/)).toBeInTheDocument()
})

test('published state and actions live once, in the banner -- no floating ribbon', () => {
  const { container } = render(<BrandingCentre org={org} />)
  expect(screen.getAllByText('Published · live everywhere')).toHaveLength(1)
  expect(screen.getAllByRole('button', { name: 'Publish brand' })).toHaveLength(1)
  expect(container.querySelector('footer')).toBeNull()
  const banner = screen.getByText('Published · live everywhere').closest('[role="status"]')
  expect(within(banner).getByRole('button', { name: 'Reset to defaults' })).toBeInTheDocument()
  expect(within(banner).getByRole('button', { name: 'Publish brand' })).toBeInTheDocument()
})
test('logo tile padding is a share of the tile, not of the card around it', () => {
  render(<BrandMark src="https://assets.example/logo.png" name="Community Club" size={58} padding={6} />)
  const img = screen.getByAltText('Community Club logo')
  // 6% of the 58px tile. Percentage padding would resolve against the
  // containing card's width and crush the logo to a dash.
  expect(img.parentElement.style.padding).toBe('3px')
})

import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import QRShareSheet from './QRShareSheet'
import { getTerms } from '../../lib/terminology'

let mockTerms = getTerms(null)
jest.mock('../../context/OrgContext', () => ({ useTerms: () => mockTerms }))

// Records every QR the sheet generates, and draws the canvas+img pair
// qrcodejs would produce so the poster path has a canvas to reuse.
const qrCalls = []
class FakeQRCode {
  constructor(el, opts) {
    qrCalls.push(opts)
    const canvas = document.createElement('canvas')
    canvas.width = opts.width
    canvas.height = opts.height
    el.appendChild(canvas)
    const img = document.createElement('img')
    el.appendChild(img)
  }
}

const org = {
  id: 'o1', name: 'Solidarity Sports', slug: 'solidarity-sports',
  logo_url: '/ss-logo.png', primary_color: '#1d3552', secondary_color: '#12263c',
  slogan: 'Every child deserves happiness',
}

const fakeCtx = () => ({
  fillStyle: '', strokeStyle: '', lineWidth: 0, font: '', textAlign: '', textBaseline: '', globalAlpha: 1, imageSmoothingEnabled: true,
  measureText: t => ({ width: String(t).length * 20 }),
  fillRect: jest.fn(), fill: jest.fn(), stroke: jest.fn(), beginPath: jest.fn(), moveTo: jest.fn(), arcTo: jest.fn(), closePath: jest.fn(),
  createLinearGradient: () => ({ addColorStop: jest.fn() }),
  drawImage: jest.fn(), fillText: jest.fn(),
})

beforeEach(() => {
  qrCalls.length = 0
  mockTerms = getTerms(null)
  window.QRCode = FakeQRCode
  // jsdom never loads images; make the logo load succeed immediately so the
  // poster path doesn't sit out its real-world timeout.
  global.Image = class {
    constructor() { this.width = 100; this.height = 100 }
    set src(v) { this._src = v; setTimeout(() => this.onload && this.onload(), 0) }
    get src() { return this._src }
  }
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue(undefined) } })
  delete navigator.share
  URL.createObjectURL = jest.fn(() => 'blob:poster')
  URL.revokeObjectURL = jest.fn()
  HTMLCanvasElement.prototype.getContext = jest.fn(() => fakeCtx())
  HTMLCanvasElement.prototype.toBlob = jest.fn(cb => cb(new Blob(['png'], { type: 'image/png' })))
})

afterEach(() => { delete window.QRCode; jest.restoreAllMocks() })

test('opens branded, on the young-person code, saying who it is for', async () => {
  render(<QRShareSheet org={org} onClose={() => {}} />)
  expect(screen.getByRole('dialog', { name: 'Sign-up QR code' })).toBeInTheDocument()
  // Org name appears in the header and again inside the poster card.
  expect(screen.getAllByText('Solidarity Sports').length).toBeGreaterThanOrEqual(2)
  expect(screen.getByRole('button', { name: /A young person/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('Young Person sign-up')).toBeInTheDocument()
  expect(screen.getByText('Register your young person')).toBeInTheDocument()
  expect(screen.getByText(/This code opens the young person registration form\./)).toBeInTheDocument()
  expect(screen.getByText(/It is not the adult participant form or the volunteer form\./)).toBeInTheDocument()
  expect(screen.getByText('Every child deserves happiness')).toBeInTheDocument()
  expect(screen.getByText('Powered by LaunchSession')).toBeInTheDocument()
  await waitFor(() => expect(qrCalls).toHaveLength(1))
  expect(qrCalls[0].text).toBe(`${window.location.origin}/register-child/solidarity-sports`)
})

test('switching audience swaps the code, the words and the actions', async () => {
  render(<QRShareSheet org={org} onClose={() => {}} />)
  await waitFor(() => expect(qrCalls).toHaveLength(1))
  fireEvent.click(screen.getByRole('button', { name: /A volunteer/ }))
  expect(screen.getByRole('button', { name: /A volunteer/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('Volunteer sign-up')).toBeInTheDocument()
  expect(screen.getByText('Volunteer with us')).toBeInTheDocument()
  expect(screen.getByText(/This code opens the volunteer application form\./)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Copy volunteer link' })).toBeInTheDocument()
  await waitFor(() => expect(qrCalls).toHaveLength(2))
  expect(qrCalls[1].text).toBe(`${window.location.origin}/register-volunteer/solidarity-sports`)
})

test('copy writes the current audience link and says so', async () => {
  render(<QRShareSheet org={org} onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: /A volunteer/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Copy volunteer link' }))
  await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(`${window.location.origin}/register-volunteer/solidarity-sports`))
  expect(await screen.findByRole('button', { name: '✓ Copied' })).toBeInTheDocument()
})

test('share names the audience', async () => {
  navigator.share = jest.fn().mockResolvedValue(undefined)
  render(<QRShareSheet org={org} onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Share' }))
  expect(navigator.share).toHaveBeenCalledWith({
    title: 'Register your young person — Solidarity Sports',
    url: `${window.location.origin}/register-child/solidarity-sports`,
  })
})

test('poster download produces an audience-named PNG', async () => {
  const clicks = []
  const origCreate = document.createElement.bind(document)
  jest.spyOn(document, 'createElement').mockImplementation((tag, ...rest) => {
    const el = origCreate(tag, ...rest)
    if (tag === 'a') el.click = () => clicks.push({ download: el.download, href: el.href })
    return el
  })
  render(<QRShareSheet org={org} onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: /A volunteer/ }))
  fireEvent.click(screen.getByRole('button', { name: /Download printable poster/ }))
  expect(await screen.findByText('✓ Poster downloaded')).toBeInTheDocument()
  expect(clicks).toEqual([{ download: 'solidarity-sports-volunteer-sign-up-poster.png', href: 'blob:poster' }])
})

test('an organisation with no branding saved still gets a clean sheet', () => {
  render(<QRShareSheet org={{ id: 'o2', name: 'Riverside Youth Club', slug: 'riverside' }} onClose={() => {}} />)
  expect(screen.getAllByText('Riverside Youth Club').length).toBeGreaterThanOrEqual(2)
  expect(screen.queryByText('Every child deserves happiness')).not.toBeInTheDocument()
  expect(screen.getByText(/register-child\/riverside/)).toBeInTheDocument()
})

test('copy follows the organisation terminology', () => {
  mockTerms = getTerms('sports_club')
  render(<QRShareSheet org={org} onClose={() => {}} />)
  expect(screen.getByText('Player sign-up')).toBeInTheDocument()
  expect(screen.getByText('Register your player')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Copy player link' })).toBeInTheDocument()
})

test('the adult participant audience swaps the code, words and actions', async () => {
  navigator.share = jest.fn().mockResolvedValue(undefined)
  render(<QRShareSheet org={org} onClose={() => {}} />)
  await waitFor(() => expect(qrCalls).toHaveLength(1))
  fireEvent.click(screen.getByRole('button', { name: /An adult participant/ }))
  expect(screen.getByRole('button', { name: /An adult participant/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('They register themselves (18+)')).toBeInTheDocument()
  expect(screen.getByText('Adult participant sign-up')).toBeInTheDocument()
  expect(screen.getByText('Register as a participant')).toBeInTheDocument()
  expect(screen.getByText(/This code opens the adult participant registration form \(18\+\)\./)).toBeInTheDocument()
  expect(screen.getByText(/It is not the young person registration form or the volunteer form\./)).toBeInTheDocument()
  await waitFor(() => expect(qrCalls).toHaveLength(2))
  expect(qrCalls[1].text).toBe(`${window.location.origin}/register-child/solidarity-sports?self=1`)

  fireEvent.click(screen.getByRole('button', { name: 'Copy adult participant link' }))
  await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(`${window.location.origin}/register-child/solidarity-sports?self=1`))
  fireEvent.click(screen.getByRole('button', { name: 'Share' }))
  expect(navigator.share).toHaveBeenCalledWith({
    title: 'Register as a participant — Solidarity Sports',
    url: `${window.location.origin}/register-child/solidarity-sports?self=1`,
  })
})

test('adult poster download produces an adult-named PNG', async () => {
  const clicks = []
  const origCreate = document.createElement.bind(document)
  jest.spyOn(document, 'createElement').mockImplementation((tag, ...rest) => {
    const el = origCreate(tag, ...rest)
    if (tag === 'a') el.click = () => clicks.push({ download: el.download, href: el.href })
    return el
  })
  render(<QRShareSheet org={org} onClose={() => {}} initial="adult" />)
  expect(screen.getByRole('button', { name: /An adult participant/ })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: /Download printable poster/ }))
  expect(await screen.findByText('✓ Poster downloaded')).toBeInTheDocument()
  expect(clicks).toEqual([{ download: 'solidarity-sports-adult-sign-up-poster.png', href: 'blob:poster' }])
})

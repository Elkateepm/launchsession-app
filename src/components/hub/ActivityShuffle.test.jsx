import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { dailyCard, deck, drawCard } from '../../lib/activityDeck'
import { newBlock, STARTER_ACTIVITIES } from '../../lib/sessionPlan'
import ActivityShuffle from './ActivityShuffle'

// jsdom lacks the native modal API. The real dialog handles focus and Escape.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  jest.useRealTimers()
})

const today = '2026-12-05'
const mount = (orgId = 'club', userId = 'staff') => render(
  <ActivityShuffle today={today} orgId={orgId} userId={userId} canPlan />
)
const dialog = () => within(screen.getByRole('dialog'))
const click = (name, scope = screen) => fireEvent.click(scope.getByRole('button', { name }))
const close = () => click('Close activity window')

test('the daily suggestion rotates and a full shuffle visits every card before repeating', () => {
  const first = dailyCard(today, 'club')
  expect(dailyCard(today, 'club')).toBe(first)
  expect(dailyCard('2026-12-06', 'club')).not.toBe(first)
  let pick = { id: first.id, seen: [] }
  const ids = new Set([first.id])
  for (let i = 1; i < deck.length; i++) {
    pick = drawCard(pick.id, pick.seen, () => 0)
    ids.add(pick.id)
  }
  expect(ids.size).toBe(deck.length)
  expect(drawCard(pick.id, pick.seen, () => 0).id).not.toBe(pick.id)
})

test('every card can be picked in the planner with its steps, duration and adaptation intact', () => {
  for (const a of deck) {
    const matches = STARTER_ACTIVITIES.filter(item => item.title === a.title)
    expect(matches).toHaveLength(1)
    const block = newBlock(matches[0])
    expect(block).toMatchObject({ minutes: a.minutes, easier: a.variation, equipment: [] })
    expect(a.steps).toHaveLength(3)
    for (const step of a.steps) expect(block.details).toContain(step)
  }
})

test('browse by type and time, read a guide and return to the same selection', () => {
  mount()
  click(/Browse \d+/)
  fireEvent.change(dialog().getByLabelText('Activity type'), { target: { value: 'meet' } })
  fireEvent.change(dialog().getByLabelText('Time available'), { target: { value: '2' } })
  expect(dialog().queryByText('Human remote control')).toBeNull()
  expect(dialog().queryByText('This or that?')).toBeNull()
  click(/Impossible pockets/, dialog())
  expect(dialog().getAllByRole('listitem')).toHaveLength(3)
  expect(dialog().getByText(/Planning ahead/)).toBeInTheDocument()
  click('Browse activities', dialog())
  expect(dialog().getByLabelText('Time available')).toHaveValue('2')
  expect(dialog().getByLabelText('Activity type')).toHaveValue('meet')
  close()
  expect(screen.getByRole('heading', { name: 'Impossible pockets' })).toBeInTheDocument()
})

test('bookmarks persist for the same user and organisation only', () => {
  const home = mount()
  const title = screen.getByRole('heading', { level: 3 }).textContent
  click('Save to favourites')
  home.unmount()
  const otherClub = mount('another')
  expect(screen.getByLabelText('Save to favourites')).toBeInTheDocument()
  click(/Browse \d+/)
  expect(dialog().getByText('Favourites (0)')).toBeInTheDocument()
  otherClub.unmount()
  const otherUser = mount('club', 'someone else')
  expect(screen.getByLabelText('Save to favourites')).toBeInTheDocument()
  otherUser.unmount()
  mount()
  click(/Browse \d+/)
  click('Favourites (1)', dialog())
  expect(dialog().getByText(title)).toBeInTheDocument()
  click('Remove from favourites', dialog())
  expect(dialog().getByText(/Tap the bookmark/)).toBeInTheDocument()
})

test('a running timer survives leaving Home, stays with its card and can pause, finish and reset', () => {
  jest.useFakeTimers('modern')
  const home = mount()
  click(/Browse \d+/)
  click(/Impossible pockets/, dialog())
  click('Start timer')
  close()
  home.unmount()
  act(() => { jest.advanceTimersByTime(15000) })
  mount()
  expect(screen.getByRole('timer')).toHaveTextContent('1:45')
  click('Shuffle')
  click('How to play')
  click(/Return to Impossible pockets timer/)
  click('Pause')
  act(() => { jest.advanceTimersByTime(90000) })
  expect(dialog().getByRole('timer')).toHaveTextContent('1:45')
  click('Resume')
  act(() => { jest.advanceTimersByTime(105000) })
  expect(dialog().getByRole('timer')).toHaveTextContent('Time’s up!')
  click('Go again')
  expect(dialog().getByRole('timer')).toHaveTextContent('2:00')
  click('Reset timer')
  expect(screen.queryByRole('timer')).toBeNull()
})

test('instructions can be copied manually when clipboard access is unavailable', async () => {
  mount()
  click('How to play')
  click('Copy instructions')
  const field = await screen.findByRole('textbox', { name: /Select the instructions/ })
  const a = dailyCard(today, 'club')
  expect(field.value).toContain(a.title)
  expect(field.value).toContain(a.steps[2])
  expect(field.value).toContain(a.variation)
})

import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { PeopleHeader, PeopleTabs, PeopleSummary } from './PeopleWorkspace'

const org = { name: 'Solidarity Sports', primary_color: '#4714ff', secondary_color: '#A4B896', accent_color: '#D6AD73', logo_url: 'https://example.test/logo.png' }
const terms = { People: 'Young People', people: 'young people', person: 'young person', Groups: 'Groups' }
const stats = { total: 95, onSite: 12, activeThisMonth: 79, medical: 24, attention: 91, pendingRegs: 2 }

test('the header is the organisation banner, with its logo, name and the page actions', () => {
  const onAdd = jest.fn(), onInvite = jest.fn(), onOnSite = jest.fn()
  const { container } = render(<PeopleHeader org={org} terms={terms} stats={stats} onAdd={onAdd} onInvite={onInvite} onOnSite={onOnSite} />)
  expect(screen.getByRole('region', { name: 'Solidarity Sports Young People' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1, name: 'Young People' })).toBeInTheDocument()
  expect(container.querySelector('[data-org-logo] img').getAttribute('src')).toBe('https://example.test/logo.png')
  expect(screen.queryByText('PEOPLE & CONNECTIONS')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '+ Add young person' }))
  expect(onAdd).toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: /QR/i })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Invite & register/ }))
  expect(onInvite).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /12 on site/ }))
  expect(onOnSite).toHaveBeenCalled()
})

test('tabs mark the open section and show counts', () => {
  const onChange = jest.fn()
  render(<PeopleTabs terms={terms} stats={stats} value="directory" onChange={onChange} />)
  expect(screen.getByRole('button', { name: /Directory/ })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('button', { name: /Registration requests/ }).textContent).toContain('2')
  fireEvent.click(screen.getByRole('button', { name: /Consents/ }))
  expect(onChange).toHaveBeenCalledWith('consents')
})

test('stat tiles filter the directory and show which one is chosen', () => {
  const onChange = jest.fn()
  render(<PeopleSummary terms={terms} stats={stats} value="medical" onChange={onChange} />)
  expect(screen.getByRole('button', { name: /Medical alerts/ })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: /Needs attention/ }))
  expect(onChange).toHaveBeenCalledWith('attention')
})

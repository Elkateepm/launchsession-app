import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { SidebarParentItem } from './SidebarParts'

const subs = [{ id: 'forms', label: 'Forms', icon: 'forms' }, { id: 'hr', label: 'HR', icon: 'hr' }]

function setup(props = {}) {
  const onClick = jest.fn()
  const onSelectSub = jest.fn()
  render(<SidebarParentItem icon="operations" label="Office" active open={false} subItems={subs}
    isSubActive={s => s.id === 'hr'} onSelectSub={onSelectSub} onClick={onClick} primary="#000" {...props} />)
  return { onClick, onSelectSub }
}

test('closed: the row says it can open, and no sections show', () => {
  const { onClick } = setup()
  const row = screen.getByRole('button', { name: /Office/ })
  expect(row).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByText('Forms')).not.toBeInTheDocument()
  fireEvent.click(row)
  expect(onClick).toHaveBeenCalled()
})

test('open: the sections drop down, mark the open one and go to the one picked', () => {
  const { onSelectSub } = setup({ open: true })
  expect(screen.getByRole('button', { name: /Office/ })).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('button', { name: 'HR' })).toHaveAttribute('aria-current', 'page')
  fireEvent.click(screen.getByRole('button', { name: 'Forms' }))
  expect(onSelectSub).toHaveBeenCalledWith(subs[0])
})

test('the icon-only rail shows the row without sections', () => {
  setup({ open: true, collapsed: true })
  expect(screen.queryByText('Forms')).not.toBeInTheDocument()
})

import React from 'react'
import { render, screen } from '@testing-library/react'
import SettingsWorkspace from './SettingsWorkspace'

beforeEach(() => {
  window.innerWidth = 1400
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
})

test('names the plan rather than showing its key', () => {
  render(<SettingsWorkspace org={{ name: 'Solidarity Sports', plan: 'platform_office_branding' }} active="overview" items={[]} onNavigate={() => {}}><div /></SettingsWorkspace>)
  expect(screen.getByText('Platform + Office + Branding')).toBeInTheDocument()
  expect(screen.queryByText(/platform_office_branding/i)).not.toBeInTheDocument()
})

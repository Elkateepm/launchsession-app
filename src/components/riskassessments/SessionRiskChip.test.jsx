import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { SessionRiskChip, riskChipTarget } from './SessionRiskRow'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))
jest.mock('./RALiveSafety', () => ({ EmergencyView: () => null }))

function mockLinked(assessment) {
  supabase.from.mockImplementation(() => {
    const query = { then: resolve => Promise.resolve({ data: assessment ? [{ risk_assessments: assessment }] : [], error: null }).then(resolve) }
    for (const method of ['select', 'eq', 'limit']) query[method] = () => query
    return query
  })
}

test('a linked assessment opens on Risk Assessments', () => {
  expect(riskChipTarget({ id: 's1' }, { id: 'ra1' })).toEqual(['risk_assessments', { openAssessmentId: 'ra1' }])
})

test('no assessment goes to the session Risk step, or Requirements when optional', () => {
  expect(riskChipTarget({ id: 's1' }, null)).toEqual(['planner', { editSessionId: 's1', editStep: 'risk' }])
  expect(riskChipTarget({ id: 's1', risk_assessment_required: false }, null)).toEqual(['planner', { editSessionId: 's1', editStep: 'requirements' }])
})

test('without planner edit access the chip still reaches Risk Assessments', () => {
  expect(riskChipTarget({ id: 's1' }, null, { canPlan: false })).toEqual(['risk_assessments', undefined])
})

test('the chip shows a draft and opens it', async () => {
  mockLinked({ id: 'ra1', name: 'Multi-sport', status: 'draft', archived: false })
  const onNavigate = jest.fn()
  const openCard = jest.fn()
  render(<div onClick={openCard}><SessionRiskChip session={{ id: 's1' }} orgId="o1" onNavigate={onNavigate} /></div>)
  const chip = await screen.findByRole('button', { name: /Risk assessment: Multi-sport/ })
  expect(chip).toHaveTextContent('Risk · Draft')
  fireEvent.click(chip)
  expect(onNavigate).toHaveBeenCalledWith('risk_assessments', { openAssessmentId: 'ra1' })
  expect(openCard).not.toHaveBeenCalled()
})

test('with none attached the chip offers one', async () => {
  mockLinked(null)
  const onNavigate = jest.fn()
  render(<SessionRiskChip session={{ id: 's1' }} orgId="o1" onNavigate={onNavigate} />)
  fireEvent.click(await screen.findByRole('button', { name: /needed, none attached/ }))
  expect(onNavigate).toHaveBeenCalledWith('planner', { editSessionId: 's1', editStep: 'risk' })
})

test('read only, it is a label that says what is needed and is not a button', async () => {
  mockLinked(null)
  render(<SessionRiskChip session={{ id: 's1' }} orgId="o1" readOnly />)
  expect(await screen.findByText('Risk assessment needed')).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

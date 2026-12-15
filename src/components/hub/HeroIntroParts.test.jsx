import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { HeroFacts, HeroSeasonDecor, HeroSeasonTag } from './HeroIntroParts'

describe('HeroIntroParts', () => {
  it('shows the date and the season', () => {
    render(<HeroSeasonTag date="Thursday 10 December" season={{ tag: '15 days to Christmas', decor: 'snow' }} />)
    expect(screen.getByText('Thursday 10 December')).toBeInTheDocument()
    expect(screen.getByTestId('hero-season')).toHaveTextContent('15 days to Christmas')
  })

  it('opens what a fact describes', () => {
    const onOpen = jest.fn()
    const fact = { key: 'next', icon: 'clock', label: 'Next', value: '16:00 Swimming', hint: 'in 1h 48m', opens: 'register' }
    render(<HeroFacts facts={[fact]} onOpen={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: /16:00 Swimming/ }))
    expect(onOpen).toHaveBeenCalledWith(fact)
  })

  it('draws nothing for no facts', () => {
    const { container } = render(<HeroFacts facts={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('scatters the season’s shapes, fewer on phones, hidden from screen readers', () => {
    const { container, rerender } = render(<HeroSeasonDecor decor="snow" />)
    const layer = container.querySelector('[data-decor="snow"]')
    expect(layer).toHaveAttribute('aria-hidden', 'true')
    expect(layer.querySelectorAll('svg')).toHaveLength(10)
    rerender(<HeroSeasonDecor decor="snow" isMobile />)
    expect(container.querySelector('[data-decor="snow"]').querySelectorAll('svg')).toHaveLength(5)
  })
})

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { WeatherStrip } from './HubHomeSections'

const DAYS = [
  { iso: '2026-08-31', code: 55, high: 23, low: 15, rain: 78, wind: 12 },
  { iso: '2026-09-01', code: 3, high: 22, low: 15, rain: 3, wind: 16 },
  { iso: '2026-09-02', code: 3, high: 22, low: 16, rain: 39, wind: 35 },
  { iso: '2026-09-03', code: 0, high: 24, low: 18, rain: 16, wind: 7 },
  { iso: '2026-09-04', code: 51, high: 25, low: 20, rain: 31, wind: 9 },
]
const weather = { city: 'London', temp: 19, code: 3, wind: 8, days: DAYS }
const setup = (over = {}) => render(
  <WeatherStrip weather={{ ...weather, ...over }} primary="#1B9AAA" />)

describe('the week ahead', () => {
  it('shows all five days', () => {
    setup()
    for (const d of ['Today', 'Tue', 'Wed', 'Thu', 'Fri']) {
      expect(screen.getByText(d)).toBeInTheDocument()
    }
  })

  it('gives each day its own high and low', () => {
    setup()
    expect(screen.getByText('25°')).toBeInTheDocument()   // Friday's high
    expect(screen.getByText('20°')).toBeInTheDocument()   // Friday's low
  })

  it('shows a rain chance only where it is worth acting on', () => {
    // A row of "3%", "16%", "31%" is noise that makes the one 78% harder to
    // find, which is the number that decides whether a session goes outside.
    setup()
    expect(screen.getByText('78%')).toBeInTheDocument()
    for (const quiet of ['3%', '39%', '16%', '31%']) {
      expect(screen.queryByText(quiet)).not.toBeInTheDocument()
    }
  })

  it('still leads with today and the delivery verdict', () => {
    setup()
    expect(screen.getByText('19°')).toBeInTheDocument()
    expect(screen.getByText('Plan indoors')).toBeInTheDocument()
  })
})

describe('planning outdoors', () => {
  it('switches to the chosen forecast, then restores current conditions', () => {
    setup()
    const today = screen.getByRole('button', { name: /^Today/ })
    const tue = screen.getByRole('button', { name: /Tue 1 Sept?, Overcast/ })
    expect(today).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(tue)
    expect(tue).toHaveAttribute('aria-pressed', 'true')
    expect(today).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Take it outside')).toBeInTheDocument()
    expect(screen.getByText('3% rain')).toBeInTheDocument()
    expect(screen.getByText('Up to 10 mph')).toBeInTheDocument()
    expect(screen.queryByText('19°')).not.toBeInTheDocument()
    fireEvent.click(today)
    expect(screen.getByText('London · Now')).toBeInTheDocument()
    expect(screen.getByText('5 mph')).toBeInTheDocument()
    expect(screen.getByText('Plan indoors')).toBeInTheDocument()
  })

  it('uses the selected day’s wind and showers for its tip', () => {
    setup()
    fireEvent.click(screen.getByText('Wed'))
    expect(screen.getByText('Hold on to your hats')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Fri'))
    expect(screen.getByText('Pack a waterproof')).toBeInTheDocument()
  })

  it('checks for thunderstorms later even when it is clear now', () => {
    setup({ code: 0, days: [{ ...DAYS[0], code: 95, rain: 25 }] })
    expect(screen.getByText(/Thunderstorms are forecast/)).toBeInTheDocument()
  })

  it('keeps the night outlook on today and resets the selection for a new town', () => {
    const clear = { ...weather, night: true, days: DAYS.slice(1) }
    const { rerender } = setup(clear)
    expect(screen.getByText('After dark')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Thu'))
    expect(screen.getByText('Take it outside')).toBeInTheDocument()
    rerender(<WeatherStrip weather={{ ...clear, city: 'Leeds' }} />)
    expect(screen.getByText('Leeds · Now')).toBeInTheDocument()
    expect(screen.getByText('After dark')).toBeInTheDocument()
  })

  it('distinguishes missing observations from zero', () => {
    setup({ temp: null, wind: null, code: null, days: [] })
    expect(screen.getByText('Check the forecast')).toBeInTheDocument()
    expect(screen.queryByText('0°')).not.toBeInTheDocument()
    expect(screen.queryByText(/mph/)).not.toBeInTheDocument()
  })
})

describe('when there is no week to show', () => {
  it('renders the card without a forecast row rather than an empty grid', () => {
    setup({ days: [] })
    expect(screen.getByText('19°')).toBeInTheDocument()
    expect(screen.queryByText('Today')).not.toBeInTheDocument()
  })

  it('survives an older response with no days at all', () => {
    // A cached or partial payload must not take the whole of Home down.
    expect(() => setup({ days: undefined })).not.toThrow()
  })

  it('offers an admin the setting when the org has no town set', () => {
    const onSetup = jest.fn()
    render(<WeatherStrip weatherError primary="#1B9AAA" onSetup={onSetup} />)
    screen.getByRole('button', { name: /Add your town in Settings/i }).click()
    expect(onSetup).toHaveBeenCalled()
  })

  it('shows staff nothing at all when there is no weather, rather than a failure card', () => {
    const { container } = render(<WeatherStrip weatherError primary="#1B9AAA" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows nothing while the forecast loads', () => {
    const { container } = render(<WeatherStrip primary="#1B9AAA" />)
    expect(container).toBeEmptyDOMElement()
  })
})

import { renderHook, act } from '@testing-library/react'

let mockHandler = null
jest.mock('./supabase', () => ({
  supabase: {
    channel: () => {
      const ch = { on: (_e, _cfg, fn) => { mockHandler = fn; return ch }, subscribe: () => ch }
      return ch
    },
    removeChannel: () => {},
  },
}))

const { useRealtimeTable } = require('./useRealtimeTable')

beforeEach(() => { jest.useFakeTimers(); mockHandler = null })
afterEach(() => { jest.useRealTimers() })

const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve() }) }

test('a burst of change events becomes one call now and one trailing call', async () => {
  const onChange = jest.fn(() => Promise.resolve())
  renderHook(() => useRealtimeTable('attendance', onChange, { filter: 'org_id=eq.o1', minGapMs: 5000 }))
  for (let i = 0; i < 30; i++) mockHandler()   // a register being taken
  await flush()
  expect(onChange).toHaveBeenCalledTimes(1)
  await act(async () => { jest.advanceTimersByTime(5000) })
  await flush()
  expect(onChange).toHaveBeenCalledTimes(2)
  await act(async () => { jest.advanceTimersByTime(60000) })
  await flush()
  expect(onChange).toHaveBeenCalledTimes(2)
})

test('the latest onChange is used', async () => {
  const first = jest.fn(() => Promise.resolve())
  const second = jest.fn(() => Promise.resolve())
  const { rerender } = renderHook(({ fn }) => useRealtimeTable('sessions', fn, { filter: 'org_id=eq.o1' }), { initialProps: { fn: first } })
  rerender({ fn: second })
  mockHandler()
  await flush()
  expect(first).not.toHaveBeenCalled()
  expect(second).toHaveBeenCalledTimes(1)
})

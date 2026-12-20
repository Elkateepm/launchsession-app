import { renderHook, act, waitFor } from '@testing-library/react'
import useTodayData from './useTodayData'
import { loadTodayData } from './todayData'
import { todayInLondon } from '../../lib/today'

jest.mock('./todayData')
const access = { schedule: true, registers: true, planner: true, hr: true }
const result = count => ({ day: todayInLondon(), sessions: Array.from({ length: count }, (_, i) => ({ id: i })), errors: [] })

afterEach(() => { jest.useRealTimers(); jest.clearAllMocks(); jest.restoreAllMocks() })

test('late responses cannot replace a newly selected organisation', async () => {
  let finishOld
  loadTodayData.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve })).mockResolvedValueOnce(result(2))
  const { result: hook, rerender } = renderHook(({ id }) => useTodayData(id, access), { initialProps: { id: 'old' } })
  rerender({ id: 'new' })
  await waitFor(() => expect(hook.current.data?.sessions).toHaveLength(2))
  await act(async () => finishOld(result(17)))
  expect(hook.current.data.sessions).toHaveLength(2)
})

test('permission changes discard old data until the permitted query completes', async () => {
  let finishNext
  loadTodayData.mockResolvedValueOnce(result(1)).mockImplementationOnce(() => new Promise(resolve => { finishNext = resolve }))
  const { result: hook, rerender } = renderHook(({ grants }) => useTodayData('org', grants), { initialProps: { grants: access } })
  await waitFor(() => expect(hook.current.data?.sessions).toHaveLength(1))
  rerender({ grants: { ...access, registers: false } })
  expect(hook.current.data).toBeUndefined()
  await act(async () => finishNext(result(0)))
  expect(hook.current.data.sessions).toHaveLength(0)
})

test('polling pauses when hidden, refreshes on return, and is cleaned up', async () => {
  jest.useFakeTimers()
  let visible = 'visible'
  jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible)
  loadTodayData.mockResolvedValue(result(0))
  const { unmount, result: hook } = renderHook(() => useTodayData('org', access))
  await waitFor(() => expect(hook.current.loading).toBe(false))
  expect(loadTodayData).toHaveBeenCalledTimes(1)
  visible = 'hidden'
  await act(async () => jest.advanceTimersByTime(60000))
  expect(loadTodayData).toHaveBeenCalledTimes(1)
  visible = 'visible'
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(loadTodayData).toHaveBeenCalledTimes(2)
  unmount()
  await act(async () => jest.advanceTimersByTime(60000))
  expect(loadTodayData).toHaveBeenCalledTimes(2)
})

test('a late poll cannot undo a saved plan and the next poll can pick up another planner’s changes', async () => {
  let finish
  const day = plan => ({ ...result(1), sessions: [{ id: 's1', plan }] })
  loadTodayData.mockResolvedValueOnce(day('first')).mockImplementationOnce(() => new Promise(resolve => { finish = resolve })).mockResolvedValueOnce(day('third'))
  const { result: hook } = renderHook(() => useTodayData('org', access))
  await waitFor(() => expect(hook.current.data?.sessions[0].plan).toBe('first'))
  act(() => { hook.current.refresh() })
  act(() => hook.current.patchSession('s1', { plan: 'second' }))
  await act(async () => finish(day('first')))
  expect(hook.current.data.sessions[0].plan).toBe('second')
  await act(async () => hook.current.refresh())
  expect(hook.current.data.sessions[0].plan).toBe('third')
})

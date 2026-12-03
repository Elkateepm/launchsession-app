import { useCallback, useEffect, useRef, useState } from 'react'
import { readSupportAccess } from '../../lib/supportAccess'

const EVERY_MS = 60000

// Polls my_support_access() once a minute while the tab is visible (no
// Realtime: it crashes iOS WebKit here). Each call also lets the database
// tidy up anything that has expired, so an ended grant shows within a minute.
export default function useSupportAccess(enabled = true) {
  const [access, setAccess] = useState(null)
  const alive = useRef(true)
  const refresh = useCallback(() => {
    if (!enabled) return Promise.resolve(null)
    return readSupportAccess()
      .then(a => { if (alive.current) setAccess(a); return a })
      .catch(() => null)
  }, [enabled])

  useEffect(() => {
    alive.current = true
    if (!enabled) return () => { alive.current = false }
    refresh()
    let timer = setInterval(() => { if (!document.hidden) refresh() }, EVERY_MS)
    const onVisible = () => { if (!document.hidden) refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive.current = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [enabled, refresh])

  return { access, refresh }
}

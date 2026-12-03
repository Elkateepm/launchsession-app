import { useCallback, useEffect, useState } from 'react'
import { loadSafeguardingPolicy } from '../../lib/policies'

// The organisation's chosen safeguarding policy, or null. `loading` is true
// until the first answer, so callers can leave a gap rather than flash a
// "not added yet" note.
export function useSafeguardingPolicy(orgId) {
  const [state, setState] = useState({ policy: null, loading: !!orgId })
  const reload = useCallback(() => {
    if (!orgId) { setState({ policy: null, loading: false }); return Promise.resolve(null) }
    return loadSafeguardingPolicy(orgId)
      .then(policy => { setState({ policy, loading: false }); return policy })
      .catch(() => { setState({ policy: null, loading: false }); return null })
  }, [orgId])
  useEffect(() => { reload() }, [reload])
  return { ...state, reload }
}

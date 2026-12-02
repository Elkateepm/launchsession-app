import { useEffect, useState } from 'react'
import { parsePostcode } from '../lib/peopleMap'
import { geocodePostcodes } from '../lib/peopleMapService'

// The council ward a postcode sits in, for a young person's profile: the same
// lookup the map uses (postcodes.io, the postcode only), remembered for the
// page's life. Null while looking, when there is no postcode, or when it was
// not found.
export function useAreaFor(postcode) {
  const pc = parsePostcode(postcode)?.postcode || null
  const [area, setArea] = useState(null)
  useEffect(() => {
    setArea(null)
    if (!pc || typeof fetch !== 'function') return undefined
    let live = true
    geocodePostcodes([pc])
      .then(m => { if (live) setArea(m.get(pc) || null) })
      .catch(() => { /* the profile reads fine without it */ })
    return () => { live = false }
  }, [pc])
  return area
}

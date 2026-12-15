// When a closed workspace will be deleted, for the read-only banner and the
// plan-ended screen. The database decides (org_deletes_on, via
// my_org_retention): 30 days after the plan ended, and never before the new
// Terms are in force on 15 January 2027. Null means nothing is scheduled.
import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export function deletionDateLabel(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })
}

// One short sentence, or '' when nothing is scheduled (or the lookup failed:
// better to say nothing than a wrong date).
export function deletionSentence(iso) {
  const label = deletionDateLabel(iso)
  return label ? `It will be deleted on ${label} unless you choose a plan.` : ''
}

export function useDeletionDate(orgId, enabled = true) {
  const [deletesOn, setDeletesOn] = useState(null)
  useEffect(() => {
    if (!enabled || !orgId) return undefined
    let live = true
    supabase.rpc('my_org_retention').then(({ data, error }) => {
      if (live && !error) setDeletesOn(data?.deletes_on || null)
    })
    return () => { live = false }
  }, [orgId, enabled])
  return deletesOn
}

import { useMemo, useState, useEffect } from 'react'
import { useModuleAccess } from '../context/ModuleAccessContext'
import { supabase } from './supabase'

// One place that decides what an HR viewer may do, mirroring the SQL helpers
// hr_can_view() / hr_can_edit() / hr_sensitive_can_view() exactly.
//
// Scattering `role === 'admin'` through thirty components is how a UI ends up
// disagreeing with its own database. These are the only checks HR components
// should make, and every one of them has a policy behind it -- hiding a button
// is presentation, not access control.

export const HR_ROLES_VIEW = ['owner', 'admin', 'manager']
export const HR_ROLES_ADMIN = ['owner', 'admin']

export function hrAccessFor(role, levels) {
  const lvl = (key) => (levels && levels[key]) || 'edit'
  const isAdmin = HR_ROLES_ADMIN.includes(role)
  const isManager = HR_ROLES_VIEW.includes(role)

  const hrLevel = lvl('hr')
  const canView = isManager && hrLevel !== 'none'
  const canEdit = isManager && hrLevel === 'edit'

  // Mirrors hr_sensitive_can_view(): admins hold it inherently, everyone else
  // needs an explicit 'hr_sensitive' grant. Not a purchasable module -- an org
  // without it would otherwise lose disciplinary access entirely.
  const sensitive = levels ? levels.hr_sensitive : undefined
  const sensitiveView = isAdmin || sensitive === 'view' || sensitive === 'edit'
  const sensitiveEdit = isAdmin || sensitive === 'edit'

  return {
    isAdmin,
    isManager,
    canView,
    canEdit,
    // Employment terms, leaving dates and line-manager changes are admin-only,
    // matching the hr_staff write policy.
    canEditEmployment: isAdmin && hrLevel === 'edit',
    sensitiveView,
    sensitiveEdit,
  }
}

export function useHrAccess(role) {
  const { levels, loading } = useModuleAccess()
  return useMemo(
    () => ({ ...hrAccessFor(role, levels), loading }),
    [role, levels, loading],
  )
}

// ── Shared vocabulary, so a label is defined once ──────────────────────────
export const EMPLOYMENT_TYPES = [
  { key: 'employee', label: 'Employee' },
  { key: 'sessional', label: 'Sessional' },
  { key: 'volunteer', label: 'Volunteer' },
  { key: 'contractor', label: 'Contractor' },
  { key: 'trustee', label: 'Trustee' },
]

export const EMPLOYMENT_STATUSES = [
  { key: 'active', label: 'Active', tone: 'var(--ok-text)', bg: 'var(--ok-bg)' },
  { key: 'suspended', label: 'Suspended', tone: 'var(--warn-text)', bg: 'var(--warn-bg)' },
  { key: 'on_leave', label: 'On leave', tone: 'var(--info-text)', bg: 'var(--info-bg)' },
  { key: 'leaving', label: 'Leaving', tone: 'var(--warn-text)', bg: 'var(--warn-bg)' },
  { key: 'left', label: 'Left', tone: 'var(--text2)', bg: 'var(--surface2)' },
]

export const CONTRACT_TYPES = ['Permanent', 'Fixed term', 'Sessional', 'Volunteer', 'Casual']

export const PROBATION_STATUSES = [
  { key: 'in_progress', label: 'In progress' },
  { key: 'passed', label: 'Passed' },
  { key: 'extended', label: 'Extended' },
  { key: 'further_review', label: 'Further review' },
  { key: 'ended', label: 'Employment ended' },
]

export function statusChip(key) {
  return EMPLOYMENT_STATUSES.find(s => s.key === key) || EMPLOYMENT_STATUSES[0]
}

// Dates are formatted for the UK throughout. toISOString() would shift a date
// recorded late on a British Summer Time evening back a day.
export function ukDate(value) {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  if (isNaN(d)) return null
  return d.toLocaleDateString('en-GB', {
    timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric',
  })
}

export function todayLondon() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
}

// Days until a date, in London terms. Negative means it has already passed.
export function daysUntil(value) {
  if (!value) return null
  const today = new Date(todayLondon() + 'T00:00:00Z')
  const target = new Date(String(value).slice(0, 10) + 'T00:00:00Z')
  if (isNaN(target)) return null
  return Math.round((target - today) / 86400000)
}

/**
 * How much HR work is waiting for this viewer, for Home and Today.
 *
 * Reads hr_needs_attention, which is already scoped by RLS -- a manager gets
 * their own remit and the disciplinary rows are invisible without the
 * hr_sensitive grant. There is no permission logic here to drift from the
 * policies; the count is simply whatever the viewer is allowed to see.
 *
 * Returns { show, count, urgent }. `show` is false while access is still being
 * resolved and for anyone without HR, so the caller renders nothing at all
 * rather than a card that says zero and then changes its mind.
 */
/**
 * Split HR attention rows into overdue / due this week / the rest.
 *
 * Severity 1 is HR's own "Overdue" label, so overdue comes from the view,
 * not from re-deriving it. Due this week is a real due_date inside the
 * next seven London days. Rows with no date, or dated further out, are
 * "later" -- counted, never hidden, just not the headline.
 */
export function hrAttentionBreakdown(rows, today) {
  const list = rows || []
  const start = new Date(today + 'T00:00:00Z')
  let overdue = 0, dueThisWeek = 0
  for (const r of list) {
    if (r.severity === 1) { overdue++; continue }
    if (!r.due_date) continue
    const due = new Date(String(r.due_date).slice(0, 10) + 'T00:00:00Z')
    if (isNaN(due)) continue
    const days = Math.round((due - start) / 86400000)
    if (days >= 0 && days <= 7) dueThisWeek++
  }
  return { overdue, dueThisWeek, later: list.length - overdue - dueThisWeek }
}

export function useHrAttention(orgId, role) {
  const access = useHrAccess(role)
  const [state, setState] = useState({ count: null, urgent: 0, dueThisWeek: null, later: null })

  useEffect(() => {
    if (!orgId || access.loading || !access.canView) return
    let cancelled = false
    supabase.from('hr_needs_attention')
      .select('severity, due_date', { count: 'exact' })
      .eq('org_id', orgId)
      .then(({ data, count, error }) => {
        if (cancelled || error) return
        const rows = data || []
        const total = count ?? rows.length
        // The row read is capped by PostgREST; if the exact count says
        // there are more rows than came back, the split would undercount,
        // so report it as unknown rather than inventing a breakdown.
        const split = total === rows.length ? hrAttentionBreakdown(rows, todayLondon()) : null
        setState({
          count: total,
          urgent: split ? split.overdue : rows.filter(r => r.severity === 1).length,
          dueThisWeek: split ? split.dueThisWeek : null,
          later: split ? split.later : null,
        })
      })
    return () => { cancelled = true }
  }, [orgId, access.loading, access.canView])

  return {
    show: !access.loading && access.canView && state.count !== null && state.count > 0,
    count: state.count,
    urgent: state.urgent,
    dueThisWeek: state.dueThisWeek,
    later: state.later,
    canView: access.canView,
  }
}

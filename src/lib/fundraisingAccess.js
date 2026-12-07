// Client mirror of the database capability model (fundraising_capabilities).
// The database is the authority — RLS and the RPCs enforce these — but the UI
// needs the same answers to decide what to render, and the tests here pin the
// two to each other.

export function capabilitiesFrom({ role, level, onlineGivingPlan = false }) {
  const admin = role === 'owner' || role === 'admin'
  const manager = role === 'manager'
  const staff = role === 'staff'
  const lvl = level || 'none'
  return {
    role: role || null,
    level: lvl,
    aggregates: admin || (manager && lvl !== 'none'),
    campaigns_read: admin || (manager && lvl !== 'none') || (staff && lvl === 'edit'),
    donor_details: admin,
    record_donations: admin || (staff && lvl === 'edit'),
    manage_campaigns: admin || (manager && lvl === 'edit'),
    grants_read: admin || (manager && lvl !== 'none'),
    manage_grants: admin || (manager && lvl !== 'none'),
    export_gift_aid: admin,
    payments_refunds: admin,
    online_giving_plan: !!onlineGivingPlan,
  }
}

// Which fundraising tabs a capability set sees. Staff cash recorders get a
// single screen, not tabs; volunteers and parents never reach the module
// (the nav is module-gated), so anything without aggregates or record access
// renders the no-access state.
export function fundraisingTabs(caps) {
  if (!caps) return []
  if (!caps.aggregates && caps.record_donations) return ['record']
  if (!caps.aggregates) return []
  const tabs = ['overview', 'campaigns', 'gift_aid', 'grants']
  if (caps.donor_details) tabs.splice(2, 0, 'supporters')
  return tabs
}

const DAY = 86400000
const daysBetween = (a, b) => Math.floor((a - b) / DAY)

// Rule-based prompts for the Overview "Needs attention" list. Every prompt
// states its rule in the body so nobody has to guess why it appeared — the
// honest-signal habit the product is held to. Sorted urgent first, capped.
export function buildFundraisingPrompts({ campaigns = [], aggregates = null, applications = [], grants = [], givingLive = false, today = new Date() } = {}) {
  const prompts = []
  const push = (severity, title, body, tab) => prompts.push({ severity, title, body, tab })
  const t = today.getTime()

  for (const c of campaigns) {
    if (c.status !== 'active') continue
    const raised = Number(c.raised || 0)
    const target = Number(c.target_amount || 0)
    if (c.end_date) {
      const daysLeft = daysBetween(new Date(c.end_date + 'T12:00:00').getTime(), t)
      if (target > 0 && daysLeft >= 0 && daysLeft <= 60 && raised < target * 0.5) {
        push('urgent', `${c.name} is behind pace`, `Under half of its £${target.toLocaleString('en-GB')} target with ${daysLeft} day${daysLeft === 1 ? '' : 's'} left. Share the public page or record gifts you know are coming.`, 'campaigns')
      }
    }
    const lastGift = (c.last_gift_at || c.last_donation_at) ? new Date(c.last_gift_at || c.last_donation_at).getTime() : null
    if (raised === 0) {
      push('check', `${c.name} has no gifts yet`, 'A campaign with no gifts reads as inactive to supporters. Record the first gift or share the page.', 'campaigns')
    } else if (lastGift && daysBetween(t, lastGift) > 30) {
      push('check', `${c.name} has stalled`, `No gifts in ${daysBetween(t, lastGift)} days. A short update to supporters usually restarts giving.`, 'campaigns')
    }
  }

  const ready = aggregates?.gift_aid_ready
  if (ready?.count > 0) {
    push('ready', `£${Number(ready.reclaim).toFixed(2)} ready to reclaim from HMRC`, `${ready.count} donation${ready.count === 1 ? '' : 's'} have declarations on file. One click in Gift Aid turns them into a claim batch.`, 'gift_aid')
  }
  const missingCount = aggregates?.gift_aid_missing || 0
  if (missingCount > 0) {
    const missingAmount = Number(aggregates?.gift_aid_missing_amount || 0)
    push('check', `${missingCount} Gift Aid donation${missingCount === 1 ? '' : 's'} missing a declaration`, `${missingAmount ? `£${missingAmount.toFixed(2)} ` : ''}cannot be claimed until each donor's name, address and tax confirmation are on file. Fix it in the Gift Aid queue — no hunting through supporter records.`, 'gift_aid')
  }
  const unthankedCount = aggregates?.unthanked_count || 0
  if (unthankedCount > 0) {
    push('check', `${unthankedCount} supporter${unthankedCount === 1 ? '' : 's'} not thanked yet`, 'Thanking quickly is what brings people back. The unthanked queue sends each thank-you in one tap.', 'supporters')
  }
  const awaiting = aggregates?.awaiting_payout
  if (awaiting?.count > 0) {
    push('check', `£${Number(awaiting.amount).toFixed(2)} awaiting payout`, `${awaiting.count} online donation${awaiting.count === 1 ? '' : 's'} are recorded but not yet reconciled against a payout.`, 'campaigns')
  }

  for (const g of grants) {
    if (g.status === 'archived') continue
    if (g.deadline_type === 'fixed' && g.deadline_date && g.status !== 'needs_review') {
      const days = daysBetween(new Date(g.deadline_date + 'T12:00:00').getTime(), t)
      if (days >= 0 && days <= 45) {
        push('urgent', `${g.name} closes in ${days} day${days === 1 ? '' : 's'}`, `Fixed deadline ${g.deadline_date}. Start the application now so the document pack has time to come together.`, 'grants')
      }
    }
    if (g.review_due_at && new Date(g.review_due_at).getTime() <= t) {
      push('check', `${g.name} is due its weekly check`, 'This directory entry is on the weekly watch list. Its details may have changed since it was last verified.', 'grants')
    }
  }
  const awarded = applications.filter(a => a.stage === 'awarded')
  if (awarded.length) {
    const total = awarded.reduce((sum, a) => sum + Number(a.amount_awarded || 0), 0)
    push('ready', `${awarded.length} grant${awarded.length === 1 ? '' : 's'} awarded${total ? ` — £${total.toLocaleString('en-GB')}` : ''}`, 'Awarded grants appear in Reports with their restricted labels, and report dates land on the deadlines calendar.', 'grants')
  }
  for (const a of applications) {
    if (a.report_due_date && ['awarded', 'submitted'].includes(a.stage)) {
      const days = daysBetween(new Date(a.report_due_date + 'T12:00:00').getTime(), t)
      if (days >= 0 && days <= 30) {
        push('urgent', `Report due for ${a.custom_name || 'a grant'} in ${days} day${days === 1 ? '' : 's'}`, 'Funders remember late reports at the next round. The reporting view has the figures you need.', 'grants')
      }
    }
  }
  if (!givingLive) {
    push('check', 'Online giving is not live yet', 'Supporters cannot give by card until online giving is set up. Bank-transfer giving still works from the public page.', 'campaigns')
  }

  const rank = { urgent: 0, ready: 1, check: 2 }
  return prompts.sort((a, b) => rank[a.severity] - rank[b.severity]).slice(0, 6)
}

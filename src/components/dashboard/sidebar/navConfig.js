// Single definition of the sidebar's structure.
//
// The nav was previously ten blocks of near-identical JSX inside Dashboard.jsx,
// which is why the groupings had drifted: Young People sat under Delivery,
// Risk Assessments under Safeguarding, Volunteers away from Staff. Describing
// the nav as data makes a regrouping a one-line change instead of a refactor.
//
// `tab` values are unchanged from the previous sidebar. Existing deep links
// (?tab=children and so on) must keep working, so nothing here renames a tab —
// only where it appears.

export const NAV_SECTIONS = [
  {
    id: 'delivery',
    label: 'Delivery',
    items: [
      { id: 'calendar', label: 'Calendar', icon: 'calendar', tab: 'calendar', moduleKey: 'calendar' },
      { id: 'planner', label: 'Sessions', icon: 'sessions', tab: 'planner', moduleKey: 'planner' },
      { id: 'projects', label: 'Projects', icon: 'projects', tab: 'projects_list', matchTabs: ['projects_list', 'projects'], accessKey: 'planner' },
      { id: 'registers', label: 'Registers', icon: 'registers', tab: 'registers', moduleKey: 'registers' },
      // Mentoring keeps its existing route and records, but has no nav entry.
    ],
  },
  {
    id: 'people',
    label: 'People',
    items: [
      // Label comes from the org's own terminology (People / Young People /
      // Members / Players), resolved at render.
      { id: 'children', label: null, termKey: 'People', icon: 'children', tab: 'children', accessKey: 'people' },
      // Team and Volunteers stand on their own for every plan. HR used to
      // absorb them into a combined "People & HR" row; it now lives in Office,
      // the add-on it is sold as (Platform + Office, 8 Oct 2026).
      { id: 'team', label: 'Team', icon: 'team', tab: 'team', managerOnly: true },
      { id: 'volunteers', label: 'Volunteers', icon: 'volunteers', tab: 'volunteers', moduleKey: 'volunteers', badgeKey: 'volunteers' },
    ],
  },
  {
    id: 'office',
    label: 'Office',
    items: [
      // One row, several modules behind it. Grouped by when they are used
      // rather than by what they are: these are desk jobs an administrator
      // does between sessions, not things anybody opens on a phone mid-
      // delivery. Its own visibility is decided by its contents -- see
      // OFFICE_TABS and visibleOfficeTabs.
      { id: 'office', label: 'Office', icon: 'operations', tab: 'office', badgeKey: 'forms', matchTabs: ['office', 'forms', 'newsletter', 'hr', 'payments', 'resource_booking', 'templates', 'policies', 'parent_portal'] },
    ],
  },
  {
    // Money in is daily work for the organisations that fundraise, not an
    // occasional insight: Fundraising sits top-level beside Office (where
    // Payments lives) instead of inside the collapsed Insights group, so it
    // is visible without expanding anything.
    id: 'money',
    label: 'Money',
    items: [
      { id: 'fundraising', label: 'Fundraising', icon: 'fundraising', tab: 'fundraising', moduleKey: 'fundraising' },
    ],
  },
  {
    id: 'safety',
    label: 'Safety',
    items: [
      { id: 'safeguarding', label: 'Safeguarding Hub', icon: 'safeguarding', tab: 'safeguarding', moduleKey: 'safeguarding' },
      { id: 'risk_assessments', label: 'Risk Assessments', icon: 'risk', tab: 'risk_assessments', moduleKey: 'risk_assessments' },
      { id: 'medical_alerts', label: 'Medical Alerts', icon: 'medical', tab: 'medical_alerts', moduleKey: 'medical_alerts' },
    ],
  },
  {
    // The organisation's own website, run from here. An add-on LaunchSession
    // switches on by request (organisations.website_enabled). Until then
    // owners and admins still see the row: it opens what the add-on does and
    // a way to ask for it. Managers see it once it is on.
    id: 'online',
    label: 'Online',
    items: [
      { id: 'website', label: 'Website', icon: 'website', tab: 'website', moduleKey: 'website', managerOnly: true, requestable: true },
    ],
  },
]

// How the side bar shows NAV_SECTIONS. Six headings for nine rows was most of
// the clutter: Office, Money and Online each headed a single row. The side
// bar now shows four headings, with Safety moved up beside the people it
// protects and the three one-row sections sharing "Manage". Display only:
// Settings > Display, search and the phone's More sheet still list the
// sections themselves, so nothing an organisation switched off changes.
export const SIDEBAR_BLOCKS = [
  { id: 'delivery', label: 'Delivery', sections: ['delivery'] },
  { id: 'people', label: 'People', sections: ['people'] },
  { id: 'safety', label: 'Safety', sections: ['safety'] },
  { id: 'manage', label: 'Manage', sections: ['office', 'money', 'online'] },
]

// Collapsed by default. These are things staff consult occasionally rather than
// work in daily, and keeping them shut is most of what shortens the sidebar.
export const NAV_GROUPS = [
  {
    id: 'insights',
    label: 'Insights',
    icon: 'insights',
    items: [
      { id: 'reports', label: 'Reports', icon: 'reports', tab: 'reports', moduleKey: 'reports' },
      { id: 'impact_outcomes', label: 'Impact & Outcomes', icon: 'impact', tab: 'impact_outcomes', moduleKey: 'impact_outcomes' },
    ],
  },
  {
    id: 'operations',
    label: 'Communication',
    icon: 'messaging',
    items: [
      { id: 'messaging', label: 'Messaging', icon: 'messaging', tab: 'messaging', moduleKey: 'messaging' },
      { id: 'broadcast_station', label: 'Broadcast Station', icon: '📣', tab: 'broadcast_station', moduleKey: 'messaging' },
      // Read-only audit view of everything sent to families (Broadcasts and
      // birthday wishes). Same purchase as Messaging, so the same moduleKey.
      { id: 'messages_log', label: 'Messages log', icon: 'messageslog', tab: 'messages_log', moduleKey: 'messaging' },
      // Events & Trips is deliberately absent. An event or trip is a session
      // carrying an event session_type, so it already shows up in Sessions and
      // in Calendar -- the dedicated page was a third view of the same rows.
      // Planning one is a calendar action now: Calendar's plan picker still
      // routes to the events_trips tab, so that route and its component stay
      // for that entry point and for existing deep links. Dropping the route
      // means dropping the picker option with it.
    ],
  },
]

// Reached through the Organisation item rather than sitting permanently in the
// nav. The routes are untouched; only their entry point moved.
export const ORG_ITEMS = [
  { id: 'settings', label: 'Settings', icon: 'settings', tab: 'settings', adminOnly: true },
  { id: 'branding', label: 'Branding', icon: 'branding', tab: 'branding', adminOnly: true },
]

// Actions offered by the Create button. Each points at an existing flow --
// nothing here builds a second way to create anything.
export const CREATE_ACTIONS = [
  { id: 'session', label: 'New Session', icon: 'sessions', tab: 'planner', moduleKey: 'planner', intent: 'create' },
  { id: 'project', label: 'New Project', icon: 'projects', tab: 'projects_list', intent: 'create', accessKey: 'planner' },
  { id: 'child', label: null, termKey: 'Person', labelPrefix: 'Add ', icon: 'children', tab: 'children', intent: 'create', accessKey: 'people' },
  // Registers are never made on their own: every session has one. This used
  // to be "New Register" and opened Add young person, the same job as the row
  // above it. It now goes to the register to take (see registerTarget).
  { id: 'register', label: 'Take a register', icon: 'registers', tab: 'registers', moduleKey: 'registers', intent: 'create' },
  { id: 'concern', label: 'Safeguarding Concern', icon: 'safeguarding', tab: 'safeguarding', moduleKey: 'safeguarding', intent: 'create' },
  { id: 'risk', label: 'Risk Assessment', icon: 'risk', tab: 'risk_assessments', moduleKey: 'risk_assessments', intent: 'create' },
  { id: 'form', label: 'New Form', icon: 'forms', tab: 'forms', moduleKey: 'forms', intent: 'create' },
  { id: 'payment', label: 'Record Payment', icon: 'payments', tab: 'payments', moduleKey: 'payments', intent: 'create' },
]

/**
 * Whether an item should appear at all.
 *
 * Modules the organisation has not enabled are hidden rather than shown locked.
 * That is a deliberate change: a shorter, honest sidebar is the point of the
 * redesign, and a row that cannot be clicked is not navigation. The locked
 * screen and its routes still exist, so upgrade prompts elsewhere and any
 * existing deep link continue to work.
 */
export function isItemVisible(item, { hasModule, isAdmin, isManager, moduleLevel, hiddenItems }) {
  if (item.adminOnly && !isAdmin) return false
  // Managers sit between staff and admin: they approve people and set module
  // access, but cannot reach the admin-only screens. Admins pass this too --
  // every admin is a manager for visibility purposes.
  if (item.managerOnly && !(isManager || isAdmin)) return false
  // Switched off by the organisation in Settings > Display. Deliberately the
  // first check after the admin gate and entirely separate from modules: this
  // says "we don't use this", not "we can't". The route still resolves, so a
  // bookmark or a deep link into a hidden tab keeps working.
  if (hiddenItems && item.id && hiddenItems.includes(item.id)) return false
  // A requestable add-on stays visible to admins while it is off, so they can
  // ask for it from its own page.
  if (item.moduleKey && !hasModule(item.moduleKey) && !(item.requestable && isAdmin)) return false
  // Per-member access. Some items have no moduleKey because they are core
  // rather than purchasable (Young People, Projects); accessKey names the
  // module that governs them so they can still be restricted per person.
  const accessKey = item.accessKey || item.moduleKey
  if (accessKey && moduleLevel && moduleLevel(accessKey) === 'none') return false
  return true
}

export function visibleItems(items, ctx) {
  return items.filter(i => isItemVisible(i, ctx))
}

export const OFFICE_TABS = [
  // Forms first: of everything in here it is the one with live work attached,
  // and Office opens on whichever module comes first that the viewer may use.
  { id: 'forms', label: 'Forms', icon: 'forms', tab: 'forms', moduleKey: 'forms', badgeKey: 'forms' },
  // Gated on 'messaging', not a module of its own -- the newsletter and the
  // messaging screens are the same purchase.
  { id: 'newsletter', label: 'Newsletter', icon: 'newsletter', tab: 'newsletter', moduleKey: 'messaging' },
  // HR, resource booking and payments are what the Office add-on buys. Forms,
  // the newsletter and templates sit here too but come with every plan.
  { id: 'hr', label: 'HR', icon: 'hr', tab: 'hr', moduleKey: 'hr', managerOnly: true },
  { id: 'payments', label: 'Payments', icon: 'payments', tab: 'payments', moduleKey: 'payments' },
  { id: 'resource_booking', label: 'Resource Booking', icon: 'resources', tab: 'resource_booking', moduleKey: 'resource_booking' },
  { id: 'templates', label: 'Templates', icon: 'templates', tab: 'templates', adminOnly: true },
  // Every plan, every member: volunteers read the "everyone" policies here and
  // in their portal; owners, admins and managers manage the library.
  { id: 'policies', label: 'Policies', icon: 'policies', tab: 'policies' },
  { id: 'parent_portal', label: 'Parent Portal', icon: 'parents', tab: 'parent_portal', moduleKey: 'parent_portal' },
]

// The Safeguarding Hub's own views. The hub draws them as its tab bar and the
// side menu drops them down under the Safeguarding Hub row, so both read from
// here. `key` is what the hub calls each view.
export const SAFEGUARDING_VIEWS = [
  { key: 'overview',  label: 'Overview',      icon: '🏠' },
  { key: 'concerns',  label: 'Concerns',      icon: '🛡' },
  { key: 'cases',     label: 'Cases',         icon: '📁' },
  { key: 'children',  label: 'Children',      icon: '🧒' },
  // The accident book reads here rather than getting a sidebar row of its own:
  // an injury and a concern are raised by the same person in the same moment.
  { key: 'injuries',  label: 'Accident book', icon: '🩹' },
  { key: 'documents', label: 'Documents',     icon: '📎' },
  { key: 'audit',     label: 'Audit log',     icon: '🕐' },
]

/**
 * Every entry an organisation may switch off, in the order Settings lists them.
 *
 * Built from the nav itself so the two cannot drift: an item added to a section
 * above becomes hideable without a second edit here.
 *
 * Home and the Organisation items (Settings, Branding) are not in NAV_SECTIONS
 * or NAV_GROUPS and so are not hideable. That is what stops an organisation
 * switching off the screen it would need to switch anything back on.
 */
export const HIDEABLE_ITEMS = [
  ...NAV_SECTIONS.map(s => (
    // Office is one row in the sidebar but five switches in Settings: hiding
    // the row would take all five away at once, and an organisation that had
    // already switched Payments off before Office existed should keep that.
    s.id === 'office' ? { group: 'Office', items: OFFICE_TABS } : { group: s.label, items: s.items }
  )),
  ...NAV_GROUPS.map(g => ({ group: g.label, items: g.items })),
]

/** Which collapsible group, if any, contains the active tab. */
export function groupContainingTab(tab) {
  const g = NAV_GROUPS.find(group => group.items.some(i => i.tab === tab || (i.matchTabs || []).includes(tab)))
  return g?.id || null
}

export function isItemActive(item, tab) {
  if (item.matchTabs) return item.matchTabs.includes(tab)
  return item.tab === tab
}

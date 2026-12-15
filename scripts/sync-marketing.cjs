// Build public HTML from the same names as the side menu and help centre.
// Keep the checked-in pages usable directly, including with JavaScript disabled.
// This script only imports static definitions. It never connects to an organisation.
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const icons = require('lucide-react')
const { HIDEABLE_ITEMS, ORG_ITEMS, SAFEGUARDING_VIEWS } = require('../src/components/dashboard/sidebar/navConfig')
const { ACCESS_MODULES } = require('../src/lib/moduleAccess')
const { getTerms } = require('../src/lib/terminology')
const { HELP_ARTICLES } = require('../src/components/help/helpArticles')

const terms = getTerms()
const menu = [...HIDEABLE_ITEMS.flatMap(section => section.items), ...ORG_ITEMS]
const labels = new Map(menu.map(item => [item.id, item.label || terms[item.termKey]]))
// Trips open through Calendar. The accident book is inside Safeguarding Hub.
labels.set('events_trips', ACCESS_MODULES.find(item => item.key === 'events_trips')?.label)
labels.set('injuries', SAFEGUARDING_VIEWS.find(view => view.key === 'injuries')?.label)
for (const article of HELP_ARTICLES) {
  if (['kiosk', 'import-people', 'volunteer-hours', 'reflection'].includes(article.id) && labels.has(article.who?.id)) {
    labels.set(article.id, article.title)
  }
}

// Only advertise reviewed workflows. Plan access alone includes unfinished
// pages such as Parent Portal. Describe the benefit separately from the UI name.
const groups = [
  ['Sessions', [
    ['planner', 'CalendarPlus', 'Set times, capacity and staffing. Build a running order with activities and a kit list. Each session gets its own register.'],
    ['registers', 'ClipboardCheck', 'Sign people in or out on a phone, add walk-ins and record absences. Print a paper register or correct a past one.'],
    ['calendar', 'CalendarDays', 'Check the week across venues and download dates for Google, Outlook or Apple Calendar.'],
    ['projects', 'Folders', 'Set up a whole holiday programme at once. Carry the group and team into each day, then change individual dates as needed.'],
    ['events_trips', 'Bus', 'Plan a trip or residential from the calendar. Keep the dates, team and participants with your other sessions.'],
    ['templates', 'LayoutTemplate', 'Reuse a session plan, email or spreadsheet template when you start a new programme.'],
  ]],
  ['People', [
    ['children', 'Contact', 'Invite families to register by link or QR code. Review their details, emergency contacts and consents before adding a profile.'],
    ['team', 'Users', 'Invite colleagues by email or join link. Set access by role and adjust it for individual staff.'],
    ['volunteers', 'HandHeart', 'Spot gaps in cover and accept offers to help. Volunteers use their own portal to view shifts, messages and hours.'],
    ['import-people', 'FileSpreadsheet', 'Bring in Excel or CSV records, match each column and check the rows before saving.'],
    ['kiosk', 'Tablet', 'Set a tablet to kiosk mode at the door. Arrivals can find their name and sign in while staff welcome the group.'],
    ['volunteer-hours', 'Clock3', 'Sign volunteers in and out alongside the group. Their hours feed into reports without a second timesheet.'],
  ]],
  ['Safety', [
    ['safeguarding', 'ShieldCheck', 'Give each concern an owner and follow-up date. Open a case, record decisions and review the audit log.'],
    ['medical_alerts', 'HeartPulse', 'Check allergies, medication and care needs before a session. Staff with access can see alerts as people arrive.'],
    ['risk_assessments', 'ListChecks', 'Record hazards and controls, request approval and attach the assessment to a session. Log changes on the day.'],
    ['injuries', 'Bandage', 'Log an injury with a body map and record what happened and how the team responded.'],
    ['policies', 'BookOpen', 'Share the latest safeguarding policy with staff and volunteers. Keep staff-only documents separate.'],
  ]],
  ['Communication', [
    ['broadcast_station', 'Radio', 'Choose families from a session register, including just those signed in. Send email, post to a linked team chat or open WhatsApp or SMS on your device.'],
    ['forms', 'ClipboardList', 'Collect consent, registrations and feedback by link or QR code. Review replies and choose who can see them.'],
    ['messaging', 'MessagesSquare', 'Keep staff and volunteer conversations together, with a thread for the team working on a session.'],
    ['newsletter', 'Newspaper', 'Build an email newsletter, preview it and choose who receives it. Readers can unsubscribe themselves.'],
    ['messages_log', 'MailCheck', 'Look up a previous broadcast or birthday email and check the recorded email results before following up.'],
  ]],
  ['Impact & funding', [
    ['reports', 'ChartNoAxesCombined', 'Compare attendance, reach and volunteer hours. Save a Report Studio layout for your next trustee meeting or funder update.'],
    ['impact_outcomes', 'Target', 'Set individual goals, record starting scores and see who needs a follow-up to measure progress.'],
    ['fundraising', 'HeartHandshake', 'Track donations against a campaign, record Gift Aid information and keep grant applications and deadlines together.'],
    ['reflection', 'NotebookPen', 'After the session, capture what worked and agree a follow-up with an owner and date. Bring those reflections into reports.'],
  ]],
  ['Add-ons', [
    ['hr', 'IdCard', 'Keep staff records together, check DBS and training expiry dates and manage leave and supervision.', 'Office'],
    ['payments', 'CreditCard', 'Send families individual payment links and record cash or bank transfers. See which fees are still outstanding.', 'Office'],
    ['resource_booking', 'PackageCheck', 'Find a free room, vehicle or piece of equipment and reserve it for the team.', 'Office'],
    ['branding', 'Palette', 'Use your logo and colours on the app, sign-in page, forms and emails. Available with Office.', 'Office + Branding'],
  ]],
]

const escapeHTML = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const reviewed = new Set(['settings', 'parent_portal'])
const entries = []
for (const [group, items] of groups) {
  for (const [id, icon, description, extra] of items) {
    if (reviewed.has(id)) throw new Error('Duplicate or excluded marketing feature: ' + id)
    reviewed.add(id)
    const label = labels.get(id)
    if (!label) {
      console.warn('Omitting retired feature from public pages: ' + id)
      continue
    }
    entries.push({ id, icon, group: escapeHTML(group), label: escapeHTML(label), description: escapeHTML(description), extra })
  }
}
for (const id of labels.keys()) {
  if (!reviewed.has(id)) console.warn('Review new app item before publishing: ' + id)
}

const cards = entries.map(({ id, icon, group, label, description, extra }) => {
  const glyph = renderToStaticMarkup(createElement(icons[icon], { 'aria-hidden': true, strokeWidth: 1.8 }))
  const badge = extra ? ' <small>' + escapeHTML(extra) + '</small>' : ''
  return `        <article data-category="${group}" data-feature="${id}">
          <span class="feature-icon">${glyph}</span>
          <div><h3>${label}${badge}</h3><p>${description}</p></div>
        </article>`
}).join('\n')

const rows = []
let previous
for (const { group, label, description, extra } of entries) {
  if (group !== previous) {
    rows.push(`          <tr class="pk-cat-row"><td colspan="2">${group}</td></tr>`)
    previous = group
  }
  const plan = extra ? ' (' + escapeHTML(extra) + ')' : ''
  rows.push(`          <tr><td><b>${label}</b>${plan}</td><td>${description}</td></tr>`)
}

function updatePage(name, content) {
  const path = join(__dirname, '..', 'public', name)
  const html = readFileSync(path, 'utf8')
  const start = '<!-- app features: generated by scripts/sync-marketing.cjs -->'
  const end = '<!-- end app features -->'
  const first = html.indexOf(start)
  const last = html.indexOf(end)
  if (first < 0 || last <= first || !entries.length) throw new Error('Check feature markers in ' + name)
  const updated = html.slice(0, first + start.length) + '\n' + content + '\n      ' + html.slice(last)
  if (updated !== html) writeFileSync(path, updated)
}
updatePage('landing.html', cards)
updatePage('packages.html', rows.join('\n'))
console.log('Synced ' + entries.length + ' features from LaunchSession.')

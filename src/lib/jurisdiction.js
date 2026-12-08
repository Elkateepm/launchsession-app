// Where an organisation works decides which vetting scheme and which child
// protection guidance apply. They differ by nation, and getting them wrong is
// not cosmetic: a Scottish club does not ask volunteers for a "DBS check" (it
// is PVG scheme membership, from Disclosure Scotland), and has no LADO.
//
//   England           DBS  · Working Together to Safeguard Children 2023
//   Wales             DBS  · Wales Safeguarding Procedures
//   Scotland          PVG  · National Guidance for Child Protection in Scotland 2021 (updated 2023)
//   Northern Ireland  AccessNI · Co-operating to Safeguard Children and Young People in NI
//
// The stored columns keep their dbs_* names: they hold "the criminal record
// check" whatever the scheme is called. Only the words people read change.
import { useOrg } from '../context/OrgContext'
import { nationFor } from './bankHolidays'

export const NATIONS = [
  { key: 'england', label: 'England' },
  { key: 'wales', label: 'Wales' },
  { key: 'scotland', label: 'Scotland' },
  { key: 'northern-ireland', label: 'Northern Ireland' },
]
const KEYS = NATIONS.map(n => n.key)

// Postcode areas that lie wholly in one nation. Areas that cross a border
// (CH, SY, HR, LD's neighbours, TD) are left out so a guess is never made from
// them.
const SCOTTISH_AREAS = ['AB', 'DD', 'DG', 'EH', 'FK', 'G', 'HS', 'IV', 'KA', 'KW', 'KY', 'ML', 'PA', 'PH', 'ZE']
const WELSH_AREAS = ['CF', 'LD', 'LL', 'NP', 'SA']
const WELSH_TOWNS = ['cardiff', 'swansea', 'newport', 'wrexham', 'barry', 'bridgend', 'neath', 'port talbot', 'cwmbran', 'llanelli', 'merthyr tydfil', 'caerphilly', 'pontypridd', 'aberystwyth', 'carmarthen', 'rhyl', 'llandudno', 'caernarfon', 'colwyn bay', 'haverfordwest', 'pembroke', 'abergavenny', 'brecon', 'aberdare', 'ebbw vale', 'holyhead', 'mold', 'flint']

function postcodeArea(text) {
  const m = /\b([A-Z]{1,2})\d[A-Z\d]?\s*\d[A-Z]{2}\b/i.exec(String(text || ''))
  return m ? m[1].toUpperCase() : null
}

/**
 * england | wales | scotland | northern-ireland.
 * What the organisation chose in Settings wins; then its charity regulator,
 * address, postcode or town; otherwise England.
 */
export function countryFor(org) {
  if (KEYS.includes(org?.nation)) return org.nation
  const nation = nationFor(org)
  if (nation === 'scotland' || nation === 'northern-ireland') return nation
  const where = `${org?.country || ''} ${org?.address || ''}`.toLowerCase()
  const area = postcodeArea(org?.address)
  if (area && SCOTTISH_AREAS.includes(area)) return 'scotland'
  if (area === 'BT') return 'northern-ireland'
  if (/\b(wales|cymru)\b/.test(where)) return 'wales'
  if (area && WELSH_AREAS.includes(area)) return 'wales'
  if (WELSH_TOWNS.includes(String(org?.city || '').trim().toLowerCase())) return 'wales'
  return 'england'
}

const DBS = {
  scheme: 'DBS',
  check: 'DBS check',
  Check: 'DBS check',
  certificate: 'DBS certificate',
  number: 'DBS certificate number',
  numberHint: '12-digit number on the certificate',
  expiry: 'DBS expiry',
  body: 'Disclosure and Barring Service',
  enhanced: 'enhanced DBS check with a barred list check',
  url: 'https://www.gov.uk/government/organisations/disclosure-and-barring-service',
}

const VETTING = {
  england: DBS,
  wales: DBS,
  scotland: {
    scheme: 'PVG',
    check: 'PVG check',
    Check: 'PVG check',
    certificate: 'PVG scheme record',
    number: 'PVG scheme membership number',
    numberHint: '16-digit number on your PVG scheme record',
    expiry: 'PVG review date',
    body: 'Disclosure Scotland',
    enhanced: 'PVG scheme membership for regulated roles with children',
    url: 'https://www.mygov.scot/pvg-scheme',
  },
  'northern-ireland': {
    scheme: 'AccessNI',
    check: 'AccessNI check',
    Check: 'AccessNI check',
    certificate: 'AccessNI certificate',
    number: 'AccessNI certificate number',
    numberHint: 'Number on the AccessNI certificate',
    expiry: 'AccessNI recheck date',
    body: 'AccessNI',
    enhanced: 'enhanced AccessNI check with a barred list check',
    url: 'https://www.nidirect.gov.uk/campaigns/accessni-criminal-record-checks',
  },
}

const FRAMEWORK = {
  england: {
    name: 'Working Together to Safeguard Children 2023',
    url: 'https://www.gov.uk/government/publications/working-together-to-safeguard-children--2',
    referTo: "the local authority children's social care",
    allegations: 'the Local Authority Designated Officer (LADO)',
    allegationsRow: ['LADO referral', 'via your local authority'],
  },
  wales: {
    name: 'Wales Safeguarding Procedures',
    url: 'https://safeguarding.wales',
    referTo: "the local authority children's services",
    allegations: 'the local authority Designated Officer (Wales Safeguarding Procedures)',
    allegationsRow: ['Allegations against staff', 'Designated Officer at your local authority'],
  },
  scotland: {
    name: 'National Guidance for Child Protection in Scotland 2021 (updated 2023)',
    url: 'https://www.gov.scot/publications/national-guidance-child-protection-scotland-2021-updated-2023/',
    referTo: 'the local authority social work service or Police Scotland',
    allegations: 'the local authority social work service or Police Scotland (there is no LADO in Scotland)',
    allegationsRow: ['Allegations against staff', 'Local authority social work or Police Scotland'],
  },
  'northern-ireland': {
    name: 'Co-operating to Safeguard Children and Young People in Northern Ireland',
    url: 'https://www.health-ni.gov.uk/publications/co-operating-safeguard-children-and-young-people-northern-ireland',
    referTo: 'the Gateway Service of the local Health and Social Care Trust, or the PSNI',
    allegations: 'the Health and Social Care Trust Gateway Service or the PSNI',
    allegationsRow: ['Allegations against staff', 'HSC Trust Gateway Service or PSNI'],
  },
}

export const vettingFor = country => VETTING[country] || DBS
export const frameworkFor = country => FRAMEWORK[country] || FRAMEWORK.england

/** Everything a screen needs, for one organisation. */
export function jurisdictionFor(org) {
  const country = countryFor(org)
  return { country, vetting: vettingFor(country), framework: frameworkFor(country), chosen: KEYS.includes(org?.nation) }
}

// The current organisation's. Falls back to England when there is no org
// context (public pages, tests), which is what every screen showed before.
export function useJurisdiction() {
  const org = useOrg()?.org || null
  return jurisdictionFor(org)
}
export const useVetting = () => useJurisdiction().vetting

// Rewrites fixed English-template wording ("DBS check", "DBS-checked staff",
// "DBS certificate number") for the organisation's scheme. England and Wales
// get the text back unchanged. Specific phrases go first so that "DBS
// certificate number" becomes "PVG scheme membership number", not "PVG
// certificate number".
export function localiseVetting(text, vetting = DBS) {
  if (typeof text !== 'string' || !vetting || vetting.scheme === 'DBS') return text
  return text
    .replace(/\bDBS certificate number\b/gi, vetting.number)
    .replace(/\bDBS certificates?\b/gi, vetting.certificate)
    .replace(/\bDBS check(s)?\b/g, (m, s) => vetting.check + (s || ''))
    .replace(/\bDBS Check(s)?\b/g, (m, s) => vetting.Check + (s || ''))
    .replace(/\bDBS expiry date\b/gi, vetting.expiry)
    .replace(/\bDBS expiry\b/g, vetting.expiry)
    .replace(/\bDBS Expiry\b/g, vetting.expiry.charAt(0).toUpperCase() + vetting.expiry.slice(1))
    .replace(/\bDBS EXPIRY\b/g, vetting.expiry.toUpperCase())
    .replace(/\bDBS STATUS\b/g, `${vetting.scheme.toUpperCase()} STATUS`)
    .replace(/\bDBS\b/g, vetting.scheme)
}

// The same, through every string in a template (form questions, risk
// assessment hazards). Returns the original object for DBS nations.
export function localiseDeep(value, vetting = DBS) {
  if (!vetting || vetting.scheme === 'DBS') return value
  if (typeof value === 'string') return localiseVetting(value, vetting)
  if (Array.isArray(value)) return value.map(v => localiseDeep(v, vetting))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, localiseDeep(v, vetting)]))
  }
  return value
}

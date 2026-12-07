// Gift Aid arithmetic and the HMRC claim schedule.
//
// Reclaim is 25% of the donation (the donor's basic-rate tax on the grossed-up
// gift). The schedule columns follow HMRC's Gift Aid schedule spreadsheet:
// title, first name, last name, house name or number, postcode, aggregated
// donations, sponsored event, donation date, amount, overseas. The export is
// a working schedule for Charities Online / recognised software, not a claim
// in itself — the batch workflow tracks submission and payment around it.

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100
export const reclaimFor = (amount) => round2((Number(amount) || 0) * 0.25)
export const reclaimTotal = (amounts = []) => round2(amounts.reduce((sum, a) => sum + reclaimFor(a), 0))

// GOV.UK declaration wording (model declaration, versioned so a wording change
// never rewrites what a donor actually agreed to).
export const GIFT_AID_WORDING_VERSION = '2026-12'
export function giftAidDeclarationText(charityName) {
  return `I want to Gift Aid my donation to ${charityName || 'this charity'} and any donations I make in the future or have made in the past 4 years. I am a UK taxpayer and understand that if I pay less Income Tax and/or Capital Gains Tax than the amount of Gift Aid claimed on all my donations in that tax year it is my responsibility to pay any difference.`
}

export function splitDonorName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return { first: '', last: '' }
  if (parts.length === 1) return { first: parts[0], last: '' }
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] }
}

const csvCell = (value) => {
  const s = value == null ? '' : String(value)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

// rows: { donor_name, address_line1, postcode, country, donation_date, amount }
export function buildGiftAidScheduleCsv(rows = []) {
  const header = ['Title', 'First name', 'Last name', 'House name or number', 'Postcode', 'Aggregated donations', 'Sponsored event', 'Donation date', 'Amount', 'Overseas']
  const lines = [header.join(',')]
  for (const r of rows) {
    const { first, last } = splitDonorName(r.donor_name)
    const overseas = r.country && !['GB', 'UK', 'United Kingdom'].includes(r.country)
    lines.push([
      '', first, last, r.address_line1 || '', overseas ? '' : (r.postcode || ''),
      '', '', r.donation_date || '', Number(r.amount || 0).toFixed(2), overseas ? 'X' : '',
    ].map(csvCell).join(','))
  }
  return lines.join('\n')
}

export function buildLedgerCsv(rows = []) {
  const header = ['Date', 'Donor', 'Amount', 'Method', 'Source', 'Gift Aid', 'Declaration', 'Claim', 'Receipt', 'Thanked', 'Reference']
  const lines = [header.join(',')]
  for (const r of rows) {
    lines.push([
      r.donation_date || '', r.anonymous ? 'Anonymous' : (r.donor_name || ''), Number(r.net_amount ?? r.amount ?? 0).toFixed(2),
      r.payment_method || '', r.source || 'recorded', r.gift_aid ? 'Yes' : 'No',
      r.gift_aid_declaration_id ? 'On file' : 'Missing', r.gift_aid_claim_status || '',
      r.receipt_sent_at ? 'Sent' : '', r.thank_you_sent_at ? 'Yes' : 'No', r.reference || '',
    ].map(csvCell).join(','))
  }
  return lines.join('\n')
}

export function downloadCsv(filename, csv) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

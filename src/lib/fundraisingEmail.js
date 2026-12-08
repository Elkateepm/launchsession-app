// Donation receipt and thank-you email copy. Pure builders so the wording is
// tested once and reused by the server sender and any client preview.
// Receipts are transactional: they confirm a gift the donor just made, so
// they carry no marketing content and never depend on marketing consent.

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const money = (n) => `£${Number(n || 0).toFixed(2)}`
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there'

export function donationReceiptEmail({ orgName, donorName, amount, campaignName, date, reference, giftAid, charityNumber, thankYouMessage }) {
  const subject = `Thank you for your ${money(amount)} donation to ${orgName}`
  const lines = [
    `Thank you, ${firstName(donorName)}.`,
    `We have received your donation of ${money(amount)}${campaignName ? ` to ${campaignName}` : ''} on ${date}.`,
    giftAid ? 'You Gift Aided this donation, so we can claim an extra 25% from HMRC at no cost to you.' : null,
    thankYouMessage || null,
    reference ? `Reference: ${reference}` : null,
    charityNumber ? `${orgName} is a registered charity (${charityNumber}).` : null,
    'This email is your receipt. Please keep it for your records.',
  ].filter(Boolean)
  const html = lines.map(l => `<p>${esc(l)}</p>`).join('')
  return { subject, html, text: lines.join('\n\n') }
}

// One-tap "request declaration" for recorded gifts that arrived without one.
// Plain words, minimal ask: confirm tax, give the home address. The donor can
// reply to the email; an admin records the declaration from the reply.
export function declarationRequestEmail({ orgName, donorName, amount, campaignName }) {
  const subject = `Make your ${money(amount)} gift worth ${money(Number(amount) * 1.25)} — one quick reply`
  const lines = [
    `Thank you, ${firstName(donorName)}.`,
    `Your ${money(amount)} donation${campaignName ? ` to ${campaignName}` : ''} could be worth ${money(Number(amount) * 1.25)} to ${orgName} with Gift Aid — HMRC adds 25% at no cost to you.`,
    'To let us claim it, just reply to this email confirming:',
    '1. You are a UK taxpayer and want us to Gift Aid this donation (and, if you like, your future donations too).',
    '2. Your full home address including postcode.',
    'That is all we need. If you pay less Income Tax and/or Capital Gains Tax than the Gift Aid claimed on all your donations in a tax year, it is your responsibility to pay any difference.',
    `With thanks,\n${orgName}`,
  ]
  const html = lines.map(l => `<p>${esc(l).replace(/\n/g, '<br>')}</p>`).join('')
  return { subject, html, text: lines.join('\n\n') }
}

export function thankYouEmail({ orgName, donorName, amount, campaignName, thankYouMessage }) {
  const subject = `Thank you from ${orgName}`
  const lines = [
    `Thank you, ${firstName(donorName)}.`,
    `Your ${money(amount)} donation${campaignName ? ` to ${campaignName}` : ''} means a great deal to everyone at ${orgName}.`,
    thankYouMessage || 'Support like yours is what keeps our sessions running for the young people who rely on them.',
    `With thanks,\n${orgName}`,
  ].filter(Boolean)
  const html = lines.map(l => `<p>${esc(l).replace(/\n/g, '<br>')}</p>`).join('')
  return { subject, html, text: lines.join('\n\n') }
}

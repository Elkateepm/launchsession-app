// Client calls into the fundraising server routes. Donor email goes through
// /api/send-form-email so the address, claim-then-send guard and audit row
// stay server-side; the client only names the donation.
export async function sendDonorEmail(kind, donationId, session) {
  const res = await fetch('/api/send-form-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify({ type: kind === 'receipt' ? 'fundraising_receipt' : kind === 'declaration_request' ? 'fundraising_declaration_request' : 'fundraising_thank_you', donation_id: donationId }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'The email could not be sent.')
  return data
}

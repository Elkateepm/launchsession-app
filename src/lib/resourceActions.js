import { supabase } from './supabase'

// Handing kit out and taking it back, in one place. Before this, the Loans
// tab kept stock counts and the movement log up to date but the booking menu's
// "Check Out" only wrote the loan, so the two disagreed about what was out.

const stillOut = (checkouts, resourceId, exceptId) => (checkouts || [])
  .some(c => c.resource_id === resourceId && c.id !== exceptId && ['checked_out', 'overdue'].includes(c.status) && !c.returned_at)

export async function checkOut({ org, resource, to, quantity = 1, expectedReturnAt = null, bookingId = null, notes = null, authUserId }) {
  const qty = Number(quantity) || 1
  const { error } = await supabase.from('resource_checkouts').insert({
    org_id: org.id, resource_id: resource.id, booking_id: bookingId, checked_out_to: to || null, checked_out_by: authUserId || null,
    quantity: qty, expected_return_at: expectedReturnAt || null, notes: notes || null,
  })
  if (error) return { error }
  const left = Math.max(0, (resource.quantity_available ?? 1) - qty)
  // A single item is out the moment it leaves; a set only once none are left.
  const allGone = (resource.quantity_total || 1) <= 1 || left === 0
  await supabase.from('resources').update({ quantity_available: left, status: allGone ? 'checked_out' : resource.status }).eq('id', resource.id)
  await supabase.from('resource_stock_movements').insert({ org_id: org.id, resource_id: resource.id, movement_type: 'checked_out', quantity: -qty, previous_quantity: resource.quantity_available, new_quantity: left, performed_by: authUserId || null })
  return { error: null }
}

// outcome: 'returned' | 'damaged' | 'missing'
export async function returnLoan({ org, checkout, resource, checkouts, outcome = 'returned', condition = 'good', notes = '', authUserId }) {
  const { error } = await supabase.from('resource_checkouts').update({
    status: outcome, returned_at: new Date().toISOString(), return_condition: condition, notes: notes || checkout.notes || null,
  }).eq('id', checkout.id)
  if (error) return { error }
  if (!resource) return { error: null }
  const back = outcome === 'missing' ? 0 : (checkout.quantity || 1)
  const now = Math.min(resource.quantity_total || 1, (resource.quantity_available || 0) + back)
  const othersOut = stillOut(checkouts, resource.id, checkout.id)
  const patch = { quantity_available: now }
  if (resource.status === 'checked_out' && !othersOut) patch.status = 'available'
  await supabase.from('resources').update(patch).eq('id', resource.id)
  await supabase.from('resource_stock_movements').insert({
    org_id: org.id, resource_id: resource.id, movement_type: outcome === 'missing' ? 'lost' : outcome === 'damaged' ? 'damaged' : 'returned',
    quantity: back, previous_quantity: resource.quantity_available, new_quantity: now, performed_by: authUserId || null,
  })
  return { error: null }
}

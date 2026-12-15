import { formFromChild, patchFromForm, familyIdFor } from './personEdit'

const child = {
  id: 'c1', first_name: 'Ada', last_name: 'Lovelace', date_of_birth: '2014-03-02', group_name: 'Blues',
  parent_name: 'Sam', parent_phone: '0700', parent_email: 'sam@example.org', postcode: 'W10 6AA',
  allergies: null, has_asthma: false, has_medication: true, takes_medication: null, medication_details: 'Inhaler',
  collection_contacts: [{ name: 'Gran', relationship: 'Grandmother' }], travel_consent: false,
  medical_hidden: false, details_hidden: false, collection_hidden: false,
}
const consents = { photo: { status: 'granted' }, trip: { status: 'not_granted' } }

test('the form starts from the record, with older medication flags read', () => {
  const form = formFromChild(child, consents)
  expect(form.first_name).toBe('Ada')
  expect(form.takes_medication).toBe(true)
  expect(form.allergies).toBe('')
  // The old single photo consent reads as internal use; public stays off.
  expect(form.consents).toEqual({ photo_internal: true, photo_public: false, trip: false, medical: false, data_sharing: false })
  expect(form.collection_contacts[0]).toMatchObject({ name: 'Gran', relationship: 'Grandmother', phone: '' })
})

test('an untouched form sends nothing', () => {
  const { patch, consents: changed } = patchFromForm(formFromChild(child, consents), child, consents)
  expect(changed).toEqual([])
  // takes_medication was null on the row; the form fills it in from has_medication.
  expect(patch).toEqual({ takes_medication: true })
})

test('only changed fields are sent, tidied', () => {
  const form = { ...formFromChild(child, consents), allergies: ' Peanuts ', postcode: 'w106aa', parent_email: 'Sam@Example.org', consents: { photo_internal: false, trip: true } }
  const { patch, consents: changed } = patchFromForm(form, child, consents)
  expect(patch.allergies).toBe('Peanuts')
  // Only the case differs from what is stored, so it is not a change.
  expect(patch.parent_email).toBeUndefined()
  expect(patch.postcode).toBeUndefined()
  expect(changed).toEqual([['photo_internal', false], ['trip', true]])
})

test('turning medication off clears its details', () => {
  const form = { ...formFromChild(child, consents), takes_medication: false }
  const { patch } = patchFromForm(form, child, consents)
  // takes_medication was blank on the row, which already reads as no.
  expect(patch).toEqual({ has_medication: false, medication_details: null })
})

test('collection contacts drop blank rows', () => {
  const form = { ...formFromChild(child, consents), collection_contacts: [{ name: ' Gran ', relationship: 'Grandmother', phone: '' }, { name: '', relationship: '', phone: '' }, { name: 'Uncle Bo', relationship: '', phone: '0711' }] }
  const { patch } = patchFromForm(form, child, consents)
  expect(patch.collection_contacts).toEqual([
    { name: 'Gran', relationship: 'Grandmother', phone: '' },
    { name: 'Uncle Bo', relationship: '', phone: '0711' },
  ])
})

test('hidden parts are never sent, and consents stay put without personal details', () => {
  const masked = { ...child, allergies: null, medication_details: null, has_medication: null, date_of_birth: null, parent_phone: null, parent_email: null, postcode: null,
    medical_hidden: true, details_hidden: true }
  const form = { ...formFromChild(masked, {}), first_name: 'Adah', consents: { photo_internal: true } }
  const { patch, consents: changed } = patchFromForm(form, masked, {})
  expect(patch).toEqual({ first_name: 'Adah' })
  expect(changed).toEqual([])
})

test('a first name is needed and an email must look like one', () => {
  expect(patchFromForm({ ...formFromChild(child), first_name: ' ' }, child).error).toMatch(/first name/)
  expect(patchFromForm({ ...formFromChild(child), parent_email: 'nope' }, child).error).toMatch(/email/)
})

test('linking keeps an existing family together', () => {
  const make = () => 'new'
  expect(familyIdFor({ family_id: null }, { family_id: 'f2' }, make)).toBe('f2')
  expect(familyIdFor({ family_id: 'f1' }, { family_id: null }, make)).toBe('f1')
  expect(familyIdFor({}, {}, make)).toBe('new')
})

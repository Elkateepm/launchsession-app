import {
  hiddenOn, anyHidden, canSee, ageOf, lockMessage, withoutHidden, CHILD_MASKED_COLUMNS,
  withPrivateDetails, splitPrivate, MEMBER_PRIVATE_FIELDS, ASK_ADMIN,
} from './sensitiveFields'
import { ACCESS_MODULES, BASE_MODULE_KEYS } from './moduleAccess'
import { SENSITIVE_KEYS, standardLevel, effectiveAccess, PRESETS } from './accessModel'
import fs from 'fs'
import path from 'path'

const masked = { id: 'c1', first_name: 'Ada', allergies: null, date_of_birth: null, medical_hidden: true, details_hidden: true, age_years: 11 }
const open = { id: 'c2', first_name: 'Grace', allergies: 'Peanuts', date_of_birth: '2014-03-01', medical_hidden: false, details_hidden: false, age_years: 12 }

test('reads what the database blanked', () => {
  expect(hiddenOn(masked)).toEqual({ medical: true, details: true, collection: false })
  expect(hiddenOn(open)).toEqual({ medical: false, details: false, collection: false })
  expect(hiddenOn(null)).toEqual({ medical: false, details: false, collection: false })
  expect(hiddenOn({ collection_hidden: true }).collection).toBe(true)
  expect(anyHidden([open, masked], 'medical')).toBe(true)
  expect(anyHidden([open], 'details')).toBe(false)
})

test('staff without a level are closed; admins always open', () => {
  expect(canSee({}, 'personal_details', 'staff')).toBe(false)
  expect(canSee(null, 'medical_alerts', 'staff')).toBe(false)
  expect(canSee({ personal_details: 'view' }, 'personal_details', 'staff')).toBe(true)
  expect(canSee({ personal_details: 'none' }, 'personal_details', 'manager')).toBe(false)
  expect(canSee({ personal_details: 'none' }, 'personal_details', 'admin')).toBe(true)
  expect(canSee(null, 'personal_details', 'manager')).toBe(true)
})

test('age comes from the date of birth, or the age the database still gives', () => {
  const fromDob = dob => (dob ? 99 : null)
  expect(ageOf(open, fromDob)).toBe(99)
  expect(ageOf(masked, fromDob)).toBe(11)
  expect(ageOf({}, fromDob)).toBe(null)
})

test('the lock says what is hidden and how to get it', () => {
  expect(lockMessage({ medical: true })).toMatch(/medical information/)
  expect(lockMessage({ medical: true, details: true })).toMatch(/medical information or personal details/)
  expect(lockMessage({ details: true })).toContain(ASK_ADMIN)
  expect(lockMessage({})).toBe('')
})

test('saving never sends a blank over a hidden field', () => {
  const patch = { first_name: 'Ada', allergies: null, has_epipen: false, parent_phone: null, group_name: 'Blues' }
  expect(withoutHidden(patch, masked, CHILD_MASKED_COLUMNS)).toEqual({ first_name: 'Ada', group_name: 'Blues' })
  expect(withoutHidden(patch, open, CHILD_MASKED_COLUMNS)).toEqual(patch)
  expect(withoutHidden(patch, { medical_hidden: true }, CHILD_MASKED_COLUMNS)).toEqual({ first_name: 'Ada', parent_phone: null, group_name: 'Blues' })
})

test('whoever runs a register keeps the collection details; the rest stays hidden', () => {
  const runner = { ...masked, collection_hidden: false }
  const patch = { travel_consent: true, collection_contacts: [], parent_name: 'Sam', parent_phone: null }
  expect(withoutHidden(patch, runner, CHILD_MASKED_COLUMNS)).toEqual({ travel_consent: true, collection_contacts: [], parent_name: 'Sam' })
  expect(withoutHidden(patch, { ...runner, collection_hidden: true }, CHILD_MASKED_COLUMNS)).toEqual({})
})

test('the masked column lists match the database', () => {
  // The latest definitions of the view and the masked lists.
  const sql = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261209190000_register_collection_fields.sql'), 'utf8')
  const list = key => {
    const m = sql.match(new RegExp(`when '${key}' then array\\[([^\\]]*)\\]`))
    return m[1].match(/'([a-z_]+)'/g).map(s => s.slice(1, -1))
  }
  expect(list('medical_alerts')).toEqual(CHILD_MASKED_COLUMNS.medical)
  expect(list('personal_details')).toEqual(CHILD_MASKED_COLUMNS.details)
  expect(list('collection')).toEqual(CHILD_MASKED_COLUMNS.collection)
  // every masked column is masked in the view by the same permission
  for (const col of CHILD_MASKED_COLUMNS.medical) expect(sql).toContain(`case when v.medical then c.${col} end as ${col}`)
  for (const col of CHILD_MASKED_COLUMNS.details) expect(sql).toContain(`case when v.details then c.${col} end as ${col}`)
  for (const col of CHILD_MASKED_COLUMNS.collection) expect(sql).toContain(`case when v.collection then c.${col} end as ${col}`)
  expect(sql).toMatch(/child_field_visible\('personal_details'\)\s+or public\.child_field_visible\('registers'\) as collection/)
})

test('private details merge onto profiles, and split back out', () => {
  const profiles = [{ id: 'u1', full_name: 'A', date_of_birth: null }, { id: 'u2', full_name: 'B' }]
  const merged = withPrivateDetails(profiles, [{ user_id: 'u1', date_of_birth: '1990-01-01', dbs_number: '0012', postcode: null }])
  expect(merged[0]).toEqual({ id: 'u1', full_name: 'A', date_of_birth: '1990-01-01', dbs_number: '0012' })
  expect(merged[1]).toBe(profiles[1])
  expect(splitPrivate({ phone: '07', address: '', dbs_number: '9', full_name: 'X' }))
    .toEqual({ profile: { phone: '07', full_name: 'X' }, privateRow: { address: null, dbs_number: '9' } })
  expect(MEMBER_PRIVATE_FIELDS).toContain('medical_conditions')
})

test('Personal details is a sensitive, always-available permission closed to staff by default', () => {
  expect(ACCESS_MODULES.map(m => m.key)).toContain('personal_details')
  expect(BASE_MODULE_KEYS).toContain('personal_details')
  expect(SENSITIVE_KEYS).toContain('personal_details')
  expect(standardLevel('staff', 'personal_details')).toBe('none')
  expect(standardLevel('manager', 'personal_details')).toBe('edit')
  expect(effectiveAccess({ id: 's', role: 'staff' }, 'personal_details', {}).level).toBe('none')
  expect(effectiveAccess({ id: 's', role: 'staff' }, 'personal_details', { grants: { 's:personal_details': 'view' } }).level).toBe('view')
  for (const preset of PRESETS) expect(preset.levels.personal_details || 'none').toBe('none')
})

import { countryFor, jurisdictionFor, localiseVetting, vettingFor } from './jurisdiction'

jest.mock('../context/OrgContext', () => ({ useOrg: () => null }))

test('the organisation\'s own choice wins over every guess', () => {
  expect(countryFor({ nation: 'wales', charity_regulator: 'oscr', city: 'Edinburgh' })).toBe('wales')
})

test('Scotland is found from OSCR, an Edinburgh address, a Scottish postcode or town', () => {
  expect(countryFor({ charity_regulator: 'oscr' })).toBe('scotland')
  expect(countryFor({ city: 'Edinburgh', country: 'United Kingdom' })).toBe('scotland')
  expect(countryFor({ address: '61 Niddrie Mains Terrace\nEH16 4NX' })).toBe('scotland')
  expect(countryFor({ address: '1 High St, Kirkintilloch G66 1AA' })).toBe('scotland')
})

test('Wales is told apart from England', () => {
  expect(countryFor({ country: 'Wales' })).toBe('wales')
  expect(countryFor({ address: '1 Queen St, CF10 2BU' })).toBe('wales')
  expect(countryFor({ city: 'Swansea' })).toBe('wales')
  expect(countryFor({ charity_regulator: 'ccew', city: 'Watford' })).toBe('england')
  expect(countryFor({ address: 'Chester CH1 1AA' })).toBe('england') // CH crosses the border: no guess
  expect(countryFor(null)).toBe('england')
})

test('Northern Ireland is found from CCNI or a BT postcode', () => {
  expect(countryFor({ charity_regulator: 'ccni' })).toBe('northern-ireland')
  expect(countryFor({ address: 'Belfast BT1 1AA' })).toBe('northern-ireland')
})

test('each nation gets its own scheme and guidance', () => {
  expect(jurisdictionFor({ nation: 'england' }).vetting.scheme).toBe('DBS')
  expect(jurisdictionFor({ nation: 'wales' }).vetting.scheme).toBe('DBS')
  expect(jurisdictionFor({ nation: 'wales' }).framework.name).toBe('Wales Safeguarding Procedures')
  expect(jurisdictionFor({ nation: 'scotland' }).vetting.body).toBe('Disclosure Scotland')
  expect(jurisdictionFor({ nation: 'scotland' }).framework.allegations).toMatch(/no LADO/)
  expect(jurisdictionFor({ nation: 'england' }).framework.allegations).toMatch(/LADO/)
  expect(jurisdictionFor({ nation: 'northern-ireland' }).vetting.scheme).toBe('AccessNI')
})

test('template wording follows the scheme, and is untouched in England and Wales', () => {
  const pvg = vettingFor('scotland')
  expect(localiseVetting('DBS certificate number', pvg)).toBe('PVG scheme membership number')
  expect(localiseVetting('I agree to a DBS check if required', pvg)).toBe('I agree to a PVG check if required')
  expect(localiseVetting('DBS-checked staff; DSL available', pvg)).toBe('PVG-checked staff; DSL available')
  expect(localiseVetting('Do you hold a current DBS certificate?', pvg)).toBe('Do you hold a current PVG scheme record?')
  expect(localiseVetting('DBS Expiry', pvg)).toBe('PVG review date'.replace(/^p/, 'P'))
  expect(localiseVetting('DBS Expiring', vettingFor('northern-ireland'))).toBe('AccessNI Expiring')
  expect(localiseVetting('DBS check', vettingFor('wales'))).toBe('DBS check')
})

describe('localiseDeep', () => {
  const { localiseDeep, vettingFor, frameworkFor } = require('./jurisdiction')
  test('rewrites every string in a template for Scotland', () => {
    const t = { name: 'Volunteer application', fields: [{ label: 'DBS certificate number' }, { label: 'I agree to a DBS check if required' }], hazards: [{ control_measures: 'DBS-checked staff; DSL available' }], n: 3 }
    const out = localiseDeep(t, vettingFor('scotland'))
    expect(out.fields[0].label).toBe('PVG scheme membership number')
    expect(out.fields[1].label).toBe('I agree to a PVG check if required')
    expect(out.hazards[0].control_measures).toBe('PVG-checked staff; DSL available')
    expect(out.n).toBe(3)
    expect(t.fields[0].label).toBe('DBS certificate number')
  })
  test('England and Wales get the same object back', () => {
    const t = { a: 'DBS check' }
    expect(localiseDeep(t, vettingFor('wales'))).toBe(t)
  })
  test('Scotland has no LADO row', () => {
    expect(frameworkFor('scotland').allegationsRow.join(' ')).not.toMatch(/LADO/)
    expect(frameworkFor('england').allegationsRow[0]).toBe('LADO referral')
  })
})

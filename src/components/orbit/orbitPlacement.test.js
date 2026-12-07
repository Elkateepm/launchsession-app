// Orbit must never appear playfully beside sensitive records: safeguarding
// disclosures and concerns, serious incidents and the accident book, medical
// alerts, case management, or HR and disciplinary records (LaunchSession
// brand plan, section 3). This fails the build if any screen in those areas
// imports him.
const fs = require('fs')
const path = require('path')

const SENSITIVE = ['safeguarding', 'incidents', 'medical', 'casemgmt', 'hr'].map(d => path.join(__dirname, '..', d))

function files(dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name)
    return e.isDirectory() ? files(p) : /\.(jsx?|tsx?)$/.test(e.name) ? [p] : []
  })
}

test('no sensitive screen imports Orbit', () => {
  const offenders = SENSITIVE.flatMap(files).filter(f => /from ['"][./]*orbit\//.test(fs.readFileSync(f, 'utf8')) || /\/orbit\/[a-z-]+\.webp/.test(fs.readFileSync(f, 'utf8')))
  expect(offenders.map(f => path.relative(path.join(__dirname, '..'), f))).toEqual([])
})

// The icon pack is Orbit too: a grinning robot with a warning sign beside a
// disclosure is the same wrong tone as the full artwork, so OrbitIcon and
// the /orbit/icons/ art are banned from the same screens.
test('no sensitive screen imports OrbitIcon or icon art', () => {
  const offenders = SENSITIVE.flatMap(files).filter(f => /OrbitIcon|orbitIcons|\/orbit\/icons\//.test(fs.readFileSync(f, 'utf8')))
  expect(offenders.map(f => path.relative(path.join(__dirname, '..'), f))).toEqual([])
})

test('the sensitive folders still exist, so this test is still guarding them', () => {
  expect(SENSITIVE.filter(d => fs.existsSync(d)).length).toBeGreaterThanOrEqual(4)
})

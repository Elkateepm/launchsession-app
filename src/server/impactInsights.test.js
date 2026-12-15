import { applyNames } from '../../api/impact-insights.js'

const content = {
  headline: '[P1] is thriving while [P2] needs support',
  bullets: [{ tone: 'warning', text: '[P2] has dipped for three weeks' }],
}
const names = ['Amara', 'Tariq']

test('applyNames: permitted callers see real first names', () => {
  const out = applyNames(content, names, true)
  expect(out.headline).toBe('Amara is thriving while Tariq needs support')
  expect(out.bullets[0].text).toBe('Tariq has dipped for three weeks')
})

test('applyNames: callers without personal-details permission get no names', () => {
  const out = applyNames(content, names, false)
  expect(out.headline).toBe('a young person is thriving while a young person needs support')
  expect(out.bullets[0].text).not.toContain('Tariq')
  expect(JSON.stringify(out)).not.toContain('Amara')
})

test('applyNames: unknown placeholders degrade safely', () => {
  const out = applyNames({ headline: '[P9] update', bullets: [] }, names, true)
  expect(out.headline).toBe('a young person update')
  expect(applyNames(null, names, true)).toEqual({ headline: undefined, bullets: [] })
})

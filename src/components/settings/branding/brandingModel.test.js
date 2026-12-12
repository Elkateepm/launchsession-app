import { DEFAULTS, brandChanges, brandChecklist, contrastGuardrail, draftForStorage, draftFromOrg, sanitiseDraft } from './brandingModel'

const published = draftFromOrg({ name: 'Community Club', primary_color: '#0096D6', logo_url: 'https://x.test/logo.png', logo_padding: 6 })

test('changes list is exact: only differing fields, old to new', () => {
  const draft = { ...published, slogan: 'Every child deserves happiness', primary_color: '#0075A7', logo_padding: 18 }
  const changes = brandChanges(published, draft)
  expect(changes.map(c => c.key)).toEqual(['slogan', 'primary_color', 'logo_padding'])
  expect(changes[0]).toMatchObject({ label: 'Strapline', from: '(empty)', to: 'Every child deserves happiness' })
  expect(changes[1]).toMatchObject({ colour: true, fromColour: '#0096D6', toColour: '#0075A7' })
  expect(changes[2]).toMatchObject({ from: '6%', to: '18%' })
  expect(brandChanges(published, published)).toEqual([])
})

test('contrast guardrail deepens a pale colour and leaves a strong one exact', () => {
  const pale = contrastGuardrail('#0096D6')
  expect(pale.passes).toBe(false)
  expect(pale.deepenedNeeded).toBe(true)
  expect(pale.deepenedRatio).toBeGreaterThanOrEqual(4.5)
  const strong = contrastGuardrail('#315B46')
  expect(strong.passes).toBe(true)
  expect(strong.deepened).toBe('#315B46')
})

test('checklist is computed from real fields, never padded', () => {
  const bare = brandChecklist({ ...DEFAULTS, name: 'New Club' })
  expect(bare.filter(i => i.done)).toEqual([])
  const full = brandChecklist({ ...published, slogan: 'S', welcome_message: 'W', email_footer_text: 'F' })
  expect(full.every(i => i.done)).toBe(true)
  expect(full).toHaveLength(5)
})

test('stored draft never persists blob upload URLs', () => {
  const draft = { ...published, logo_url: 'blob:pending', slogan: 'New' }
  const stored = draftForStorage(draft, published)
  expect(stored.logo_url).toBe('https://x.test/logo.png')
  expect(stored.slogan).toBe('New')
})

test('sanitised draft merges over published and clamps padding', () => {
  expect(sanitiseDraft(null, published)).toBeNull()
  const draft = sanitiseDraft({ slogan: 'Saved', logo_padding: 99, primary_color: 'not-a-colour' }, published)
  expect(draft.slogan).toBe('Saved')
  expect(draft.logo_padding).toBe(40)
  expect(draft.primary_color).toBe('#0096D6')
  expect(draft.name).toBe('Community Club')
})

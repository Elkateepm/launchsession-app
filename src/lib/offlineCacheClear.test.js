// Registers cache young people's rows in localStorage for offline use. Signing
// out (a shared tablet handed to the next person) must take them away.
let listener
jest.mock('./supabase', () => ({
  supabase: { auth: { onAuthStateChange: jest.fn(fn => { listener = fn }) } },
}))

const { clearOfflineCache } = require('./hooks')

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('ls_cache:children:org-1', '{"data":[{"first_name":"Amira"}]}')
  localStorage.setItem('ls_cache:attendance:org-1:s1', '{"data":[]}')
  localStorage.setItem('ls_theme', 'dark')
})

test('signing out removes cached records and keeps settings', () => {
  listener('SIGNED_OUT')
  expect(localStorage.getItem('ls_cache:children:org-1')).toBeNull()
  expect(localStorage.getItem('ls_cache:attendance:org-1:s1')).toBeNull()
  expect(localStorage.getItem('ls_theme')).toBe('dark')
})

test('a tab refocus (SIGNED_IN) keeps the offline cache', () => {
  listener('SIGNED_IN')
  expect(localStorage.getItem('ls_cache:children:org-1')).not.toBeNull()
})

test('clearOfflineCache can be called directly', () => {
  clearOfflineCache()
  expect(localStorage.getItem('ls_cache:children:org-1')).toBeNull()
})

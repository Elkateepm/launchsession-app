import {
  esc, safeUrl, tint, readableOn, inkOf, paletteFor, accentHex, inline, renderBlocks,
  renderEmailPreview, blockHasContent, formatEventDate, normHex, isLight,
} from './newsletterRender'

const theme = { primary: '#0E7C86', secondary: '#F6B44B' }

describe('escaping and links', () => {
  test('escapes markup', () => {
    expect(esc('<b>"x"</b> & \'y\'')).toBe('&lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; &#39;y&#39;')
  })
  test('only http(s) links survive', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('')
    expect(safeUrl('data:text/html,hi')).toBe('')
    expect(safeUrl(' https://example.org/a?b=1&c=2 ')).toBe('https://example.org/a?b=1&amp;c=2')
  })
  test('typed text cannot inject markup, but **bold** and links work', () => {
    const out = inline('**Hello** <script>x</script> see https://example.org/x')
    expect(out).toContain('<strong>Hello</strong>')
    expect(out).toContain('&lt;script&gt;')
    expect(out).toContain('<a href="https://example.org/x"')
    expect(out).not.toContain('<script>')
  })
})

describe('colour helpers', () => {
  test('normHex accepts with or without # and rejects junk', () => {
    expect(normHex('0e7c86')).toBe('#0E7C86')
    expect(normHex('red', '#000000')).toBe('#000000')
  })
  test('tint goes toward white and stays a solid 6-digit hex', () => {
    expect(tint('#000000', 0.5)).toBe('#808080')
    expect(tint('#0E7C86')).toMatch(/^#[0-9A-F]{6}$/)
  })
  test('readable text on light and dark colours', () => {
    expect(readableOn('#FFF200')).toBe('#0F172A')
    expect(readableOn('#0F172A')).toBe('#FFFFFF')
  })
  test('a pale brand colour is darkened before it is used as text', () => {
    expect(isLight('#FFE680')).toBe(true)
    expect(isLight(inkOf('#FFE680'))).toBe(false)
  })
  test('brand theme uses the org colours; others use their own pair', () => {
    expect(paletteFor(theme)).toMatchObject({ main: '#0E7C86', second: '#F6B44B' })
    expect(paletteFor({ ...theme, design: { theme: 'ocean' } })).toMatchObject({ main: '#0EA5E9', second: '#14B8A6' })
  })
  test('a missing or identical secondary still gives two colours', () => {
    const p = paletteFor({ primary: '#0E7C86', secondary: '#0E7C86' })
    expect(p.second).not.toBe(p.main)
    expect(paletteFor({ primary: '#0E7C86' }).second).not.toBe('#0E7C86')
  })
  test('older callers can pass just the primary colour', () => {
    expect(paletteFor('#123456').main).toBe('#123456')
  })
  test('accent keys resolve', () => {
    const p = paletteFor(theme)
    expect(accentHex('main', p)).toBe('#0E7C86')
    expect(accentHex('second', p)).toBe('#F6B44B')
    expect(accentHex('coral', p)).toBe('#F43F5E')
    expect(accentHex('nonsense', p)).toBe('#0E7C86')
  })
})

describe('renderBlocks', () => {
  const blocks = [
    { type: 'hero', kicker: 'Autumn', title: 'Big news', subtitle: 'Hi {{first_name}}' },
    { type: 'heading', text: 'Section' },
    { type: 'text', text: 'One\n\nTwo **bold**' },
    { type: 'image', url: 'https://x.test/a.jpg', size: 'small', caption: 'Cap' },
    { type: 'callout', title: 'Note', text: 'Remember', emoji: '📣', accent: 'coral' },
    { type: 'button', label: 'Book', url: 'https://x.test/book' },
    { type: 'stats', title: 'Numbers', items: [{ value: '24', label: 'sessions' }, { value: '', label: '' }] },
    { type: 'events', title: 'Coming up', items: [{ title: 'Football', date: '2026-12-10', start: '17:00', end: '18:30', location: 'Park' }] },
    { type: 'quote', text: 'Loved it', who: 'A parent' },
    { type: 'divider' },
  ]
  const html = renderBlocks(blocks, theme)

  test('renders every block type', () => {
    ;['Big news', 'Section', '<p', 'width="240"', 'Remember', 'https://x.test/book', '>24<', 'Football', 'Loved it', '— A parent']
      .forEach(s => expect(html).toContain(s))
  })
  test('two paragraphs from a blank line', () => {
    expect((renderBlocks([{ type: 'text', text: 'One\n\nTwo' }], theme).match(/<p /g) || []).length).toBe(2)
  })
  test('uses the chosen colours as solid backgrounds behind gradients', () => {
    expect(html).toContain('bgcolor="#0E7C86"')
    expect(html).toContain('#F43F5E')
    expect(html).toContain('linear-gradient')
  })
  test('events show the date the session is on, not the day before', () => {
    expect(html).toContain('Thu 10 Dec')
    expect(html).toContain('>10<')
    expect(html).toContain('17:00–18:30')
  })
  test('leaves out what would be broken or empty', () => {
    const out = renderBlocks([
      { type: 'button', label: 'Bad', url: 'javascript:x' },
      { type: 'image', url: 'data:image/png;base64,x' },
      { type: 'events', items: [] },
      { type: 'stats', items: [{ value: '', label: '' }] },
      { type: 'heading', text: '' },
      null,
      { type: 'mystery' },
    ], theme)
    expect(out).toBe('')
  })
  test('escapes everything typed', () => {
    const out = renderBlocks([{ type: 'heading', text: '<img src=x onerror=alert(1)>' }, { type: 'events', items: [{ title: '<b>x</b>', date: '2026-01-01' }] }], theme)
    expect(out).not.toContain('<img src=x')
    expect(out).not.toContain('<b>x</b>')
  })
  test('copes with no blocks at all', () => {
    expect(renderBlocks(undefined, theme)).toBe('')
  })
})

describe('preview', () => {
  const org = { name: 'Riverside', primary_color: '#0E7C86', secondary_color: '#F6B44B', branding_enabled: true, logo_url: 'https://x.test/logo.png' }
  test('fills in a sample first name and the org header', () => {
    const doc = renderEmailPreview({ subject: 'Hi', blocks: [{ type: 'text', text: 'Hello {{first_name}}' }], org })
    expect(doc).toContain('Hello Sam')
    expect(doc).toContain('https://x.test/logo.png')
    expect(doc).toContain('Unsubscribe')
    expect(doc).not.toContain('Powered by LaunchSession')
  })
  test('an unbranded plan shows the LaunchSession line', () => {
    const doc = renderEmailPreview({ subject: 'Hi', blocks: [], org: { ...org, branding_enabled: false } })
    expect(doc).toContain('Powered by LaunchSession')
    expect(doc).toContain('will appear here')
  })
})

test('blockHasContent', () => {
  expect(blockHasContent({ type: 'text', text: '  ' })).toBe(false)
  expect(blockHasContent({ type: 'button', label: 'Go', url: '' })).toBe(false)
  expect(blockHasContent({ type: 'button', label: 'Go', url: 'https://x.test' })).toBe(true)
  expect(blockHasContent({ type: 'events', items: [{ title: 'x' }] })).toBe(true)
  expect(blockHasContent({ type: 'divider' })).toBe(true)
})

test('formatEventDate ignores the time zone', () => {
  expect(formatEventDate('2026-03-29')).toBe('Sun 29 Mar')
  expect(formatEventDate('nonsense')).toBe('')
})

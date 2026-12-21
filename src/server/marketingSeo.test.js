/**
 * @jest-environment node
 */
// Guards the search metadata on the static marketing pages in public/:
// structured data must parse and carry the fields Google requires, FAQ
// structured data must match the questions people can see, and the sitemap
// may only list pages that are canonical and indexable.
const fs = require('fs')
const path = require('path')

const PUBLIC = path.join(__dirname, '..', '..', 'public')
const SITE = 'https://www.launchsession.co.uk'
const read = (file) => fs.readFileSync(path.join(PUBLIC, file), 'utf8')
const pages = fs.readdirSync(PUBLIC).filter((f) => f.endsWith('.html'))

const text = (html) => html
  .replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&')
  .replace(/&#x27;/g, "'")
  .replace(/\s+/g, ' ')
  .trim()

function jsonLd(html) {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  return blocks.flatMap((m) => {
    const data = JSON.parse(m[1])
    return data['@graph'] || [data]
  })
}
const nodesOfType = (html, type) => jsonLd(html).filter((n) => n['@type'] === type)
const meta = (html, attr, name) => {
  const m = html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))
  return m && m[1]
}
const canonical = (html) => (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1]
const noindex = (html) => /<meta name="robots" content="[^"]*noindex/.test(html)

describe('marketing pages: structured data', () => {
  test.each(pages)('%s: every JSON-LD block parses', (file) => {
    expect(() => jsonLd(read(file))).not.toThrow()
  })

  test('landing page has Organization, WebSite, SoftwareApplication and FAQPage', () => {
    const html = read('landing.html')
    const [org] = nodesOfType(html, 'Organization')
    expect(org).toMatchObject({ name: 'LaunchSession', url: `${SITE}/` })
    expect(org.logo.url).toMatch(/^https:\/\/www\.launchsession\.co\.uk\//)
    expect(nodesOfType(html, 'WebSite')[0]).toMatchObject({ name: 'LaunchSession', url: `${SITE}/` })

    // Google needs a price on SoftwareApplication offers.
    const [app] = nodesOfType(html, 'SoftwareApplication')
    expect(app.name).toBe('LaunchSession')
    expect(app.applicationCategory).toBeTruthy()
    expect(app.offers.priceCurrency).toBe('GBP')
    expect(Number(app.offers.lowPrice)).toBeGreaterThan(0)
  })

  test('packages offers match the prices on the page', () => {
    const html = read('packages.html')
    const [app] = nodesOfType(html, 'SoftwareApplication')
    const shown = [...html.matchAll(/<div class="plan-price">£<span id="p\d">([\d.]+)<\/span>/g)].map((m) => m[1])
    expect(shown.length).toBe(3)
    expect(app.offers.offers.map((o) => o.price)).toEqual(shown)
    expect(app.offers.lowPrice).toBe(shown[0])
    expect(app.offers.highPrice).toBe(shown[shown.length - 1])
    const [crumbs] = nodesOfType(html, 'BreadcrumbList')
    expect(crumbs.itemListElement.map((i) => i.item)).toEqual([`${SITE}/`, `${SITE}/packages.html`])
  })

  // FAQ rich results are only allowed for questions visible on the page.
  const visibleFaq = {
    'landing.html': (html) => {
      const block = html.slice(html.indexOf('<div class="questions">'))
      return [...block.slice(0, block.indexOf('</section>'))
        .matchAll(/<summary>([\s\S]*?)<svg[\s\S]*?<\/summary>\s*<p>([\s\S]*?)<\/p>/g)]
    },
    'packages.html': (html) => [...html.matchAll(
      /<button class="faq-q"[^>]*>\s*<span>([\s\S]*?)<\/span>[\s\S]*?<div class="faq-a"[^>]*>\s*<p>([\s\S]*?)<\/p>/g)],
  }
  test.each(Object.keys(visibleFaq))('%s: FAQPage matches the visible questions', (file) => {
    const html = read(file)
    const [faq] = nodesOfType(html, 'FAQPage')
    const shown = visibleFaq[file](html).map(([, q, a]) => [text(q), text(a)])
    expect(shown.length).toBeGreaterThan(3)
    expect(faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(shown)
  })
})

describe('marketing pages: head metadata', () => {
  test.each(pages.filter((f) => f !== 'index.html'))('%s: title, description and www canonical', (file) => {
    const html = read(file)
    expect(html).toMatch(/<title>[^<]{10,70}<\/title>/)
    expect((meta(html, 'name', 'description') || '').length).toBeGreaterThan(50)
    expect(canonical(html)).toMatch(/^https:\/\/www\.launchsession\.co\.uk\//)
  })

  test.each(pages)('%s: share image is the 1200x630 card and links skip /landing.html', (file) => {
    const html = read(file)
    const og = meta(html, 'property', 'og:image')
    if (og) expect(og).toBe(`${SITE}/og-image.png`)
    expect(html).not.toMatch(/href="\/landing\.html/)
  })

  test('the LCP still is preloaded at high priority and has alt text', () => {
    const html = read('landing.html')
    expect(html).toMatch(/<link rel="preload" as="image" href="\/assets\/hero\/dance\.jpg" fetchpriority="high"/)
    expect(html).toMatch(/<img src="\/assets\/hero\/dance\.jpg"[^>]*alt="[^"]{20,}"[^>]*fetchpriority="high"/)
  })

  test.each(pages)('%s: one h1 and every img has alt', (file) => {
    const html = read(file)
    expect((html.match(/<h1[\s>]/g) || []).length).toBe(1)
    for (const img of html.match(/<img\b[^>]*>/g) || []) expect(img).toMatch(/\balt="/)
  })
})

describe('sitemap and robots', () => {
  const sitemap = read('sitemap.xml')
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => !/\.(png|jpe?g)$/.test(u))

  test.each(locs)('%s is canonical, indexable and exists', (url) => {
    const file = url === `${SITE}/` ? 'landing.html' : url.replace(`${SITE}/`, '')
    const html = read(file)
    expect(canonical(html)).toBe(url)
    expect(noindex(html)).toBe(false)
  })

  test('every indexable marketing page is in the sitemap', () => {
    const indexable = pages
      .filter((f) => f !== 'index.html')
      .filter((f) => !noindex(read(f)))
      .map((f) => canonical(read(f)))
    expect([...indexable].sort()).toEqual([...locs].sort())
  })

  test('robots.txt points at the sitemap and leaves marketing pages crawlable', () => {
    const robots = read('robots.txt')
    expect(robots).toMatch(/^Sitemap: https:\/\/www\.launchsession\.co\.uk\/sitemap\.xml$/m)
    const disallowed = [...robots.matchAll(/^Disallow: (\S+)/gm)].map((m) => m[1])
    for (const url of locs) {
      const p = new URL(url).pathname
      expect(disallowed.some((d) => p.startsWith(d))).toBe(false)
    }
  })
})

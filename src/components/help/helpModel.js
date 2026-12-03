import { isItemVisible } from '../dashboard/sidebar/navConfig'
import { HELP_ARTICLES, HELP_TOPICS } from './helpArticles'

// What the help centre shows to whom, in whose words, and how search finds it.

/** Puts the organisation's own words into an article, with the right a or an. */
export function fill(text, terms = {}) {
  return String(text ?? '')
    .replace(/\b([Aa]) (\*\*)?\{(\w+)\}/g, (m, a, bold = '', key) => {
      const word = terms[key]
      return word ? `${a}${/^[aeiou]/i.test(word) ? 'n' : ''} ${bold}${word}` : m
    })
    .replace(/\{(\w+)\}/g, (m, key) => terms[key] || m)
}

const deepFill = (v, terms) => {
  if (typeof v === 'string') return fill(v, terms)
  if (Array.isArray(v)) return v.map(x => deepFill(x, terms))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deepFill(x, terms)]))
  return v
}

/**
 * The same rules as the side menu, so nobody reads about a screen they cannot
 * open. `anyAccess` articles (reporting a concern) only need the organisation
 * to have the module.
 */
export function canRead(article, ctx) {
  if (!article.who) return true
  const { anyAccess, ...item } = article.who
  return isItemVisible(item, anyAccess ? { ...ctx, moduleLevel: undefined, hiddenItems: [] } : ctx)
}

/** Topics and articles for this person, worded for their organisation. */
export function helpFor(ctx, terms) {
  const articles = HELP_ARTICLES.filter(a => canRead(a, ctx)).map(a => ({ ...deepFill(a, terms), who: a.who }))
  const topics = HELP_TOPICS
    .map(t => ({ ...deepFill(t, terms), articles: articles.filter(a => a.topic === t.id) }))
    .filter(t => t.articles.length)
  return { topics, articles }
}

const STOP = new Set('a an and are can do does for from how i in is it me my of on or our the to we what when where with you your'.split(' '))
const words = text => String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ'’*]/g, '').split(/[^a-z0-9]+/).filter(Boolean)
// Light touch: "registers", "registering" and "register" find the same things.
const stem = w => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w)
const plain = a => [...(a.steps || []), a.tip, a.urgent, ...(a.more || []).flatMap(m => [m.title, m.text, ...(m.steps || [])])].join(' ')

/** Best match first. Every word has to count for something; if nothing manages
 *  that, articles matching at least one word are better than an empty page. */
export function searchHelp(articles, query) {
  const all = words(query)
  const asked = all.filter(w => !STOP.has(w))
  const tokens = [...new Set((asked.length ? asked : all).map(stem))]
  if (!tokens.length) return []
  const scored = articles.map(a => {
    const fields = [[words(a.title), 10], [words(a.keywords), 6], [words(a.summary), 4], [words(plain(a)), 1]]
    const hits = tokens.map(t => Math.max(0, ...fields.map(([list, weight]) =>
      (list.some(w => stem(w) === t) ? weight : list.some(w => w.startsWith(t)) ? weight * 0.7 : 0))))
    return { a, hits: hits.filter(Boolean).length, score: hits.reduce((n, h) => n + h, 0) }
  }).filter(r => r.hits)
  const full = scored.filter(r => r.hits === tokens.length)
  return (full.length ? full : scored).sort((x, y) => y.hits - x.hits || y.score - x.score).map(r => r.a)
}

/** "Press **Save**." as [{ text }, { text, bold }]. */
export const richText = text => String(text ?? '').split('**')
  .map((part, i) => ({ text: part, bold: i % 2 === 1 })).filter(p => p.text)

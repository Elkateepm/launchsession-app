import React, { useEffect, useMemo, useRef, useState } from 'react'
import { MotionConfig, motion } from 'framer-motion'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import { SUPPORT_KINDS } from '../../lib/supportMessage'
import { BTN, BTN_BRAND, CARD } from '../forms/FormsLibrary'
import ContactSheet from './ContactSheet'
import Orbit from '../orbit/Orbit'
import OrbitIcon from '../orbit/OrbitIcon'
import { helpFor, richText, searchHelp } from './helpModel'

// The one help centre. The "?" in the header, Settings, the profile and the
// phone's More menu all open this page.

const plainButton = { border: 'none', background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer', textAlign: 'left', width: '100%', minHeight: 44 }
const h2 = { margin: '0 0 12px', fontSize: 18, fontWeight: 800, letterSpacing: -0.2, color: 'var(--text)' }

const Rich = ({ text }) => richText(text).map((p, i) => (p.bold ? <strong key={i} style={{ fontWeight: 750, color: 'var(--text)' }}>{p.text}</strong> : <React.Fragment key={i}>{p.text}</React.Fragment>))

function Steps({ steps }) {
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 16 }}>
      {steps.map((s, i) => (
        <li key={i} style={{ display: 'flex', gap: 14 }}>
          <span aria-hidden="true" style={{ width: 28, height: 28, flexShrink: 0, borderRadius: 99, display: 'grid', placeItems: 'center', background: 'var(--org-a10)', color: 'var(--org-ink)', fontSize: 14, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{i + 1}</span>
          <span style={{ paddingTop: 2, fontSize: 16, lineHeight: 1.55, color: 'var(--text2)', minWidth: 0 }}><Rich text={s} /></span>
        </li>
      ))}
    </ol>
  )
}

/** Rows in one card: articles, wherever they are listed. */
function ArticleList({ articles, onOpen }) {
  return (
    <div style={{ ...CARD, overflow: 'hidden' }}>
      {articles.map((a, i) => (
        <button key={a.id} type="button" className="help-row" onClick={() => onOpen(a.id)}
          style={{ ...plainButton, display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderTop: i ? '1px solid var(--border-soft, var(--border))' : 'none' }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15.5, fontWeight: 700, lineHeight: 1.35, color: 'var(--text)' }}>{a.title}</span>
            <span style={{ display: 'block', fontSize: 13.5, lineHeight: 1.45, marginTop: 2, color: 'var(--text3)' }}>{a.summary}</span>
          </span>
          <span aria-hidden="true" style={{ color: 'var(--text3)' }}><Icon name="chevron" size={17} /></span>
        </button>
      ))}
    </div>
  )
}

function Article({ article, related, onOpen, onNavigate, onAsk }) {
  return (
    <article>
      {article.urgent && <p role="note" style={{ margin: '0 0 20px', padding: '13px 16px', borderRadius: 13, background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)', fontSize: 15.5, fontWeight: 700, lineHeight: 1.5 }}>{article.urgent}</p>}
      {article.steps && <Steps steps={article.steps} />}
      {(article.more || []).map((m, i) => (
        <section key={m.title} style={{ marginTop: i || article.steps ? 28 : 0 }}>
          <h2 style={{ ...h2, marginBottom: m.steps ? 14 : 5 }}>{m.title}</h2>
          {m.steps ? <Steps steps={m.steps} /> : <p style={{ margin: 0, fontSize: 16, lineHeight: 1.6, color: 'var(--text2)' }}><Rich text={m.text} /></p>}
        </section>
      ))}
      {article.tip && (
        <p style={{ display: 'flex', gap: 11, margin: '26px 0 0', padding: '14px 16px', borderRadius: 13, background: 'var(--org-a10)', fontSize: 15, lineHeight: 1.55, color: 'var(--text2)' }}>
          <span aria-hidden="true" style={{ color: 'var(--org-ink)', paddingTop: 2 }}><Icon name="💡" size={18} /></span>
          <span><Rich text={article.tip} /></span>
        </p>
      )}
      {article.open && (
        <button type="button" onClick={() => onNavigate(article.open.tab, article.open.payload)} style={{ ...BTN_BRAND, minHeight: 48, padding: '0 20px', fontSize: 15, marginTop: 26, gap: 8 }}>
          {article.open.label} <Icon name="→" size={17} />
        </button>
      )}
      {related.length > 0 && <section style={{ marginTop: 38 }}><h2 style={h2}>Related</h2><ArticleList articles={related} onOpen={onOpen} /></section>}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginTop: 32, paddingTop: 20, borderTop: '1px solid var(--border)' }}>
        <span style={{ fontSize: 15, color: 'var(--text2)' }}>Still stuck?</span>
        <button type="button" onClick={() => onAsk('question')} style={BTN}>{SUPPORT_KINDS.question.label}</button>
      </div>
    </article>
  )
}

const CONTACT = [
  { kind: 'question', icon: 'messaging', hint: 'We reply by email' },
  { kind: 'problem', icon: 'risk', hint: 'Something is not working' },
  { kind: 'idea', icon: '💡', hint: 'Tell us what would help' },
]

const readArticle = () => { try { return new URLSearchParams(window.location.search).get('article') } catch (e) { return null } }
// Kept in the address, so a reload or a shared link opens the same article.
const writeArticle = id => {
  try {
    const params = new URLSearchParams(window.location.search)
    if (id) params.set('article', id); else params.delete('article')
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`)
  } catch (e) { /* the article still opens */ }
}

/** `access` is what the side menu filters by: hasModule, isAdmin, isManager, moduleLevel, hiddenItems. */
export default function HelpCentre({ access, email, fromPage, onNavigate, onStartTour }) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const { topics, articles } = useMemo(() => helpFor(access, terms), [access, terms])
  const [articleId, setArticleId] = useState(readArticle)
  const [topicId, setTopicId] = useState(null)
  const [query, setQuery] = useState('')
  const [contact, setContact] = useState(null)
  const top = useRef(null)
  const heading = useRef(null)
  const moved = useRef(false)

  const article = articles.find(a => a.id === articleId)
  const topic = topics.find(t => t.id === (article ? article.topic : topicId))
  const place = article ? `a:${article.id}` : topic ? `t:${topic.id}` : 'home'

  useEffect(() => { writeArticle(article?.id) }, [article?.id])
  useEffect(() => {
    if (!moved.current) { moved.current = true; return }
    heading.current?.focus({ preventScroll: true })
    top.current?.scrollIntoView?.({ block: 'start' })
  }, [place])

  const results = query.trim() ? searchHelp(articles, query) : null
  const popular = articles.filter(a => a.popular).slice(0, 6)
  const related = article ? (article.related || []).map(id => articles.find(a => a.id === id)).filter(Boolean) : []
  const goHome = () => { setArticleId(null); setTopicId(null) }
  const back = article
    ? (query.trim() ? { label: 'Search results', go: goHome } : topicId ? { label: topic.label, go: () => setArticleId(null) } : { label: 'Help centre', go: goHome })
    : { label: 'Help centre', go: goHome }

  return (
    <MotionConfig reducedMotion="user">
      <section ref={top} aria-label="Help centre" style={{ width: '100%', boxSizing: 'border-box', maxWidth: place === 'home' ? 1080 : 760, margin: '0 auto', padding: isMobile ? '22px 16px calc(110px + env(safe-area-inset-bottom, 0px))' : '34px 32px 72px', color: 'var(--text)', scrollMarginTop: 8 }}>
        <style>{'.help-row:hover,.help-tile:hover{background:var(--surface-hover)!important}.help-row:focus-visible{outline-offset:-3px}'}</style>
        <motion.div key={place} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
          {place !== 'home' ? (
            <>
              <button type="button" onClick={back.go} style={{ ...plainButton, width: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14.5, fontWeight: 700, color: 'var(--text3)', marginBottom: 10 }}><Icon name="←" size={17} /> {back.label}</button>
              <h1 ref={heading} tabIndex={-1} style={{ margin: 0, outline: 'none', fontSize: isMobile ? 27 : 34, lineHeight: 1.18, letterSpacing: -0.7, fontWeight: 800, textWrap: 'balance' }}>{article ? article.title : topic.label}</h1>
              <p style={{ margin: '8px 0 26px', fontSize: 16, lineHeight: 1.5, color: 'var(--text3)' }}>{article ? article.summary : topic.summary}</p>
              {article
                ? <Article article={article} related={related} onOpen={setArticleId} onNavigate={onNavigate} onAsk={setContact} />
                : <ArticleList articles={topic.articles} onOpen={setArticleId} />}
            </>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 10 : 14 }}>
                <Orbit mood="learning" size={isMobile ? 56 : 72} bob />
                <h1 ref={heading} tabIndex={-1} style={{ margin: 0, outline: 'none', fontSize: isMobile ? 29 : 38, lineHeight: 1.15, letterSpacing: -0.9, fontWeight: 800 }}>How can we help?</h1>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 11, maxWidth: 640, margin: '18px 0 30px', padding: '0 6px 0 16px', minHeight: 54, borderRadius: 15, border: '1px solid var(--border)', background: 'var(--surface)' }}>
                <span aria-hidden="true" style={{ color: 'var(--text3)' }}><Icon name="search" size={20} /></span>
                <input type="search" aria-label="Search help" placeholder="Search help" value={query} onChange={e => setQuery(e.target.value)}
                  style={{ flex: 1, minWidth: 0, minHeight: 52, border: 0, background: 'transparent', color: 'var(--text)', fontSize: 17, fontFamily: 'inherit', WebkitAppearance: 'none' }} />
              </div>

              {results ? (
                <section aria-label="Search results" style={{ maxWidth: 760, marginBottom: 40 }}>
                  {results.length === 0 && <div style={{ marginBottom: 10 }}><OrbitIcon name="confused" size={48} float /></div>}
                  <p role="status" style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--text3)' }}>{results.length ? `${results.length} ${results.length === 1 ? 'article' : 'articles'}` : 'Nothing matches that. Try another word, or ask us.'}</p>
                  {results.length > 0 && <ArticleList articles={results} onOpen={setArticleId} />}
                </section>
              ) : (
                <>
                  <section aria-labelledby="help-popular" style={{ marginBottom: 36 }}>
                    <h2 id="help-popular" style={{ ...h2, display: 'flex', alignItems: 'center', gap: 8 }}><OrbitIcon name="idea" size={24} />Most useful</h2>
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0,1fr)' : 'repeat(2, minmax(0,1fr))', gap: 16, alignItems: 'start' }}>
                      {(isMobile ? [popular] : [popular.filter((_, i) => i % 2 === 0), popular.filter((_, i) => i % 2)]).filter(c => c.length).map((col, i) => <ArticleList key={i} articles={col} onOpen={setArticleId} />)}
                    </div>
                  </section>
                  <section aria-labelledby="help-topics" style={{ marginBottom: 36 }}>
                    <h2 id="help-topics" style={{ ...h2, display: 'flex', alignItems: 'center', gap: 8 }}><OrbitIcon name="learning" size={24} />All topics</h2>
                    <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${isMobile ? 'min(100%, 260px)' : '300px'}, 1fr))`, gap: 10 }}>
                      {topics.map(t => (
                        <button key={t.id} type="button" className="help-tile" onClick={() => setTopicId(t.id)} style={{ ...CARD, ...plainButton, border: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', alignItems: 'center', gap: 14, padding: 14 }}>
                          <span aria-hidden="true" style={{ width: 42, height: 42, flexShrink: 0, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--org-a10)', color: 'var(--org-ink)' }}><Icon name={t.icon} size={20} /></span>
                          <span style={{ minWidth: 0 }}>
                            <span style={{ display: 'block', fontSize: 15.5, fontWeight: 700, color: 'var(--text)' }}>{t.label}</span>
                            <span style={{ display: 'block', fontSize: 13.5, lineHeight: 1.4, marginTop: 2, color: 'var(--text3)' }}>{t.summary}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                </>
              )}

              <section aria-labelledby="help-contact">
                <h2 id="help-contact" style={{ ...h2, display: 'flex', alignItems: 'center', gap: 8 }}><OrbitIcon name="support" size={24} />Talk to LaunchSession</h2>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0,1fr)' : 'repeat(3, minmax(0,1fr))', gap: 10 }}>
                  {CONTACT.map(c => (
                    <button key={c.kind} type="button" className="help-tile" onClick={() => setContact(c.kind)} style={{ ...CARD, ...plainButton, border: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', alignItems: 'center', gap: 13, padding: '13px 16px' }}>
                      <span aria-hidden="true" style={{ color: 'var(--org-ink)' }}><Icon name={c.icon} size={21} /></span>
                      <span><span style={{ display: 'block', fontSize: 15.5, fontWeight: 700 }}>{SUPPORT_KINDS[c.kind].label}</span><span style={{ display: 'block', fontSize: 13.5, marginTop: 2, color: 'var(--text3)' }}>{c.hint}</span></span>
                    </button>
                  ))}
                </div>
                {onStartTour && <p style={{ margin: '18px 0 0', fontSize: 14.5, color: 'var(--text3)' }}><OrbitIcon name="wink" size={20} style={{ verticalAlign: 'middle', marginRight: 6 }} />New here? <button type="button" onClick={onStartTour} style={{ ...plainButton, width: 'auto', color: 'var(--org-ink)', fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3 }}>Take the one-minute tour</button></p>}
              </section>
            </>
          )}
        </motion.div>
        {contact && <ContactSheet kind={contact} email={email} page={fromPage} article={article?.title} onClose={() => setContact(null)} />}
      </section>
    </MotionConfig>
  )
}

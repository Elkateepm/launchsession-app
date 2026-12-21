#!/usr/bin/env python3
"""Render docs/legal/*.md into the public legal pages.

    python3 scripts/build-legal-pages.py

The Markdown in docs/legal/ is the source; public/<slug>.html is generated
from it inside the same page shell the legal pages already used (nav, footer,
the ?embed=1 mode the sign-up window opens them in). Edit the Markdown, rerun
this, commit both.

Publishing a new version of the Terms or the DPA:
  1. copy the current public/<slug>.html to public/legal/archive/<slug>-<old version>.html
  2. edit the Markdown, bump `version:` in its front matter
  3. add the version to public.legal_document_versions (a migration) and to
     src/lib/legalVersions.js; existing organisations are then asked again.

Only a small Markdown subset is understood (no dependencies): front matter,
## / ### headings, paragraphs, - and 1. lists, | tables |, > notes,
**bold**, *italic*, `code` and [links](url).
"""
import html
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'docs', 'legal')
OUT = os.path.join(ROOT, 'public')
SHELL = os.path.join(SRC, '_shell.html')
CONTACT = 'info@launchnexus.co.uk'
SITE = 'https://www.launchsession.co.uk'


def inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r'`([^`]+)`', r'<code>\1</code>', t)
    t = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', t)
    t = re.sub(r'(?<![*\w])\*([^*\n]+)\*(?![*\w])', r'<em>\1</em>', t)
    t = re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', lambda m: '<a href="%s">%s</a>' % (m.group(2).replace('"', '&quot;'), m.group(1)), t)
    return t


def render(md):
    out, lines, i = [], md.split('\n'), 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
            continue
        m = re.match(r'^(#{2,4})\s+(.*)$', line)
        if m:
            lvl = len(m.group(1))
            text = m.group(2)
            anchor = re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')[:60]
            out.append('<h%d id="%s">%s</h%d>' % (lvl, anchor, inline(text), lvl))
            i += 1
            continue
        if line.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                cells = [c.strip() for c in lines[i].strip().strip('|').split('|')]
                if not all(re.match(r'^:?-{3,}:?$', c) for c in cells):
                    rows.append(cells)
                i += 1
            h = '<div class="table-wrap"><table><thead><tr>' + ''.join('<th>%s</th>' % inline(c) for c in rows[0]) + '</tr></thead><tbody>'
            for r in rows[1:]:
                h += '<tr>' + ''.join('<td>%s</td>' % inline(c) for c in r) + '</tr>'
            out.append(h + '</tbody></table></div>')
            continue
        if line.startswith('> '):
            buf = []
            while i < len(lines) and lines[i].startswith('>'):
                buf.append(lines[i][1:].strip())
                i += 1
            out.append('<div class="legal-note">%s</div>' % ''.join('<p>%s</p>' % inline(p) for p in ' '.join(buf).split(' // ')))
            continue
        if re.match(r'^\s*(-|\d+\.)\s+', line):
            ordered = bool(re.match(r'^\s*\d+\.', line))
            items = []
            while i < len(lines) and re.match(r'^\s*(-|\d+\.)\s+', lines[i]):
                item = re.sub(r'^\s*(-|\d+\.)\s+', '', lines[i])
                i += 1
                while i < len(lines) and lines[i].startswith('  ') and lines[i].strip() and not re.match(r'^\s*(-|\d+\.)\s+', lines[i]):
                    item += ' ' + lines[i].strip()
                    i += 1
                items.append(item)
            tag = 'ol' if ordered else 'ul'
            out.append('<%s>%s</%s>' % (tag, ''.join('<li>%s</li>' % inline(x) for x in items), tag))
            continue
        buf = []
        while i < len(lines) and lines[i].strip() and not re.match(r'^(#{2,4}\s|\||> |\s*(-|\d+\.)\s)', lines[i]):
            buf.append(lines[i].strip())
            i += 1
        out.append('<p>%s</p>' % inline(' '.join(buf)))
    return '\n'.join(out)


def front(md):
    m = re.match(r'^---\n(.*?)\n---\n', md, re.S)
    meta = {}
    for l in m.group(1).split('\n'):
        k, _, v = l.partition(':')
        meta[k.strip()] = v.strip()
    return meta, md[m.end():]


def human(v):
    y, mo, d = v.split('-')
    months = 'January February March April May June July August September October November December'.split()
    return '%d %s %s' % (int(d), months[int(mo) - 1], y)


def main():
    shell = open(SHELL, encoding='utf-8').read()
    for name in sorted(os.listdir(SRC)):
        if not name.endswith('.md') or name.startswith('_'):
            continue
        meta, body = front(open(os.path.join(SRC, name), encoding='utf-8').read())
        title = meta['title']
        status = meta.get('status', 'draft')
        review = ''
        if status == 'draft':
            review = ('<div class="legal-review" role="note"><strong>Draft for legal review.</strong> '
                      'Contact %s with any question about it.</div>') % CONTACT
        version_line = 'Version %s &middot; published %s' % (meta['version'], human(meta['version']))
        if meta.get('previous'):
            version_line += ' &middot; <a href="/legal.html">earlier versions</a>'
        # Legal documents stay out of search unless their front matter says
        # `index: yes` (the safeguarding commitment is a page buyers look for).
        if meta.get('index') == 'yes':
            robots = '<meta name="robots" content="index, follow, max-image-preview:large" />'
        else:
            robots = '<meta name="robots" content="noindex" />'
        crumbs = [('LaunchSession', SITE + '/')]
        if meta['slug'] != 'legal':
            crumbs.append(('Legal documents', SITE + '/legal.html'))
        crumbs.append((title, '%s/%s.html' % (SITE, meta['slug'])))
        breadcrumbs = json.dumps({
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            'itemListElement': [
                {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u}
                for i, (n, u) in enumerate(crumbs)
            ],
        }, ensure_ascii=False).replace('</', '<\\/')
        page = (shell
                .replace('{{ROBOTS}}', robots)
                .replace('{{BREADCRUMBS}}', breadcrumbs)
                .replace('{{TITLE}}', html.escape(title))
                .replace('{{DESCRIPTION}}', html.escape(meta.get('description', '')))
                .replace('{{SLUG}}', meta['slug'])
                .replace('{{VERSION}}', meta['version'])
                .replace('{{VERSION_LINE}}', version_line)
                .replace('{{REVIEW}}', review)
                .replace('{{BODY}}', render(body)))
        with open(os.path.join(OUT, meta['slug'] + '.html'), 'w', encoding='utf-8') as f:
            f.write(page)
        print('wrote public/%s.html (%s, version %s, %s)' % (meta['slug'], title, meta['version'], status))


if __name__ == '__main__':
    sys.exit(main())

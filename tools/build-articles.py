"""Build article pages from the catalog and the current site's shared navigation.

Run after editing content/articles.json, article templates, or the main INDEX.
The guide's rendered pages and text manifest are derived from the unchanged PDF.
"""
from pathlib import Path
from html import escape
from collections import Counter
import argparse
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parents[1]
VERSION = '20261114-articles-1'
NAV_VERSION = '20261130-curtain-1'

def build(check=False):
    catalog = json.loads((ROOT / 'content/articles.json').read_text('utf-8'))['items']
    assert len({item['id'] for item in catalog}) == len(catalog), 'Duplicate article ID'
    cards = []
    for item in catalog:
        for key in ('cover', 'url'):
            assert item[key].startswith('/') and not item[key].startswith('//'), 'Local article paths required'
        cover = ROOT / item['cover'].lstrip('/')
        assert cover.is_file(), 'Missing cover'
        if item.get('sourceSha256'):
            pdf = ROOT / item['download'].lstrip('/')
            assert hashlib.sha256(pdf.read_bytes()).hexdigest() == item['sourceSha256'], 'Source PDF changed'
        title, url = escape(item['title']), escape(item['url'], quote=True)
        cards.append(f'''<article class="writing-feature"><a class="writing-cover" href="{url}" aria-label="{title}"><img src="{escape(item['cover'], quote=True)}" width="{int(item['coverWidth'])}" height="{int(item['coverHeight'])}" alt="{title}封面" loading="lazy" decoding="async"></a><div class="writing-copy"><h3><a href="{url}">{title}</a></h3></div></article>''')
    grid = '<div class="writing-grid">' + '\n'.join(cards) + '</div>'
    archive_link = '<a href="/articles/">全部文章 <span aria-hidden="true">↗</span></a>' if len(cards) > 1 else ''
    section = f'''    <section class="writing-section" id="writing" data-section="04" data-section-name="文章" aria-labelledby="writing-title">
      <header class="writing-heading reveal"><h2 id="writing-title">文章</h2>{archive_link}</header>
      ''' + grid.replace('class="writing-grid"', 'class="writing-grid reveal"').replace('src="/assets/', 'src="assets/') + '\n    </section>\n'
    index = (ROOT / 'index.html').read_text('utf-8')
    index, count = re.subn(r'<!-- articles:start -->[\s\S]*?<!-- articles:end -->',lambda _: '<!-- articles:start -->\n'+section+'<!-- articles:end -->',index)
    assert count == 1, 'Missing article section markers'
    outputs = {'index.html': index}
    shell = re.search(r'<header class="site-header"[\s\S]*?(?=  <main id="content">)',index).group(0)
    shell = shell.replace('href="#','href="/#').replace('src="assets/','src="/assets/').replace('data-preview="assets/','data-preview="/assets/').replace('data-deferred-src="assets/','data-deferred-src="/assets/')
    shell = shell.replace('data-current-number>01','data-current-number>04').replace('data-current-section>首页','data-current-section>文章')
    shell = shell.replace('href="/#writing" data-index-link','href="/#writing" class="is-current" data-index-link')
    counts = Counter(item['category'] for item in json.loads((ROOT / 'content/gallery.json').read_text('utf-8'))['items'])
    for category, count in counts.items():
        shell = shell.replace(f'data-index-category-count="{category}"></i>',f'data-index-category-count="{category}">{count:02}</i>')
    curtain = re.search(r'<div class="page-curtain"[\s\S]*?</div>',shell).group(0)
    destinations = [('index.html','articles/index.html','文章 · PlutonoC','摄影、天文与创作文章。'),('guide.html','articles/astro-guide/index.html','一张天文图像的诞生 · PlutonoC','PlutonoC 编写的天文摄影入门指南。'),('reader.html','read/astro-guide/index.html','一张天文图像的诞生 · 在线阅读 · PlutonoC','')]
    for template, path, title, description in destinations:
        text = (ROOT / 'partials/articles' / template).read_text('utf-8').replace('{{SITE_SHELL}}',shell).replace('{{CURTAIN}}',curtain)
        if template == 'index.html':
            text = re.sub(r'<div class="writing-grid">[\s\S]*?</article></div>',lambda _:grid,text,count=1)
        canonical = 'https://plutonoc.cn/' + path.removesuffix('index.html')
        meta = f'<link rel="canonical" href="{canonical}">'
        meta += '<meta name="robots" content="noindex,follow">' if template == 'reader.html' else f'<meta name="description" content="{description}"><meta property="og:title" content="{title}"><meta property="og:type" content="article"><meta property="og:url" content="{canonical}"><meta property="og:image" content="https://plutonoc.cn/assets/publications/astro-guide/cover.webp">'
        scripts = f'<script src="/site-navigation-init.js?v={NAV_VERSION}"></script><script defer src="/site-navigation.js?v={NAV_VERSION}"></script>'
        if template != 'reader.html': scripts += f'<script defer src="/article-index.js?v={VERSION}"></script>'
        text = text.replace('</head>',meta+scripts+'</head>')
        outputs[path] = text
    original = (ROOT / 'script.js').read_text('utf-8').split('/* Index */',1)[1].split('/* Navigation transition */',1)[0]
    outputs['article-index.js'] = """// Generated from the main site's INDEX controller by tools/build-articles.py.
(()=>{'use strict';
const $=(s,r=document)=>r?.querySelector(s), $$=(s,r=document)=>[...(r?.querySelectorAll(s)||[])];
const motion=matchMedia('(prefers-reduced-motion:reduce)');let reducedMotion=motion.matches;
motion.addEventListener('change',e=>reducedMotion=e.matches);
const recordInteraction=()=>{};
""" + original + '\n})();\n'
    urls = ['https://plutonoc.cn/', 'https://plutonoc.cn/articles/'] + ['https://plutonoc.cn'+i['url'] for i in catalog]
    outputs['sitemap.xml'] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(f'  <url><loc>{escape(url)}</loc></url>\n' for url in urls)+'</urlset>\n'
    for path, text in outputs.items():
        file = ROOT / path
        if check:
            assert file.is_file() and file.read_text('utf-8') == text, f'Stale generated article file: {path}'
        else:
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(text, encoding='utf-8', newline='\n')
    print(f'Article build {"verified" if check else "completed"}: {len(catalog)} article(s), {len(outputs)} files.')

if __name__ == '__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--check',action='store_true')
    build(parser.parse_args().check)

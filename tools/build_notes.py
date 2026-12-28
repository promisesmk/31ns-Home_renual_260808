"""기술 노트: content/notes/*.md 를 사이트 디자인의 글 페이지로 만듭니다.

- 글 하나 = content/notes/YYYY-MM-DD-주소.md 하나 (맨 위 --- 사이에 제목 · 날짜 등)
- 결과: notes/<주소>/index.html, notes/index.html(목록), tools/notes_index.json(seo_head.py가 읽음)
- status: published 인 글만 만듭니다. draft / review 는 --preview 로 실행할 때만(로컬 확인용, 검색 제외 표시)
- 사용: 저장소 루트에서  python3 tools/build_notes.py [--preview]  다음에  python3 tools/seo_head.py
  (--preview 로 만든 결과는 커밋하지 않습니다. 커밋 전에는 --preview 없이 다시 실행)
"""
import html
import json
import os
import re
import shutil
import sys

ROOT = '.'
SRC = f'{ROOT}/content/notes'
OUT = f'{ROOT}/notes'
PREVIEW = '--preview' in sys.argv
HOME_MAX = 30  # 홈 박스에 넣는 최신 글 수(그보다 오래된 글은 목록 페이지에서)
SITE = 'https://31ns.kr'
PRETENDARD = ('<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>'
              '<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">')
CURRENT = ' aria-current="page"'
SERVICES = {'review', 'cert-fail', 'wireless', 'afe', 'motor', 'cert', 'software', 'all', 'undecided'}


# ---------- 글 읽기 ----------
def parse(path):
    raw = open(path, encoding='utf-8').read()
    m = re.match(r'---\n(.*?)\n---\n(.*)', raw, re.S)
    assert m, f'{path}: 맨 위 --- 머리말이 없습니다'
    meta = {}
    for line in m.group(1).splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        if line.startswith('  - ') or line.startswith('- '):  # 목록 항목(related, sources)
            meta.setdefault(last, []).append(line.split('- ', 1)[1].strip())
            continue
        key, _, val = line.partition(':')
        last = key.strip()
        val = val.strip()
        if val.startswith('[') and val.endswith(']'):
            meta[last] = [v.strip() for v in val[1:-1].split(',') if v.strip()]
        elif val:
            meta[last] = val
        else:
            meta[last] = []
    for k in ('title', 'description', 'date', 'category', 'status'):
        assert meta.get(k), f'{path}: {k} 가 비어 있습니다'
    assert meta['status'] in ('draft', 'review', 'published'), f'{path}: status 는 draft / review / published'
    assert re.fullmatch(r'\d{4}-\d{2}-\d{2}', meta['date']), f'{path}: date 는 YYYY-MM-DD'
    name = os.path.basename(path)[:-3]
    meta['slug'] = meta.get('slug') or re.sub(r'^\d{4}-\d{2}-\d{2}-', '', name)
    assert re.fullmatch(r'[a-z0-9-]+', meta['slug']), f'{path}: 주소(slug)는 영문 소문자 · 숫자 · - 만'
    meta['body'] = m.group(2)
    return meta


# ---------- 마크다운(필요한 만큼만) ----------
def inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r'`([^`]+)`', r'<code>\1</code>', t)
    t = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', t)
    t = re.sub(r'!\[([^\]]*)\]\(([^)\s]+)\)', r'<img src="\2" alt="\1" loading="lazy" decoding="async">', t)

    def link(m):
        text, url = m.group(1), m.group(2)
        ext = url.startswith('http') and not url.startswith(SITE)
        return f'<a href="{url}"' + (' target="_blank" rel="noopener"' if ext else '') + f'>{text}</a>'
    return re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', link, t)


def markdown(src):
    out, toc, lines, i = [], [], src.strip('\n').split('\n'), 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1; continue
        if line.startswith('```'):
            j = i + 1; buf = []
            while j < len(lines) and not lines[j].startswith('```'):
                buf.append(lines[j]); j += 1
            out.append('<pre><code>' + html.escape('\n'.join(buf)) + '</code></pre>'); i = j + 1; continue
        m = re.match(r'(#{2,3}) (.+)', line)
        if m:
            level, text = len(m.group(1)), m.group(2).strip()
            if level == 2:
                hid = f'section-{len(toc) + 1}'; toc.append((hid, text))
                out.append(f'<h2 id="{hid}">{inline(text)}</h2>')
            else:
                out.append(f'<h3>{inline(text)}</h3>')
            i += 1; continue
        if line.startswith('> '):
            buf = []
            while i < len(lines) and lines[i].startswith('> '):
                buf.append(lines[i][2:]); i += 1
            out.append('<aside class="note-callout"><p>' + inline(' '.join(buf)) + '</p></aside>'); continue
        if re.match(r'\s*[-*] ', line) or re.match(r'\s*\d+\. ', line):
            ordered = bool(re.match(r'\s*\d+\. ', line)); tag = 'ol' if ordered else 'ul'; items = []
            while i < len(lines) and (re.match(r'\s*[-*] ', lines[i]) or re.match(r'\s*\d+\. ', lines[i])):
                items.append(re.sub(r'^\s*(?:[-*]|\d+\.) ', '', lines[i])); i += 1
            out.append(f'<{tag}>' + ''.join(f'<li>{inline(x)}</li>' for x in items) + f'</{tag}>'); continue
        if line.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                cells = [c.strip() for c in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-{2,}:?', c) for c in cells):
                    rows.append(cells)
                i += 1
            head, body = rows[0], rows[1:]
            out.append('<div class="table-scroll"><table><thead><tr>' + ''.join(f'<th>{inline(c)}</th>' for c in head) + '</tr></thead><tbody>'
                       + ''.join('<tr>' + ''.join(f'<td>{inline(c)}</td>' for c in r) + '</tr>' for r in body) + '</tbody></table></div>'); continue
        m = re.match(r'!\[([^\]]*)\]\(([^)\s]+)\)\s*$', line)
        if m:
            cap = m.group(1)
            out.append(f'<figure><img src="{m.group(2)}" alt="{html.escape(cap)}" loading="lazy" decoding="async"><figcaption>{inline(cap)}</figcaption></figure>'); i += 1; continue
        buf = []
        while i < len(lines) and lines[i].strip() and not re.match(r'(#{2,3} |> |```|\||\s*[-*] |\s*\d+\. )', lines[i]):
            buf.append(lines[i].strip()); i += 1
        out.append('<p>' + inline(' '.join(buf)) + '</p>')
    return '\n'.join(out), toc


def pair(s):  # "제목 | 주소"
    t, _, u = s.partition('|')
    return t.strip(), u.strip()


# ---------- 공통 틀 ----------
def header(p, current):
    return f'''<header class="site-header">
<div class="shell header-inner">
<a class="brand" href="{p}#top" aria-label="31NS-Tech"><span class="brand-lockup"><img class="brand-logo" src="{p}assets/brand-logo.webp" alt="31NS-Tech" width="252" height="74"></span></a>
<nav class="desktop-nav" aria-label="주 메뉴"><a href="{p}notes/"{current}>기술 노트</a></nav>
<div class="header-actions"><nav class="lang-switch" aria-label="언어 선택"><a href="./" hreflang="ko" lang="ko" aria-current="true">한국어</a><span class="lang-switch-sep" aria-hidden="true">/</span><a href="{p}en/" hreflang="en" lang="en">EN</a></nav><details class="download-menu"><summary class="header-login">무료 다운로드<svg class="nav-menu-caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></summary><div class="nav-menu-panel download-menu-panel"><p class="download-menu-hint">받을 프로그램을 고르세요</p><a href="/pcb-3d-builder/#download"><span class="nav-menu-title">PCB 3D Builder</span><span class="nav-menu-desc">설계 파일을 부품까지 3D STEP으로 변환</span></a><a href="/pcb-viewer/#download"><span class="nav-menu-title">PCB Viewer</span><span class="nav-menu-desc">PADS ASC · KiCad · 거버를 열어 보드 확인</span></a></div></details><a class="button button-small button-light home-return" href="{p}#technical-resources-section" aria-label="이전 페이지로 돌아가기">← 이전으로</a>
<button id="mobile-menu-toggle" class="mobile-menu-toggle" type="button" aria-label="메뉴 열기" aria-expanded="false" aria-controls="mobile-menu"><svg class="icon-open" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 8h16M4 16h16"></path></svg><svg class="icon-close" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"></path></svg></button></div>
</div>
<div class="mobile-menu" id="mobile-menu" inert><div><nav class="shell" aria-label="모바일 메뉴"><div role="group" class="lang-switch mobile-lang" aria-label="언어 선택"><a href="./" hreflang="ko" lang="ko" aria-current="true">한국어</a><span class="lang-switch-sep" aria-hidden="true">/</span><a href="{p}en/" hreflang="en" lang="en">EN</a></div><a class="mobile-menu-link" href="{p}notes/">기술 노트<span aria-hidden="true">↗</span></a><p class="mobile-menu-group">무료 다운로드</p><a class="mobile-menu-link mobile-menu-sub" href="/pcb-3d-builder/#download">PCB 3D Builder<span aria-hidden="true">↓</span></a><a class="mobile-menu-link mobile-menu-sub" href="/pcb-viewer/#download">PCB Viewer<span aria-hidden="true">↓</span></a><a class="button button-light mobile-consult" href="{p}#consultation-section">프로젝트 상담 ↗</a></nav></div></div>
</header>'''


def footer(p):
    ko = [('서비스', [('인증·제품화 진단', 'services/product-readiness/'), ('인증 대응', 'services/product-readiness/#certification'), ('RF 전도 측정 · 튜닝', '2.4ghz.html#rf-tuning-report'), ('회로 · PCB 설계', '#capabilities-section')]),
          ('자료', [('기술 노트', 'notes/'), ('2.4GHz 무선 설계', '2.4ghz.html'), ('RF Q&amp;A', 'rf-faq/'), ('개발 사례', '#case-studies-section')]),
          ('도구', [('PCB 3D Builder', 'pcb-3d-builder/'), ('사용 가이드', 'pcb-3d-builder/guide/'), ('PCB Viewer', 'pcb-viewer/'), ('사용 가이드', 'pcb-viewer/guide/')]),
          ('회사', [('상담 문의', '#consultation-section'), ('nskim@31ns.kr', 'mailto:nskim@31ns.kr'), ('개인정보처리방침', 'privacy/')])]
    cols = ''.join('<div><p>' + h + '</p><ul>' + ''.join(
        f'<li><span>{t}</span></li>' if u is None else f'<li><a href="{u if u.startswith("mailto") else p + u}">{t}</a></li>' for t, u in items) + '</ul></div>' for h, items in ko)
    return (f'<footer class="site-footer"><div class="shell"><div class="footer-top"><a class="brand" href="{p}" aria-label="31NS-Tech"><span class="brand-lockup"><img class="brand-logo" src="{p}assets/brand-logo.webp" alt="31NS-Tech" width="252" height="74"></span></a><p>정밀한 설계. 동작하는 제품.</p><a href="#top" class="text-link">맨 위로 <span aria-hidden="true">↑</span></a></div>'
            f'<div class="footer-links">{cols}</div><div class="footer-bottom"><div class="footer-legal"><span>© 2026 31NS-Tech (삼일앤에스테크). All rights reserved.</span><span class="footer-addr">경기도 광명시 광명역로 28 광명역센트럴자이 R&amp;D 엔지니어링 랩</span></div><nav aria-label="하단 메뉴"><a href="{p}privacy/">개인정보처리방침</a></nav></div></div></footer>')


def page(p, title, desc, body, noindex):
    robots = '<meta name="robots" content="noindex">' if noindex else ''
    return (f'<!DOCTYPE html>\n<html lang="ko" id="top"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{html.escape(title)}</title><meta name="description" content="{html.escape(desc)}">{robots}'
            f'{PRETENDARD}<link rel="stylesheet" href="{p}assets/site.css"><link rel="stylesheet" href="{p}assets/resources.css"><link rel="stylesheet" href="{p}assets/notes.css">'
            f'<script src="{p}assets/resources.js" defer></script><script src="{p}assets/main-return.js" defer></script></head>\n'
            f'<body class="resource-page tone tone-doc"><a class="skip-link" href="#main-content">본문으로 바로가기</a>{header(p, CURRENT if p == "../" else "")}'
            f'<main id="main-content" class="site-main">{body}</main>{footer(p)}</body></html>\n')


def cta(p, n):
    svc = n.get('service') if n.get('service') in SERVICES else 'undecided'
    from urllib.parse import quote
    return (f'<section class="doc-cta"><div><p class="eyebrow">상담</p><h2>읽은 내용이 지금 보드의 이야기라면.</h2>'
            f'<p>회로도 · PCB 파일을 보내 주시면 같은 기준으로 검토해 드립니다.</p></div>'
            f'<a class="button button-light" href="{p}?service={svc}&amp;topic={quote(n["title"])}#consultation-section">이 내용으로 상담하기 <span aria-hidden="true">↗</span></a></section>')


def note_page(n):
    p = '../../'
    body_html, toc = markdown(n['body'])
    sub = f'<br><span>{html.escape(n["subtitle"])}</span>' if n.get('subtitle') else ''
    tags = ''.join(f'<span>{html.escape(t)}</span>' for t in n.get('tags', []))
    updated = f'<span>수정 <time datetime="{n["updated"]}">{n["updated"]}</time></span>' if n.get('updated') else ''
    badge = '' if n['status'] == 'published' else f'<p class="note-draft">{"초안" if n["status"] == "draft" else "검토 중"} · 아직 공개되지 않은 미리보기입니다</p>'
    toc_html = ''.join(f'<a href="#{i}">{html.escape(t)}</a>' for i, t in toc)
    related = ''.join(f'<a href="{u}">{html.escape(t)} ↗</a>' for t, u in map(pair, n.get('related', [])))
    sources = ''.join(f'<li><a href="{u}" target="_blank" rel="noopener">{html.escape(t)}</a></li>' for t, u in map(pair, n.get('sources', [])))
    main = (f'<section class="resource-hero"><div class="shell">{badge}<nav class="breadcrumb" aria-label="현재 위치"><a href="{p}">홈</a><span aria-hidden="true">/</span><a href="../">기술 노트</a></nav>'
            f'<p class="eyebrow">{html.escape(n["category"])}</p><h1>{html.escape(n["title"])}{sub}</h1><p class="resource-lead">{html.escape(n["description"])}</p>'
            f'<div class="article-meta"><time datetime="{n["date"]}">{n["date"]}</time>{updated}<span>31NS-Tech 기술 노트</span><a href="../">← 전체 글</a></div>'
            f'<div class="note-tags">{tags}</div></div></section>'
            f'<div class="shell resource-content"><div class="article-layout"><aside class="article-toc"><p class="eyebrow">이 글의 내용</p><nav aria-label="글 목차">{toc_html}</nav><a class="toc-back" href="../">← 기술 노트</a></aside>'
            f'<article class="article-body note-body"><div>{body_html}</div>'
            + (f'<section class="note-sources"><p class="eyebrow">참고 자료</p><ul>{sources}</ul></section>' if sources else '')
            + (f'<div class="article-related"><p class="eyebrow">함께 보면 좋은 페이지</p>{related}</div>' if related else '')
            + f'</article></div>{cta(p, n)}</div>'
            '<a class="note-exit" href="../" aria-label="나가기, 기술 노트 목록으로">나가기</a>')
    title = f'{n["title"]} | 31NS-Tech 기술 노트'
    return page(p, title, n['description'], main, n['status'] != 'published')


def list_page(notes):
    p = '../'
    rows = ''.join(
        f'<li><a href="{n["slug"]}/"><span class="note-row-cat">{html.escape(n["category"])}' + ('' if n['status'] == 'published' else ' · <b class="note-draft-tag">미리보기</b>')
        + f'</span><div><h2>{html.escape(n["title"])}</h2><p>{html.escape(n["description"])}</p></div>'
        f'<time datetime="{n["date"]}">{n["date"]}</time></a></li>' for n in notes)
    empty = '<p class="empty-state">곧 첫 글이 올라옵니다.</p>' if not notes else ''
    main = (f'<section class="resource-hero"><div class="shell title-group"><nav class="breadcrumb" aria-label="현재 위치"><a href="{p}">홈</a><span aria-hidden="true">/</span><a href="{p}#technical-resources-section">기술 자료</a></nav>'
            f'<p class="eyebrow title-animate-item-1">기술 노트</p><h1 class="title-animate-item-2">현장에서 본 문제와,<br><span>바뀌는 기술의 실무 해설.</span></h1>'
            f'<p class="resource-lead title-animate-item-3">회로 · PCB 설계 검토, RF 측정, 인증 규정 변화를 실무 기준으로 정리합니다.</p></div></section>'
            f'<section class="shell resource-content"><div class="collection-label"><span>전체 글</span><span>{len(notes)}편</span></div><ul class="note-rows">{rows}</ul>{empty}'
            f'<div class="library-crosslinks"><a href="{p}rf-faq/"><span class="eyebrow">짧은 답</span><h2>막힌 곳부터 찾아보기</h2><span>RF Q&amp;A 50선 ↗</span></a>'
            f'<a href="{p}services/product-readiness/"><span class="eyebrow">시제품 진단</span><h2>지금 보드를 검토받고 싶다면</h2><span>인증·제품화 진단 ↗</span></a></div></section>')
    return page(p, '기술 노트 | 회로 · PCB · RF · 인증 실무 해설 — 31NS-Tech', '회로 · PCB 설계 검토, RF 전도 측정, KC · FCC · CE 인증 규정 변화를 하드웨어 개발 실무 기준으로 정리한 31NS-Tech 기술 노트.', main, False)


def home_block(notes):
    """홈 '기술 노트' 자리(<!-- notes:start --> ~ <!-- notes:end -->)에 글 목록 박스를 넣습니다.

    박스 안에서 스크롤되고, 제목을 누르면 그 글로, 빈 곳을 누르면 목록 페이지(notes/)로 갑니다.
    """
    path = f'{ROOT}/index.html'
    s = open(path, encoding='utf-8').read()
    if '<!-- notes:start -->' not in s:
        return
    if notes:
        rows = ''.join(f'<li><span class="home-note-cat">{html.escape(n["category"])}</span><div><h3><a href="notes/{n["slug"]}/">{html.escape(n["title"])}</a></h3>'
                       f'<p>{html.escape(n["description"])}</p></div><time datetime="{n["date"]}">{n["date"]}</time></li>' for n in notes[:HOME_MAX])
        block = ('<div class="home-notes" role="region" aria-label="기술 노트 목록" tabindex="0"><div class="home-notes-inner">'
                 f'<a class="home-notes-all" href="notes/" aria-label="기술 노트 전체 목록 보기" tabindex="-1"></a><ul>{rows}</ul></div></div>')
    else:
        block = '<p class="home-notes-empty">곧 첫 글이 올라옵니다.</p>'
    s = re.sub(r'<!-- notes:start -->.*?<!-- notes:end -->', lambda m: f'<!-- notes:start -->{block}<!-- notes:end -->', s, flags=re.S)
    open(path, 'w', encoding='utf-8').write(s)
    print('ok index.html (홈 기술 노트)', min(len(notes), HOME_MAX), '편')


def main():
    files = sorted(f for f in os.listdir(SRC) if f.endswith('.md')) if os.path.isdir(SRC) else []
    notes = [parse(f'{SRC}/{f}') for f in files]
    slugs = [n['slug'] for n in notes]
    assert len(slugs) == len(set(slugs)), '같은 주소(slug)의 글이 두 개 있습니다'
    shown = [n for n in notes if n['status'] == 'published' or PREVIEW]
    shown.sort(key=lambda n: n['date'], reverse=True)
    # 이전 결과 정리 후 다시 만들기 (지운 글 · 초안이 남지 않게)
    if os.path.isdir(OUT):
        for d in os.listdir(OUT):
            if os.path.isdir(f'{OUT}/{d}'):
                shutil.rmtree(f'{OUT}/{d}')
    os.makedirs(OUT, exist_ok=True)
    for n in shown:
        os.makedirs(f'{OUT}/{n["slug"]}', exist_ok=True)
        open(f'{OUT}/{n["slug"]}/index.html', 'w', encoding='utf-8').write(note_page(n))
        print('ok', f'notes/{n["slug"]}/', n['status'])
    open(f'{OUT}/index.html', 'w', encoding='utf-8').write(list_page(shown))
    print('ok notes/ (목록)', len(shown), '편')
    home_block(shown)
    pub = [n for n in notes if n['status'] == 'published']
    index = {'list': {'lastmod': max([n.get('updated') or n['date'] for n in pub], default=None)},
             'notes': [{'path': f'notes/{n["slug"]}/index.html', 'url': f'/notes/{n["slug"]}/', 'title': f'{n["title"]} | 31NS-Tech 기술 노트',
                        'description': n['description'], 'published': n['date'], 'modified': n.get('updated') or n['date']} for n in pub]}
    open(f'{ROOT}/tools/notes_index.json', 'w', encoding='utf-8').write(json.dumps(index, ensure_ascii=False, indent=1) + '\n')
    if PREVIEW:
        print('※ 미리보기로 만들었습니다. 커밋 전에는 --preview 없이 다시 실행하세요.')


if __name__ == '__main__':
    main()

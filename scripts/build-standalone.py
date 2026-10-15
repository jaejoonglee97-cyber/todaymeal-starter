"""users.html + common.css + users.js 를 파일 하나로 묶습니다.

    python3 scripts/build-standalone.py

dist/users-standalone.html 이 만들어져요. 이 파일 하나만 내려받아 크롬·엣지에서 열면 돼요.
(엑셀 기능은 인터넷에서 SheetJS를 불러오므로 인터넷 연결이 필요해요.)
"""
import pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap">'


def build():
    html = (ROOT / 'users.html').read_text(encoding='utf-8')
    css = (ROOT / 'common.css').read_text(encoding='utf-8')
    js = (ROOT / 'users.js').read_text(encoding='utf-8')
    css = re.sub(r'@import url\([^)]*\);\s*', '', css)
    assert '</script' not in js
    html = html.replace('<link rel="stylesheet" href="common.css">', f'{FONTS}\n<style>\n{css}</style>')
    html = html.replace('<script src="users.js"></script>', f'<script>\n{js}</script>')
    out = ROOT / 'dist' / 'users-standalone.html'
    out.parent.mkdir(exist_ok=True)
    out.write_text(html, encoding='utf-8')
    print(out.relative_to(ROOT), f'{out.stat().st_size // 1024}KB')


if __name__ == '__main__':
    build()

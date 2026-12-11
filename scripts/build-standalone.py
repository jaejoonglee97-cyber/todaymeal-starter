"""users.html + common.css + users.js 를 파일 하나로 묶습니다.

    python3 scripts/build-standalone.py

dist/users-standalone.html 이 만들어져요. 이 파일 하나만 내려받아 크롬·엣지에서 열면 돼요.
(엑셀 기능은 인터넷에서 SheetJS를, Supabase 저장은 supabase-js를 불러오므로 인터넷 연결이 필요해요.)
"""
import pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap">'


def build():
    html = (ROOT / 'users.html').read_text(encoding='utf-8')
    css = (ROOT / 'common.css').read_text(encoding='utf-8')
    css = re.sub(r'@import url\([^)]*\);\s*', '', css)
    html = html.replace('<link rel="stylesheet" href="common.css">', f'{FONTS}\n<style>\n{css}</style>')
    # 저장소 안의 스크립트(config.js, core/…, users-sample.js, users-db.js, users.js)를 모두 파일 안에 넣어요
    def inline(m):
        code = (ROOT / m.group(1)).read_text(encoding='utf-8')
        assert '</script' not in code, m.group(1)
        return f'<script>\n{code}</script>'
    html = re.sub(r'<script src="(?!https?:)([^"]+)"></script>', inline, html)
    # 파일 하나짜리에는 기관 설정 화면이 없어요: 기관 이름·정원을 이용자 관리 설정에서 바꾸게 해요
    html = html.replace('<script>\n', '<script>window.TODAYMEAL_STANDALONE = true;</script>\n<script>\n', 1)
    out = ROOT / 'dist' / 'users-standalone.html'
    out.parent.mkdir(exist_ok=True)
    out.write_text(html, encoding='utf-8')
    print(out.relative_to(ROOT), f'{out.stat().st_size // 1024}KB')


if __name__ == '__main__':
    build()

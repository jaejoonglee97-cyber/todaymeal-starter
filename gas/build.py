"""저장소의 화면 파일(hygiene.html)과 common.css로 앱스 스크립트용 HTML을 만듭니다.

사용법: 저장소 맨 위 폴더에서  python3 gas/build.py
hygiene.html이나 common.css를 고친 뒤 다시 실행하면 gas/ 안의 파일이 새로 만들어집니다.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'gas'
PAGES = ['hygiene']  # 앱스 스크립트로 옮길 화면 (Code.gs의 PAGES와 맞춥니다)
NAV = {'dashboard.html': None, 'attendance.html': None, 'budget.html': None, 'hygiene.html': 'hygiene'}

# 1) common.css → common.html (글꼴 링크 + <style>)
css = (ROOT / 'common.css').read_text(encoding='utf-8')
m = re.search(r'@import url\("([^"]+)"\);\n', css)
font, css = m.group(1), css.replace(m.group(0), '')
(OUT / 'common.html').write_text(
    '<!-- gas/build.py가 common.css로 만든 파일입니다. 직접 고치지 말고 common.css를 고친 뒤 다시 만드세요. -->\n'
    f'<link rel="stylesheet" href="{font}">\n<style>\n{css.strip()}\n</style>\n', encoding='utf-8')

# 2) 화면 파일 → 앱스 스크립트 템플릿
for name in PAGES:
    html = (ROOT / f'{name}.html').read_text(encoding='utf-8')
    assert '<?' not in html and '?>' not in html, f'{name}.html에 템플릿 기호(<? ?>)가 있어요'
    head = re.search(r'<head>(.*?)</head>', html, re.S).group(1)
    body = re.search(r'<body>(.*)</body>', html, re.S).group(1)
    head = re.sub(r'\s*<meta[^>]*>', '', head)          # viewport는 Code.gs에서 넣어요
    head = re.sub(r'\s*<title>.*?</title>', '', head)   # 제목도 Code.gs에서 정해요
    head = head.replace('<link rel="stylesheet" href="common.css">', "<?!= include('common'); ?>")
    # 메뉴 링크: 웹앱 안에 있는 화면은 ?page= 주소로, 아직 없는 화면은 이동하지 않게
    for file, page in NAV.items():
        target = f'href="<?= appUrl ?>?page={page}" target="_top"' if page in PAGES else 'href="#"'
        body = body.replace(f'href="{file}"', target)
    (OUT / f'{name}.html').write_text(
        f'<!DOCTYPE html>\n<!-- gas/build.py가 {name}.html로 만든 파일입니다. 직접 고치지 말고 원본을 고친 뒤 다시 만드세요. -->\n'
        f'<html lang="ko">\n<head>{head}</head>\n<body>{body}</body>\n</html>\n',
        encoding='utf-8')
print('gas/ 파일을 새로 만들었어요:', ', '.join(['common.html'] + [f'{p}.html' for p in PAGES]))

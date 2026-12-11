"""실습 과제 완료본(practice/done/<과제 번호>/)을 지금 코드에서 다시 만들어요. (강사·관리자용)

    python3 scripts/practice-done.py

- 과제마다 "어느 파일의 어느 글자를 무엇으로 바꾸는지"를 아래 TASKS 에 적어 둬요.
- 완료본은 앞 과제까지 모두 끝난 모습이에요. (3번 완료본 = 1·2·3번을 다 한 모습)
- 바꿀 글자를 못 찾으면 멈춰요. 화면 코드가 바뀌었다는 뜻이라 TASKS 를 고쳐야 해요.
- 화면 코드(orgs/default.js, hygiene.js, attendance.html 등)를 고친 뒤에는 꼭 다시 돌려요.
"""
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'practice' / 'done'

TASKS = [
    # 과제 1 · 기관 이름 바꾸기
    [
        ('orgs/default.js', 'name: "한끼노인복지관",', 'name: "우리동네노인복지관",'),
        ('orgs/default.js', 'region: "○○구",          // 자치구·시군구', 'region: "한강구",          // 자치구·시군구'),
    ],
    # 과제 2 · 사업·요일 바꾸기: 밑반찬 수요일 → 목요일, 도시락 정원 20명 → 25명
    [
        ('orgs/default.js', '{ key: "lunchbox", name: "도시락", on: true, capacity: 20,', '{ key: "lunchbox", name: "도시락", on: true, capacity: 25,'),
        ('orgs/default.js', '{ key: "sidedish", name: "밑반찬", on: true, capacity: 25, days: [2],', '{ key: "sidedish", name: "밑반찬", on: true, capacity: 25, days: [3],'),
    ],
    # 과제 3 · 위생 점검 항목 더하기: 5. 시설관리에 비상구·통로 항목
    [
        ('hygiene.js', "      ['e8', '소화기 비치 상태']]", "      ['e8', '소화기 비치 상태'],\n      ['e9', '비상구·통로에 물건을 쌓아 두지 않았는지']]"),
    ],
    # 과제 4 · 작은 화면 고치기: 출석 체크 명단에 「보호자 없음」 표시
    [
        ('attendance.html', "  if (since >= 0 && since < 14) tags.push('<span class=\"chip chip-none\">신규</span>');\n",
         "  if (since >= 0 && since < 14) tags.push('<span class=\"chip chip-none\">신규</span>');\n"
         "  // 보호자 연락처가 없는 분 (이용자 관리의 보호자연락처가 비어 있어요)\n"
         "  if (!p.guardian) tags.push('<span class=\"chip chip-none\">보호자 없음</span>');\n"),
    ],
]


def build():
    if OUT.exists():
        shutil.rmtree(OUT)
    files = {}                                   # 지금까지 바뀐 파일: 경로 → 내용
    for n, edits in enumerate(TASKS, start=1):
        for path, old, new in edits:
            text = files.get(path) or (ROOT / path).read_text(encoding='utf-8')
            if text.count(old) != 1:
                sys.exit(f'과제 {n}: {path} 에서 바꿀 글자를 한 번만 찾아야 하는데 {text.count(old)}번 찾았어요\n  {old[:80]}')
            files[path] = text.replace(old, new)
        for path, text in files.items():
            dest = OUT / str(n) / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(text, encoding='utf-8')
            if path.endswith('.js') and shutil.which('node'):
                subprocess.run(['node', '--check', str(dest)], check=True)
        print(f'practice/done/{n}/', ', '.join(sorted(files)))


def check_present():
    """과제 카드(practice/README.md)의 부탁 문장이 발표 화면(present.html)에도 똑같이 있는지 봐요."""
    if not (ROOT / 'present.html').exists():
        print('present.html 이 없어서 부탁 문장 비교는 건너뛰어요')
        return
    readme = (ROOT / 'practice' / 'README.md').read_text(encoding='utf-8')
    present = (ROOT / 'present.html').read_text(encoding='utf-8')
    prompts = re.findall(r'\*\*AI에게 이렇게 부탁해요\*\*\s*```\n(.*?)```', readme, re.S)
    missing = [line for p in prompts for line in p.strip().splitlines() if line.strip() and line.strip() not in present]
    if missing:
        sys.exit('present.html 에 없는 부탁 문장이 있어요. 두 곳을 같이 고쳐요:\n  ' + '\n  '.join(missing))
    print(f'부탁 문장 {len(prompts)}개가 present.html 과 같아요')


if __name__ == '__main__':
    build()
    check_present()

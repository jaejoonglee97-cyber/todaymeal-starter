# smp08

**교육에 오셨나요?** 준비는 [개인 노트북](docs/prepare-personal.md) · [기관 업무용 노트북](docs/prepare-work-laptop.md) 안내를 따라 하고, `check.html`을 열어 준비가 됐는지 확인해요. 실습은 [실습 과제](practice/README.md)에 있어요. (AI 도구는 [AGENTS.md](AGENTS.md)를 먼저 읽고 일해요)

**처음 오셨나요?** 우리 기관에 들여오는 방법은 [기관 도입 가이드](docs/setup-guide.md)(체험 → 우리 기관 시험 → 기관 파일 → 기관 DB), 화면 쓰는 법은 [화면별 사용법](docs/user-guide.md)을 봐 주세요.

**강사·조교이신가요?** 시간표와 진행 순서, 막혔을 때 대처는 [강사용 교육 진행안](docs/teaching-guide.md)에 있어요. 교재 사진은 `node scripts/guide-shots.js`로 다시 찍어요.

작업 전에 [브랜치 사용 규칙](CONTRIBUTING.md)을 꼭 읽어주세요.
Supabase 표 만들기와 깃허브 올리기는 [팀 작업 안내](TEAM-SUPABASE.md)를 따릅니다.

화면을 만들 때는 [디자인 규칙](DESIGN.md)을 **무조건** 따릅니다.

기관마다 달라지는 값은 [기관 설정 규칙](MODULES.md)대로 기관 설정에 모읍니다.

## 이용자 관리 (MVP)

- `users.html`을 브라우저로 열면 돼요. 브라우저 저장일 때는 처음 열면 예시 자료(가린 이름·가짜 연락처)가 들어 있어요.
- **저장**: `config.js`에 Supabase 연결 정보가 있으면 Supabase(`member_` 표 5개)에, 없으면 그 브라우저에 저장돼요.
  - 처음 한 번: Supabase **SQL Editor → New query**에 [`supabase/users.sql`](supabase/users.sql)을 붙여 넣고 **Run** → **Table Editor**에 `member_` 표 5개가 보이면 끝이에요.
  - Supabase가 비어 있으면 빈 화면으로 시작해요. 둘러보려면 **설정 → 예시 자료로 되돌리기**(가짜 이용자 42명)를 눌러요.
  - 브라우저 저장일 때는 **설정 → 백업 내려받기**로 기관 PC에 보관해 주세요.
- **파일 하나로 쓰기**: [`dist/users-standalone.html`](dist/users-standalone.html)을 내려받아 크롬·엣지로 열면 돼요. 엑셀 기능까지 파일 안에 들어 있어서 인터넷 없이 열려요.
  - `users.html`·`users.js`·`users-sample.js`·`users-db.js`·`common.css`를 고친 뒤에는 `python3 scripts/build-standalone.py`로 다시 만들어요.
- 요구사항: [prd.md](prd.md)

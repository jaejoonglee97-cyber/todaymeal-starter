# smp08

작업 전에 [브랜치 사용 규칙](CONTRIBUTING.md)을 꼭 읽어주세요.

화면을 만들 때는 [디자인 규칙](DESIGN.md)을 **무조건** 따릅니다.

기관마다 달라지는 값은 [기관 설정 규칙](MODULES.md)대로 기관 설정에 모읍니다.

## 이용자 관리 (MVP)

- `users.html`을 브라우저로 열면 돼요. 처음 열면 예시 자료(가린 이름·가짜 연락처)가 들어 있어요.
- 자료는 그 브라우저에만 저장돼요. **설정 → 백업 내려받기**로 기관 PC에 보관해 주세요.
- **파일 하나로 쓰기**: [`dist/users-standalone.html`](dist/users-standalone.html)을 내려받아 크롬·엣지로 열면 돼요. (엑셀 기능 때문에 인터넷 연결 필요)
  - `users.html`·`users.js`·`common.css`를 고친 뒤에는 `python3 scripts/build-standalone.py`로 다시 만들어요.
- 요구사항: [prd.md](prd.md)

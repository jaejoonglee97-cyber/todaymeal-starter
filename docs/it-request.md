# 전산 담당자께 드리는 요청서 · AI 코딩 실습

> 이 문서를 메일에 붙이거나 인쇄해서 전산 담당자께 드려요. **[ ]** 칸을 먼저 채워요.
> 2026년 12월에 각 회사 공식 안내를 보고 정리했어요. 주소 목록은 바뀔 수 있어서 아래 「공식 안내」를 함께 봐 주시길 부탁드려요.

---

## 요청 요약

| 항목 | 내용 |
|---|---|
| 요청자 | [이름 · 부서 · 연락처] |
| 노트북 | [자산 번호 또는 컴퓨터 이름] |
| 교육 날짜 | [2027-  -  ] |
| 목적 | 무료급식 업무 화면 「오늘한끼」를 AI 코딩 도구로 고쳐 보는 교육 실습 |
| 쓸 도구 (하나) | [ ] Claude Code (Anthropic)   [ ] Codex (OpenAI) |
| 기간 | 교육 전 준비 확인부터 교육 끝날 때까지. 이후 계속 쓸지는 따로 상의드릴게요. |

---

## 1. 설치를 부탁드려요

**고른 도구 하나**와, 되도록 **Git**을 함께 부탁드려요.

| 프로그램 | 만든 곳 | 받는 곳 | 관리자 권한 |
|---|---|---|---|
| Claude 데스크톱 앱 (Claude Code 포함) | Anthropic | [설치 안내](https://code.claude.com/docs/en/desktop-quickstart) | 전체 기능은 필요해요. 없이 설치하면 Cowork 기능이 빠져요 |
| 또는 Claude Code (명령줄) | Anthropic | PowerShell: `irm https://claude.ai/install.ps1 \| iex` | 필요 없어요 (사용자 폴더에 설치) |
| ChatGPT 데스크톱 앱 (Codex 포함) | OpenAI | Microsoft Store, 또는 오프라인 MSIX ([기관 배포 안내](https://learn.chatgpt.com/docs/enterprise/windows-deployment)) | 필요해요 (관리자 승인) |
| 또는 Codex (명령줄) | OpenAI | [설치 안내](https://learn.chatgpt.com/docs/codex/cli) | 필요 없어요 (사용자 폴더에 설치) |
| Git for Windows | Git 프로젝트 | [git-scm.com](https://git-scm.com/) 또는 `winget install --id Git.Git` | 보통 필요해요 |

- Git은 AI가 고친 내용을 되돌릴 때 써요. Codex는 Git이 없는 폴더를 읽기 전용으로 열 수 있어서, Codex를 쓰면 꼭 필요해요.
- 명령줄 도구의 PowerShell 설치가 실행 정책으로 막혀 있다면 허용 여부를 판단해 주세요.

---

## 2. 열어 주실 인터넷 주소 (모두 HTTPS 443)

### Claude Code를 쓸 때 — [공식 안내](https://code.claude.com/docs/en/network-config)

| 쓰임 | 주소 |
|---|---|
| 꼭 필요 | `api.anthropic.com` `claude.ai` `claude.com` `platform.claude.com` `downloads.claude.ai` |
| 로그인 | `hcaptcha.com` `*.hcaptcha.com` `challenges.cloudflare.com` (기관 SSO를 쓰면 `sso.claude.com`) |
| 데스크톱 앱 화면 | `anthropic.com` `s-cdn.anthropic.com` `assets-proxy.anthropic.com` `a.claude.ai` `assets.claude.ai` `*.livepreview.claude.ai` `*.livepreview.claude.app` `*.claudeusercontent.com` `*.claudemcpcontent.com` |

- 넓게 열어도 되면: `*.anthropic.com` `*.claude.ai` `*.claude.com` `*.claude.app` `*.claudeusercontent.com` `*.claudemcpcontent.com` (+ 위 로그인 주소) — [데스크톱 앱 안내](https://code.claude.com/docs/en/desktop)
- 화면용 주소(CDN)가 막히면 오류 없이 **하얀 화면**만 나와요.
- 프록시: `HTTPS_PROXY` 를 지원해요. SOCKS 프록시는 지원하지 않아요.
- HTTPS 검사 장비: 그 장비의 루트 인증서가 Windows 인증서 저장소에 있으면 돼요. (`NODE_EXTRA_CA_CERTS` 로도 지정할 수 있어요)

### Codex를 쓸 때 — [공식 안내](https://help.openai.com/en/articles/9247338-network-recommendations-for-chatgpt-errors-on-web-and-apps)

| 쓰임 | 주소 |
|---|---|
| 서비스·로그인 | `chatgpt.com` `*.chatgpt.com` `openai.com` `*.openai.com` `*.auth.openai.com` `setup.auth.openai.com` |
| 화면·파일 | `*.oaistatic.com` `*.oaiusercontent.com` `*.oaistatsig.com` |
| 로그인 확인 | `challenges.cloudflare.com` `cdn.workos.com` |
| 설치 파일 | `releases.openai.com` `github.com` `api.github.com` `persistent.oaistatic.com` (윈도우 MSIX) · Microsoft Store 주소 |

- 공식 목록에는 이 밖에도 고객 지원·결제·오류 보고용 주소(`*.intercom.io` `*.intercomcdn.com` `js.stripe.com` 등)가 있어요. 공식 안내 전체 목록을 봐 주세요.
- Codex는 `wss://chatgpt.com/` 으로 **WebSocket** 연결을 오래 유지해요. "Upgrade: websocket" 을 허용하고, HTTPS 검사 장비가 이 연결을 끊지 않게 부탁드려요.
- HTTPS 검사 장비: `CODEX_CA_CERTIFICATE` (또는 `SSL_CERT_FILE`)로 루트 인증서를 지정할 수 있어요.

### 실습 화면 (오늘한끼 스타터)

| 주소 | 쓰임 | 막히면 |
|---|---|---|
| `drive.google.com` `drive.usercontent.google.com` | 스타터 내려받기 (구글 드라이브 링크) | 체험 주소로 1부만 따라 하고, 2부는 짝의 화면을 같이 봐요 |
| `github.com` `codeload.github.com` | 스타터 내려받기 (GitHub 주소를 받았을 때) | 위와 같아요 |
| `cdn.jsdelivr.net` | 입고·검수의 「사진 글자 읽기」 | 그 기능만 안 돼요. 실습은 돼요 |

> 화면·글꼴·엑셀·PDF 기능은 스타터 폴더 안(`vendor/`)에 들어 있어서 인터넷 주소를 열지 않아도 돼요.

---

## 3. 문서 보안(DRM) 예외

DRM이 있다면 실습 폴더 **[예: C:\todaymeal-starter]** 를 암호화 대상에서 빼 주세요.

- 실습 폴더의 `.html` `.js` `.css` `.md` 파일을 브라우저가 직접 읽어요. 암호화되면 화면이 열리지 않아요.
- AI 도구도 글자 파일(UTF-8)만 고칠 수 있어요.

---

## 4. 개인정보·보안

- 실습은 **예시 자료(가상의 이용자 130명)** 로만 해요. **실제 이용자 정보는 넣지 않아요.**
- 실습 화면은 기록을 **노트북 브라우저 안에만** 저장해요. 외부 데이터베이스에 연결하지 않아요.
- AI 도구는 **열어 둔 실습 폴더의 파일 내용과 요청 문장**을 Anthropic 또는 OpenAI 서버로 보내 처리해요.
  그래서 AI 도구에서는 실습 폴더만 열고, 업무 문서 폴더는 열지 않아요.
- 계정은 [ ] 개인 계정  [ ] 기관 계정(관리 기능이 있는 팀 요금제) 으로 써요.

---

## 5. 다 되었는지 확인하는 법

설치 뒤 실습 폴더의 **`check.html`** 을 열어 주세요. 모든 줄이 「됨」이고 초록 카드 **「이 컴퓨터에서 실습할 수 있어요」** 가 나오면 끝이에요.
(「AI 도구 연결」 줄은 요청자가 AI 도구에 「준비 확인 해 줘」라고 적어야 「됨」이 돼요)

---

## 공식 안내

- Claude Code 설치·요구 사항: https://code.claude.com/docs/en/setup
- Claude Code 네트워크 설정: https://code.claude.com/docs/en/network-config
- Claude 데스크톱 앱 윈도우 배포: https://support.claude.com/en/articles/12622703-deploy-claude-desktop-for-windows
- Codex 윈도우 배포: https://learn.chatgpt.com/docs/enterprise/windows-deployment
- ChatGPT·Codex 네트워크 권장 사항: https://help.openai.com/en/articles/9247338-network-recommendations-for-chatgpt-errors-on-web-and-apps

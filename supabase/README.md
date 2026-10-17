# Supabase 연결과 Vercel 배포

## 1. Supabase 프로젝트 만들기

1. [supabase.com](https://supabase.com)에서 새 프로젝트를 만듭니다. 지역(Region)은 **Northeast Asia (Seoul)** 을 고릅니다.
2. **SQL Editor**에서 아래 파일을 **순서대로** 하나씩 붙여 넣고 실행합니다. 여러 번 실행해도 괜찮습니다.

   | 순서 | 파일 | 만드는 것 |
   |---|---|---|
   | 1 | `meal_menus.sql` | 식단표(`meal_menus`) |
   | 2 | `hygiene.sql` | 위생관리 테이블 4개, 보건증 파일 저장소 |

## 2. 로그인 없음

화면에 로그인이 없습니다. **화면 주소를 아는 사람은 누구나 기록과 보건증 파일을 보고 고칠 수 있습니다.** 주소는 직원끼리만 나눕니다.

## 3. 화면에 연결 정보 넣기

**Project Settings → API** 에서 `Project URL`과 `anon public` 키를 복사해 저장소의 `config.js`에 넣습니다.

```js
window.ONUL_CONFIG = {
  supabase: {
    url: 'https://xxxx.supabase.co',
    anonKey: 'eyJ...',
  },
};
```

- publishable 키(`sb_publishable_…`)는 브라우저에 보여도 되는 키입니다.
- **`service_role` 키는 절대 넣지 않습니다.** 이 키는 모든 권한을 우회합니다.

## 4. Vercel 배포

1. Vercel에서 이 GitHub 저장소를 가져옵니다(Import).
2. Framework Preset은 **Other**, 빌드 명령과 출력 폴더는 비워 둡니다.
3. `배포주소/hygiene` 로 들어가면 위생관리 화면이 열립니다.

## 저장 방식

| 상황 | 동작 |
|---|---|
| `config.js`가 비어 있음 | 이 브라우저에만 저장 (예시 데이터로 시작) |
| `config.js`가 있음 | Supabase에 저장 |
| 인터넷이 끊김 | "연결하지 못했어요" 안내, 입력 잠김 |

Supabase에는 예시 데이터를 넣지 않습니다. 처음에는 빈 화면에서 시작합니다.

## 테이블

| 테이블 | 내용 |
|---|---|
| `hygiene_settings` | 위생관리 설정 (점검 항목 끄기·추가). 기관 전체 공통 |
| `hygiene_checklists` | 위생관리점검표, 하루 한 줄 (`check_date`) |
| `preserved_samples` | 보존식 기록표, 보존식 한 건에 한 줄. 144시간 전에는 폐기 기록이 저장되지 않습니다. |
| `meal_menus` | 식단표, 날짜·급식 구분마다 한 줄. 식단·일지 화면이 쓰고, 보존식 기록표가 식단을 여기서 불러옵니다. |
| `health_certificates` | 보건증 기록, 종사자 한 명에 한 줄. 스캔 파일은 `health-certificates` 저장소(비공개)에 둡니다. |

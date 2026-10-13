# Supabase 연결과 Vercel 배포

## 1. Supabase 준비

1. Supabase에서 프로젝트를 만듭니다.
2. **SQL Editor**에 `supabase/meal_menus.sql`과 `supabase/hygiene.sql`을 차례로 붙여 넣고 실행합니다. 식단표 테이블, 위생관리 테이블 3개, 보건증 파일 저장소가 만들어집니다.
3. **Authentication → Users**에서 직원 계정을 만듭니다. 로그인한 직원만 기록을 읽고 쓸 수 있습니다.
4. **Project Settings → API**에서 `Project URL`과 `anon public` 키를 복사해 저장소의 `config.js`에 넣습니다.
   `service_role` 키는 절대 넣지 않습니다.

## 2. Vercel 배포

1. Vercel에서 이 GitHub 저장소를 가져옵니다(Import).
2. Framework Preset은 **Other**, 빌드 명령과 출력 폴더는 비워 둡니다. HTML 파일이 그대로 올라갑니다.
3. 배포가 끝나면 `주소/hygiene`로 위생관리 화면이 열립니다.

## 저장 방식

화면은 `db.js`를 통해 저장합니다.

| 상황 | 저장 위치 |
|---|---|
| `config.js`가 비어 있음 | 이 브라우저에만 (예시 데이터로 시작) |
| `config.js`는 있지만 로그인 전 | 이 브라우저에만 |
| 로그인함 | Supabase |

로그인 화면은 모든 화면이 함께 쓰도록 따로 만들 예정입니다.

## 테이블

| 테이블 | 내용 |
|---|---|
| `hygiene_checklists` | 위생관리점검표, 하루 한 줄 (`check_date`) |
| `preserved_samples` | 보존식 기록표, 보존식 한 건에 한 줄. 144시간 전에는 폐기 기록이 저장되지 않습니다. |
| `meal_menus` | 식단표, 날짜·급식 구분마다 한 줄. 식단·일지 화면이 쓰고, 보존식 기록표가 식단을 여기서 불러옵니다. |
| `health_certificates` | 보건증 기록, 종사자 한 명에 한 줄. 스캔 파일은 `health-certificates` 저장소에 둡니다. |

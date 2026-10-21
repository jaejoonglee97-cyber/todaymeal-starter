/* 데이터 저장 위치 설정 — 기관(또는 배포)마다 이 파일만 바꿉니다.
 *
 *   provider: "local"     → 이 브라우저(localStorage)에만 저장 (미리보기·연습용)
 *   provider: "supabase"  → Supabase 에 저장. 같은 기관 직원이 함께 봐요. (로그인 필요)
 *
 * Supabase 주소와 anon 키는 Supabase 대시보드 → Project Settings → API 에 있어요.
 * anon 키는 공개해도 되는 키지만, 실제 기관 값은 저장소에 올리지 말고 배포할 때만 넣어요.
 * 테이블 만들기: supabase/migrations/*.sql 을 순서대로 SQL Editor 에서 실행 (supabase/README.md)
 */
window.TODAYMEAL_DB = {
  provider: "local",
  supabaseUrl: "",       // 예) https://xxxx.supabase.co
  supabaseAnonKey: ""    // 예) eyJhbGciOi...
};

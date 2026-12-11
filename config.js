/* 오늘한끼 · Supabase 연결 정보
 *
 * 비워 두면 기록은 각자 브라우저에만 저장돼요. (처음에는 비워 둔 채로 둘러보세요)
 *
 * 우리 기관 Supabase에 연결할 때는 Supabase 프로젝트 화면의 Connect 버튼
 * (또는 Settings → API Keys)에서 두 값을 복사해 넣어요.
 *   url     : Project URL (https://xxxx.supabase.co)
 *   anonKey : Publishable key (sb_publishable_…). 브라우저에 공개돼도 되는 키예요.
 *             secret 키(sb_secret_…)나 service_role 키는 절대 넣지 않아요.
 *
 * 자세한 순서는 docs/setup-guide.md 의 「4단계 · 기관 DB 연결 (Supabase)」을 봐 주세요.
 */
window.ONUL_CONFIG = {
  supabase: {
    url: '',
    anonKey: '',
  },
};

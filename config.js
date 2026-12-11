/* 오늘한끼 · 기관 DB(Supabase) 연결 칸
 *
 * 1.0에서는 비워 둬요. 비워 두면 기록은 각자 브라우저에만 저장돼요.
 *
 * 지금 화면에는 직원 로그인이 없어서, 값을 넣으면 화면 주소를 아는 누구나
 * 자료를 볼 수 있게 돼요. 직원 로그인을 붙이는 1.1에서 연결 방법을 안내해요.
 * (docs/setup-guide.md 의 「4단계 · 기관 DB (1.1에서 열려요)」)
 *
 * secret 키(sb_secret_…)나 service_role 키는 어떤 경우에도 넣지 않아요.
 */
window.ONUL_CONFIG = {
  supabase: {
    url: '',
    anonKey: '',
  },
};

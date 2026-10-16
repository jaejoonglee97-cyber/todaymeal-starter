/* 오늘한끼 · 직원 로그인 (모든 화면 공통) */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const auth = window.HygieneDB.auth;
const params = new URLSearchParams(location.search);

// 로그인 뒤 돌아갈 곳: 이 사이트 안의 화면만 (다른 사이트로 보내지 않아요)
const next = (() => {
  const n = params.get('next') || '';
  return /^[A-Za-z0-9_-]+(\.html)?([?#][^\s]*)?$/.test(n) ? n : 'hygiene.html';
})();
const show = (text, kind = 'danger') => { const m = $('loginMsg'); m.className = `msg ${kind}`; m.textContent = text; m.hidden = false; };
const NOT_STAFF = '직원 명단에 등록되지 않은 계정이에요. 기관 관리자에게 등록을 요청해 주세요.';

function setBusy(on) {
  $('loginBtn').disabled = on;
  $('loginBtn').textContent = on ? '확인하고 있어요' : '로그인';
}

(async () => {
  if (!auth.enabled()) {
    const m = $('loginMsg');
    m.className = 'msg warn';
    m.innerHTML = '아직 기관 데이터베이스가 연결되지 않았어요. 지금은 로그인 없이 이 브라우저에만 저장돼요. <a href="hygiene.html">위생관리로 가기</a>';
    m.hidden = false;
    $('loginForm').querySelectorAll('input, button').forEach(el => { el.disabled = true; });
    return;
  }
  // 이미 로그인돼 있으면 바로 넘어가요
  try {
    const me = await auth.whoAmI();
    if (me.status === 'staff') { location.replace(next); return; }
    if (me.status === 'not-staff' || params.get('reason') === 'not-staff') { await auth.signOut(); show(NOT_STAFF); }
  } catch {
    show('기관 데이터베이스에 연결하지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.');
  }
  $('email').focus();
})();

$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('email').value.trim(), password = $('password').value;
  $('email').toggleAttribute('aria-invalid', !email);
  $('password').toggleAttribute('aria-invalid', !password);
  if (!email || !password) { show('이메일과 비밀번호를 모두 적어 주세요.'); (email ? $('password') : $('email')).focus(); return; }
  setBusy(true);
  try {
    const me = await auth.signIn(email, password);
    if (me.status !== 'staff') { await auth.signOut(); show(NOT_STAFF); setBusy(false); return; }
    location.replace(next);
  } catch (err) {
    const m = String(err?.message || '');
    show(/invalid login credentials/i.test(m) ? '이메일이나 비밀번호가 맞지 않아요. 다시 확인해 주세요.'
      : /email not confirmed/i.test(m) ? '이메일 인증이 끝나지 않은 계정이에요. 기관 관리자에게 말씀해 주세요.'
      : /fetch|network/i.test(m) ? '기관 데이터베이스에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'
      : '로그인하지 못했어요. 잠시 뒤 다시 해 주세요.');
    $('password').value = ''; $('password').focus();
    setBusy(false);
  }
});
})();

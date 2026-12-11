/* 사용법·도입 가이드 사진(docs/images/)을 다시 찍어요. (강사·관리자용, Playwright 필요)
 *
 *   node scripts/guide-shots.js            // 모두 다시 찍기
 *   node scripts/guide-shots.js home users // 이름에 home·users 가 들어간 사진만
 *
 * - 체험 모드(예시 기관 한끼노인복지관, 2026년 10월 13일 화요일)를 빈 브라우저로 열어 찍어요. 인터넷은 모두 막아요.
 * - 배달 관리·배달원 화면은 기관 DB가 있어야 열려서, 사진을 찍을 때만 가짜 기관 DB 응답(아래 FAKE_DB)을 돌려줘요.
 *   실제 Supabase에는 연결하지 않아요. 이름·주소·연락처는 모두 지어낸 것이에요.
 * - PC 사진은 1100 × 740 화면을 1.5배로, 휴대폰 사진은 412 × 860 화면을 1.5배로 찍어요.
 * - 다 찍으면 scripts/shrink-images.py(Pillow 필요)로 색 수를 줄여 용량을 4분의 1쯤으로 만들어요.
 */
const { chromium } = require('playwright');
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const IMG = path.join(ROOT, 'docs', 'images');
const PC = { width: 1100, height: 740 };
const PHONE = { width: 412, height: 860 };
const SCALE = 1.5;
const DEMO_DAY = '2026-10-13T10:20:00+09:00';   // 체험 기준일 (배달 화면은 이 날짜로 시계를 맞춰요)
const url = page => 'file://' + path.join(ROOT, page);

// 요소 둘레를 잘라요. pad 만큼 여유를 두고, 화면 밖으로는 나가지 않아요.
async function clipOf(p, locator, pad = 16, view = PC) {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
  return { x, y, width: Math.min(view.width, b.x + b.width + pad) - x, height: Math.min(view.height, b.y + b.height + pad) - y };
}
const tab = (p, name) => p.getByRole('tab', { name, exact: true }).first();
const btn = (p, name) => p.getByRole('button', { name, exact: true }).first();
const wait = (p, ms = 400) => p.waitForTimeout(ms);

/* ───────── 가짜 기관 DB (배달 화면 사진용) ───────── */
const FAKE_DB = (() => {
  const id = (k, n) => `00000000-0000-4000-8000-${k}${String(n).padStart(11, '0')}`;
  const names = ['김영자', '이순자', '박정숙', '최말순', '정옥희', '강복례', '조금순', '윤춘자', '장영희', '임순옥', '한정자', '오말자', '서옥순', '신복순'];
  const dongs = ['○○1동', '○○2동', '△△1동', '△△2동'];
  const crews = [['A1조', 'B1조'], ['A2조', 'B2조'], ['B1조', 'A1조'], ['B2조', 'A2조']].map(([name], i) => ({ id: id('c', i + 1), name, created_at: `2026-09-0${i + 1}T00:00:00Z` }));
  const byName = n => crews.find(c => c.name === n).id;
  crews[0].partner_id = byName('B1조'); crews[1].partner_id = byName('B2조'); crews[2].partner_id = byName('A1조'); crews[3].partner_id = byName('A2조');
  const drivers = ['김민수', '이지은', '박서준', '최유진', '정하늘', '강도윤', '조수아', '윤지호'].map((name, i) => ({
    id: id('d', i + 1), name, phone: '010-0000-' + String(9101 + i), area: dongs[Math.floor(i / 2)], vehicle: i % 3 ? '도보' : '승용차',
    team: i < 4 ? 'A' : 'B', crew_id: crews[Math.floor(i / 2)].id, created_at: '2026-09-01T00:00:00Z' }));
  const members = names.map((name, i) => ({ member_no: 'M' + String(201 + i).padStart(4, '0'), name, dong: dongs[i % 4],
    address: `○○구 ${dongs[i % 4]} 한끼로 ${10 + i * 3}`, phone: '010-0000-' + String(5101 + i), service: i < 10 ? 'lunchbox' : 'sidedish' }));
  const recipients = members.map((m, i) => ({ id: id('r', i + 1), member_no: m.member_no, name: m.name, area: m.dong, address: m.address,
    phone: m.phone, service: m.service === 'lunchbox' ? 'lunch' : 'side', note: i === 2 ? '문 앞 의자에 두고 벨 두 번' : i === 6 ? '오전 11시 전 방문' : '',
    driver_id: null, crew_id: crews[i % 4].id, lat: 37.56 + (i % 4) * 0.004 + i * 0.0006, lng: 126.97 + (i % 3) * 0.005 + i * 0.0004,
    created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:00Z' }));
  const logs = recipients.slice(0, 3).map((r, i) => ({ id: id('l', i + 1), recipient_id: r.id, delivery_date: '2026-10-13', delivered: true,
    delivered_at: `2026-10-13T0${i}:${10 + i * 7}:00Z` }));   // 오전 9~11시 (UTC 0~2시)
  const settings = [
    { key: 'delivery_days', value: { lunch: [1, 2, 3, 4, 5], side: [3] } },
    { key: 'origin_latlng', value: { lat: 37.565, lng: 126.975 } },
    { key: 'crew_capacity', value: 4 },
  ];
  return { drivers, crews, recipients, member_users: members, delivery_logs: logs, settings };
})();

async function useFakeDb(ctx) {
  await ctx.clock.install({ time: new Date(DEMO_DAY) });
  await ctx.route(/config\.js$/, r => r.fulfill({ contentType: 'text/javascript',
    body: "window.ONUL_CONFIG={supabase:{url:'https://guide-shots.supabase.co',anonKey:'sb_publishable_guide_shots'}};" }));
  await ctx.route(/guide-shots\.supabase\.co/, async r => {
    const req = r.request(), u = new URL(req.url()), m = u.pathname.match(/\/rest\/v1\/(rpc\/)?([a-z_]+)/);
    const json = (body, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (!m) return json({});
    if (m[1]) {   // 배달원 화면
      if (m[2] === 'driver_check_pin') return json(true);
      if (m[2] === 'driver_get_assignments') return json({ drivers: FAKE_DB.drivers, crews: FAKE_DB.crews, shifts: {}, recipients: FAKE_DB.recipients,
        logs: FAKE_DB.delivery_logs, origin: { lat: 37.565, lng: 126.975 } });
      return json(null);
    }
    if (req.method() !== 'GET') return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    let rows = (FAKE_DB[m[2]] || []).slice();
    for (const [k, v] of u.searchParams) {   // eq.값 만 걸러요
      if (v.startsWith('eq.') && rows.length && k in rows[0]) rows = rows.filter(x => String(x[k]) === v.slice(3));
    }
    if ((req.headers()['accept'] || '').includes('vnd.pgrst.object')) return rows.length ? json(rows[0]) : json({ code: 'PGRST116', message: 'no rows' }, 406);
    return json(rows);
  });
}

/* ───────── 찍을 사진 ───────── */
const SHOTS = [
  // 홈·시작
  { file: 'home.png', page: 'index.html' },
  { file: 'start.png', page: 'start.html' },
  // 이용자 관리
  { file: 'users-dash.png', page: 'users.html' },
  { file: 'users-add-dialog.png', page: 'users.html',
    before: async p => { await tab(p, '이용자 목록').click().catch(() => p.getByText('이용자 목록', { exact: true }).first().click()); await wait(p); await btn(p, '이용자 등록').click(); await wait(p); } },
  { file: 'users-import-preview.png', page: 'users.html',
    before: async p => {
      await p.getByText('이용자 목록', { exact: true }).first().click(); await wait(p);
      // 등록 양식과 같은 머리글로 4줄짜리 CSV를 만들어 올려요: 추가 1 · 수정 1 · 오류 1 · 변경 없음 1
      const csv = await p.evaluate(() => {
        const keys = HEAD.map(h => FIELD[h]);
        const row = u => keys.map(k => k === 'svc' ? SVC[u.svc] : k === 'mobility' ? (u.mobility ? '예' : '아니오') : (u[k] ?? ''));
        const list = S.users.slice().sort(byNo), a = row(list[0]), b = row(list[1]);
        const iPhone = keys.indexOf('phone'), iNo = keys.indexOf('no'), iName = keys.indexOf('name'), iRank = keys.indexOf('rank');
        b[iPhone] = '010-0000-7777';
        const add = a.slice(); add[iNo] = 'M0901'; add[iName] = '한○○'; add[iPhone] = '010-0000-8888';
        const bad = a.slice(); bad[iNo] = 'M0902'; bad[iName] = '문○○'; if (iRank >= 0) bad[iRank] = '';
        const q = v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v;
        return [HEAD, a, b, add, bad].map(r => r.map(q).join(',')).join('\n');
      });
      await p.evaluate(() => { filePurpose = 'users'; });   // 「엑셀 가져오기」 단추를 누른 것과 같게
      await p.setInputFiles('#file-in', { name: '이용자목록.csv', mimeType: 'text/csv', buffer: Buffer.from('﻿' + csv) });
      await wait(p, 800);
    } },
  { file: 'users-process.png', page: 'users.html', before: async p => { await p.getByText('선정절차', { exact: true }).first().click(); await wait(p); } },
  { file: 'users-settings.png', page: 'users.html',
    before: async p => { await p.getByText('설정', { exact: true }).first().click(); await wait(p); await p.evaluate(() => scrollTo(0, 0)); } },
  // 출석·식수
  { file: 'attendance-check.png', page: 'attendance.html' },
  { file: 'attendance-confirm.png', page: 'attendance.html', before: async p => { await p.click('#confirmBtn'); await wait(p); } },
  { file: 'attendance-book.png', page: 'attendance.html', before: async p => { await p.click('a[data-tab="book"]'); await wait(p, 700); } },
  { file: 'welfare-list.png', page: 'welfare-check.html' },
  { file: 'welfare-dialog-call.png', page: 'welfare-check.html',
    before: async p => { await p.locator('button[data-case]').first().click(); await wait(p); } },
  { file: 'welfare-report-print.png', page: 'welfare-check.html', view: { width: 827, height: 1100 }, print: true,
    before: async p => { await p.evaluate(() => { window.print = () => {}; }); await p.click('#rpPrint'); await wait(p); } },
  { file: 'meal-count-dashboard.png', page: 'meal-count.html' },
  // 식단·일지
  { file: 'meals-week.png', page: 'meals.html', view: { width: 1100, height: 860 } },
  { file: 'meals-plan.png', page: 'meals.html?tab=plan', view: { width: 1100, height: 860 } },
  { file: 'meals-kitchen.png', page: 'meals.html?tab=plan&view=kitchen&program=dining' },
  { file: 'receiving-photos.png', page: 'receiving.html',
    before: async p => {
      const files = ['box', 'round'].map((k, i) => ({ name: `입고${i + 1}.png`, mimeType: 'image/png', buffer: fs.readFileSync(path.join(__dirname, 'guide-shots', k + '.png')) }));
      await p.locator('input[type=file]').first().setInputFiles(files); await wait(p, 900);
    } },
  { file: 'receiving-inspect.png', page: 'receiving.html', view: { width: 1100, height: 560 },
    before: async p => {
      await p.getByText('검수 기록', { exact: true }).first().click(); await wait(p);
      await p.getByText('열어서 고치기').first().click(); await wait(p, 700);
      await p.locator('table').first().scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -60));
    } },
  { file: 'dailylog-free.png', page: 'daily-log.html' },
  { file: 'dailylog-staff.png', page: 'daily-log.html', before: async p => { await p.getByText('인력·교육', { exact: true }).first().click(); await wait(p, 600); } },
  { file: 'print-menu-set.png', page: 'print.html', before: async p => { await btn(p, '식단표 세트').click(); await wait(p, 1200); } },
  { file: 'journal-template-editor.png', page: 'journal/index.html',
    before: async p => { await p.click('#tab-btn-templates'); await wait(p, 600); const e = p.getByText('칸 연결하기').first(); if (await e.count()) { await e.click(); await wait(p, 1500); }
      await p.evaluate(() => { document.getElementById('tpl-editor').scrollIntoView({ block: 'start' }); scrollBy(0, -16); }); await wait(p); } },
  // 검수·위생
  { file: 'hygiene-checklist.png', page: 'hygiene.html', view: { width: 1100, height: 780 } },
  { file: 'hygiene-samples.png', page: 'hygiene.html', before: async p => { await p.click('#tab-samples'); await wait(p, 600); } },
  { file: 'samples-calendar.png', page: 'samples.html', view: { width: 1100, height: 780 } },
  // 배달 (가짜 기관 DB)
  { file: 'delivery-no-db.png', page: 'delivery.html' },
  { file: 'delivery-shift.png', page: 'delivery.html', db: true, before: async p => { await p.getByText('근무 조 편성', { exact: true }).first().click(); await wait(p, 700); } },
  { file: 'delivery-assignment.png', page: 'delivery.html', db: true,
    before: async p => { await p.getByText('배달 배정·현황', { exact: true }).first().click(); await wait(p, 700); } },
  { file: 'driver-pin.png', page: 'driver.html', db: true, view: PHONE },
  { file: 'driver-list.png', page: 'driver.html', db: true, view: PHONE,
    before: async p => { await p.fill('#pinInput', '0000'); await p.locator('#pinForm button[type=submit], #pinForm button').first().click(); await wait(p, 1200);
      await p.evaluate(() => { document.getElementById('refreshBtn').scrollIntoView({ block: 'start' }); scrollBy(0, -16); }); await wait(p); } },
  // 예산·설정
  { file: 'budget-ledger.png', page: 'budget.html', view: { width: 1100, height: 860 } },
  { file: 'budget-expense-dialog.png', page: 'budget.html', view: { width: 1100, height: 900 },
    before: async p => { await p.getByRole('button', { name: /지출 기록/ }).first().click(); await wait(p); },
    clip: p => clipOf(p, p.locator('dialog[open]').first(), 0, { width: 1100, height: 900 }) },
  { file: 'budget-quarter.png', page: 'budget.html', before: async p => { await p.click('#tab-quarter'); await wait(p, 700); } },
  { file: 'settings.png', page: 'settings.html' },
  { file: 'settings-programs.png', page: 'settings.html#programs' },
];

(async () => {
  const only = process.argv.slice(2);
  const list = only.length ? SHOTS.filter(s => only.some(o => s.file.includes(o))) : SHOTS;
  const browser = await chromium.launch();
  let bad = 0;
  for (const s of list) {
    const view = s.view || PC;
    const ctx = await browser.newContext({ viewport: view, deviceScaleFactor: SCALE, timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
    await ctx.route(/^https?:/, r => r.abort());
    if (s.db) await useFakeDb(ctx);
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => d.accept());
    try {
      await p.goto(url(s.page));
      await wait(p, 1300);
      if (s.before) await s.before(p);
      if (s.print) { await p.emulateMedia({ media: 'print' }); await p.evaluate(() => scrollTo(0, 0)); await wait(p); }
      await p.screenshot({ path: path.join(IMG, s.file), clip: s.clip ? await s.clip(p) : undefined });
    } catch (e) { errors.push(e.message.split('\n')[0]); }
    if (errors.length) bad++;
    console.log(('docs/images/' + s.file).padEnd(44), errors.length ? '오류: ' + errors.join(' / ') : 'OK');
    await ctx.close();
  }
  await browser.close();
  // 용량 줄이기: python3 + Pillow 가 없으면 건너뛰고 알려 줘요.
  const shrink = spawnSync('python3', [path.join(__dirname, 'shrink-images.py'), ...list.map(s => path.join(IMG, s.file))], { encoding: 'utf8' });
  console.log(shrink.status === 0 ? shrink.stdout.trim() : '용량 줄이기를 건너뛰었어요 (python3 와 Pillow 가 있으면 scripts/shrink-images.py 로 줄일 수 있어요).');
  process.exit(bad ? 1 : 0);
})();

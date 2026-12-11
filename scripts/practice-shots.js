/* 실습 과제 「성공하면 이렇게 보여요」 사진을 다시 찍어요. (강사·관리자용, Playwright 필요)
 *
 *   python3 scripts/practice-done.py      // 완료본을 먼저 만들고
 *   node scripts/practice-shots.js        // practice/img/ 에 사진을 찍어요
 *
 * 스타터를 임시 폴더에 복사하고 practice/done/<과제 번호>/ 를 덮어쓴 뒤, 빈 브라우저(처음 상태)로 열어서 찍어요.
 * Supabase 주소는 막고 찍어요. PC 폭 1280px 이에요.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const IMG = path.join(ROOT, 'practice', 'img');
const SKIP = new Set(['.git', 'practice', 'node_modules', 'backup']);
const VIEW = { width: 1280, height: 900 };

function copyStarter(n) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `todaymeal-practice-${n}-`));
  for (const name of fs.readdirSync(ROOT)) if (!SKIP.has(name)) fs.cpSync(path.join(ROOT, name), path.join(dir, name), { recursive: true });
  fs.cpSync(path.join(ROOT, 'practice', 'done', String(n)), dir, { recursive: true });
  return dir;
}

// 요소 둘레를 화면 폭 전체로 잘라요. 위로 up, 아래로 down 만큼 더 넣어요. (화면에 보이는 좌표)
// narrow 이면 요소의 오른쪽 끝까지만 잘라요. (옆 칸이 반쯤 잘려 보이지 않게)
async function around(p, locator, up = 16, down = 16, narrow = false) {
  await locator.scrollIntoViewIfNeeded();
  await p.evaluate(u => window.scrollBy(0, -u), up);
  const b = await locator.boundingBox();
  const y = Math.max(0, b.y - up);
  const width = narrow ? Math.min(VIEW.width, Math.ceil(b.x + b.width + 24)) : VIEW.width;
  return { x: 0, y, width, height: Math.min(b.y + b.height + down, VIEW.height) - y };
}

const SHOTS = [
  { n: 1, file: '1-org-name.png', page: 'users.html',
    area: async p => { const b = await p.locator('.page-head').boundingBox(); return { x: 0, y: 0, width: VIEW.width, height: b.y + b.height }; } },
  { n: 2, file: '2-capacity.png', page: 'users.html',
    area: p => around(p, p.locator('main section').filter({ has: p.getByRole('heading', { name: '정원 대비 이용자' }) })) },
  { n: 2, file: '2-sidedish-day.png', page: 'attendance.html',   // 밑반찬 → 날짜 옆 > 한 번 = 10월 15일(목)
    before: async p => { await p.click('[data-program="sidedish"]'); await p.click('#nextDay'); await p.waitForTimeout(300); },
    area: p => around(p, p.locator('#programSwitch'), 24, 180) },
  { n: 3, file: '3-hygiene-item.png', page: 'hygiene.html',
    area: p => around(p, p.locator('.card.group').filter({ hasText: '5. 시설관리' }).locator('.check-item').last(), 200, 24) },
  { n: 4, file: '4-no-guardian.png', page: 'attendance.html',
    area: p => around(p, p.locator('.person-row').filter({ hasText: '보호자 없음' }).first(), 24, 200, true) },
];

(async () => {
  fs.mkdirSync(IMG, { recursive: true });
  const browser = await chromium.launch();
  const dirs = {};
  let bad = 0;
  for (const s of SHOTS) {
    dirs[s.n] = dirs[s.n] || copyStarter(s.n);
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2 });
    await ctx.route(/supabase\.co/, r => r.abort());
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    try {
      await p.goto('file://' + path.join(dirs[s.n], s.page));
      await p.waitForTimeout(1000);
      if (s.before) await s.before(p);
      await p.screenshot({ path: path.join(IMG, s.file), clip: await s.area(p) });
    } catch (e) { errors.push(e.message.split('\n')[0]); }
    if (errors.length) bad++;
    console.log('practice/img/' + s.file, errors.length ? '오류: ' + errors.join(' / ') : 'OK');
    await ctx.close();
  }
  await browser.close();
  for (const d of Object.values(dirs)) fs.rmSync(d, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();

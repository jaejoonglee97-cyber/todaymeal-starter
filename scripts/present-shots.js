/* 발표 화면(present.html) 1부 사진을 다시 찍어요. (강사·관리자용, Playwright 필요)
 *
 *   node scripts/present-shots.js        // present/img/ 에 사진을 찍어요
 *
 * 빈 브라우저(체험 처음 상태)로 화면을 열어서 찍어요. 화면 모양이 바뀌면(G 뒤 등) 다시 돌려요.
 * 발표 화면 폭과 같은 1280×720 이에요. Supabase 주소는 막고 찍어요.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const IMG = path.join(ROOT, 'present', 'img');
const VIEW = { width: 1280, height: 720 };
const AI_FILE = path.join(ROOT, 'check-ai.js');

const SHOTS = [
  { file: 'users.jpg', page: 'users.html' },
  { file: 'attendance.jpg', page: 'attendance.html' },
  { file: 'welfare-check.jpg', page: 'welfare-check.html' },
  { file: 'meal-count.jpg', page: 'meal-count.html' },
  // 준비 확인: AI 확인 파일이 있는 「준비 끝」 모습 (찍고 나서 지워요)
  { file: 'check.jpg', page: 'check.html', ai: true, wait: 3500 },
  // 화면 맨 위 체험 띠만
  { file: 'mode-band.png', page: 'users.html', clip: async p => { const b = await p.locator('.ohk-mode').boundingBox(); return { x: 0, y: 0, width: VIEW.width, height: Math.ceil(b.y + b.height) }; } },
];

(async () => {
  fs.mkdirSync(IMG, { recursive: true });
  const hadAi = fs.existsSync(AI_FILE);
  const browser = await chromium.launch();
  let bad = 0;
  for (const s of SHOTS) {
    if (s.ai && !hadAi) fs.writeFileSync(AI_FILE, 'window.TODAYMEAL_AI_CHECK = { tool: "Claude Code", at: "2026-10-13 09:00", undo: "git" };\n');
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2 });
    await ctx.route(/supabase\.co/, r => r.abort());
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    try {
      await p.goto('file://' + path.join(ROOT, s.page));
      await p.waitForTimeout(s.wait || 1200);
      const out = path.join(IMG, s.file);
      const opts = { path: out, clip: s.clip ? await s.clip(p) : undefined };
      if (s.file.endsWith('.jpg')) Object.assign(opts, { type: 'jpeg', quality: 85 });
      await p.screenshot(opts);
    } catch (e) { errors.push(e.message.split('\n')[0]); }
    if (s.ai && !hadAi) fs.rmSync(AI_FILE, { force: true });
    if (errors.length) bad++;
    console.log('present/img/' + s.file, errors.length ? '오류: ' + errors.join(' / ') : 'OK');
    await ctx.close();
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();

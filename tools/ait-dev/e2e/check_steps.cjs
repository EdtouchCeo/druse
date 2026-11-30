// Dave AIT Class 화면 시험(Playwright). 사용법은 같은 폴더 README.md.
// 누를 때마다 단계가 넘어가는 장(PPT 애니메이션): 진행 화면에서 단계가 먼저 넘어가고, 발표 화면과 학생 화면이 따라오는지.
// 시험 자료: 로컬 미리보기 content의 l02 66장에 steps(13단계)가 있어야 한다.
const OUT_DIR = process.env.AIT_E2E_OUT || require('path').join(require('os').tmpdir(), 'ait-e2e');
require('fs').mkdirSync(OUT_DIR, { recursive: true });
const path = require('path');
const { chromium } = require(process.env.PW);
const BASE = process.env.AIT_BASE || 'http://127.0.0.1:8765';
const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (p, name) => p.screenshot({ path: path.join(OUT_DIR, `${name}.png`) });
const frame = (p) => p.$eval('#stage .slide-step', (x) => (x.getAttribute('src') || '').split('/').pop()).catch(() => null);

(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const errors = [];
  ctx.on('page', (p) => { p.on('pageerror', (e) => errors.push(`${p.url()} ${e.message}`)); p.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`)); });

  const teacher = await ctx.newPage();
  await teacher.goto(`${BASE}/ait/teach.html?l=ai-basics/u2/l02`);
  await teacher.waitForSelector('#stage img');
  const [present] = await Promise.all([ctx.waitForEvent('page'), teacher.click('#present')]);
  await present.waitForSelector('#stage img');
  await wait(800);
  await present.click('#start').catch(() => {});
  await teacher.bringToFront();
  await teacher.keyboard.press('Home');
  // 앞쪽 52·55장에도 단계가 있어 누르는 횟수가 장 수보다 많다. 66장이 나올 때까지 넘긴다.
  for (let i = 0; i < 120 && !(await teacher.textContent('#count')).startsWith('66 /'); i += 1) await teacher.keyboard.press('PageDown');
  await wait(600);

  check('on slide 66 at step 1 of 13', (await teacher.textContent('#count')).replace(/\s+/g, ' ') === '66 / 68 · 단계 1/13', await teacher.textContent('#count'));
  check('teacher shows first frame', (await frame(teacher)) === 's66-step00.webp', await frame(teacher));
  check('step image fills the slide picture', await teacher.evaluate(() => {
    const a = document.querySelector('#stage .slide-step').getBoundingClientRect();
    const el = document.querySelector('#stage .zoom-box > img');
    const b = el.getBoundingClientRect();
    const k = Math.min(b.width / el.naturalWidth, b.height / el.naturalHeight);
    return Math.abs(a.width - el.naturalWidth * k) < 2 && Math.abs(a.height - el.naturalHeight * k) < 2 && Math.abs(a.left - (b.left + (b.width - el.naturalWidth * k) / 2)) < 2;
  }));
  check('present shows first frame', (await frame(present)) === 's66-step00.webp', await frame(present));
  await shot(teacher, 'steps_teacher_first');

  for (let i = 0; i < 3; i += 1) await teacher.keyboard.press('PageDown');
  await wait(400);
  check('next moves the step, not the slide', (await teacher.textContent('#count')).includes('66 / 68 · 단계 4/13'), await teacher.textContent('#count'));
  check('teacher frame 4', (await frame(teacher)) === 's66-step03.webp');
  check('present follows the step', (await frame(present)) === 's66-step03.webp', await frame(present));
  await teacher.keyboard.press('PageUp');
  await wait(300);
  check('prev moves one step back', (await frame(teacher)) === 's66-step02.webp');

  // 학생 화면
  await teacher.click('#open-room');
  await teacher.fill('#open-code', '');
  await teacher.click('.open-card button[type=submit]');
  const code = (await teacher.textContent('.big-code')).trim();
  await teacher.click('.overlay');
  const student = await ctx.newPage();
  await student.setViewportSize({ width: 390, height: 844 });
  await student.goto(`${BASE}/ait/room.html?code=${code}`);
  await student.waitForSelector('#app:not([hidden])', { timeout: 8000 });
  await student.waitForFunction(() => document.querySelector('#stage .slide-step'), null, { timeout: 8000 }).catch(() => {});
  check('student joins at the teacher step', (await frame(student)) === 's66-step02.webp', await frame(student));
  await teacher.bringToFront();
  await teacher.keyboard.press('PageDown');
  await wait(900);
  check('student follows the next step', (await frame(student)) === 's66-step03.webp', await frame(student));
  await shot(student, 'steps_student');

  // 학생이 혼자 넘겨 보기
  await student.bringToFront();
  await student.click('#next');
  await wait(300);
  check('student can step ahead alone', (await frame(student)) === 's66-step04.webp' && (await student.textContent('#count')).includes('둘러보는 중'), await student.textContent('#count'));
  await student.click('#back');
  await wait(300);
  check('back to teacher restores the step', (await frame(student)) === 's66-step03.webp');

  // 끝 단계에서 다음 장, 다음 장에서 뒤로 오면 마지막 단계
  await teacher.bringToFront();
  for (let i = 0; i < 9; i += 1) await teacher.keyboard.press('PageDown');
  await wait(300);
  check('last step', (await teacher.textContent('#count')).includes('단계 13/13') && (await frame(teacher)) === 's66-step12.webp', await teacher.textContent('#count'));
  await teacher.keyboard.press('PageDown');
  await wait(400);
  check('after the last step the slide turns', (await teacher.textContent('#count')).trim() === '67 / 68' && (await frame(teacher)) === null, await teacher.textContent('#count'));
  check('present left the step slide', (await frame(present)) === null);
  await teacher.keyboard.press('PageUp');
  await wait(400);
  check('going back lands on the last step', (await frame(teacher)) === 's66-step12.webp' && (await frame(present)) === 's66-step12.webp');
  await wait(900);
  check('student lands on the last step too', (await frame(student)) === 's66-step12.webp', await frame(student));

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(`${results.filter((r) => r.startsWith('PASS')).length}/${results.length}`);
  await browser.close();
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
})();

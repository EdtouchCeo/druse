// 순서 맞추기 문항: 학생에게 가는 보기 id에서 정답 순서를 알 수 없어야 하고, 채점과 정답 표시는 그대로여야 한다.
// 실행: node --test tests/ait-quiz-order.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'output', 'web', 'ait');
const { createQuizHost } = await import(pathToFileURL(path.join(ROOT, 'js', 'quiz-host.js')).href);
globalThis.confirm = () => true;

const ITEMS = ['문제 정의', '데이터 수집', '데이터 전처리', '모델 학습', '모델 평가'];

function setup() {
  const sent = [];
  const music = { mood: 'chip', muted: false, sfx() {}, stop() {}, play() {}, setTempo() {}, unlock() {}, setMood() {}, setMuted() {} };
  const quiz = { title: '시험', questions: [{ id: 'q1', type: 'order', time: 30, prompt: '차례대로 놓으세요.', items: ITEMS, explain: '해설' }] };
  const host = createQuizHost({
    lesson: { id: 'x/y/z', lesson: 'z', base: '/b', title: 'T' }, quiz,
    room: { send: (m) => sent.push(m) }, music, render() {}, present() {}, onGotoSlide() {}, url: 'u', code: 'ABCDEF',
  });
  return { host, sent };
}

function toQuestion(host, sent) {
  host.begin();
  host.handle({ type: 'quiz-join', pid: 'a', name: '가' });
  host.handle({ type: 'quiz-join', pid: 'b', name: '나' });
  host.action('start');
  mock.timers.tick(3100);
  const view = sent.filter((m) => m.type === 'quiz').pop().view;
  assert.equal(view.phase, 'question');
  return view;
}

test('학생이 받는 보기에는 id와 글만 있고, id로는 정답 순서를 알 수 없다', () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const orders = new Set();
  for (let run = 0; run < 20; run += 1) {
    const { host, sent } = setup();
    const view = toQuestion(host, sent);
    for (const it of view.q.items) {
      assert.deepEqual(Object.keys(it).sort(), ['id', 'text'], '정답 순서(ord)를 보내지 않는다');
      assert.ok(!/^i\d+$/.test(it.id), '예전의 순번 id가 아니다');
    }
    assert.equal(new Set(view.q.items.map((it) => it.id)).size, ITEMS.length, 'id가 겹치지 않는다');
    // id를 정렬해 얻는 순서가 실행마다 달라야 한다(정답 순서와 묶여 있지 않다).
    const byId = view.q.items.slice().sort((x, y) => (x.id < y.id ? -1 : 1)).map((it) => ITEMS.indexOf(it.text)).join('');
    orders.add(byId);
    host.end();
  }
  assert.ok(orders.size > 5, `id 정렬 순서가 실행마다 달라야 한다(서로 다른 순서 ${orders.size}가지)`);
  mock.timers.reset();
});

test('채점, 정답 공개, 내려받기 기록은 정답 순서를 그대로 쓴다', () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const { host, sent } = setup();
  const view = toQuestion(host, sent);
  const idOf = (text) => view.q.items.find((it) => it.text === text).id;
  const right = ITEMS.map(idOf);
  const wrong = [...right].reverse();
  host.handle({ type: 'quiz-answer', pid: 'a', q: 0, answer: right });
  host.handle({ type: 'quiz-answer', pid: 'b', q: 0, answer: wrong });
  mock.timers.tick(1000);
  const people = host.people();
  const a = people.find((p) => p.pid === 'a').answers[0];
  const b = people.find((p) => p.pid === 'b').answers[0];
  assert.equal(a.correct, true);
  assert.equal(b.correct, false);
  assert.equal(a.shown, '1-2-3-4-5', '기록에는 정답 기준 번호로 남는다');
  assert.equal(b.shown, '5-4-3-2-1');
  const reveal = sent.filter((m) => m.type === 'quiz').pop().view;
  assert.equal(reveal.phase, 'reveal', '모두 답하면 정답을 공개한다');
  assert.deepEqual(reveal.reveal.answer, right, '공개하는 정답은 보기 id의 정답 순서다');
  host.end();
  mock.timers.reset();
});

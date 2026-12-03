// 학생 퀴즈 화면과 진행 엔진을 실제 코드 그대로 이어 붙여, 답이 사라지던 세 경우를 확인한다.
//   일시 정지 중에 낸 답, 전송이 실패한 답, 선생님이 퀴즈를 다시 열었을 때의 재참여.
// 브라우저 없이 돌리려고 화면 요소는 아주 작은 가짜로 대신한다.
// 실행: node --test tests/ait-quiz-player.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

// ---------- 가짜 화면 요소 ----------
class FakeNode {}
class FakeText extends FakeNode {
  constructor(text) { super(); this.text = text; }
  get textContent() { return this.text; }
}
class FakeEl extends FakeNode {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attrs = {};
    this.listeners = {};
    this.dataset = {};
    this.style = {};
    this.className = '';
    this.parent = null;
    this.value = '';
    const self = this;
    this.classList = {
      contains: (c) => self.className.split(/\s+/).includes(c),
      toggle: (c, on) => { const set = new Set(self.className.split(/\s+/).filter(Boolean)); if (on) set.add(c); else set.delete(c); self.className = [...set].join(' '); },
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'value') this.value = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  get disabled() { return 'disabled' in this.attrs; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  dispatch(type, extra = {}) { for (const fn of this.listeners[type] || []) fn({ preventDefault() {}, target: this, ...extra }); }
  click() { if (!this.disabled) this.dispatch('click'); }
  append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  replaceWith(node) { const list = this.parent.children; list[list.indexOf(this)] = node; node.parent = this.parent; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  get firstChild() { return this.children[0] || null; }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = [new FakeText(String(v))]; }
  contains(node) { for (let n = node; n; n = n.parent) if (n === this) return true; return false; }
  all() { return this.children.flatMap((c) => (c instanceof FakeEl ? [c, ...c.all()] : [])); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  querySelectorAll(sel) {
    return this.all().filter((n) => (sel.startsWith('.') ? n.classList.contains(sel.slice(1)) : sel.startsWith('#') ? n.id === sel.slice(1) : n.tagName === sel.toUpperCase()));
  }
  focus() {}
  setSelectionRange() {}
}
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.Node = FakeNode;
globalThis.document = { createElement: (t) => new FakeEl(t), createTextNode: (t) => new FakeText(t), activeElement: null, body: new FakeEl('body') };
globalThis.confirm = () => true;
globalThis.location = { hostname: 'localhost', search: '', pathname: '/ait/room.html', href: 'http://localhost/ait/room.html' };
globalThis.window = globalThis;
globalThis.Element = FakeEl;
globalThis.Document = class {};
globalThis.DocumentFragment = class {};
globalThis.sessionStorage = store();
globalThis.localStorage = store();

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'output', 'web', 'ait', 'js');
const load = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const { createQuizHost } = await load('quiz-host.js');
const { createQuizPlayer } = await load('quiz-player.js');

const QUIZ = { title: '시험', questions: [
  { id: 'q1', type: 'ox', time: 30, prompt: '첫 문제', answer: true, explain: '해설' },
  { id: 'q2', type: 'ox', time: 30, prompt: '둘째 문제', answer: true, explain: '해설' },
] };
const music = { mood: 'chip', muted: false, sfx() {}, stop() {}, play() {}, setTempo() {}, unlock() {}, setMood() {}, setMuted() {} };

// 교실 하나: 진행 엔진과 학생 화면 하나를 메시지로 잇는다. drop으로 가는 길을 끊을 수 있다.
function classroom() {
  globalThis.sessionStorage = store();
  globalThis.localStorage = store();
  const net = { dropUp: () => false, dropDown: () => false, up: [], host: null };
  const root = new FakeEl('div');
  const player = createQuizPlayer(root, {
    pid: 'stu-1', code: 'ABCDEF',
    send: (m) => { net.up.push(m); if (!net.dropUp(m) && net.host) net.host.handle(m); },
  });
  const openHost = () => {
    net.host = createQuizHost({
      lesson: { id: 'x/y/z', lesson: 'z', base: '/b', title: 'T' }, quiz: QUIZ, music,
      room: { send: (m) => { if (!net.dropDown(m)) player.onMessage(m); } },
      render() {}, present() {}, onGotoSlide() {}, url: 'u', code: 'ABCDEF',
    });
    net.host.begin();
    return net.host;
  };
  const text = () => root.textContent;
  const joinByForm = () => { root.querySelector('form').dispatch('submit'); };
  const optionButtons = () => root.querySelectorAll('.qz-opt');
  return { net, root, player, openHost, text, joinByForm, optionButtons };
}
const timers = () => mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
const startQuestion = (host) => { host.action('start'); mock.timers.tick(3100); };
const answersOf = (host, q = 0) => host.people().find((p) => p.pid === 'stu-1')?.answers[q];

test('일시 정지 중에는 답 단추가 잠기고, 다시 시작한 뒤 낸 답은 채점된다', () => {
  timers();
  const c = classroom();
  const host = c.openHost();
  c.joinByForm();
  startQuestion(host);
  assert.ok(c.text().includes('첫 문제'));
  host.action('pause');
  assert.ok(c.text().includes('선생님이 잠시 멈췄습니다'));
  assert.ok(c.optionButtons().every((b) => b.disabled), '멈춘 동안 단추가 잠긴다');
  c.optionButtons()[0].click();
  assert.equal(c.net.up.filter((m) => m.type === 'quiz-answer').length, 0, '멈춘 동안에는 답을 보내지 않는다');
  assert.ok(!c.text().includes('답을 보냈습니다'));
  host.action('pause'); // 이어 하기
  assert.ok(c.optionButtons().every((b) => !b.disabled));
  c.optionButtons()[0].click();
  assert.equal(answersOf(host)?.correct, true);
  host.end();
  mock.timers.reset();
});

test('전송이 한 번 실패한 답은 다시 보내 채점된다', () => {
  timers();
  const c = classroom();
  const host = c.openHost();
  c.joinByForm();
  startQuestion(host);
  let dropped = 0;
  c.net.dropUp = (m) => m.type === 'quiz-answer' && dropped++ === 0; // 첫 전송만 사라진다
  c.optionButtons()[0].click();
  assert.equal(answersOf(host), undefined, '첫 전송은 선생님 화면에 닿지 않았다');
  assert.ok(c.text().includes('답을 보내고 있습니다'), '확인을 받기 전에는 보냈다고 하지 않는다');
  mock.timers.tick(2600);
  assert.equal(answersOf(host)?.correct, true, '다시 보낸 답이 채점된다');
  assert.ok(c.text().includes('답을 보냈습니다'));
  const sends = c.net.up.filter((m) => m.type === 'quiz-answer').length;
  mock.timers.tick(10000);
  assert.equal(c.net.up.filter((m) => m.type === 'quiz-answer').length, sends, '확인을 받은 뒤에는 다시 보내지 않는다');
  host.end();
  mock.timers.reset();
});

test('확인만 사라진 경우 다시 보내도 한 번만 채점되고, 화면은 보냈다고 바뀐다', () => {
  timers();
  const c = classroom();
  const host = c.openHost();
  c.joinByForm();
  // 둘째 학생이 있어야 한 명이 답해도 문항이 닫히지 않는다.
  host.handle({ type: 'quiz-join', pid: 'stu-2', name: '둘째' });
  startQuestion(host);
  let gots = 0;
  c.net.dropDown = (m) => m.type === 'quiz-got' && gots++ === 0;
  c.optionButtons()[0].click();
  const first = answersOf(host);
  assert.equal(first?.correct, true);
  assert.ok(c.text().includes('답을 보내고 있습니다'));
  mock.timers.tick(2600);
  assert.ok(c.text().includes('답을 보냈습니다'));
  assert.equal(answersOf(host), first, '같은 답을 두 번 채점하지 않는다');
  assert.equal(host.people().find((p) => p.pid === 'stu-1').score, first.points);
  host.end();
  mock.timers.reset();
});

test('끝까지 전달되지 않으면 문제 화면으로 돌아와 다시 답할 수 있다', () => {
  timers();
  const c = classroom();
  const host = c.openHost();
  c.joinByForm();
  startQuestion(host);
  c.net.dropUp = (m) => m.type === 'quiz-answer';
  c.optionButtons()[0].click();
  mock.timers.tick(2500 * 4 + 200);
  assert.ok(c.text().includes('답이 전달되지 않았습니다'));
  assert.equal(c.optionButtons().length, 2, '답 단추가 다시 보인다');
  c.net.dropUp = () => false;
  c.optionButtons()[0].click();
  assert.equal(answersOf(host)?.correct, true);
  host.end();
  mock.timers.reset();
});

test('선생님이 퀴즈를 다시 열면 학생이 새 퀴즈에 자동으로 참여하고 답이 채점된다', () => {
  timers();
  const c = classroom();
  const first = c.openHost();
  c.joinByForm();
  startQuestion(first);
  c.optionButtons()[0].click();
  assert.equal(answersOf(first)?.correct, true);
  first.end();
  // 슬라이드로 돌아갔다가 퀴즈를 다시 연다(교사 화면을 새로 고친 경우도 같다). 엔진은 새로 만들어지고 명단은 비어 있다.
  const second = c.openHost();
  assert.equal(second.people().length, 1, '학생이 새 퀴즈 명단에 다시 들어온다');
  assert.ok(c.text().includes('반가워요'), '학생 화면은 대기실이다');
  startQuestion(second);
  assert.equal(c.optionButtons().length, 2, '지난 퀴즈의 "답을 보냈습니다"가 남아 있지 않다');
  c.optionButtons()[0].click();
  assert.equal(answersOf(second)?.correct, true);
  second.end();
  mock.timers.reset();
});

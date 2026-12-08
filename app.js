import { grade, loadProblem, internalNet, stateName, pinName } from './engine.js?v=6';
import { layout, points, drawBase, drawParts, drawWires, wirePath, pointName } from './board.js?v=6';
import { addSolved, nextToSolve } from './progress.js?v=2';
import { setupList } from './list.js?v=3';
import { startSheet, sync } from './sheet.js?v=2';

const $ = id => document.getElementById(id);
const svg = $('board'), scroll = $('scroll');

let problem;
let problemId;
let wires = [];        // { ends: [id, id], n: 만든 순서(색) }
let history = [];
let count = 0;
let start = null;      // 선을 시작한 구멍
let showAnswer = false;
let names = false;     // 칩 다리 이름 보기
let demo = null;       // 정답일 때 상태를 차례로 보여 준다 { at, timer }
let armed = -1;        // 손가락으로 한 번 눌러 고른 선. 다시 누르면 지운다
const touch = matchMedia('(pointer: coarse)').matches;

const getJson = async path => {
  const r = await fetch(path, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${path} 파일을 찾을 수 없어요`);
  try { return await r.json(); } catch (e) { throw new Error(`${path}의 JSON 문법 오류: ${e.message}`); }
};
const fail = text => { $('fileError').textContent = text; $('fileError').hidden = false; };

// id 앞의 장-번호: 03-1-led → 3-1
const numberOf = id => id.split('-').slice(0, 2).map(Number).join('-');

// ---- 문제 목록은 problems/index.json에 적힌 순서. 폴더 목록이 없는 정적 호스팅에서도 읽힌다
async function init() {
  const ids = await getJson('problems/index.json');
  const id = new URLSearchParams(location.search).get('p') || nextToSolve(ids) || ids[0];
  const at = ids.indexOf(id);
  $('position').querySelector('span').textContent = `${at + 1} / ${ids.length}`;
  $('position').setAttribute('aria-label', `전체 문제, 지금 ${at + 1} / ${ids.length}`);
  startSheet(ids); // 전에 못 보낸 것까지 맞춘다. 화면은 기다리지 않는다
  setupList({ ids, current: id, numberOf, titleOf: async i => (await getJson(`problems/${i}.json`)).title });
  for (const [button, to] of [['prev', ids[at - 1]], ['next', ids[at + 1]]]) {
    $(button).disabled = !to;
    $(button).onclick = () => { location.search = '?p=' + encodeURIComponent(to); };
  }

  if (!/^[\w-]+$/.test(id)) throw new Error('문제 id에는 영문, 숫자, -, _만 쓸 수 있어요');
  const raw = await getJson(`problems/${id}.json`);
  const size = layout(raw.parts || []);
  svg.setAttribute('viewBox', `0 0 ${size.join(' ')}`);
  const loaded = loadProblem(raw, p => points.has(p));
  if (loaded.errors.length) return fail(`problems/${id}.json을 고쳐야 해요\n- ${loaded.errors.join('\n- ')}`);
  problem = loaded.problem;
  problemId = id;
  document.title = `${numberOf(id)} ${problem.title}`;
  $('number').textContent = numberOf(id);
  $('questionEn').textContent = problem.question_en;
  $('questionKo').textContent = problem.question_ko;
  $('sketch').textContent = problem.sketch;
  $('namesBox').hidden = !problem.parts.some(p => p.type === 'driver' || p.type === 'seg4');
  svg.innerHTML = `<g>${drawBase()}</g><g id="glow"></g><g id="parts"></g><g id="wires" class="wires"></g><g id="over" pointer-events="none"></g><g id="draft" pointer-events="none"></g>`;
  document.querySelector('main').hidden = false;
  say();
  draw();
}

// ---- 그리기
const shown = () => showAnswer ? problem.solution.map((ends, n) => ({ ends, n })) : wires;

function draw() {
  const s = demo && problem.states[demo.at];
  const live = s && { press: s.press, turn: s.turn, sense: s.sense, out: s.expect };
  $('parts').innerHTML = drawParts(problem.parts, live, names || showAnswer);
  $('over').innerHTML = drawParts(problem.parts, live, names || showAnswer, true);
  $('wires').innerHTML = drawWires(shown());
  $('clear').disabled = showAnswer || !wires.length;
  $('grade').disabled = showAnswer;
}

// 보드 위에 잠깐 띄우는 한마디. 할 말이 없으면 숨긴다
function say(text) {
  const message = text || (start ? `${pointName(start, problem.parts, names)}에서 · ${touch ? '다시 누르면' : 'Esc'} 취소` : '');
  $('status').textContent = message;
  $('status').hidden = !message;
}

// ---- 선 편집
function change(next) {
  history.push(wires);
  wires = next;
  changed();
}
function changed() {
  start = null;
  armed = -1;
  stopDemo();
  $('result').classList.add('stale'); // 고친 뒤에는 흐리게
  $('draft').innerHTML = '';
  say();
  draw();
}
const wireAt = id => wires.findIndex(w => w.ends.includes(id));

function whyBlocked(id) {
  const part = problem.parts.find(p => p.at.includes(id));
  if (part) return `${part.id} 다리 자리`;
  if (wireAt(id) >= 0) return `${pointName(id, problem.parts, names)}: 이미 선 있음`;
}

function clickPoint(id) {
  if (id === start) { start = null; $('draft').innerHTML = ''; return say(); }
  const blocked = whyBlocked(id);
  if (blocked) return say(blocked);
  if (!start) { start = id; return say(); }
  change([...wires, { ends: [start, id], n: count++ }]);
}

// ---- 마우스
function locate(e) {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  let best = null, dist = 0.62;
  for (const q of points.values()) {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < dist) { best = q.id; dist = d; }
  }
  const hit = e.target.isConnected && e.target.closest('[data-wire]'); // 방금 지운 선은 빼고
  let wire = hit ? +hit.dataset.wire : -1;
  if (best && !start && !showAnswer) {
    const own = wireAt(best);
    if (own >= 0) wire = own;
    if (own < 0 && dist < 0.33) wire = -1; // 구멍 한가운데면 위로 지나가는 선보다 구멍이 먼저
  }
  return { p, point: best, wire: start ? -1 : wire };
}

function hover(e) {
  const { p, point, wire } = locate(e);
  const overWire = wire >= 0 && !showAnswer;
  document.querySelectorAll('#wires g').forEach((g, i) => g.classList.toggle('hot', overWire && i === wire));
  const net = point && !overWire ? internalNet(point) : null;
  $('glow').innerHTML = !net ? '' : [...points.values()].filter(q => internalNet(q.id) === net)
    .map(q => `<circle cx="${q.x}" cy="${q.y}" r="${q.id === point ? 0.5 : 0.4}" fill="${q.id === point ? '#f2a71b' : '#ffd978'}"/>`).join('');
  svg.classList.toggle('pick', !!point || overWire);
  if (start) {
    const a = points.get(start), b = points.get(point) || p;
    $('draft').innerHTML = `<circle cx="${a.x}" cy="${a.y}" r=".42" fill="#f2a71b"/><path class="wire" d="${wirePath(a, b, count)}" stroke="#f2a71b" stroke-width=".25"/>`;
  }
  const tip = $('tip');
  tip.hidden = !point && !overWire;
  if (!tip.hidden) {
    tip.textContent = overWire ? `${wires[wire].ends.map(i => pointName(i, [])).join(' – ')} 삭제` : pointName(point, problem.parts, names);
    const box = $('frame').getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    tip.style.left = Math.max(4, Math.min(x + 14, box.width - tip.offsetWidth - 6)) + 'px';
    tip.style.top = (y > 44 ? y - 36 : y + 18) + 'px';
  }
}

let press = null; // 누른 순간 { x, y, point, left, top }
svg.addEventListener('pointerdown', e => {
  if (e.button) return;
  const { point, wire } = locate(e);
  press = { x: e.clientX, y: e.clientY, point, left: scroll.scrollLeft, top: scroll.scrollTop, moved: false };
  // 빈 구멍에서 끌어도 선이 이어진다
  if (point && wire < 0 && !start && !showAnswer && e.pointerType === 'mouse' && !whyBlocked(point)) {
    press.fresh = true;
    start = point;
    say();
  }
});
svg.addEventListener('pointermove', e => {
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4) press.moved = true;
  if (press?.moved && !press.point && e.pointerType === 'mouse') {
    scroll.scrollLeft = press.left - (e.clientX - press.x);
    scroll.scrollTop = press.top - (e.clientY - press.y);
  }
  hover(e);
});
svg.addEventListener('pointerup', e => {
  if (!press) return;
  const { moved, fresh, point: from } = press;
  press = null;
  const { point, wire } = locate(e);
  if (showAnswer) return;
  if (moved && !from) return;                  // 화면 끌기
  if (fresh && point === start) return hover(e); // 첫 클릭
  // 손가락은 잘못 닿기 쉬워서 선은 두 번 눌러야 지워진다
  if (wire >= 0 && e.pointerType !== 'mouse' && armed !== wire) {
    armed = wire;
    say('다시 누르면 삭제');
    return hover(e);
  }
  if (armed >= 0) { armed = -1; say(); }
  if (wire >= 0) change(wires.filter((_, i) => i !== wire));
  else if (point) clickPoint(point);
  hover(e);
});
svg.addEventListener('pointerleave', () => { $('tip').hidden = true; $('glow').innerHTML = ''; });
svg.addEventListener('pointercancel', () => { press = null; });

// ---- 확대
let zoom = 1;
function setZoom(z, at) {
  const box = scroll.getBoundingClientRect();
  const x = at ? at.clientX - box.left : box.width / 2, y = at ? at.clientY - box.top : box.height / 2;
  const fx = (scroll.scrollLeft + x) / zoom, fy = (scroll.scrollTop + y) / zoom;
  zoom = Math.min(4, Math.max(1, z));
  svg.style.width = svg.style.height = zoom * 100 + '%';
  scroll.scrollLeft = fx * zoom - x;
  scroll.scrollTop = fy * zoom - y;
}
scroll.addEventListener('wheel', e => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  setZoom(zoom * Math.exp(-e.deltaY * 0.01), e);
}, { passive: false });

// 두 손가락 벌리기. 한 손가락으로 미는 것은 브라우저의 스크롤에 맡긴다
let pinch = null; // { gap, zoom }
const gap = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
scroll.addEventListener('touchstart', e => {
  if (e.touches.length !== 2) return;
  press = null; // 확대하려던 손가락은 선을 긋지 않는다
  pinch = { gap: gap(e.touches), zoom };
}, { passive: true });
scroll.addEventListener('touchmove', e => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const [a, b] = e.touches;
  setZoom(pinch.zoom * gap(e.touches) / pinch.gap, { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 });
}, { passive: false });
scroll.addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; });

// ---- 채점과 동작 보기
const node = (tag, props) => Object.assign(document.createElement(tag), props);
// 색을 못 알아봐도 구분되게 ○, × 기호를 함께 그린다
const MARK = {
  good: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>',
  bad: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>',
};

function stopDemo() {
  clearInterval(demo?.timer);
  demo = null;
}

function showResult(kind, title, errors) {
  const box = $('result');
  box.className = kind;
  const head = node('strong', { innerHTML: MARK[kind] || '' });
  head.append(title);
  box.replaceChildren(head);
  if (errors.length) {
    box.append(...hints(errors));
  } else {
    if (!$('next').disabled) box.prepend(node('button', { className: 'primary', textContent: '다음 문제', onclick: () => $('next').click() }));
    startDemo(box);
    if (problem.explain_ko) box.append(node('p', { className: 'note', textContent: problem.explain_ko }));
  }
  box.hidden = false;
  $('task').classList.add('split');
  $('message').scrollTop = 0;
}

// 틀린 이유는 바로 보여 주지 않고, 누를 때마다 하나씩
function hints(errors) {
  const list = node('ul');
  const more = node('button', { textContent: '힌트' });
  more.onclick = () => {
    list.append(node('li', { textContent: errors[list.children.length].text }));
    more.textContent = '다음 힌트';
    more.hidden = list.children.length === errors.length;
  };
  return [list, more];
}

function hideResult() {
  $('result').hidden = true;
  $('task').classList.remove('split');
}

function startDemo(box) {
  demo = { at: 0 };
  box.append(node('p', { id: 'demoText' }));
  if (problem.states.length > 1) demo.timer = setInterval(() => { demo.at = (demo.at + 1) % problem.states.length; showState(); }, 1300);
  showState();
}

function expectText([id, v]) {
  const type = problem.parts.find(p => p.id === id).type;
  if (type === 'seg4') return `${id} "${v}"`;
  if (type === 'speaker') return `${id} ${v === 'sound' ? '소리' : '조용'}`;
  if (type === 'motor') return `${id} ${v ? `${v > 0 ? '정방향' : '역방향'} ${Math.abs(v)}` : '정지'}`;
  if (typeof v === 'number') return `${id} ${v ? `밝기 ${v}` : '꺼짐'}`;
  return `${id} ${v === 'on' ? '켜짐' : '꺼짐'}`;
}

// "누름 → 14번 HIGH → LED1 꺼짐" 한 줄
function showState() {
  const s = problem.states[demo.at];
  draw();
  const read = Object.entries(s.read).filter(([, v]) => v !== 'PULSE').map(([p, v]) => `${pinName(p)} ${v}`);
  $('demoText').textContent = [stateName(problem, s), ...read, ...Object.entries(s.expect).map(expectText)].join(' → ');
}

$('grade').onclick = () => {
  if (!problem) return;
  start = null;
  $('draft').innerHTML = '';
  stopDemo();
  const g = grade(problem, wires.map(w => w.ends));
  if (g.ok) sync({ now: addSolved([problemId]) });
  $('answer').hidden = false;
  showResult(g.ok ? 'good' : 'bad', g.ok ? '정답' : '오답', g.errors);
  say();
  draw();
};

$('answer').onclick = () => {
  showAnswer = !showAnswer;
  $('answer').textContent = showAnswer ? '내 배선' : '답 보기';
  changed();
  if (showAnswer) showResult('example', '예시 답', []);
  else hideResult();
  draw();
};

$('names').onchange = e => {
  names = e.target.checked;
  draw();
};

$('clear').onclick = () => change([]);
addEventListener('keydown', e => {
  if ($('list').open) return;
  if (e.key === 'Escape' && start) { start = null; $('draft').innerHTML = ''; say(); }
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'z' && !showAnswer && history.length) { e.preventDefault(); wires = history.pop(); changed(); }
});

init().catch(e => fail(e.message));

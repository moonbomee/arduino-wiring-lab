// 보드와 부품 그리기. 좌표 1 = 구멍 간격 한 칸
import { ROWS, internalNet, pinName, legName, DIGITS } from './engine.js?v=6';

const HEIGHT = 35.6;
export const points = new Map(); // id -> { id, x, y }
const put = (id, x, y) => points.set(id, { id, x, y });

const el = (tag, attrs = {}, text) => {
  const body = Object.entries(attrs).map(([k, v]) => ` ${k}="${v}"`).join('');
  return `<${tag}${body}>${text ?? ''}</${tag}>`;
};
const label = (x, y, text, size = 0.8, extra = {}) =>
  el('text', { x, y: y + size * 0.36, 'font-size': size, 'text-anchor': 'middle', fill: '#fff', ...extra }, text);

// ---- Arduino Mega 2560: USB가 위쪽
const RIGHT = ['AREF', 'GND', 13, 12, 11, 10, 9, 8, null, 7, 6, 5, 4, 3, 2, 1, 0, null, 14, 15, 16, 17, 18, 19, 20, 21];
const LEFT = ['IOREF', 'RESET', '3V3', '5V', 'GND.2', 'GND.3', 'VIN', null, ...range(0, 8).map(i => 'A' + i), null, ...range(8, 16).map(i => 'A' + i)];
function range(a, b) { return Array.from({ length: b - a }, (_, i) => a + i); }
const dead = []; // 그리기만 하고 연결은 받지 않는 핀
const headers = [];
const texts = [];

function column(list, x, y, side) {
  let top = y;
  const close = end => headers.push([x - 0.5, top - 0.5, 1, end - top]);
  for (const p of list) {
    if (p === null) { close(y); y += 0.7; top = y; continue; }
    const id = typeof p === 'number' ? 'D' + p : p;
    if (['AREF', 'IOREF', 'RESET'].includes(id)) dead.push([x, y]);
    else put(id, x, y);
    const name = typeof p === 'number' ? p : { '3V3': '3.3V', VIN: 'Vin' }[id] || internalNet(id);
    texts.push(label(x - side * 0.75, y, name, 0.82, { 'text-anchor': side > 0 ? 'end' : 'start' }));
    y += 1;
  }
  close(y);
}
column(RIGHT, 19.3, 4.6, 1);
column(LEFT, 1.4, 6.6, -1);
// 아래쪽 두 줄: 왼쪽 끝 GND, 52/53 ... 22/23, 오른쪽 끝 5V
for (let i = 0; i < 18; i++) {
  const x = 1.8 + i, even = 52 - (i - 1) * 2;
  const pair = i === 0 ? ['GND.4', 'GND.5'] : i === 17 ? ['5V.2', '5V.3'] : ['D' + even, 'D' + (even + 1)];
  pair.forEach((id, k) => {
    put(id, x, 32.5 + k);
    const name = id[0] === 'D' ? id.slice(1) : internalNet(id);
    texts.push(label(x, k ? 34.35 : 31.65, name, name === 'GND' ? 0.5 : 0.72));
  });
}
headers.push([1.3, 32, 18, 2]);

// ---- 빵판. 세로로 놓은 좌표(u: a~j 방향, v: 줄 방향)로 적고 place가 화면 위치로 옮긴다
const COLS = { a: 27, b: 28, c: 29, d: 30, e: 31, f: 33.6, g: 34.6, h: 35.6, i: 36.6, j: 37.6 };
const RAIL = { 'L+': 24.1, 'L-': 25.1, 'R+': 40.1, 'R-': 41.1 };
const rowY = r => 3.2 + r;
const pins = [...points.values()];
let flat, rows, place, shift;

// 4자리 7세그먼트는 강의 자료처럼 다리가 위아래로 가게, 빵판을 눕혀 아두이노 왼쪽에 놓는다. 화면 크기를 돌려준다
export function layout(parts) {
  flat = parts.some(p => p.type === 'seg4');
  rows = flat ? 20 : ROWS;
  place = flat ? (u, v) => [v - 1.6, 50.4 - u] : (u, v) => [u, v];
  shift = flat ? rows + 4.4 : 0;
  points.clear();
  for (const p of pins) put(p.id, p.x + shift, p.y);
  for (let r = 1; r <= rows; r++) {
    for (const c in COLS) put(c + r, ...place(COLS[c], rowY(r)));
    for (const c in RAIL) put(c + r, ...place(RAIL[c], rowY(r)));
  }
  return [flat ? shift + 20.4 : 42.2, HEIGHT];
}

const isPin = id => !/^([a-j]|[LR][+-])\d+$/.test(id);
function placedRect(u, v, width, height, attrs) {
  const [x1, y1] = place(u, v), [x2, y2] = place(u + width, v + height);
  return el('rect', { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1), ...attrs });
}

export function drawBase() {
  const mega = [], s = [];
  mega.push(el('rect', { x: 0.4, y: 1.4, width: 19.8, height: 33.6, rx: 0.6, fill: '#12607c' }));
  mega.push(el('rect', { x: 2.6, y: 0.3, width: 3.2, height: 4.4, rx: 0.2, fill: '#23282b' }));
  mega.push(el('rect', { x: 12, y: 0.2, width: 4, height: 4.2, rx: 0.2, fill: '#c3c9cd' }));
  mega.push(label(14, 2.4, 'USB', 0.8, { fill: '#4a5357' }));
  mega.push(el('rect', { x: 8, y: 15, width: 4.6, height: 4.6, rx: 0.2, fill: '#23282b' }));
  mega.push(label(10.3, 24.2, 'Arduino', 1.5, { 'font-weight': 700 }), label(10.3, 26, 'MEGA 2560', 1.1));
  for (const [x, y, width, height] of headers) mega.push(el('rect', { x, y, width, height, fill: '#1c2023' }));
  for (const [x, y] of dead) mega.push(el('rect', { x: x - 0.2, y: y - 0.2, width: 0.4, height: 0.4, fill: '#3a4044' }));
  s.push(el('g', { transform: `translate(${shift} 0)` }, mega.join('') + texts.join('')));

  const length = rows + 2.6;
  s.push(placedRect(23.2, 1.8, 18.8, length, { rx: 0.4, fill: '#f1f0ec', stroke: '#c9c8c2', 'stroke-width': 0.08 }));
  s.push(placedRect(31.75, 1.8, 1.1, length, { fill: '#dcdbd5' }));
  for (const [id, u] of Object.entries(RAIL)) {
    const plus = id[1] === '+', color = plus ? '#d0342c' : '#2459b8';
    const lu = plus ? u - 0.5 : u + 0.5;
    const [x1, y1] = place(lu, 3.8), [x2, y2] = place(lu, rows + 3.6);
    s.push(el('line', { x1, x2, y1, y2, stroke: color, 'stroke-width': 0.1 }));
    s.push(label(...place(u, 2.9), plus ? '+' : '−', 1.2, { fill: color, 'font-weight': 700 }));
  }
  for (const c in COLS) s.push(label(...place(COLS[c], 3.1), c, 0.8, { fill: '#5c6870' }));
  for (let r = 1; r <= rows; r++) {
    const strong = r === 1 || r % 5 === 0;
    for (const u of [26.15, 38.5]) s.push(label(...place(u, rowY(r)), r, 0.62, { fill: strong ? '#1d2327' : '#8b959b', 'font-weight': strong ? 700 : 400 }));
  }
  for (const p of points.values()) {
    const pin = isPin(p.id);
    s.push(el('rect', { x: p.x - 0.21, y: p.y - 0.21, width: 0.42, height: 0.42, rx: 0.06, fill: pin ? '#0a0c0d' : '#55595b', stroke: pin ? '#8d979c' : 'none', 'stroke-width': 0.07 }));
  }
  return s.join('');
}

// 칩 다리 이름은 외워야 하는 것이라 "핀 이름"을 켰을 때만 알려 준다
const secret = p => p.type === 'driver' || p.type === 'seg4';
// 선보다 위에 그리는 부품: 칩 글자와 LED 다리 길이가 선에 가리면 안 된다
// 4자리 7세그먼트는 넓어서 아래에 그려야 선을 따라갈 수 있다
const onTop = p => p.type === 'driver' || p.type === 'led';

export function pointName(id, parts, names) {
  const part = parts.find(p => p.at.includes(id));
  if (part) {
    const i = part.at.indexOf(id);
    const leg = part.type === 'led' ? '다리' : secret(part) && !names ? `${i + 1}번 다리` : legName(part, i);
    return `${id} · ${part.id} ${leg}`;
  }
  if (/^[LR][+-]/.test(id)) return `${id[0] === 'L' ? '왼쪽' : '오른쪽'} ${id[1] === '+' ? '+' : '−'} 레일 ${id.slice(2)}`;
  return /^[a-j]/.test(id) ? id : pinName(id);
}

// ---- 부품
const BANDS = ['#111', '#7a4420', '#d0342c', '#ef7d1a', '#f2c81d', '#2c9a4b', '#2459b8', '#8040b0', '#888', '#fff'];
export const ohmText = o => o >= 1000 ? `${o / 1000}kΩ` : `${o}Ω`;
const lead = (x1, y1, x2, y2, color = '#7d868b') => el('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': 0.2 });
// 길이 w인 저항 몸통과 색 띠. (x, y)가 가운데
function resistorBody(x, y, w, h, ohms) {
  const exp = Math.floor(Math.log10(ohms)) - 1, digits = Math.round(ohms / 10 ** exp);
  const colors = [BANDS[Math.floor(digits / 10)], BANDS[digits % 10], BANDS[exp], '#c79a2b'];
  return el('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: h / 3, fill: '#e2c48f', stroke: '#a78850', 'stroke-width': 0.06 })
    + colors.map((c, i) => el('rect', { x: x - w / 2 + w * [0.14, 0.34, 0.54, 0.8][i], y: y - h / 2, width: w * 0.08, height: h, fill: c })).join('');
}

const tag = (x, y, text) => label(x, y, text, 0.76, { fill: '#0f172a', 'font-weight': 700, stroke: '#fff', 'stroke-width': 0.3, 'paint-order': 'stroke' });
const pinTag = (x, y, text) => {
  const w = String(text).length * 0.47 + 0.35;
  return el('rect', { x: x - w / 2, y: y - 0.45, width: w, height: 0.9, fill: '#fff' }) + label(x, y, text, 0.74, { fill: '#0f172a', 'font-weight': 600 });
};

// 센서 모듈: 오른쪽에 기판을 놓고 다리 이름을 인쇄한다
function board(p, at, title, deco) {
  const x = at[0].x, top = at[0].y - 0.7, h = at[at.length - 1].y - at[0].y + 1.4;
  return at.map(q => lead(q.x, q.y, x + 0.7, q.y)).join('')
    + el('rect', { x: x + 0.6, y: top, width: 3.9, height: h, rx: 0.25, fill: '#1c6b45' })
    + p.legs.map((leg, i) => label(x + 0.8, at[i].y, leg, 0.58, { 'text-anchor': 'start' })).join('')
    + deco(x + 3.45, top + h / 2)
    + tag(x + 1.8, top - 0.5, `${p.id} ${title}`);
}
const dot = (x, y, on) => on ? el('circle', { cx: x, cy: y, r: 0.42, fill: '#ff3b30', stroke: '#fff', 'stroke-width': 0.1 }) : '';

const DRAW = {
  resistor(p, [a, b]) {
    const len = Math.hypot(b.x - a.x, b.y - a.y), angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    const w = Math.min(2.3, len - 0.7), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const vertical = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
    return el('g', { transform: `translate(${a.x} ${a.y}) rotate(${angle})` },
      el('line', { x1: 0, x2: len, y1: 0, y2: 0, stroke: '#8a9195', 'stroke-width': 0.18 })
      + resistorBody(len / 2, 0, w, 0.72, p.ohms))
      + tag(vertical ? mx + 1.55 : mx, vertical ? my : my - 0.85, ohmText(p.ohms));
  },
  led(p, [a, k], live) {
    const base = Math.max(a.x, k.x) + 1.3, top = Math.min(a.y, k.y) - 0.35, bottom = Math.max(a.y, k.y) + 0.35;
    const h = bottom - top, cy = (top + bottom) / 2, r = h / 2 - 0.12;
    const v = live?.out[p.id];
    const power = v === 'on' ? 1 : v > 0 ? Math.max(0.3, v / 255) : 0;
    // 두 다리의 구멍 열이 같으면 긴 다리에 꺾임을 넣어 길이 차이를 남긴다
    const long = a.x < k.x ? `M${a.x} ${a.y}H${base}` : `M${a.x} ${a.y}h.3l.25-.6l.35 1.2l.25-.6H${base}`;
    const leg = d => el('path', { d, fill: 'none', stroke: '#4b5459', 'stroke-width': 0.3, 'stroke-linejoin': 'round' })
      + el('path', { d, fill: 'none', stroke: '#c6cdd1', 'stroke-width': 0.14, 'stroke-linejoin': 'round' });
    // 테두리(플랜지)는 짧은 다리 쪽이 평평하게 잘려 있다
    const cut = a.y < k.y ? [top, bottom - 0.45] : [top + 0.45, bottom];
    const body = power > 0.6 ? '#ff5a4d' : power ? '#dd3b30' : '#b3271f';
    return (power ? el('circle', { cx: base + 1.1, cy, r: 2.2, fill: '#ff3b30', opacity: 0.35 * power }) : '')
      + leg(long) + leg(`M${k.x} ${k.y}H${base}`)
      + [a, k].map(q => el('circle', { cx: q.x, cy: q.y, r: 0.22, fill: '#4b5459' })).join('')
      + el('path', { d: `M${base + 0.35} ${cy - r}h${1.7 - r}a${r} ${r} 0 0 1 0 ${2 * r}h${r - 1.7}z`, fill: body, stroke: '#6d1410', 'stroke-width': 0.1 })
      + el('rect', { x: base, y: cut[0], width: 0.4, height: cut[1] - cut[0], fill: body, stroke: '#6d1410', 'stroke-width': 0.1 })
      + tag(base + 0.9, top - 0.55, p.id);
  },
  button(p, at, live) {
    const cx = at.reduce((s, q) => s + q.x, 0) / at.length, cy = at.reduce((s, q) => s + q.y, 0) / at.length;
    const down = live?.press.includes(p.id);
    return at.map(q => lead(q.x, q.y, cx, at.length === 4 ? q.y : cy)).join('')
      + el('rect', { x: cx - 0.95, y: cy - 0.95, width: 1.9, height: 1.9, rx: 0.2, fill: '#3b4347' })
      + el('circle', { cx, cy, r: down ? 0.5 : 0.62, fill: down ? '#f2a71b' : '#cfd5d8' })
      + tag(cx, cy - 1.45, p.id);
  },
  pot(p, at, live) {
    // 다리가 아래를 향한 그림. 세로 빵판에서는 다리가 화면 왼쪽을 향하게 돌린다
    const { x, y } = at[1], angle = -135 + 270 * (live?.turn[p.id] ?? 0.5);
    return el('g', { transform: `translate(${x} ${y}) rotate(${flat ? 0 : 90})` },
      [-1, 0, 1].map(k => lead(k, 0, k, -1.1)).join('')
      + el('rect', { x: -1.5, y: -3.65, width: 3, height: 2.7, rx: 0.3, fill: '#2459b8' })
      + el('circle', { cx: 0, cy: -2.3, r: 1, fill: '#dfe3e6' })
      + el('line', { x1: 0, y1: -2.3, x2: 0, y2: -3.25, stroke: '#1d2327', 'stroke-width': 0.24, transform: `rotate(${angle} 0 -2.3)` }))
      + (flat ? tag(x, y - 4.95, `${p.id} ${ohmText(p.ohms)}`) : tag(x + 1.9, y - 2.1, `${p.id} ${ohmText(p.ohms)}`));
  },
  speaker(p, at, live) {
    const x = at[0].x + 2.3, y = (at[0].y + at[1].y) / 2, on = live?.out[p.id] === 'sound';
    return (on ? el('circle', { cx: x, cy: y, r: 2.2, fill: 'none', stroke: '#f2a71b', 'stroke-width': 0.4 }) : '')
      + at.map(q => lead(q.x, q.y, x - 1, q.y)).join('')
      + el('circle', { cx: x, cy: y, r: 1.75, fill: '#23282b' })
      + el('circle', { cx: x, cy: y, r: 0.45, fill: '#6b7378' })
      + label(at[0].x + 0.55, at[0].y - 0.55, '+', 1, { fill: '#d0342c', 'font-weight': 700 })
      + tag(x, y - 2.35, p.id);
  },
  motor(p, at, live) {
    const x = at[0].x + 2.7, y = (at[0].y + at[1].y) / 2, v = live?.out[p.id] || 0;
    const spin = v ? el('animateTransform', { attributeName: 'transform', type: 'rotate', from: `0 ${x} ${y}`, to: `${Math.sign(v) * 360} ${x} ${y}`, dur: `${(255 / Math.abs(v)).toFixed(2)}s`, repeatCount: 'indefinite' }) : '';
    return lead(at[0].x, at[0].y, x - 1.2, at[0].y, '#d0342c') + lead(at[1].x, at[1].y, x - 1.2, at[1].y, '#23282b')
      + el('rect', { x: x - 1.5, y: y - 1.7, width: 3, height: 3.4, rx: 0.6, fill: '#b9bfc3', stroke: '#7d868b', 'stroke-width': 0.1 })
      + el('g', {}, el('circle', { cx: x, cy: y, r: 1.1, fill: '#e8a33d' })
        + el('path', { d: `M${x - 1} ${y}h2M${x} ${y - 1}v2`, stroke: '#5a3d10', 'stroke-width': 0.28 })
        + el('circle', { cx: x, cy: y - 0.75, r: 0.22, fill: '#fff' }) + spin)
      + tag(x, y - 2.3, p.id);
  },
  driver(p, at, live, names) {
    const x1 = COLS.e + 0.32, x2 = COLS.f - 0.32, mid = (x1 + x2) / 2, top = at[0].y - 0.5, h = at[7].y - at[0].y + 1;
    return at.map(q => lead(q.x, q.y, q.x < mid ? x1 : x2, q.y)).join('')
      + el('rect', { x: x1, y: top, width: x2 - x1, height: h, rx: 0.15, fill: '#23282b' })
      + el('circle', { cx: mid, cy: top, r: 0.35, fill: '#f1f0ec' })
      + at.map((q, i) => label(q.x < mid ? x1 + 0.1 : x2 - 0.1, q.y, i + 1, 0.5, { 'text-anchor': q.x < mid ? 'start' : 'end' })).join('')
      + label(mid, top + h / 2, p.label || 'L293D', 0.6, { transform: `rotate(90 ${mid} ${top + h / 2})` })
      + (names ? at.map((q, i) => pinTag(q.x < mid ? x1 - 1.9 : x2 + 1.9, q.y, p.legs[i])).join('') : '')
      + tag(mid, top - 0.75, p.id);
  },
  // 강의 자료의 그림처럼 위에 12~7번, 아래에 1~6번 다리
  seg4(p, at, live) {
    const x = at[0].x - 0.8, w = at[5].x - at[0].x + 1.6, top = at[11].y + 1.9, bottom = at[0].y - 1.9;
    const cell = w / 4, cy = (top + bottom) / 2, shown = live?.out[p.id];
    const shape = { a: [-0.6, -1.3, 0.6, -1.3], b: [0.75, -1.15, 0.75, -0.15], c: [0.75, 0.15, 0.75, 1.15], d: [-0.6, 1.3, 0.6, 1.3], e: [-0.75, 0.15, -0.75, 1.15], f: [-0.75, -1.15, -0.75, -0.15], g: [-0.6, 0, 0.6, 0] };
    const digit = i => el('g', { transform: `translate(${x + cell * (i + 0.5) - 0.15} ${cy}) skewX(-6)` },
      Object.entries(shape).map(([k, [x1, y1, x2, y2]]) => el('line', { x1, y1, x2, y2, stroke: !shown ? '#1d2327' : DIGITS[shown[i]].includes(k) ? '#ff3b30' : '#d5dade', 'stroke-width': 0.28, 'stroke-linecap': 'round' })).join('')
      + el('circle', { cx: 1.2, cy: 1.3, r: 0.17, fill: shown ? '#d5dade' : '#1d2327' }));
    const under = q => q.y > cy;
    return at.map(q => lead(q.x, q.y, q.x, under(q) ? bottom : top)).join('')
      + at.map((q, i) => /^D\d/.test(p.legs[i]) ? '' : el('g', { transform: `translate(${q.x} ${q.y + (under(q) ? -1 : 1)}) rotate(90)` }, resistorBody(0, 0, 1.15, 0.55, p.ohms))).join('')
      + el('rect', { x, y: top, width: w, height: bottom - top, fill: '#fff', stroke: '#1d2327', 'stroke-width': 0.14 })
      + [1, 2, 3].map(i => el('line', { x1: x + cell * i, x2: x + cell * i, y1: top, y2: bottom, stroke: '#1d2327', 'stroke-width': 0.08 })).join('')
      + [0, 1, 2, 3].map(digit).join('')
      + at.map((q, i) => label(q.x, under(q) ? bottom - 0.42 : top + 0.42, i + 1, 0.66, { fill: '#1d2327', 'font-weight': 600, stroke: '#fff', 'stroke-width': 0.35, 'paint-order': 'stroke' })).join('')
      + tag(x + w / 2, at[11].y - 5.95, `${p.id} · ${ohmText(p.ohms)}×8`);
  },
  pir: (p, at, live) => board(p, at, 'PIR', (x, y) => el('circle', { cx: x, cy: y, r: 0.9, fill: '#e9ecee' }) + dot(x, y, live?.sense[p.id])),
  ir: (p, at, live) => board(p, at, 'IR', (x, y) => el('circle', { cx: x, cy: y - 0.6, r: 0.45, fill: '#cfe3ff' }) + el('circle', { cx: x, cy: y + 0.6, r: 0.45, fill: '#23282b' }) + dot(x, y, live?.sense[p.id])),
  ultrasonic: (p, at, live) => board(p, at, '초음파', (x, y) => [-1, 1].map(k => el('circle', { cx: x + 0.15, cy: y + k * 0.95, r: 0.75, fill: '#c3c9cd', stroke: '#5c6468', 'stroke-width': 0.18 })).join('')
    + (live ? tag(x, y, `${live.sense[p.id]}cm`) : '')),
  accel: (p, at) => board(p, at, '가속도', (x, y) => el('rect', { x: x - 0.55, y: y - 0.55, width: 1.1, height: 1.1, fill: '#23282b' })),
};
DRAW.button4 = DRAW.button;

// 4자리 7세그먼트의 다리 이름은 선을 꽂는 구멍을 비켜 바깥에, 선 위에 쓴다
const seg4Names = (p, at) => at.map((q, i) => pinTag(q.x, q.y + (i < 6 ? 1.87 : -1.87), p.legs[i])).join('');

// live: 동작을 보여 줄 때 { press, turn, sense, out: { 부품: 값 } }
// over: 선 위에 그리는 층
export const drawParts = (parts, live, names, over = false) => parts.map(p => {
  const at = p.at.map(id => points.get(id));
  if (onTop(p) !== over) return over && names && p.type === 'seg4' ? seg4Names(p, at) : '';
  const ends = p.type === 'led' ? '' : at.map(q => el('circle', { cx: q.x, cy: q.y, r: 0.25, fill: '#aeb6ba', stroke: '#5c6468', 'stroke-width': 0.07 })).join('');
  return ends + DRAW[p.type](p, at, live, names);
}).join('');

export function wirePath(a, b, i) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const bow = Math.min(1.6, len * 0.14) * (i % 2 ? 1 : -1);
  return `M${a.x} ${a.y} Q${(a.x + b.x) / 2 - dy / len * bow} ${(a.y + b.y) / 2 + dx / len * bow} ${b.x} ${b.y}`;
}

const COLORS = ['#2f6fed', '#e5484d', '#1f9d55', '#f08c00', '#8e4ec6', '#0aa2a2', '#d6409f', '#6b5138'];
export function drawWires(wires) {
  return wires.map((w, i) => {
    const [a, b] = w.ends.map(id => points.get(id)), d = wirePath(a, b, w.n), color = COLORS[w.n % COLORS.length];
    return el('g', { 'data-wire': i },
      el('path', { class: 'wire', d, stroke: '#fff', 'stroke-width': 0.46, opacity: 0.85 })
      + el('path', { class: 'wire', d, stroke: color, 'stroke-width': 0.3 })
      + [a, b].map(p => el('circle', { cx: p.x, cy: p.y, r: 0.3, fill: color, stroke: '#fff', 'stroke-width': 0.08 })).join('')
      + el('path', { class: 'wire-hit', d }));
  }).join('');
}

// 회로 판정. 화면과 무관한 순수 계산이다.
// 선과 부품을 net(전기적으로 이어진 묶음)으로 합친 뒤, 문제의 상태마다 전압과 전류를 실제로 푼다.

export const ROWS = 30;
const RAILS = { '5V': 5, '3V3': 3.3, GND: 0, VIN: 9 };
const PIN_OHMS = 25, PULLUP_OHMS = 35000, LED_DROP = 1.8, LED_OHMS = 10, SPEAKER_OHMS = 42, MOTOR_OHMS = 30;
const LED_ON = 0.0015, LED_BURN = 0.03, PIN_MAX = 0.04, SPEAKER_ON = 0.005, MOTOR_ON = 0.005;

// 부품 종류와 다리 이름. step: at에 구멍 하나만 적었을 때 아래로 몇 줄씩 띄워 꽂는지
export const PARTS = {
  resistor: { legs: ['한쪽', '반대쪽'] },
  led: { legs: ['긴', '짧은'] },
  button: { legs: ['한쪽', '반대쪽'] },
  // 위 둘끼리, 아래 둘끼리 늘 이어져 있다
  button4: { legs: ['왼쪽 위', '오른쪽 위', '왼쪽 아래', '오른쪽 아래'] },
  pot: { legs: ['한쪽 끝', '가운데', '반대쪽 끝'], step: 1 },
  speaker: { legs: ['+', '-'], step: 2 },
  motor: { legs: ['한쪽', '반대쪽'], step: 2 },
  // 아래 둘은 홈을 건너 꽂는 부품: 왼쪽 열을 내려갔다가 오른쪽 열을 올라오는 순서가 다리 번호다
  driver: { legs: ['EN1', 'IN1', 'OUT1', 'GND', 'GND', 'OUT2', 'IN2', 'VCC2', 'EN2', 'IN3', 'OUT3', 'GND', 'GND', 'OUT4', 'IN4', 'VCC1'], across: 'f' },
  seg7: { legs: ['e', 'd', 'COM', 'c', 'dp', 'b', 'a', 'COM', 'f', 'g'], across: 'h' },
  // 센서 모듈: 다리 순서는 문제 파일의 legs로 바꿀 수 있다. need는 전원 다리의 최저 전압
  pir: { legs: ['VCC', 'OUT', 'GND'], step: 1, need: { VCC: 4.5 } },
  ir: { legs: ['VCC', 'GND', 'OUT'], step: 1, need: { VCC: 3.2 } },
  ultrasonic: { legs: ['VCC', 'TRIG', 'ECHO', 'GND'], step: 1, need: { VCC: 4.5 } },
  accel: { legs: ['GND', 'VCC', 'SDA', 'SCL'], step: 1, need: { VCC: 3.2 } },
};
PARTS.driver.need = { VCC1: 4.5, VCC2: 4.5 };
const DIGITS = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '': '' };
export const segmentsOf = (part, value) => part.digits?.[value] ?? DIGITS[value];

export const isButton = p => p.type === 'button' || p.type === 'button4';
const buttonSides = p => p.type === 'button4' ? [p.at[0], p.at[2]] : p.at;
const hole = (p, leg) => p.at[p.legs.indexOf(leg)];
const ofType = (problem, type) => problem.parts.filter(p => p.type === type);
// 숫자로 끝나는 부품 이름 뒤의 이/가
const iga = id => id + (/[2459]$/.test(id) ? '가' : '이');

export function normalize(id) {
  id = String(id).trim();
  if (/^\d+$/.test(id)) id = 'D' + id;
  const m = /^D(\d+)$/.exec(id);
  return m && +m[1] >= 54 ? 'A' + (m[1] - 54) : id;
}

// 구멍이나 핀이 선 없이도 속해 있는 net
export function internalNet(id) {
  let m = /^([a-j])(\d+)$/.exec(id);
  if (m) return `row${m[2]}${m[1] <= 'e' ? 'L' : 'R'}`;
  m = /^([LR][+-])\d+$/.exec(id);
  if (m) return m[1];
  return id.replace(/^(5V|GND)\.\d$/, '$1');
}

export function pinName(id) {
  if (/^D\d+$/.test(id)) return `${id.slice(1)}번`;
  if (/^A\d+$/.test(id)) return `${id}(${+id.slice(1) + 54}번)`;
  return { '3V3': '3.3V', VIN: 'Vin' }[id] || internalNet(id);
}

export function legName(part, i) {
  if (part.type === 'driver' || part.type === 'seg7') return `${i + 1}번 다리 ${part.legs[i]}`;
  return `${part.legs[i]} 다리`;
}

function makeNets(parts, wires, press) {
  const up = {};
  const find = n => {
    up[n] ??= n;
    while (up[n] !== n) n = up[n];
    return n;
  };
  const root = id => find(internalNet(id));
  const join = (a, b) => { up[root(a)] = root(b); };
  for (const w of wires) join(w[0], w[1]);
  for (const p of parts) {
    if (p.type === 'button4') { join(p.at[0], p.at[1]); join(p.at[2], p.at[3]); }
    if (isButton(p) && press.includes(p.id)) join(...buttonSides(p));
    // 칩 안에서 이어진 같은 이름의 다리
    const inside = { driver: 'GND', seg7: 'COM' }[p.type];
    if (inside) {
      const same = p.at.filter((_, i) => p.legs[i] === inside);
      same.forEach(h => join(same[0], h));
    }
  }
  return root;
}

function solveLinear(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    [b[c], b[piv]] = [b[piv], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}

// 전원 다리에 이어진 전압. 전원에 이어지지 않았으면 null
function railVolt(root, id) {
  const r = Object.keys(RAILS).find(v => root(v) === root(id));
  return r ? RAILS[r] : null;
}
function isPowered(root, p) {
  return railVolt(root, hole(p, 'GND')) === 0
    && Object.entries(PARTS[p.type].need).every(([leg, min]) => (railVolt(root, hole(p, leg)) ?? 0) >= min);
}

// 칩과 센서가 내보내는 전압 [구멍, 전압, 내부 저항]
function outputs(p, sense, V, root) {
  if (!PARTS[p.type].need || !isPowered(root, p)) return [];
  const high = leg => V(root(hole(p, leg))) > 2.3;
  switch (p.type) {
    case 'pir': return [[hole(p, 'OUT'), sense ? 3.3 : 0, 1000]];
    case 'ir': return [[hole(p, 'OUT'), sense ? 0 : 5, 1000]];           // 물체가 있으면 LOW
    case 'ultrasonic': return [[hole(p, 'ECHO'), high('TRIG') ? 0 : 5, 1000]]; // TRIG 펄스가 끝나면 ECHO가 HIGH
    case 'driver': {
      const supply = railVolt(root, hole(p, 'VCC2'));
      return [['EN1', 'IN1', 'OUT1'], ['EN1', 'IN2', 'OUT2'], ['EN2', 'IN3', 'OUT3'], ['EN2', 'IN4', 'OUT4']]
        .filter(([en]) => high(en)).map(([, i, o]) => [hole(p, o), high(i) ? supply - 1.2 : 1, 2]);
    }
  }
  return [];
}

// levels: 출력 핀마다 1(HIGH) 또는 0(LOW)
// leak: 떠 있는 net이 끌려가는 전압. 0과 5로 두 번 풀어 값이 달라지면 floating이다.
function solve(problem, root, s, levels, leak, opt) {
  const fixed = {};
  for (const [r, v] of Object.entries(RAILS)) fixed[root(r)] = v;
  const index = {};
  const touch = id => {
    const n = root(id);
    if (!(n in fixed)) index[n] ??= Object.keys(index).length;
  };
  problem.parts.forEach(p => p.at.forEach(touch));
  Object.keys(problem.pins).forEach(touch);

  const diodes = [];
  for (const p of problem.parts) {
    if (p.type === 'led') {
      const [a, k] = p.id === opt.flipped ? [p.at[1], p.at[0]] : p.at;
      diodes.push({ id: p.id, a: root(a), k: root(k), on: false });
    }
    if (p.type === 'seg7') {
      const com = root(hole(p, 'COM'));
      p.legs.forEach((leg, i) => {
        if (leg === 'COM') return;
        const seg = root(p.at[i]);
        diodes.push({ id: `${p.id}.${leg}`, a: p.common === 'anode' ? com : seg, k: p.common === 'anode' ? seg : com, on: false });
      });
    }
  }
  const size = Object.keys(index).length;
  let volts = Array(size).fill(0), drive = [], last = '';
  const V = n => n in fixed ? fixed[n] : volts[index[n]];

  for (let pass = 0; pass < 60; pass++) {
    const A = Array.from({ length: size }, () => Array(size).fill(0));
    const b = Array(size).fill(0);
    // n과 m 사이의 저항. drop은 n에서 m으로 갈 때 먼저 떨어지는 전압(LED)
    const link = (n, m, ohms, drop = 0) => {
      if (n === m) return;
      const g = 1 / ohms;
      for (const [x, y, d] of [[n, m, drop], [m, n, -drop]]) {
        if (x in fixed) continue;
        A[index[x]][index[x]] += g;
        b[index[x]] += g * d;
        if (y in fixed) b[index[x]] += g * fixed[y];
        else A[index[x]][index[y]] -= g;
      }
    };
    const pull = (n, volt, ohms) => {
      if (n in fixed) return;
      A[index[n]][index[n]] += 1 / ohms;
      b[index[n]] += volt / ohms;
    };
    for (const n in index) pull(n, leak, 1e9);
    for (const p of problem.parts) {
      const [x, y, z] = p.at.map(root);
      if (p.type === 'resistor') link(x, y, p.ohms);
      if (p.type === 'speaker') link(x, y, SPEAKER_OHMS);
      if (p.type === 'motor') link(x, y, MOTOR_OHMS);
      if (p.type === 'pot') {
        const t = opt.mirror?.includes(p.id) ? 1 - s.turn[p.id] : s.turn[p.id];
        link(x, y, Math.max(1, p.ohms * t));
        link(y, z, Math.max(1, p.ohms * (1 - t)));
      }
    }
    for (const [pin, mode] of Object.entries(problem.pins)) {
      if (mode === 'OUTPUT') pull(root(pin), levels[pin] * 5, PIN_OHMS);
      if (mode === 'INPUT_PULLUP') pull(root(pin), 5, PULLUP_OHMS);
    }
    for (const [h, volt, ohms] of drive) pull(root(h), volt, ohms);
    for (const d of diodes) if (d.on) link(d.a, d.k, LED_OHMS, LED_DROP);
    volts = solveLinear(A, b);
    for (const d of diodes) d.on = V(d.a) - V(d.k) > LED_DROP;
    drive = problem.parts.flatMap(p => outputs(p, s.sense[p.id], V, root));
    const now = JSON.stringify([diodes.map(d => d.on), drive]);
    if (now === last) break;
    last = now;
  }
  const amps = {};
  for (const d of diodes) amps[d.id] = d.on ? (V(d.a) - V(d.k) - LED_DROP) / LED_OHMS : 0;
  for (const p of problem.parts) {
    const ohms = { speaker: SPEAKER_OHMS, motor: MOTOR_OHMS }[p.type];
    if (ohms) amps[p.id] = (V(root(p.at[0])) - V(root(p.at[1]))) / ohms;
  }
  return { amps, volt: id => V(root(id)) };
}

// 핀이 HIGH인 시간의 비율
const duty = v => v === 'HIGH' ? 1 : v === 'LOW' ? 0 : typeof v === 'number' ? v / 255 : 0.5;
const isOn = v => v === 'on' || v > 0;

// 한 상태를 푼다. analogWrite, tone, 펄스는 HIGH인 때와 LOW인 때로 나눠 푼다.
function runState(problem, wires, s, opt = {}) {
  const root = makeNets(problem.parts, wires, s.press);
  const cuts = [...new Set([0, 1, ...Object.values(s.write).map(duty)])].sort((a, b) => a - b);
  const phases = cuts.slice(1).map((end, i) => {
    const levels = Object.fromEntries(Object.entries(s.write).map(([p, v]) => [p, duty(v) >= end ? 1 : 0]));
    return { weight: end - cuts[i], levels, low: solve(problem, root, s, levels, 0, opt), high: solve(problem, root, s, levels, 5, opt) };
  });
  const read = {};
  for (const [pin, want] of Object.entries(s.read)) {
    const seen = phases.map(({ low, high }) => {
      const v = low.volt(pin);
      if (Math.abs(v - high.volt(pin)) > 0.5) return 'FLOAT';
      if (typeof want === 'number') return Math.round(Math.min(5, v) / 5 * 1023);
      return v >= 3 ? 'HIGH' : v <= 1.5 ? 'LOW' : 'MID';
    });
    read[pin] = seen.includes('FLOAT') ? 'FLOAT' : want === 'PULSE' && seen.includes('HIGH') && seen.includes('LOW') ? 'PULSE' : seen[0];
  }
  const amps = {};
  for (const id in phases[0].low.amps) amps[id] = phases.map(p => p.low.amps[id]).reduce((a, b) => Math.abs(b) > Math.abs(a) ? b : a);
  return { s, root, phases, read, amps };
}
const readOk = (got, want) => typeof want === 'number' ? typeof got === 'number' && Math.abs(got - want) <= 40 : got === want;

// net에서 저항만 거쳐 닿는 아두이노 핀과 전원
function reach(problem, root, start) {
  const pins = Object.keys(RAILS);
  for (let i = 0; i < 54; i++) pins.push('D' + i);
  for (let i = 0; i < 16; i++) pins.push('A' + i);
  const at = {};
  for (const p of pins) (at[root(p)] ??= []).push(p);
  const seen = new Set([root(start)]), found = new Set();
  for (const n of seen) {
    const here = at[n] || [];
    here.forEach(p => found.add(p));
    if (here.length) continue;
    for (const r of ofType(problem, 'resistor')) {
      const [x, y] = r.at.map(root);
      if (x === n) seen.add(y);
      if (y === n) seen.add(x);
    }
  }
  return found;
}

const onlyPins = set => [...set].filter(p => /^[DA]\d+$/.test(p));

export function stateName(problem, s) {
  if (s.name) return s.name;
  const words = [];
  for (const [id, t] of Object.entries(s.turn)) words.push(`${id} ${Math.round(t * 100)}%`);
  for (const [id, v] of Object.entries(s.sense)) {
    const type = problem.parts.find(p => p.id === id)?.type;
    words.push({ pir: v ? '움직임 있음' : '움직임 없음', ir: v ? '물체 있음' : '물체 없음', ultrasonic: `${v}cm` }[type] || `${id} ${v}`);
  }
  if (problem.parts.some(isButton)) words.push(s.press.length ? '누름' : '안 누름');
  return words.join(' · ') || Object.entries(s.write).map(([p, v]) => `${pinName(p)} ${v}`).join(' · ');
}

// 가변저항은 양 끝을 바꿔 꽂으면 도는 방향만 반대가 되므로 둘 다 정답이다
export function grade(problem, wires) {
  let best = gradeOne(problem, wires, []);
  for (const p of ofType(problem, 'pot')) {
    if (best.ok) break;
    const other = gradeOne(problem, wires, [p.id]);
    if (other.errors.length < best.errors.length) best = other;
  }
  return best;
}

function gradeOne(problem, wires, mirror) {
  const errors = [];
  const add = (kind, text) => { if (!errors.some(e => e.text === text)) errors.push({ kind, text }); };
  const done = () => ({ ok: !errors.length, errors });
  if (!wires.length) { add('empty', '선 없음'); return done(); }

  // 1. 단락과 전원
  const rest = makeNets(problem.parts, wires, []);
  const railPairs = [['5V', 'GND'], ['3V3', 'GND'], ['VIN', 'GND'], ['5V', '3V3'], ['VIN', '5V'], ['VIN', '3V3']];
  for (const [a, b] of railPairs) {
    if (rest(a) === rest(b)) add('short', `${pinName(a)}-${pinName(b)} 단락`);
  }
  if (errors.length) return done();
  if (wires.flat().includes('VIN')) {
    const motorPower = ofType(problem, 'driver').map(p => hole(p, 'VCC2'));
    const others = [...problem.parts.flatMap(p => p.at), ...Object.keys(problem.pins)].filter(h => !motorPower.includes(h));
    if (!motorPower.some(h => rest(h) === rest('VIN')) || others.some(h => rest(h) === rest('VIN'))) {
      add('vin', 'Vin 말고 5V');
    }
  }
  for (const p of problem.parts) {
    if (PARTS[p.type].need && railVolt(rest, hole(p, 'GND')) > 0) {
      add('reverse-power', `${p.id} 전원 반대`);
    }
  }
  if (errors.length) return done();
  for (const s of problem.states) {
    const root = makeNets(problem.parts, wires, s.press);
    for (const [a, b] of railPairs) {
      if (root(a) === root(b)) add('short', `누르면 ${pinName(a)}-${pinName(b)} 단락`);
    }
  }
  if (errors.length) return done();

  for (const p of problem.parts) if (PARTS[p.type].need) checkPower(p, rest, add);

  // 2. 상태마다 풀기
  const opt = { mirror };
  const runs = problem.states.map(s => runState(problem, wires, s, opt));
  const c = { problem, wires, runs, rest, add, opt, plan: makeNets(problem.parts, problem.solution, []) };

  for (const p of ofType(problem, 'led')) checkLed(c, p);
  for (const p of ofType(problem, 'seg7')) checkSeg7(c, p);
  for (const p of ofType(problem, 'speaker')) checkSpeaker(c, p);
  for (const p of ofType(problem, 'motor')) checkMotor(c, p);
  if (!errors.some(e => ['no-resistor', 'motor-direct'].includes(e.kind))) checkPinLoad(c, errors);
  for (const [pin, mode] of Object.entries(problem.pins)) {
    if (mode === 'SDA' || mode === 'SCL') checkBus(c, pin, mode);
    else if (mode !== 'OUTPUT') checkRead(c, pin);
  }
  if (!errors.length) {
    for (const pin of Object.keys(problem.pins)) if (!wires.flat().includes(pin)) add('pin-unused', `${pinName(pin)} 연결 없음`);
  }

  // 레일을 썼는데 아두이노와 잇지 않은 경우. 다른 문제가 있을 때만 원인으로 먼저 알린다.
  if (errors.length) {
    const dead = ['L+', 'L-', 'R+', 'R-'].filter(r => wires.flat().some(h => h.startsWith(r)) && railVolt(rest, r + '1') === null);
    for (const r of dead) {
      errors.unshift({ kind: 'rail-dead', text: `${r[0] === 'L' ? '왼쪽' : '오른쪽'} ${r[1]} 레일 전원 없음` });
    }
  }
  return done();
}

function checkPinLoad({ problem, runs }, errors) {
  for (const { phases } of runs) {
    for (const { levels, low } of phases) {
      for (const [pin, level] of Object.entries(levels)) {
        if (Math.abs(level * 5 - low.volt(pin)) / PIN_OHMS <= PIN_MAX || errors.some(e => e.pin === pin)) continue;
        errors.unshift({ kind: 'pin-short', pin, text: `${pinName(pin)} 출력 단락` });
      }
    }
  }
}

function checkPower(p, root, add) {
  for (const [leg, min] of Object.entries(PARTS[p.type].need)) {
    const v = railVolt(root, hole(p, leg));
    if (v === null) add('power', `${p.id} ${leg} 연결 없음`);
    else if (v < min) add('power', `${p.id} ${leg}에 5V 필요`);
  }
  if (railVolt(root, hole(p, 'GND')) === null) add('power', `${p.id} GND 연결 없음`);
}

const wrongPin = (who, got, want) => `${who} 핀 틀림: ${pinName(got)} (정답 ${pinName(want)})`;

// 다리 하나가 코드의 핀과 바로 이어졌는지 보고, 아니면 이유를 알린다. 맞으면 true
function checkLeg({ problem, rest, add }, p, leg, pin) {
  const h = hole(p, leg);
  if (rest(h) === rest(pin)) return true;
  const other = onlyPins(reach(problem, rest, h));
  if (other.length) add('wrong-pin', wrongPin(`${p.id} ${leg}`, other[0], pin));
  else add('leg-open', `${p.id} ${leg} – ${pinName(pin)} 끊김`);
  return false;
}

function checkLed({ problem, wires, runs, add, opt }, led) {
  const name = led.id;
  if (runs.some(r => r.amps[name] > LED_BURN)) {
    add('no-resistor', `${name} 저항 없음`);
  }
  const judged = runs.filter(r => name in r.s.expect);
  const wrong = judged.filter(r => (r.amps[name] >= LED_ON) !== isOn(r.s.expect[name]));
  if (!wrong.length) return;

  // 이 LED와 같은 박자로 움직이는 출력 핀이 코드가 쓰는 핀이다
  const outs = Object.keys(problem.pins).filter(p => problem.pins[p] === 'OUTPUT');
  const driver = outs.find(p => judged.every(r => duty(r.s.write[p]) > 0 === isOn(r.s.expect[name])));
  const { root, s } = wrong[0];
  const [long, short] = led.at;
  const plus = reach(problem, root, long), minus = reach(problem, root, short);

  if (root(long) === root(short)) {
    return add('led-bypass', `${name} 두 다리 합선`);
  }
  const pins = onlyPins(new Set([...plus, ...minus]));
  if (driver && pins.length && !pins.includes(driver)) {
    return add('wrong-pin', wrongPin(name, pins[0], driver));
  }
  const shouldBeOn = wrong.find(r => isOn(r.s.expect[name]));
  if (shouldBeOn) {
    const amps = runState(problem, wires, shouldBeOn.s, { ...opt, flipped: name }).amps[name];
    if (shouldBeOn.amps[name] < 1e-5 && amps > 1e-5) {
      add('reversed', `${name} 방향 반대`);
      if (amps > LED_BURN) add('no-resistor', `${name} 저항 없음`);
      return;
    }
    if (shouldBeOn.amps[name] > 1e-5) {
      return add('dim', `${name} 저항 너무 큼`);
    }
  }
  if (!pins.length) {
    if (plus.has('5V') || plus.has('3V3')) return add('led-always', `${name} 전원에 직결`);
    return add('led-open', `${name} 출력 핀 연결 없음`);
  }
  if (shouldBeOn && !minus.has('GND') && !plus.has('GND')) {
    return add('led-open', `${name} GND 연결 없음`);
  }
  if (shouldBeOn && !minus.size) return add('led-open', `${name} 짧은 다리 연결 없음`);
  if (shouldBeOn && !plus.size) return add('led-open', `${name} 긴 다리 연결 없음`);
  add('led-wrong', `${stateName(problem, s)}: ${name} ${isOn(s.expect[name]) ? '안 켜짐' : '안 꺼짐'}`);
}

function checkSeg7({ problem, runs, rest, add }, p) {
  const segs = [...'abcdefg'];
  const anode = p.common === 'anode';
  const rail = anode ? '5V' : 'GND', kind = anode ? '공통 양극' : '공통 음극';
  if (runs.some(r => segs.some(x => r.amps[`${p.id}.${x}`] > LED_BURN))) {
    add('no-resistor', `${p.id} 저항 없음`);
  }
  const judged = runs.filter(r => p.id in r.s.expect);
  const lit = (r, x) => r.amps[`${p.id}.${x}`] >= LED_ON;
  const want = (r, x) => segmentsOf(p, r.s.expect[p.id]).includes(x);
  const wrong = judged.filter(r => segs.some(x => lit(r, x) !== want(r, x)));
  if (!wrong.length) return;

  const com = reach(problem, rest, hole(p, 'COM'));
  if (!com.has(rail) || com.has(anode ? 'GND' : '5V')) return add('common', `${p.id} COM은 ${rail} (${kind})`);

  const outs = Object.keys(problem.pins).filter(x => problem.pins[x] === 'OUTPUT');
  const open = [];
  let mixed = 0;
  for (const x of segs) {
    const pin = outs.find(o => judged.every(r => (duty(r.s.write[o]) > 0) !== anode === want(r, x)));
    const got = onlyPins(reach(problem, rest, hole(p, x)));
    if (!got.length) open.push(x);
    else if (pin && !got.includes(pin) && mixed++ < 2) add('wrong-pin', wrongPin(`${p.id} ${x}`, got[0], pin));
  }
  if (mixed > 2) add('wrong-pin', `틀린 칸 ${mixed - 2}개 더`);
  if (open.length) add('leg-open', `${p.id} ${open.join(', ')} 연결 없음`);
  if (!mixed && !open.length) {
    const r = wrong[0], weak = segs.some(x => want(r, x) && r.amps[`${p.id}.${x}`] > 1e-5 && !lit(r, x));
    add(weak ? 'dim' : 'segment', weak ? `${p.id} 저항 너무 큼` : `${stateName(problem, r.s)}: ${p.id} ${r.s.expect[p.id]} 안 나옴`);
  }
}

function checkSpeaker({ problem, runs, rest, add }, p) {
  const pin = Object.keys(problem.pins).find(x => runs.some(r => r.s.write[x] === 'TONE'));
  if (runs.some(r => Math.abs(r.amps[p.id]) > PIN_MAX)) {
    add('no-resistor', `${p.id} 저항 없음`);
  }
  const swing = r => {
    const i = r.phases.map(x => x.low.amps[p.id]);
    return Math.max(...i) - Math.min(...i);
  };
  const wrong = runs.filter(r => p.id in r.s.expect && (swing(r) >= SPEAKER_ON) !== (r.s.expect[p.id] === 'sound'));
  const [plus, minus] = p.at.map(h => reach(problem, rest, h));
  if (!wrong.length) {
    if (minus.has(pin)) add('reversed', `${p.id} 방향 반대`);
    return;
  }
  const pins = onlyPins(new Set([...plus, ...minus]));
  if (rest(p.at[0]) === rest(p.at[1])) return add('bypass', `${p.id} 두 다리 합선`);
  if (pins.length && !pins.includes(pin)) return add('wrong-pin', wrongPin(p.id, pins[0], pin));
  if (!pins.length) return add('leg-open', `${p.id} ${pinName(pin)} 연결 없음`);
  if (!plus.has('GND') && !minus.has('GND')) return add('leg-open', `${p.id} GND 연결 없음`);
  add('quiet', `${p.id} 저항 너무 큼`);
}

function checkMotor(c, m) {
  const { problem, runs, rest, add, plan } = c;
  const judged = runs.filter(r => m.id in r.s.expect);
  // 모터의 두 선은 바꿔 꽂아도 되므로, 방향은 전체가 한꺼번에 뒤집힌 것까지 정답으로 본다
  const turns = leak => judged.map(r => {
    const i = r.phases.reduce((sum, x) => sum + x.weight * x[leak].amps[m.id], 0);
    return Math.abs(i) < MOTOR_ON ? 0 : Math.sign(i);
  });
  const want = judged.map(r => Math.sign(r.s.expect[m.id]));
  const same = got => [1, -1].some(f => got.every((g, i) => g === want[i] * f || (!g && !want[i])));
  if (same(turns('low')) && same(turns('high'))) return;

  if (m.at.some(h => onlyPins(reach(problem, rest, h)).length)) {
    return add('motor-direct', `${m.id} 핀에 직결 (드라이버 필요)`);
  }
  const ic = ofType(problem, 'driver')[0];
  if (!ic) return add('motor', `${m.id} 동작 틀림`);
  const outOf = h => ic.legs.find((leg, i) => leg.startsWith('OUT') && rest(ic.at[i]) === rest(h));
  const outs = m.at.map(outOf).sort();
  const side = [['OUT1', 'OUT2'], ['OUT3', 'OUT4']].findIndex(x => x.join() === outs.join());
  if (side < 0) return add('motor-open', `${m.id} 두 선은 ${ic.id} OUT1·OUT2`);
  if (!isPowered(rest, ic)) return;

  // 예시 정답에서 EN과 IN에 이어진 핀이 코드의 역할이다
  const planned = leg => Object.keys(problem.pins).find(x => plan(x) === plan(hole(ic, leg)));
  const [en, a, b] = side ? ['EN2', 'IN3', 'IN4'] : ['EN1', 'IN1', 'IN2'];
  const used = ['EN1', 'IN1', 'IN2'].some(planned) ? ['EN1', 'IN1', 'IN2'] : ['EN2', 'IN3', 'IN4'];
  const [enPin, ...inPins] = used.map(planned);
  const on = leg => onlyPins(reach(problem, rest, hole(ic, leg)));
  if (enPin && railVolt(rest, hole(ic, en)) !== 5 && !on(en).includes(enPin)) checkLeg(c, ic, en, enPin);
  const free = inPins.filter(x => ![a, b].some(leg => on(leg).includes(x)));
  for (const leg of [a, b]) {
    const got = on(leg);
    if (got.some(x => inPins.includes(x))) continue;
    add(got.length ? 'wrong-pin' : 'leg-open', got.length
      ? `${ic.id} ${leg} 핀 틀림: ${pinName(got[0])} (정답 ${inPins.map(pinName).join('·')})`
      : `${ic.id} ${leg} – ${pinName(free[0] || inPins[0])} 끊김`);
    free.shift();
  }
  if (a && !free.length && on(en).includes(enPin)) {
    const i = judged.findIndex((r, n) => turns('low')[n] === 0 !== (want[n] === 0));
    if (i >= 0 && [a, b].every(leg => on(leg).some(x => inPins.includes(x)))) add('motor', `${stateName(problem, judged[i].s)}: ${m.id} ${want[i] ? '안 돎' : '안 멈춤'}`);
  }
}

function checkBus(c, pin, mode) {
  const p = ofType(c.problem, 'accel')[0];
  const other = mode === 'SDA' ? 'SCL' : 'SDA';
  const twin = Object.keys(c.problem.pins).find(x => c.problem.pins[x] === other);
  if (c.rest(hole(p, mode)) === c.rest(twin) && c.rest(hole(p, other)) === c.rest(pin)) {
    return c.add('swapped', `${p.id} SDA·SCL 뒤바뀜`);
  }
  checkLeg(c, p, mode, pin);
}

function checkRead(c, pin) {
  const { problem, runs, rest, add } = c;
  const mine = runs.filter(r => pin in r.s.read);
  const wrong = mine.filter(r => !readOk(r.read[pin], r.s.read[pin]));
  if (!wrong.length) return;
  const P = pinName(pin);

  // 이 핀의 값을 바꾸는 버튼과, 그 버튼만 다른 두 상태
  let btn, up, down;
  for (const b of problem.parts.filter(isButton)) {
    for (const r of mine.filter(r => r.s.press.includes(b.id))) {
      const others = r.s.press.filter(x => x !== b.id);
      const q = mine.find(q => q.s.press.length === others.length && others.every(x => q.s.press.includes(x)) && q.s.read[pin] !== r.s.read[pin]);
      if (q) { btn = b; up = q; down = r; }
    }
    if (btn) break;
  }
  if (!btn) return checkSensor(c, pin, wrong[0]);

  const sides = buttonSides(btn);
  const near = sides.map(x => reach(problem, rest, x));
  const railOf = v => v === 'HIGH' ? '5V' : 'GND';
  const want = railOf(down.s.read[pin]), pull = railOf(up.s.read[pin]);
  const pullName = pull === '5V' ? '풀업' : '풀다운';

  if (rest(sides[0]) === rest(sides[1])) {
    return add('button-bypass', `${btn.id} 두 다리 합선`);
  }
  if (!near.some(n => n.has(pin))) {
    const other = onlyPins(new Set([...near[0], ...near[1]])).filter(p => problem.pins[p] !== 'OUTPUT');
    if (other.length) return add('wrong-pin', wrongPin(btn.id, other[0], pin));
    return add('button-open', `${btn.id} ${P} 연결 없음`);
  }
  if (up.read[pin] === down.s.read[pin] && down.read[pin] === up.s.read[pin]) {
    return add('inverted', '풀업/풀다운 뒤바뀜');
  }
  if (rest(pin) === rest(want)) {
    return add('pin-tied', `${P} ${want}에 직결`);
  }
  if (up.read[pin] === 'FLOAT') {
    add('floating', `${P} floating: ${pullName} 저항 필요`);
  } else if (up.read[pin] !== up.s.read[pin]) {
    add('pull', up.read[pin] === 'MID'
      ? `${P} 전압 어중간 (5V·GND 둘 다 연결)`
      : `안 눌러도 ${up.read[pin]} (${pullName} 필요)`);
  }
  if (down.read[pin] !== down.s.read[pin]) {
    const opposite = near.some(n => !n.has(pin) && n.has(pull));
    add('button-rail', opposite
      ? `${btn.id} 반대쪽은 ${want}`
      : `${btn.id} ${want} 연결 없음`);
  }
}

// 예시 정답에서 이 핀에 이어진 가변저항이나 센서를 찾아 왜 못 읽는지 알린다
function checkSensor(c, pin, run) {
  const { problem, rest, add, plan } = c;
  const P = pinName(pin);
  const signal = { pot: '가운데', pir: 'OUT', ir: 'OUT', ultrasonic: 'ECHO' };
  const p = problem.parts.find(x => signal[x.type] && plan(hole(x, signal[x.type])) === plan(pin));
  if (!p) return add('read', `${stateName(problem, run.s)}: ${P} ${run.s.read[pin]} 아님`);

  if (p.type === 'pot') {
    const [x, mid, y] = p.at;
    if (rest(mid) !== rest(pin) && [x, y].some(h => rest(h) === rest(pin))) {
      return add('pot-end', `${p.id} 끝 다리 말고 가운데를 ${P}에`);
    }
    if (!checkLeg(c, p, '가운데', pin)) return;
    const ends = [x, y].map(h => railVolt(rest, h));
    if (ends.includes(5) && ends.includes(0)) return add('read', `${P}에 다른 것도 연결`);
    const lack = [[5, '5V'], [0, 'GND']].filter(([v]) => !ends.includes(v)).map(([, n]) => n);
    return add('pot-rail', lack.length === 2 ? `${p.id} 양 끝은 5V·GND` : `${p.id} 끝 다리 ${lack[0]} 없음`);
  }
  if (p.type === 'ultrasonic') {
    const trig = Object.keys(problem.pins).find(x => plan(x) === plan(hole(p, 'TRIG')));
    if (rest(hole(p, 'TRIG')) === rest(pin) && rest(hole(p, 'ECHO')) === rest(trig)) {
      return add('swapped', `${p.id} TRIG·ECHO 뒤바뀜`);
    }
    const ok = checkLeg(c, p, 'TRIG', trig);
    if (!checkLeg(c, p, 'ECHO', pin) || !ok) return;
  } else if (!checkLeg(c, p, 'OUT', pin)) return;
  if (isPowered(rest, p)) add('read', `${stateName(problem, run.s)}: ${P} ${run.s.read[pin]} 아님`);
}

// at에 첫 구멍만 적은 부품의 나머지 다리 위치
function spread(part, n) {
  if (Array.isArray(part.at)) return part.at.map(normalize);
  const m = /^([a-j])(\d+)$/.exec(part.at || ''), spec = PARTS[part.type];
  if (!m || !spec) return [];
  const row = +m[2];
  if (spec.across) return Array.from({ length: n }, (_, i) => i < n / 2 ? m[1] + (row + i) : spec.across + (row + n - 1 - i));
  return Array.from({ length: n }, (_, i) => m[1] + (row + i * (spec.step || 1)));
}

// 문제 파일을 읽어 빈 칸을 채우고, 잘못 적은 곳을 errors로 돌려준다
export function loadProblem(raw, validPoint) {
  const errors = [];
  const list = (v, what) => Array.isArray(v) ? v : (errors.push(`${what} 배열이 없어요`), []);
  const groups = raw.groups || {};
  // 핀 이름을 맞추고, groups 이름에 "1101"처럼 적은 값은 핀마다 HIGH/LOW로 푼다
  const keys = o => Object.fromEntries(Object.entries(o || {}).flatMap(([k, v]) => groups[k]
    ? groups[k].map((pin, i) => [normalize(pin), typeof v === 'string' && /^[01]+$/.test(v) ? (v[i] === '1' ? 'HIGH' : 'LOW') : v])
    : [[normalize(k), v]]));
  const p = {
    ...raw,
    sketch: Array.isArray(raw.sketch) ? raw.sketch.join('\n') : raw.sketch || '',
    parts: list(raw.parts, 'parts').map(x => {
      const legs = x.legs || PARTS[x.type]?.legs || [];
      return { ...x, legs, at: spread(x, legs.length) };
    }),
    pins: keys(raw.pins),
    states: list(raw.states, 'states').map(s => ({ ...s, press: s.press || [], turn: s.turn || {}, sense: s.sense || {}, read: keys(s.read), write: keys(s.write), expect: s.expect || {} })),
    solution: list(raw.solution, 'solution').map(w => w.map(normalize)),
  };
  for (const k of ['title', 'question_en', 'question_ko']) if (!raw[k]) errors.push(`${k}이(가) 없어요`);
  const used = new Map();
  const use = (id, who) => {
    if (!validPoint(id)) errors.push(`${who}: 없는 위치 "${id}"`);
    else if (used.has(id)) errors.push(`${who}: ${id}에는 이미 ${used.get(id)}이(가) 꽂혀 있어요`);
    used.set(id, who);
  };
  const ids = new Set();
  for (const x of p.parts) {
    if (!PARTS[x.type]) { errors.push(`${x.id}: 모르는 부품 종류 "${x.type}"`); continue; }
    if (!x.id || ids.has(x.id)) errors.push(`부품 id가 없거나 겹쳐요: ${x.id}`);
    ids.add(x.id);
    if (x.at.length !== x.legs.length) errors.push(`${x.id}: at에 구멍 ${x.legs.length}개가 필요해요`);
    if (['resistor', 'pot'].includes(x.type) && !(x.ohms > 0)) errors.push(`${x.id}: ohms가 필요해요`);
    if (x.type === 'seg7' && !['anode', 'cathode'].includes(x.common)) errors.push(`${x.id}: common은 anode나 cathode여야 해요`);
    const lack = PARTS[x.type].need ? ['GND', ...Object.keys(PARTS[x.type].need)].filter(leg => !x.legs.includes(leg)) : [];
    if (lack.length) errors.push(`${x.id}: legs에 ${lack.join(', ')}가 필요해요`);
    x.at.forEach(h => use(h, x.id));
  }
  p.solution.forEach((w, i) => w.forEach(h => use(h, `solution ${i + 1}번째 선`)));
  for (const [pin, mode] of Object.entries(p.pins)) {
    if (!/^[DA]\d+$/.test(pin) || !validPoint(pin)) errors.push(`pins: 없는 핀 "${pin}"`);
    if (!['OUTPUT', 'INPUT', 'INPUT_PULLUP', 'SDA', 'SCL'].includes(mode)) errors.push(`pins: ${pin}의 모드 "${mode}"`);
  }
  const within = (v, max) => typeof v === 'number' && v >= 0 && v <= max;
  const expectOk = {
    led: v => ['on', 'off'].includes(v) || within(v, 255),
    seg7: (v, x) => segmentsOf(x, v) !== undefined,
    speaker: v => ['sound', 'silent'].includes(v),
    motor: v => within(Math.abs(v), 255),
  };
  p.states.forEach((s, i) => {
    const at = `states ${i + 1}번째`;
    for (const b of s.press) if (!p.parts.some(x => x.id === b && isButton(x))) errors.push(`${at}: 버튼 "${b}"이 없어요`);
    for (const x of p.parts) {
      if (x.type === 'pot' && !within(s.turn[x.id], 1)) errors.push(`${at}: turn에 ${x.id}의 0~1 값이 필요해요`);
      if (['pir', 'ir', 'ultrasonic'].includes(x.type) && !(x.id in s.sense)) errors.push(`${at}: sense에 ${x.id}가 필요해요`);
    }
    for (const [id, v] of Object.entries(s.expect)) {
      const x = p.parts.find(x => x.id === id);
      if (!expectOk[x?.type]) errors.push(`${at}: expect에 쓸 수 없는 부품 "${id}"`);
      else if (!expectOk[x.type](v, x)) errors.push(`${at}: expect ${id}의 값 "${v}"`);
    }
    for (const [pin, mode] of Object.entries(p.pins)) {
      if (mode === 'SDA' || mode === 'SCL') continue;
      const out = mode === 'OUTPUT', v = (out ? s.write : s.read)[pin];
      const ok = ['HIGH', 'LOW', 'PULSE'].includes(v) || within(v, out ? 255 : 1023) || (out && v === 'TONE');
      if (!ok) errors.push(`${at}: ${out ? 'write' : 'read'}에 ${pin}의 값이 필요해요`);
    }
    for (const pin of [...Object.keys(s.read), ...Object.keys(s.write)]) if (!p.pins[pin]) errors.push(`${at}: ${pin}이 pins에 없어요`);
  });
  if (!errors.length) {
    const g = grade(p, p.solution);
    if (!g.ok) errors.push('solution이 채점을 통과하지 못해요: ' + g.errors.map(e => e.text).join(' / '));
  }
  return { problem: p, errors };
}

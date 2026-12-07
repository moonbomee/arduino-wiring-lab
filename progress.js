// 맞힌 문제 id를 이 브라우저에 남긴다. 저장소를 못 쓰면 이 화면에서만 기억한다
const KEY = 'wiring-lab:solved';
const POINTS = 10; // apps-script/Code.gs의 POINTS와 같아야 한다
const kept = new Set();

export function solved() {
  try { for (const id of JSON.parse(localStorage.getItem(KEY)) || []) kept.add(id); } catch {}
  return kept;
}

// 새로 들어간 것이 있으면 true
export function addSolved(ids) {
  const all = solved(), before = all.size;
  for (const id of ids) all.add(id);
  if (all.size === before) return false;
  try { localStorage.setItem(KEY, JSON.stringify([...all])); } catch {}
  return true;
}

// 점수는 저장하지 않고 맞힌 문제에서 센다
export function score(ids) {
  const done = solved();
  return { now: ids.filter(id => done.has(id)).length * POINTS, max: ids.length * POINTS };
}

// 지금 풀 문제: 목록 순서에서 아직 못 맞힌 첫 문제. 모두 맞혔으면 undefined
export function nextToSolve(ids) {
  const done = solved();
  return ids.find(id => !done.has(id));
}

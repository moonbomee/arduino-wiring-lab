// 맞힌 문제 id를 이 브라우저에 남긴다. 저장소를 못 쓰면 이 화면에서만 기억한다
const KEY = 'wiring-lab:solved';
const kept = new Set();

export function solved() {
  try { for (const id of JSON.parse(localStorage.getItem(KEY)) || []) kept.add(id); } catch {}
  return kept;
}

export function markSolved(id) {
  const all = solved().add(id);
  try { localStorage.setItem(KEY, JSON.stringify([...all])); } catch {}
}

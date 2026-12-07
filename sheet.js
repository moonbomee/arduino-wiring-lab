// 맞힌 문제를 구글 시트와 맞춘다. config.json의 sheetUrl이 비어 있으면 아무것도 보내지 않는다.
// 보내는 값은 익명 코드와 맞힌 문제 id뿐이다. 받는 쪽은 apps-script/Code.gs
import { solved, addSolved } from './progress.js?v=2';

const CODE = 'wiring-lab:code', TRIED = 'wiring-lab:tried';
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // 헷갈리는 0 1 I L O는 뺐다
const PROBLEM = /^\d{2}-\d{1,2}-[a-z0-9][a-z0-9-]{0,30}$/;
const address = fetch('config.json', { cache: 'no-store' })
  .then(r => r.json())
  .then(c => String(c.sheetUrl || '').trim())
  .catch(() => '');
let ids = [];

try { for (const old of ['wiring-lab:pc', 'wiring-lab:number']) localStorage.removeItem(old); } catch {}

// 마지막 글자는 검사 글자다. 한 글자 오타와 자리 바뀜을 서버 없이 잡는다
const sum = text => [...text].reduce((total, c, i) => total + (i + 1) * LETTERS.indexOf(c), 0) % 31;
const dashed = text => `${text.slice(0, 4)}-${text.slice(4)}`;

export function readCode(text) {
  const raw = String(text || '').normalize('NFKC').toUpperCase().replace(/[^0-9A-Z]/g, '');
  return raw.length === 8 && [...raw].every(c => LETTERS.includes(c)) && sum(raw) === 0 ? dashed(raw) : null;
}

// 코드를 저장하지 못하면 열 때마다 새 사람이 되므로 null을 주고, 보내지 않는다
function myCode(create) {
  try {
    const kept = readCode(localStorage.getItem(CODE));
    if (kept || !create) return kept;
    const random = Array.from(crypto.getRandomValues(new Uint8Array(7)), b => LETTERS[b % 31]).join('');
    localStorage.setItem(CODE, dashed(random + LETTERS[27 * sum(random) % 31]));
    return readCode(localStorage.getItem(CODE));
  } catch { return null; }
}

// 화면에 보일 코드. 시트가 꺼져 있거나 저장할 수 없으면 null
export async function sheetCode() {
  return await address ? myCode(true) : null;
}

const triedLately = () => {
  try { return Math.abs(Date.now() - Number(localStorage.getItem(TRIED))) < 60000; } catch { return false; }
};

// 아는 것을 모두 보내고 합쳐진 목록을 받는다. 실패하면 다음에 다시 보내면 된다
export async function sync({ now = false } = {}) {
  const url = await address;
  if (!url) return false;
  const list = [...solved()].filter(id => ids.includes(id) && PROBLEM.test(id)).slice(0, 100);
  const code = myCode(list.length > 0);
  if (!code || (!now && triedLately())) return false;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
  try {
    localStorage.setItem(TRIED, String(Date.now()));
    // 문자열 본문은 사전 요청(preflight) 없이 간다. Apps Script는 사전 요청에 답하지 못한다
    const response = await fetch(url, { method: 'POST', body: JSON.stringify({ v: 2, code, solved: list }), credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, signal: stop.signal });
    const reply = await response.json();
    if (!reply.ok || reply.v !== 2 || !Array.isArray(reply.solved) || myCode(false) !== code) return false;
    if (addSolved(reply.solved.filter(id => ids.includes(id)))) dispatchEvent(new Event('progress-change'));
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// 다른 기기의 코드로 이어 한다. 두 기기의 맞힌 문제는 합쳐진다
export async function useCode(text) {
  const code = readCode(text);
  if (!code) return 'bad';
  try { localStorage.setItem(CODE, code); } catch { return 'offline'; }
  return await sync({ now: true }) ? 'ok' : 'offline';
}

export function startSheet(problemIds) {
  ids = problemIds;
  addEventListener('online', () => sync({ now: true }));
  sync();
}

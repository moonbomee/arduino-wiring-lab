// 맞힌 문제를 구글 시트에 남긴다. config.json의 sheetUrl이 비어 있으면 아무것도 보내지 않는다.
// 보내는 값은 이 브라우저가 만든 무작위 id와 맞힌 문제 id뿐이다. 받는 쪽은 apps-script/Code.gs
import { solved } from './progress.js?v=1';

const ID = 'wiring-lab:pc', NUMBER = 'wiring-lab:number';
const address = fetch('config.json', { cache: 'no-store' })
  .then(r => r.json())
  .then(c => String(c.sheetUrl || '').trim())
  .catch(() => '');

// id를 저장하지 못하면 열 때마다 새 줄이 생기므로 보내지 않는다
function browserId() {
  try {
    let id = localStorage.getItem(ID);
    if (!/^pc-[0-9a-f]{32}$/.test(id)) {
      id = 'pc-' + Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(ID, id);
    }
    return id;
  } catch { return null; }
}

// 시트가 켜져 있는지와, 시트가 알려 준 이 브라우저의 번호
export async function sheetStatus() {
  const url = await address;
  let number;
  try { const kept = JSON.parse(localStorage.getItem(NUMBER)); if (kept.url === url) number = kept.number; } catch {}
  return { on: !!url, number };
}

// 열 때와 정답이 나올 때 맞힌 목록 전체를 보낸다. 실패하면 다음에 다시 보내면 된다
export async function sync() {
  const url = await address;
  const list = [...solved()];
  if (!url || !list.length) return;
  const id = browserId();
  if (!id) return;
  try {
    // 문자열 본문은 사전 요청(preflight) 없이 간다. Apps Script는 사전 요청에 답하지 못한다
    const response = await fetch(url, { method: 'POST', body: JSON.stringify({ id, solved: list }), credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true });
    const reply = await response.json();
    if (!reply.ok) return;
    localStorage.setItem(NUMBER, JSON.stringify({ url, number: reply.number }));
    dispatchEvent(new Event('sheet-number'));
  } catch {}
}

// 전체 문제 화면: 장별로 번호와 제목, 지금 문제와 맞힌 문제 표시
import { solved, score, nextToSolve } from './progress.js?v=2';
import { sheetCode, sync, useCode } from './sheet.js?v=2';

const $ = id => document.getElementById(id);
const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg><span class="sr">맞힘</span>';
const el = (tag, props) => Object.assign(document.createElement(tag), props);

export function setupList({ ids, current, numberOf, titleOf }) {
  const dialog = $('list'), links = new Map();
  let titled = false;
  // 지금 문제는 다시 읽지 않고 닫는다(그린 선이 남는다)
  const stay = e => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); dialog.close(); } };

  const groups = new Map();
  for (const id of ids) {
    const chapter = numberOf(id).split('-')[0];
    if (!groups.has(chapter)) {
      const list = el('ul');
      groups.set(chapter, list);
      $('groups').append(el('h3', { textContent: `${chapter}장` }), list);
    }
    const link = el('a', { href: '?p=' + encodeURIComponent(id) });
    link.append(el('b', { textContent: numberOf(id) }), el('span', { className: 'title' }), el('span', { className: 'mark' }));
    if (id === current) {
      link.setAttribute('aria-current', 'page');
      link.onclick = stay;
    }
    links.set(id, link);
    const item = el('li');
    item.append(link);
    groups.get(chapter).append(item);
  }

  const render = () => {
    const done = solved(), { now, max } = score(ids), next = nextToSolve(ids);
    for (const [id, link] of links) link.querySelector('.mark').innerHTML = done.has(id) ? MARK : '';
    $('score').textContent = `총점 ${now} / ${max}`;
    $('toSolve').hidden = !next;
    if (next) {
      $('toSolve').textContent = `지금 풀 문제 ${numberOf(next)}`;
      $('toSolve').href = '?p=' + encodeURIComponent(next);
      $('toSolve').onclick = next === current ? stay : null;
    }
  };
  // 안내와 코드는 기록이 켜져 있고 코드를 저장할 수 있을 때만 보인다
  const showCode = async () => {
    const code = await sheetCode();
    $('sheetNote').hidden = $('codeForm').hidden = !code;
    $('myCode').textContent = code || '';
  };
  addEventListener('progress-change', render); // 다른 기기에서 맞힌 것이 들어왔을 때

  $('codeForm').onsubmit = async e => {
    e.preventDefault();
    const button = $('codeForm').querySelector('button');
    button.disabled = true;
    $('codeStatus').textContent = '불러오는 중';
    const result = await useCode($('codeInput').value);
    button.disabled = false;
    $('codeStatus').textContent = { ok: '', bad: '코드를 다시 확인하세요', offline: '연결 안 됨 · 나중에 자동으로 이어집니다' }[result];
    if (result !== 'bad') $('codeInput').value = '';
    showCode();
    render();
  };

  $('position').disabled = false;
  $('position').onclick = () => {
    $('codeStatus').textContent = '';
    render();
    showCode();
    sync();
    dialog.showModal();
    (links.get(current) || links.values().next().value).focus();
    if (titled) return;
    titled = true;
    for (const [id, link] of links) titleOf(id).then(t => { link.querySelector('.title').textContent = t; }, () => { titled = false; });
  };
  $('listClose').onclick = () => dialog.close();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); }; // 바깥을 누르면 닫는다
}

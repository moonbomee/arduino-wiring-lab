// 전체 문제 화면: 장별로 번호와 제목, 지금 문제와 맞힌 문제 표시
import { solved } from './progress.js?v=1';
import { sheetStatus } from './sheet.js?v=1';

const $ = id => document.getElementById(id);
const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg><span class="sr">맞힘</span>';
const el = (tag, props) => Object.assign(document.createElement(tag), props);

export function setupList({ ids, current, numberOf, titleOf }) {
  const dialog = $('list'), links = new Map();
  let titled = false;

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
      // 지금 문제는 다시 읽지 않고 닫는다(그린 선이 남는다)
      link.onclick = e => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); dialog.close(); } };
    }
    links.set(id, link);
    const item = el('li');
    item.append(link);
    groups.get(chapter).append(item);
  }

  // 시트가 켜져 있을 때만 알린다
  const note = async () => {
    const { on, number } = await sheetStatus();
    $('sheetNote').hidden = !on;
    $('sheetNote').textContent = (number ? `컴퓨터 ${number} · ` : '') + '맞힌 문제는 구글 시트에 기록됩니다';
  };
  addEventListener('sheet-number', note);

  $('position').disabled = false;
  $('position').onclick = () => {
    const done = solved();
    for (const [id, link] of links) link.querySelector('.mark').innerHTML = done.has(id) ? MARK : '';
    $('solvedCount').textContent = `맞힌 문제 ${ids.filter(id => done.has(id)).length} / ${ids.length}`;
    note();
    dialog.showModal();
    (links.get(current) || links.values().next().value).focus();
    if (titled) return;
    titled = true;
    for (const [id, link] of links) titleOf(id).then(t => { link.querySelector('.title').textContent = t; }, () => { titled = false; });
  };
  $('listClose').onclick = () => dialog.close();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); }; // 바깥을 누르면 닫는다
}

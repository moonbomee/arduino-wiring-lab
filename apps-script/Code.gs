/**
 * 배선 연습 사이트의 "맞힌 문제" 기록.
 * 기록할 구글 시트에서 확장 프로그램 → Apps Script를 열어 붙여 넣는다.
 * 컴퓨터(브라우저)마다 한 줄이고, 받는 값은 무작위 id와 문제 id뿐이다.
 *
 * @OnlyCurrentDoc
 */

// 여기 적힌 문제만 받는다. 문제를 늘리면 여기에도 적고 새 버전으로 다시 배포한다
const PROBLEMS = [
  '03-1-led', '03-2-pulldown', '03-3-pullup', '03-4-input-pullup', '03-5-button-off', '03-6-button-off',
  '04-1-pot-led', '06-1-speaker', '06-2-pot-speaker', '07-1-7seg', '07-2-pot-7seg',
  '08-1-motor-pot', '08-2-motor-button', '10-1-pir', '10-2-ir', '10-3-ultrasonic', '10-4-accel',
];
const SHEET = '기록';
const FIXED = ['컴퓨터', 'id', '맞힌 개수', '마지막 기록'];
const MAX_COMPUTERS = 300; // 주소가 공개돼 있으므로 줄 수를 막아 둔다

function doPost(e) {
  let id, list;
  try {
    const body = e.postData.contents;
    if (body.length > 2000) return reply({ ok: false });
    const data = JSON.parse(body);
    id = data.id;
    list = data.solved;
  } catch (error) {
    return reply({ ok: false });
  }
  // 시트에 쓰는 값 가운데 밖에서 온 것은 id뿐이다. 이 형식이면 수식으로 읽히지 않는다
  if (typeof id !== 'string' || !/^pc-[0-9a-f]{32}$/.test(id) || !Array.isArray(list)) return reply({ ok: false });
  const got = PROBLEMS.filter(p => list.indexOf(p) >= 0);
  if (!got.length) return reply({ ok: false });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return reply({ ok: false });
  try {
    const result = record(id, got);
    SpreadsheetApp.flush();
    return reply(result);
  } finally {
    lock.releaseLock();
  }
}

// 배포 주소를 브라우저로 열었을 때 {"ok":true}가 보이면 켜진 것이다
function doGet() {
  return reply({ ok: true });
}

function record(id, got) {
  const sheet = recordSheet();
  const rows = sheet.getDataRange().getValues();
  const head = rows[0];

  const missing = PROBLEMS.filter(p => head.indexOf(p) < 0);
  if (missing.length) {
    const short = head.length + missing.length - sheet.getMaxColumns();
    if (short > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), short);
    sheet.getRange(1, head.length + 1, 1, missing.length).setValues([missing]);
    missing.forEach(p => head.push(p));
  }

  let at = rows.findIndex((row, i) => i > 0 && row[1] === id);
  let row = rows[at], number;
  if (at < 0) {
    if (rows.length - 1 >= MAX_COMPUTERS) return { ok: false };
    at = rows.length;
    row = [];
    number = 1 + rows.slice(1).reduce((max, r) => Math.max(max, Number(r[0]) || 0), 0);
    sheet.getRange(at + 1, 1, 1, 2).setValues([[number, id]]);
  } else {
    number = row[0];
  }

  // 이미 ○인 칸은 다시 쓰지 않는다. 직접 덧붙인 열은 건드리지 않는다
  let added = false;
  got.forEach(p => {
    const column = head.indexOf(p);
    if (row[column] === '○') return;
    sheet.getRange(at + 1, column + 1).setValue('○');
    row[column] = '○';
    added = true;
  });
  if (added) {
    const count = PROBLEMS.filter(p => row[head.indexOf(p)] === '○').length;
    sheet.getRange(at + 1, 3, 1, 2).setValues([[count, new Date()]]);
    sheet.getRange(at + 1, 4).setNumberFormat('yyyy-mm-dd hh:mm');
  }
  return { ok: true, number: number };
}

function recordSheet() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(SHEET);
  if (!sheet) {
    sheet = book.insertSheet(SHEET);
    sheet.appendRow(FIXED.concat(PROBLEMS));
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

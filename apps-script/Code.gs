/**
 * 배선 연습 사이트의 "맞힌 문제" 기록.
 * 기록할 구글 시트에서 확장 프로그램 → Apps Script를 열어 붙여 넣는다.
 * 쓰는 곳은 `정답` 탭뿐이다. `점수`와 `문제별`은 그 탭을 세는 수식이다.
 * 받는 값은 익명 코드와 문제 id뿐이다.
 *
 * @OnlyCurrentDoc
 */

const FACTS = '정답', SCORES = '점수', STATS = '문제별';
const POINTS = 10; // progress.js의 POINTS와 같아야 한다
const HEAD = ['코드', '문제', '기록 시각', 'v2']; // 마지막은 탭 구조의 버전. 열을 바꾸면 버전도 올린다
const MAX_CODES = 300, MAX_PROBLEMS = 100; // 주소가 공개돼 있으므로 줄 수를 막아 둔다

// 시트에 쓰는 바깥 값은 이 두 형식뿐이다. 수식으로 읽힐 수 없다
const CODE = /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/;
const PROBLEM = /^\d{2}-\d{1,2}-[a-z0-9][a-z0-9-]{0,30}$/;

// 배포 주소를 브라우저로 열면 탭을 만들고 {"ok":true,"v":2}를 보여 준다
function doGet() {
  try {
    return locked(() => { prepare(); facts(); return { ok: true }; });
  } catch (error) {
    return fail(error.message === 'schema' ? 'schema' : 'error');
  }
}

function doPost(e) {
  let data;
  try {
    const body = e.postData.contents;
    if (body.length > 5000) return fail('bad');
    data = JSON.parse(body);
  } catch (error) {
    return fail('bad');
  }
  if (!data || data.v !== 2 || typeof data.code !== 'string' || !CODE.test(data.code)) return fail('bad');
  if (!Array.isArray(data.solved) || data.solved.length > MAX_PROBLEMS) return fail('bad');
  const sent = Array.from(new Set(data.solved.filter(id => typeof id === 'string' && PROBLEM.test(id))));

  try {
    if (!sent.length) return reply({ ok: true, solved: solvedBy(data.code, facts()) });
    // 다른 요청과 겹쳐 쓰지 않게, 읽기 전에 잠근다
    return locked(() => record(data.code, sent));
  } catch (error) {
    return fail(error.message === 'schema' ? 'schema' : 'error');
  }
}

function record(code, sent) {
  const sheet = prepare();
  const rows = facts();
  const mine = solvedBy(code, rows);
  const added = sent.filter(id => mine.indexOf(id) < 0);
  if (!added.length) return { ok: true, solved: mine };
  if (!mine.length && new Set(rows.map(row => row[0])).size >= MAX_CODES) return { ok: false, error: 'full' };
  if (mine.length + added.length > MAX_PROBLEMS) return { ok: false, error: 'full' };

  const at = sheet.getLastRow() + 1, short = at + added.length - 1 - sheet.getMaxRows();
  if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short);
  const now = new Date();
  sheet.getRange(at, 1, added.length, 2).setNumberFormat('@'); // 값보다 먼저. 숫자나 날짜로 바뀌지 않게
  sheet.getRange(at, 3, added.length, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  sheet.getRange(at, 1, added.length, 3).setValues(added.map(id => [code, id, now]));
  return { ok: true, solved: mine.concat(added) };
}

// `정답`의 [코드, 문제] 줄 전부
function facts() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FACTS);
  if (!sheet) return [];
  // 열 순서나 버전이 다르면 멈춘다. 엉뚱한 칸에 쓰지 않게
  if (sheet.getRange(1, 1, 1, HEAD.length).getValues()[0].join() !== HEAD.join()) throw new Error('schema');
  const last = sheet.getLastRow();
  return last < 2 ? [] : sheet.getRange(2, 1, last - 1, 2).getValues().filter(row => row[0] !== '' && row[1] !== '');
}

function solvedBy(code, rows) {
  return Array.from(new Set(rows.filter(row => row[0] === code).map(row => row[1])));
}

// 없는 탭만 만든다. 있는 탭은 건드리지 않는다
function prepare() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(FACTS);
  if (!sheet) {
    sheet = book.insertSheet(FACTS);
    sheet.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);
    sheet.setFrozenRows(1);
  }
  view(book, SCORES, `select Col1, count(Col2)*${POINTS}, count(Col2), max(Col3) where Col1 is not null group by Col1 order by count(Col2) desc`
    + ` label Col1 '코드', count(Col2)*${POINTS} '총점', count(Col2) '맞힌 문제', max(Col3) '마지막 기록'`, 'D:D');
  view(book, STATS, "select Col2, count(Col1) where Col2 is not null group by Col2 order by Col2 limit 500 label Col2 '문제', count(Col1) '맞힌 사람'");
  return sheet;
}

function view(book, name, query, dates) {
  if (book.getSheetByName(name)) return;
  const sheet = book.insertSheet(name);
  if (dates) sheet.getRange(dates).setNumberFormat('yyyy-mm-dd hh:mm');
  // SORTN은 같은 (코드, 문제)를 하나로 줄이고, INDIRECT는 줄이나 탭이 바뀌어도 늘 2번째 줄부터 읽는다
  sheet.getRange(1, 1).setFormula(`=IFERROR(QUERY(SORTN(INDIRECT("'${FACTS}'!A2:C"), 9^9, 2, 1, TRUE, 2, TRUE), "${query}", 0), "기록 없음. 정답 탭에 기록이 있으면 이 탭을 지우고 배포 주소를 여세요")`);
  sheet.setFrozenRows(1);
}

function locked(work) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return fail('busy');
  try {
    const result = work();
    SpreadsheetApp.flush();
    return reply(result);
  } finally {
    lock.releaseLock();
  }
}

function fail(error) {
  return reply({ ok: false, error: error });
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(Object.assign({ v: 2 }, body))).setMimeType(ContentService.MimeType.JSON);
}

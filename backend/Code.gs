const VARIANTS = ['E50', 'E30', 'B50', 'B30'];
const COLLECTORS = ['ran', 'lian', 'tseng', 'wang', 'other'];
const MAX_BYTES = 1024 * 1024;
const CELL_LIMIT = 50000;
const HEADERS = {
  submissions: [
    'receivedAt', 'respondent', 'participantNo', 'collector', 'variant', 'assignMethod', 'time', 'totalTime',
    'categories', 'age', 'gender', 'education', 'income', 'domain', 'crt1', 'crt2', 'crt3',
    'crt', 'crtSeen', 'crtSeenWhich', 'att1', 'att2', 'att1Pass', 'att2Pass', 'labelClarity',
    'sortDifficulty', 'concentration', 'timeAmount', 'cardQuantity',
    ...Array.from({length: 15}, (_, i) => 'bf' + (i + 1)),
    'bfExtra', 'bfAgree', 'bfConsc', 'bfNegEmo', 'bfOpenMind', 'note',
    'userAgent', 'screen', 'touch', 'kiosk', 'payloadJson'
  ],
  results: ['respondent', 'card', 'category', 'categoryId', 'order', 'variant', 'collector'],
  interactions: ['respondent', 't', 'type', 'card', 'from', 'to', 'categoryId', 'name'],
  assignments: ['assignedAt', 'respondent', 'collector', 'variant', 'participantNo']
};
const TABLES = Object.keys(HEADERS);

class InputError extends Error {}

function respond(work) {
  let result;
  try {
    result = work();
  } catch (err) {
    if (!(err instanceof InputError)) console.error(err.name);
    result = {ok: false, error: err instanceof InputError ? err.message : 'storage error'};
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

// 各次讀寫使用同一把鎖，涵蓋首次建表、分派與去重判斷。
function withDatabase(work) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    let id = props.getProperty('SHEET_ID');
    if (!id) {
      const sheets = TABLES.map((name, sheetId) => ({
        properties: {sheetId, title: name, gridProperties: {columnCount: HEADERS[name].length}},
        data: [{rowData: [rowData(HEADERS[name])]}]
      }));
      id = Sheets.Spreadsheets.create({properties: {title: '第 9 組卡片分類實驗'}, sheets}).spreadsheetId;
      props.setProperty('SHEET_ID', id);
    }
    return work(id);
  } finally {
    lock.releaseLock();
  }
}

function setup() {
  withDatabase(id => Logger.log('https://docs.google.com/spreadsheets/d/' + id + '/edit'));
}

function upgradeSheets() {
  withDatabase(id => {
    if (SpreadsheetApp.openById(id).getSheetByName('submissions').getLastRow() > 1) throw new Error('submissions 已有資料，無法更新表頭');
    const sheets = Sheets.Spreadsheets.get(id, {fields:'sheets(properties)'}).sheets;
    const requests = [];
    for (const name of TABLES) {
      const {sheetId, gridProperties} = sheets.find(sheet => sheet.properties.title === name).properties;
      const extra = HEADERS[name].length - gridProperties.columnCount;
      if (extra > 0) requests.push({appendDimension:{sheetId, dimension:'COLUMNS', length:extra}});
      requests.push({updateCells:{range:{sheetId,startRowIndex:0,endRowIndex:1},
        rows:[rowData(HEADERS[name])], fields:'userEnteredValue'}});
    }
    writeBatch(id, requests);
  });
}

function doGet(e) {
  return respond(() => {
    const q = e.parameter;
    switch (q.action) {
      case 'ping': return {ok: true, version: '1.0.0'};
      case 'assign':
        validateIdentity(q, true);
        return withDatabase(id => assign(id, q));
      case 'stats': return withDatabase(stats);
      // 公開匯出（不需金鑰）：只含匿名欄位，已去除自由文字作答與瀏覽器資訊
      case 'export': return withDatabase(exportData);
      default: throw new InputError('unknown action');
    }
  });
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateIdentity(p, allowBlankCollector) {
  if (typeof p.respondent !== 'string' || !p.respondent.trim() || p.respondent.length > CELL_LIMIT) {
    throw new InputError('invalid respondent');
  }
  // 分派發生在受試者選擇實驗主持人之前，所以 assign 允許 collector 留空
  if (allowBlankCollector && (p.collector == null || p.collector === '')) return;
  if (!COLLECTORS.includes(p.collector)) throw new InputError('invalid collector');
}

function doPost(e) {
  return respond(() => {
    if (!e.postData) throw new InputError('invalid JSON');
    if (e.contentLength > MAX_BYTES) throw new InputError('payload too large');
    let body;
    try { body = JSON.parse(e.postData.contents); }
    catch (_) { throw new InputError('invalid JSON'); }
    if (!isObject(body) || body.action !== 'submit') throw new InputError('unknown action');
    const p = body.payload;
    if (!isObject(p)) throw new InputError('invalid payload');
    validateIdentity(p);
    if ('participantNo' in p && p.participantNo !== '' &&
        (typeof p.participantNo !== 'string' || !/^P\d{3,6}$/.test(p.participantNo))) {
      throw new InputError('invalid participantNo');
    }
    if (!VARIANTS.includes(p.variant)) throw new InputError('invalid variant');
    if (!isObject(p.answers) || [p.answers.att1, p.answers.att2].some(v => v != null && typeof v === 'object') ||
        !Array.isArray(p.sort) || !Array.isArray(p.interactions) ||
        !p.interactions.every(isObject) ||
        !p.sort.every(g => isObject(g) && Array.isArray(g.cards) && g.cards.every(isObject))) {
      throw new InputError('invalid payload');
    }
    return withDatabase(id => submit(id, p));
  });
}

function zeros(keys) {
  return Object.fromEntries(keys.map(key => [key, 0]));
}

function readRows(id, range) {
  return Sheets.Spreadsheets.Values.get(id, range, {valueRenderOption: 'UNFORMATTED_VALUE'}).values || [];
}

// 舊分派列的編號欄可能空白，依 respondent 首次出現的位置還原編號。
function numberFor(rows, respondent) {
  const people = new Map();
  for (const [, person, , , number] of rows) {
    if (!people.has(person)) people.set(person, number || 'P' + String(people.size + 1).padStart(3, '0'));
  }
  return people.get(respondent) || 'P' + String(people.size + 1).padStart(3, '0');
}

function assign(id, q) {
  const counts = zeros(VARIANTS);
  const occupied = new Map();
  const rows = readRows(id, 'assignments!A2:E');
  const participantNo = numberFor(rows, q.respondent);
  for (const [, respondent, , , variant] of readRows(id, 'submissions!A2:E')) {
    counts[variant]++;
    occupied.set(respondent, variant);
  }
  const now = new Date();
  for (const [at, respondent, , variant] of rows.slice().reverse()) {
    if (Date.parse(at) > now.getTime() - 7200000 && !occupied.has(respondent)) {
      counts[variant]++;
      occupied.set(respondent, variant);
    }
  }
  let variant = occupied.get(q.respondent);
  if (!variant) {
    const minimum = Math.min(...Object.values(counts));
    const choices = VARIANTS.filter(v => counts[v] === minimum);
    variant = choices[Math.floor(Math.random() * choices.length)];
    writeBatch(id, [appendRows('assignments', [[now.toISOString(), q.respondent, q.collector || '', variant, participantNo]])]);
  }
  return {ok: true, variant, counts, participantNo};
}

// 試算表文字一律寫成字串值，保留前置等號與數字字串。
function rowData(row) {
  return {values: row.map(value => {
    if (value == null) return {};
    let cell;
    if (typeof value === 'number') cell = {numberValue: value};
    else if (typeof value === 'boolean') cell = {boolValue: value};
    else cell = {stringValue: firstChunk(String(value))};
    return {userEnteredValue: cell};
  })};
}

function firstChunk(text) {
  let end = CELL_LIMIT;
  if (text.length > end && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
  return text.slice(0, end);
}

function appendRows(name, rows) {
  return {appendCells: {sheetId: TABLES.indexOf(name), rows: rows.map(rowData), fields: 'userEnteredValue'}};
}

function writeBatch(id, requests) {
  Sheets.Spreadsheets.batchUpdate({requests}, id);
}

function submit(id, p) {
  const respondent = p.respondent;
  const existing = readRows(id, 'submissions!B2:C').find(row => row[0] === respondent);
  if (existing) return {ok:true, respondent, duplicate:true, participantNo:existing[1]};
  const assignments = readRows(id, 'assignments!A2:E');
  const participantNo = numberFor(assignments, respondent);
  const requests = [];
  if (!assignments.some(row => row[1] === respondent)) {
    requests.push(appendRows('assignments', [[new Date().toISOString(), respondent, p.collector, p.variant, participantNo]]));
  }
  p.participantNo = participantNo;
  const a = p.answers;
  const fields = Object.assign(Object.create(null), a, {
    respondent, participantNo, collector: p.collector, variant: p.variant, receivedAt: new Date().toISOString(),
    assignMethod: p.assignMethod, time: p.time, totalTime: p.totalTime, categories: p.categories,
    att1Pass: a.att1 === 'Salad', att2Pass: a.att2 === '30'
  });
  for (const key of ['crt', 'bfExtra', 'bfAgree', 'bfConsc', 'bfNegEmo', 'bfOpenMind']) {
    fields[key] = (p.scores || {})[key];
  }
  for (const key of ['userAgent', 'screen', 'touch', 'kiosk']) fields[key] = (p.client || {})[key];
  const headers = HEADERS.submissions;
  const row = headers.slice(0, -1).map(h => fields[h]);
  let json = JSON.stringify(p);
  while (json.length) {
    const chunk = firstChunk(json);
    row.push(chunk);
    json = json.slice(chunk.length);
  }
  const width = readRows(id, 'submissions!1:1')[0].length;
  if (row.length > width) {
    const extra = Array.from({length: row.length - width}, (_, i) => 'payloadJson' + (width + i - headers.length + 2));
    requests.push({appendDimension: {sheetId: 0, dimension: 'COLUMNS', length: extra.length}});
    requests.push({updateCells: {start: {sheetId: 0, rowIndex: 0, columnIndex: width},
      rows: [rowData(extra)], fields: 'userEnteredValue'}});
  }
  requests.push(appendRows('submissions', [row]));
  const cards = [];
  for (const group of p.sort) {
    for (const item of group.cards) {
      cards.push([respondent, item.card, group.name, group.categoryId, item.order, p.variant, p.collector]);
    }
  }
  if (cards.length) requests.push(appendRows('results', cards));
  if (p.interactions.length) requests.push(appendRows('interactions', p.interactions.map(event =>
    [respondent, ...HEADERS.interactions.slice(1).map(h => event[h])])));
  // 三張表同批提交，任一工作表寫入失敗時可安全重送。
  writeBatch(id, requests);
  return {ok: true, respondent, participantNo, duplicate: false};
}

function stats(id) {
  const byVariant = zeros(VARIANTS), byCollector = zeros(COLLECTORS);
  const byCollectorVariant = Object.fromEntries(COLLECTORS.map(c => [c, zeros(VARIANTS)]));
  const ranges = Sheets.Spreadsheets.Values.batchGet(id, {
    ranges: ['submissions!A2:E', 'submissions!U2:V'], valueRenderOption: 'UNFORMATTED_VALUE'
  }).valueRanges;
  const rows = ranges[0].values || [], answers = ranges[1].values || [];
  let valid = 0, lastSubmissionAt = null;
  rows.forEach(([at, , , collector, variant], i) => {
    byVariant[variant]++;
    byCollector[collector]++;
    byCollectorVariant[collector][variant]++;
    const [att1, att2] = answers[i] || [];
    if (att1 === 'Salad' && att2 === '30') valid++;
    lastSubmissionAt = at;
  });
  return {ok: true, total: rows.length, valid, byVariant, byCollector, byCollectorVariant,
    lastSubmissionAt, updatedAt: new Date().toISOString()};
}

const PRIVATE_ANSWERS = ['note', 'crtSeenWhich'];

function sanitize(p) {
  const out = Object.assign({}, p);
  delete out.client;
  out.answers = Object.assign({}, p.answers);
  PRIVATE_ANSWERS.forEach(k => delete out.answers[k]);
  return out;
}

function exportData(id) {
  const total = readRows(id, 'submissions!B2:B').length;
  const submissions = [];
  // 分批讀取原始 JSON，避免單次試算表讀取過大。
  for (let start = 2; start < total + 2; start += 8) {
    const end = Math.min(start + 7, total + 1);
    for (const row of readRows(id, 'submissions!' + start + ':' + end)) {
      submissions.push(sanitize(JSON.parse(row.slice(HEADERS.submissions.length - 1).join(''))));
    }
  }
  return {ok: true, submissions};
}

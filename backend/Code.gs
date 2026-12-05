const VARIANTS = ['E35','E20','B35','B20'];
const ARMS = ['E35-B20','B20-E35','E20-B35','B35-E20'];
const STUDY_CARDS = {"E": ["Air Conditioners", "Air Purifiers", "Cameras", "Chargers", "Coffee Makers", "Computer Mice", "Desktop Computers", "Dishwashers", "Drones", "Electric Kettles", "Electric Toothbrushes", "Fans", "Fridges", "Gaming Consoles", "Hair Dryers", "Headphones", "Irons", "Keyboards", "Laptops", "Microwave Ovens", "Monitors", "Musical Instruments", "Ovens", "PC Games", "Printers", "Radios", "Shavers", "Smart Watches", "Smartphones", "Speakers", "Tablets", "Televisions", "Vacuum Cleaners", "VR Headsets", "Washing Machines"], "B": ["Account Statements", "Bonds", "Budgeting Tools and Resources", "Car Insurance Renewal", "Cardless Cash Withdrawal", "Claims", "Credit Score", "Current Accounts", "Daily Savings", "Data and Privacy Control", "Debit Cards", "Debt Management Services", "Financial Assistance", "Fixed Deposit", "Fixed-rate Credit Card", "Fraud Alerts and Monitoring", "Fund Performance", "Google/Apple Pay", "Interest Rates", "International Payments", "Investment Accounts", "Life Insurance Coverage", "Mobile Banking App", "Mortgage Calculator", "Mortgage Rates", "Online Purchases", "Overdraft Protection", "Personal Loan Calculator", "Personal Pension", "Personalised Financial Advice", "Retirement Planning Calculator", "Rewards Programme", "Savings Options", "Stock Trading and Shares", "Travel Insurance"]};
const GROUPS = {"E": [["home", "居家生活"], ["kitchen", "廚房家電"], ["computer", "電腦與周邊"], ["phone", "手機與穿戴裝置"], ["av", "影音娛樂"], ["gaming", "電玩遊戲"], ["camera", "攝影器材"], ["personal", "個人護理"], ["climate", "空調與冷暖"], ["other", "其他／不確定"]], "B": [["accounts", "帳戶與卡片"], ["payments", "付款與轉帳"], ["savings", "儲蓄與存款"], ["investments", "投資理財"], ["borrowing", "貸款與信用"], ["mortgages", "房屋貸款"], ["insurance", "保險"], ["pensions", "退休規劃"], ["security", "安全與隱私"], ["support", "協助與理財教育"], ["other", "其他／不確定"]]};
const FEEDBACK = ['labelClarity','sortDifficulty','concentration','timeAmount','cardQuantity'];
const COLLECTORS = ['ran', 'lian', 'tseng', 'wang', 'other'];
const MAX_BYTES = 1024 * 1024;
const CELL_LIMIT = 50000;
const HEADERS = {
  submissions: [
    'receivedAt', 'respondent', 'participantNo', 'collector', 'arm', 'assignMethod', 'totalTime',
    'age', 'gender', 'education', 'income', 'domainE', 'domainB', 'crt1', 'crt2', 'crt3',
    'crt', 'crtSeen', 'crtSeenWhich', 'att1', 'att2', 'att1Pass', 'att2Pass',
    ...['E','B'].flatMap(domain=>['variant','order','time','categories',...FEEDBACK].map(key=>domain+'_'+key)),
    ...Array.from({length: 15}, (_, i) => 'bf' + (i + 1)),
    'bfExtra', 'bfAgree', 'bfConsc', 'bfNegEmo', 'bfOpenMind', 'note',
    'userAgent', 'screen', 'touch', 'kiosk', 'payloadJson'
  ],
  results: ['respondent','participantNo','variant','card','category','categoryKey','categoryId','order','collector'],
  interactions: ['respondent', 'variant', 't', 'type', 'card', 'from', 'to', 'categoryId', 'name'],
  assignments: ['assignedAt', 'respondent', 'collector', 'arm', 'participantNo']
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
    validateStudy(p);
    return withDatabase(id => submit(id, p));
  });
}

function validateStudy(p) {
  if (!ARMS.includes(p.arm)) throw new InputError('invalid arm');
  const rating=v=>Number.isInteger(v) && v>=1 && v<=5;
  const duration=v=>Number.isInteger(v) && v>=0;
  const textKeys=['age','gender','education','income','domainE','domainB','crt1','crt2','crt3',
    'crtSeen','crtSeenWhich','att1','att2','note'];
  if (p.design!=='within-domain-v1' || p.materialsVersion!=='zh-TW-closed-2' || p.sortType!=='closed' ||
      p.locale!=='zh-TW' || !['server','local'].includes(p.assignMethod) || typeof p.kiosk!=='boolean' ||
      !isObject(p.client) || !isObject(p.pageTimes) || !Object.values(p.pageTimes).every(duration) ||
      typeof p.startedAt!=='string' || !Number.isFinite(Date.parse(p.startedAt)) || !duration(p.totalTime) ||
      !isObject(p.answers) || !textKeys.every(k=>typeof p.answers[k]==='string') ||
      !Array.from({length:15},(_,i)=>p.answers['bf'+(i+1)]).every(rating)) throw new InputError('invalid payload');
  if (!Array.isArray(p.sorts) || p.sorts.length!==2) throw new InputError('invalid sorts');
  p.arm.split('-').forEach((variant,i)=>{
    const r=p.sorts[i], domain=variant[0], size=Number(variant.slice(1));
    if (!isObject(r) || r.variant!==variant || r.domain!==domain || r.order!==i+1 ||
        !duration(r.time) || !Array.isArray(r.cardsShown) || r.cardsShown.length!==size ||
        new Set(r.cardsShown).size!==size || !r.cardsShown.every(c=>STUDY_CARDS[domain].includes(c)) ||
        !isObject(r.feedback) || !FEEDBACK.every(k=>rating(r.feedback[k])) ||
        !Array.isArray(r.interactions) || !r.interactions.every(isObject) ||
        !Array.isArray(r.sort) || r.categories!==r.sort.length) throw new InputError('invalid sorts');
    const seen=new Set(), groups=new Set();
    for (const g of r.sort) {
      if (!isObject(g) || !Number.isInteger(g.categoryId)) throw new InputError('invalid sorts');
      const expected=GROUPS[domain][g.categoryId-1];
      if (!expected || g.key!==expected[0] || g.name!==expected[1] || groups.has(g.key) ||
          !Array.isArray(g.cards) || !g.cards.length) throw new InputError('invalid sorts');
      groups.add(g.key);
      g.cards.forEach((item,j)=>{
        if (!isObject(item) || item.order!==j+1 || !r.cardsShown.includes(item.card) ||
            seen.has(item.card)) throw new InputError('invalid sorts');
        seen.add(item.card);
      });
    }
    if (seen.size!==size) throw new InputError('invalid sorts');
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
  const counts = zeros(ARMS);
  const occupied = new Map();
  const rows = readRows(id, 'assignments!A2:E');
  const participantNo = numberFor(rows, q.respondent);
  for (const [, respondent, , , arm] of readRows(id, 'submissions!A2:E')) {
    counts[arm]++;
    occupied.set(respondent, arm);
  }
  const now = new Date();
  for (const [at, respondent, , arm] of rows.slice().reverse()) {
    if (ARMS.includes(arm) && Date.parse(at) > now.getTime() - 7200000 && !occupied.has(respondent)) {
      counts[arm]++;
      occupied.set(respondent, arm);
    }
  }
  let arm = occupied.get(q.respondent);
  if (!arm) {
    const minimum = Math.min(...Object.values(counts));
    const choices = ARMS.filter(v => counts[v] === minimum);
    arm = choices[Math.floor(Math.random() * choices.length)];
    writeBatch(id, [appendRows('assignments', [[now.toISOString(), q.respondent, q.collector || '', arm, participantNo]])]);
  }
  return {ok: true, arm, counts, participantNo};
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
    requests.push(appendRows('assignments', [[new Date().toISOString(), respondent, p.collector, p.arm, participantNo]]));
  }
  p.participantNo = participantNo;
  const a = p.answers;
  const fields = Object.assign(Object.create(null), a, {
    respondent, participantNo, collector:p.collector, arm:p.arm, receivedAt:new Date().toISOString(),
    assignMethod:p.assignMethod, totalTime:p.totalTime, kiosk:p.kiosk,
    att1Pass:a.att1==='Salad', att2Pass:a.att2==='30',
    crt:Number(a.crt1==='5 pence')+Number(a.crt2==='5 minutes')+Number(a.crt3==='47 days')
  });
  const scales={bfExtra:[-1,6,11],bfAgree:[2,-7,12],bfConsc:[-3,-8,13],bfNegEmo:[4,9,-14],bfOpenMind:[5,-10,15]};
  for (const [key,items] of Object.entries(scales)) {
    fields[key]=items.reduce((sum,i)=>sum+(i<0?6-a['bf'+(-i)]:a['bf'+i]),0);
  }
  for (const r of p.sorts) {
    for (const key of ['variant','order','time','categories']) fields[r.domain+'_'+key]=r[key];
    for (const key of FEEDBACK) fields[r.domain+'_'+key]=r.feedback[key];
  }
  for (const key of ['userAgent','screen','touch']) fields[key]=p.client[key];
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
  const cards=[], events=[];
  for (const r of p.sorts) {
    for (const g of r.sort) for (const item of g.cards) {
      cards.push([respondent,participantNo,r.variant,item.card,g.name,g.key,g.categoryId,item.order,p.collector]);
    }
    for (const event of r.interactions) {
      events.push([respondent,r.variant,...HEADERS.interactions.slice(2).map(key=>event[key])]);
    }
  }
  requests.push(appendRows('results',cards));
  if (events.length) requests.push(appendRows('interactions',events));
  writeBatch(id, requests);
  return {ok: true, respondent, participantNo, duplicate: false};
}

function stats(id) {
  const byVariant=zeros(VARIANTS), byCollector=zeros(COLLECTORS), byArm=zeros(ARMS);
  const sheet=SpreadsheetApp.openById(id).getSheetByName('submissions');
  const [header]=sheet.getRange(1,1,1,sheet.getLastColumn()).getValues();
  const names=['receivedAt','collector','arm','att1Pass','att2Pass','E_variant','B_variant'];
  const indices=names.map(name=>header.indexOf(name));
  if(indices.includes(-1)) throw new Error('請先更新表頭');
  const total=sheet.getLastRow()-1;
  const rows=total?sheet.getRange(2,1,total,Math.max(...indices)+1).getValues():[];
  let valid=0,lastSubmissionAt=null;
  for (const row of rows) {
    const [at,collector,arm,att1,att2,e,b]=indices.map(i=>row[i]);
    byArm[arm]++;byCollector[collector]++;byVariant[e]++;byVariant[b]++;
    if(att1 && att2) valid++;
    lastSubmissionAt=at;
  }
  return {ok:true,total,valid,byArm,byVariant,byCollector,lastSubmissionAt,updatedAt:new Date().toISOString()};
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

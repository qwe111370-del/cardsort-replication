const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const M=require('../assets/materials');
const L=require('../assets/logic');
const source=fs.readFileSync(path.resolve(__dirname,'../../backend/Code.gs'),'utf8');

test('Apps Script 將兩輪資料寫入各領域欄位，長 JSON 可完整還原',()=>{
  const ctx=vm.createContext({});
  vm.runInContext(source,ctx);
  const headers=JSON.parse(vm.runInContext('JSON.stringify(HEADERS)',ctx));
  const decks=JSON.parse(vm.runInContext('JSON.stringify(STUDY_CARDS)',ctx));
  assert.deepEqual(decks,{E:M.studyCards.E,B:M.studyCards.B});
  const arm='B20-E35', sorts=L.createSorts(arm,decks);
  for(const r of sorts){
    r.feedback=Object.fromEntries(M.feedback.map(([key])=>[key,r.order+1]));
    const group={...M.categories[r.domain][0],categoryId:1};
    group.cards=r.cardsShown.map((card,i)=>({card,order:i+1}));
    r.sort=[group];
    r.interactions=[{t:10,type:'move',card:r.cardsShown[0],from:'bank',to:group.key,categoryId:1,name:group.name}];
  }
  const startedAt='2026-12-05T00:00:00Z';
  const a=Object.fromEntries(Array.from({length:15},(_,i)=>['bf'+(i+1),3]));
  Object.assign(a,{att1:'Salad',att2:'30',note:'長文字'.repeat(24000)});
  const p=L.payload({respondent:'r',collector:'ran',arm,sorts,assignMethod:'local',startedAt,finishedAt:startedAt,answers:a},{},false);
  ctx.validateStudy(p);
  const invalid=structuredClone(p);invalid.sorts.reverse();
  assert.throws(()=>ctx.validateStudy(invalid),/invalid sorts/);
  let batch;
  ctx.readRows=(_id,range)=>range==='submissions!1:1'?[headers.submissions]:[];
  ctx.writeBatch=(_id,requests)=>{batch=requests;};
  assert.equal(ctx.submit('local',p).participantNo,'P001');
  const rows=name=>{
    const id=Object.keys(headers).indexOf(name);
    return batch.find(r=>r.appendCells?.sheetId===id).appendCells.rows.map(row=>
      Array.from(row.values,c=>Object.values(c.userEnteredValue ?? {})[0]));
  };
  const [row]=rows('submissions');
  const index=key=>headers.submissions.indexOf(key);
  assert.equal(row[index('B_order')],1);
  assert.equal(row[index('E_order')],2);
  assert.equal(row[index('B_cardQuantity')],2);
  assert.equal(row[index('E_cardQuantity')],3);
  assert.equal(row[index('bfExtra')],9);
  assert.deepEqual(JSON.parse(row.slice(index('payloadJson')).join('')),p);
  assert.equal(rows('results').length,55);
  assert.deepEqual(rows('results')[0].slice(0,4),['r','P001','B20',sorts[0].cardsShown[0]]);
  assert.equal(rows('interactions')[1][1],'E35');
  assert.equal(rows('assignments')[0][3],arm);
});

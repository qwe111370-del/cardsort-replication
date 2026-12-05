const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const M=require('../assets/materials');
const L=require('../assets/logic');
const repo=path.resolve(__dirname,'../..');
const ids=Array.from({length:15},(_,i)=>'bf'+(i+1));
const neutral=Object.fromEntries(ids.map(id=>[id,3]));

test('逐列比對兩份卡片 CSV 的 title 欄',()=>{
  for(const d of ['E','B']){
    const rows=fs.readFileSync(path.join(repo,'analysis/reference/cards/cards'+d+'.csv'),'utf8').trim().split(/\r?\n/);
    assert.equal(rows.shift(),'title,description');
    assert.deepEqual(M.cards[d],rows.map(row=>row.slice(0,row.lastIndexOf(','))));
    assert.equal(new Set(M.cards[d]).size,50);
  }
});
test('兩個領域的子集恰有 30 張、無重複，抽樣不影響原始清單',()=>{
  for(const deck of Object.values(M.cards)){
    const before=[...deck];
    for(let i=0;i<100;i++){
      const subset=L.sample(deck,30);
      assert.equal(subset.length,30);assert.equal(new Set(subset).size,30);
      assert.ok(subset.every(x=>deck.includes(x)));
    }
    assert.deepEqual(L.sample(deck,50).sort(),[...before].sort());assert.deepEqual(deck,before);
  }
});
test('CRT 三題各得一分；兩項注意力檢查獨立判定',()=>{
  const correct=['5 pence','5 minutes','47 days'];
  for(let mask=0;mask<8;mask++){
    const a=Object.fromEntries(correct.map((v,i)=>['crt'+(i+1),mask&(1<<i)?v:'incorrect']));
    assert.equal(L.scores(a).crt,mask.toString(2).replaceAll('0','').length);
  }
  for(const a of ['Salad','Pizza'])for(const b of ['30','12']){
    const scores=L.scores({att1:a,att2:b});
    assert.equal(scores.att1Pass,a==='Salad');assert.equal(scores.att2Pass,b==='30');
  }
});
test('BFI 每題的特質、正反向與各特質上下限',()=>{
  const scales={bfExtra:[-1,6,11],bfAgree:[2,-7,12],bfConsc:[-3,-8,13],bfNegEmo:[4,9,-14],bfOpenMind:[5,-10,15]};
  for(const [name,items] of Object.entries(scales)){
    for(const val of [1,2,3,4,5]){
      const a={...neutral};
      for(const i of items)a['bf'+Math.abs(i)]=i<0?6-val:val;
      assert.equal(L.scores(a)[name],val*3);
    }
    for(const i of items){
      const scores=L.scores({...neutral,['bf'+Math.abs(i)]:4});
      for(const key of Object.keys(scales))assert.equal(scores[key],key===name?9+Math.sign(i):9);
    }
  }
});
test('payload 鍵名及型別逐層比對 SPEC 第 6 節 JSON 範例',()=>{
  const spec=fs.readFileSync(path.join(repo,'SPEC.md'),'utf8');
  const ref=JSON.parse(spec.split('### 送出的 payload')[1].split('```json')[1].split('```')[0]);
  const answers={...ref.answers,...neutral};delete answers['...'];
  ref.answers={...answers};
  const time='2026-01-01T00:00:00.000Z',end='2026-01-01T00:00:07.000Z';
  const result=L.payload({...ref,answers,zh:true,startedAt:time,sortStartedAt:time,sortFinishedAt:end,finishedAt:end},ref.client);
  function verify(value,example){
    if(Array.isArray(example)){assert.ok(Array.isArray(value));if(example.length)verify(value[0],example[0]);}
    else if(typeof example==='object'){
      assert.deepEqual(Object.keys(value).sort(),Object.keys(example).sort());
      for(const key of Object.keys(example))verify(value[key],example[key]);
    }else assert.equal(typeof value,typeof example);
  }
  verify(result,ref);
  assert.equal(result.time,7);assert.equal(result.totalTime,7);assert.equal(result.categories,1);
  assert.equal(result.domainSet,'E');assert.equal(result.lang,'zh-aux-on');
});

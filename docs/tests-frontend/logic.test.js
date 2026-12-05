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
test('研究卡逐一對照 JSON，四種分派組各從兩領域抽出指定張數',()=>{
  const decks=JSON.parse(fs.readFileSync(path.join(repo,'analysis/study_cards.json'),'utf8'));
  assert.deepEqual(M.studyCards,decks);
  for(const arm of L.arms){
    const rounds=L.createSorts(arm,M.studyCards);
    assert.deepEqual(rounds.map(r=>r.variant),arm.split('-'));
    assert.equal(new Set(rounds.map(r=>r.domain)).size,2);
    for(const r of rounds){
      const size=Number(r.variant.slice(1));
      assert.equal(decks[r.domain].length,35);
      assert.equal(r.cardsShown.length,size);
      assert.equal(new Set(r.cardsShown).size,size);
      assert.ok(r.cardsShown.every(card=>decks[r.domain].includes(card)));
    }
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

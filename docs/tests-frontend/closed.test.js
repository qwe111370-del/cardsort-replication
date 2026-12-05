const test=require('node:test');
const assert=require('node:assert/strict');
global.Materials=require('../assets/materials');
global.Logic=require('../assets/logic');
const closed=require('../assets/cardsort');

for(const [domain,keys] of Object.entries({
  E:'home kitchen computer phone av gaming camera personal climate other',
  B:'accounts payments savings investments borrowing mortgages insurance pensions security support other'
})) {
  test(domain+' 類別順序、名稱與編號',()=>{
    const groups=closed.groups(domain);
    assert.deepEqual(groups.map(g=>g.key),keys.split(' '));
    assert.equal(new Set(groups.map(g=>g.key)).size,groups.length);
    groups.forEach((g,i)=>{
      assert.equal(g.categoryId,i+1);
      assert.match(g.name,/\p{Script=Han}/u);
      assert.deepEqual(g.cards,[]);
    });
    assert.equal(groups.at(-1).name,'其他／不確定');
  });
}
test('封閉式資料保留原名與固定類別序號，只計入使用的類別',()=>{
  const sorts=Logic.createSorts('E35-B20',Materials.studyCards);
  for(const r of sorts){
    r.sort=closed.groups(r.domain);
    r.sort[1].cards=r.cardsShown.map((card,i)=>({card,order:i+1}));
  }
  const p=Logic.payload({arm:'E35-B20',sorts,answers:{},participantNo:'P007'}, {}, false);
  for(const r of p.sorts){
    assert.deepEqual(r.sort,[sorts[r.order-1].sort[1]]);
    assert.equal(r.categories,1);
  }
  assert.equal(p.materialsVersion,'zh-TW-closed-2');
  assert.equal(p.design,'within-domain-v1');
  assert.equal(p.sortType,'closed');
  assert.equal(p.participantNo,'P007');
});

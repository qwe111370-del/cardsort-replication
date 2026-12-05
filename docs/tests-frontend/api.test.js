const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const logic=require('../assets/logic');
const source=fs.readFileSync(path.join(__dirname,'../assets/api.js'),'utf8');
function fixture(endpoint,fetch){
  const delays=[],values=new Map();
  const localStorage=new Proxy({
    getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)
  },{
    ownKeys:()=>Array.from(values.keys()),
    getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})
  });
  const window={CARDSORT_CONFIG:{apiUrl:endpoint}};
  vm.runInNewContext(source,{window,Logic:logic,localStorage,URL,AbortController,fetch,navigator:{onLine:true},
    location:{href:'http://localhost/'},clearTimeout(){},setTimeout(fn,ms){
      if(ms!==12000){delays.push(ms);queueMicrotask(fn);}
    }});
  return {api:window.StudyAPI,delays,values};
}
const success=data=>({ok:true,json:async()=>({ok:true,...data})});
test('重試五次，以指數退避重送原 payload，失敗後仍可補送',async()=>{
  let connected=false;const requests=[];
  const {api,delays,values}=fixture('/api',async(url,options)=>{
    requests.push(options);
    if(!connected)throw Error('offline');
    return success({respondent:'r1',duplicate:true});
  });
  const p={respondent:'r1'};api.retain(p);await assert.rejects(api.send(p));
  assert.deepEqual(delays,[1000,2000,4000,8000,16000]);assert.equal(requests.length,6);
  for(const opts of requests){
    assert.equal(opts.method,'POST');assert.equal(opts.headers['Content-Type'],'text/plain;charset=utf-8');
    assert.deepEqual(JSON.parse(opts.body),{action:'submit',payload:p});
  }
  assert.equal(values.size,1);
  connected=true;api.recover();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests.length,7);assert.equal(values.size,0);
});
test('分派請求、錯誤回應的備援與示範模式資料隔離',async()=>{
  let good=true;
  const {api}=fixture('/api',async(url)=>{
    assert.equal(url.searchParams.get('action'),'assign');assert.equal(url.searchParams.get('collector'),'ran');
    assert.equal(url.searchParams.get('respondent'),'r1');
    return success({variant:good?'B30':'invalid'});
  });
  assert.equal((await api.assign('ran','r1')).variant,'B30');good=false;
  assert.equal((await api.assign('ran','r1')).assignMethod,'random-fallback');
  let calls=0;
  const demo=fixture('',async()=>{calls++;throw Error();});
  assert.ok(logic.variants.includes((await demo.api.assign('other','r2')).variant));
  demo.api.retain({respondent:'r2'});demo.api.recover();
  assert.equal(calls,0);assert.ok([...demo.values.keys()][0].includes('demo:'));
});

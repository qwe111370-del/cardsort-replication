(() => {
  const endpoint = window.CARDSORT_CONFIG.apiUrl.trim();
  const prefix = 'cardstudy:v2:'+endpoint+':';
  const queueKey = id => prefix+'pending:'+id;
  const storage = {
    get(key){const raw=localStorage.getItem(key); return raw ? JSON.parse(raw) : null;},
    set(key,value){localStorage.setItem(key,JSON.stringify(value));},
    remove(key){localStorage.removeItem(key);}
  };
  async function request(params,body) {
    const url=new URL(endpoint,location.href);
    for(const [key,value] of Object.entries(params)) url.searchParams.set(key,value);
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),12000);
    try {
      const options={signal:controller.signal,cache:'no-store'};
      if(body) Object.assign(options,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body)});
      const response=await fetch(url,options);
      if(!response.ok) throw Error('HTTP '+response.status);
      const result=await response.json();
      if(result.ok!==true) throw Error(result.error || 'API error');
      return result;
    } finally {clearTimeout(timer);}
  }
  async function assign(collector,respondent) {
    if(endpoint) {
      try {
        const {arm,participantNo}=await request({action:'assign',collector,respondent});
        if(Logic.arms.includes(arm)) return {arm,participantNo,assignMethod:'server'};
      } catch { /* 無法分派時改用本機均勻抽樣。 */ }
    }
    return localAssignment();
  }
  function localAssignment() {
    return {arm:Logic.arms[Math.floor(Math.random()*Logic.arms.length)],assignMethod:'local',participantNo:''};
  }
  const inFlight=new Map();
  async function deliver(payload) {
    for(let attempt=0;attempt<=5;attempt++) {
      try {
        const receipt=await request({}, {action:'submit',payload});
        if(receipt.respondent!==payload.respondent) throw Error('Unmatched receipt');
        storage.remove(queueKey(payload.respondent));
        return receipt;
      } catch(error) {
        if(attempt===5 || !navigator.onLine) throw error;
        await new Promise(resolve=>setTimeout(resolve,1000*2**attempt));
      }
    }
  }
  function send(p) {
    if(!inFlight.has(p.respondent)) inFlight.set(p.respondent,deliver(p).finally(()=>inFlight.delete(p.respondent)));
    return inFlight.get(p.respondent);
  }
  function recover(exclude) {
    if(!endpoint) return;
    const keys=Object.keys(localStorage).filter(k=>k.startsWith(prefix+'pending:') && k!==queueKey(exclude));
    for(const key of keys) {
      const p=storage.get(key);
      if(p) send(p).catch(()=>{});
    }
  }
  function backup(p) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}));
    const a=document.createElement('a'); a.href=url; a.download='cardsort-'+p.respondent+'.json'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  window.StudyAPI={endpoint,prefix,storage,assign,localAssignment,send,recover,backup,
    retain(p){storage.set(endpoint?queueKey(p.respondent):prefix+'demo:'+p.respondent,p);},
    stats:()=>request({action:'stats'})};
})();

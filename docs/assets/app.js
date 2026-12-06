(() => {
  const M=Materials, api=StudyAPI, view=document.querySelector('#view');
  // 一般連結：受試者在資料頁的下拉欄位選擇實驗主持人。
  // 專屬連結：網址加 ?c=R（或 L、T、W）時主持人固定為該代碼，資料頁不顯示選單。
  const params=new URLSearchParams(location.search);
  const fixedCollector=['R','L','T','W'].find(c=>c===(params.get('c')||'').trim().toUpperCase())||'';
  const kiosk=params.get('kiosk')==='1';
  const practice=params.get('test')==='1';
  const draftKey=api.prefix+'draft:'+kiosk+(practice?':test':'');
  const now=()=>new Date().toISOString();
  function uuid() {
    const b=crypto.getRandomValues(new Uint8Array(16)); b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
    return Array.from(b,(v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('');
  }
  function fresh(collector=fixedCollector) {
    const start=now();
    return {respondent:uuid(),collector,participantNo:'',consent:false,page:'welcome',startedAt:start,entered:start,
      pageTimes:Object.fromEntries(Logic.pages.map(p=>[p,0])),answers:{crtSeenWhich:'',note:''},sorts:[],design:'within-domain-v1',mv:'zh-TW-closed-4'};
  }
  let s=api.storage.get(draftKey)||fresh(), uploaded=false, sending=false;
  // 類別或材料改版時，舊草稿（例如 10／11 類版本）直接重置，避免送出時被後端拒收
  if(s.design!=='within-domain-v1'||s.mv!=='zh-TW-closed-4') s=fresh();
  if(fixedCollector) s.collector=fixedCollector; // 專屬連結一律以網址的代碼為準
  function currentSort() {return s.sorts[Number(s.page.slice(-1))-1];}
  function answers() {return s.page.startsWith('feedback')?currentSort().feedback:s.answers;}
  function begin(assignment) {
    Object.assign(s,assignment);
    s.sorts=Logic.createSorts(s.arm,M.studyCards);
    advance('initial');
  }
  function changeMode(test) {
    const url=new URL(location.href);
    if(test) url.searchParams.set('test','1');
    else url.searchParams.delete('test');
    location.assign(url);
  }
  function save(){if(!uploaded) api.storage.set(draftKey,s);}
  function e(str){return String(str).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  const headline=cn=>'<h1 tabindex="-1">'+e(cn)+'</h1>';
  const button=(cn,id)=>'<button class="primary" id="'+id+'">'+e(cn)+'</button>';
  window.StudyUI={escape:e,headline,button};
  const labelsZh=['歡迎','初始問卷','操作說明','分類 1','分類 2','最終問卷','完成'];
  const pages=['welcome','initial','instructions','sort1','sort2','final','done'];
  function displayNumber() {
    const badge=document.querySelector('#participant');
    const number=s.participantNo || '送出後產生';
    badge.hidden=!practice && s.page==='welcome';
    badge.textContent=practice?'測試模式':'受試者編號 '+number;
    const receipt=view.querySelector('#receipt');
    if(receipt) receipt.textContent='你的受試者編號：'+number;
  }
  const banner=document.querySelector('#banner');
  banner.hidden=!practice && !!api.endpoint;
  if(practice) banner.textContent='測試模式：資料不會送出';
  function advance(page) {
    const end=now();
    s.pageTimes[s.page]=Logic.seconds(s.entered,end);
    if(s.page.startsWith('sort')) currentSort().time=s.pageTimes[s.page];
    if(page.startsWith('sort')) s.sorts[Number(page.slice(-1))-1].sortStartedAt=end;
    if(page==='done' && !practice) {
      s.finishedAt=end;
      s.payload=Logic.payload(s,{userAgent:navigator.userAgent,screen:screen.width+'x'+screen.height,
        viewport:innerWidth+'x'+innerHeight,touch:navigator.maxTouchPoints>0,tz:Intl.DateTimeFormat().resolvedOptions().timeZone},kiosk);
    }
    s.page=page;s.entered=end;save();render();window.scrollTo(0,0);view.querySelector('h1')?.focus({preventScroll:true});
  }
  function welcome(){
    view.innerHTML='<div class="welcome-grid"><article class="panel intro"><div class="study-art" aria-hidden="true"><div class="art-card a"></div><div class="art-card b"></div><div class="art-card c"><i></i><i></i><i></i></div></div><div class="intro-copy"><div class="eyebrow">線上研究 · 復現實驗</div>'+
      headline('卡片分類研究')+'<div class="meta">約 20 分鐘 · 匿名研究</div>'+
      M.welcome.map(([,cn])=>'<p>'+e(cn)+'</p>').join('')+'</div></article>'+
      '<form class="panel consent" id="entry"><h2>'+e('知情同意')+'</h2>'+
      '<p lang="zh-Hant">本研究採匿名方式，不收集姓名與聯絡方式，約需 20 分鐘。你可隨時退出。資料僅供本復現研究分析；彙總結果與匿名作答資料（不含文字意見）會公開於網站，供研究復現使用。</p>'+
      '<label class="agree"><input type="checkbox" id="agree" required '+(s.consent?'checked':'')+'><span>我已滿 18 歲並同意參加</span></label>'+
      button('開始研究','begin')+'<button type="button" id="practice">練習／測試（資料不會送出）</button></form></div>';
    const form=view.querySelector('form');
    form.querySelector('#practice').onclick=()=>changeMode(true);
    const agree=form.querySelector('#agree');
    const validateConsent=()=>agree.setCustomValidity(agree.checked?'':'請勾選同意後再開始研究。');
    validateConsent();
    form.onchange=()=>{validateConsent();s.consent=form.querySelector('#agree').checked;save();};
    form.onsubmit=async ev=>{
      ev.preventDefault(); if(form.dataset.busy)return;form.dataset.busy='1';
      for(const el of form.elements)el.disabled=true;
      form.querySelector('#begin').innerHTML=e('正在準備研究…');
      begin(await api.assign(fixedCollector,s.respondent));
    };
  }
  const title=cn=>'<h2 class="section-title">'+e(cn)+'</h2>';
  function question(q,num,kind='radio',anchors) {
    const val=answers()[q.id];
    const heading='<legend><span class="qnum">'+String(num).padStart(2,'0')+'</span><span>'+e(q.zh)+'</span></legend>';
    let body='';
    if(kind==='text')body='<textarea name="'+q.id+'" aria-label="'+e(q.zh)+'" placeholder="選填">'+e(val||'')+'</textarea>';
    else if(kind==='scale') {
      body='<div class="scale">'+[1,2,3,4,5].map(i=>'<label><input type="radio" name="'+q.id+'" value="'+i+'" '+(val===i?'checked':'')+'><span>'+i+'</span></label>').join('')+'</div><div class="anchors"><span>'+e(anchors[2])+'</span><span>'+e(anchors[3])+'</span></div>';
    } else body='<div class="options">'+q.options.map((o,i)=>'<label class="option"><input type="radio" name="'+q.id+'" value="'+e(o)+'" '+(val===o?'checked':'')+'><span>'+e(q.translations[i])+'</span></label>').join('')+'</div>';
    return '<fieldset class="panel question" data-id="'+q.id+'" '+(kind!=='text'?'data-required':'')+'>'+heading+body+'</fieldset>';
  }
  // 研究團隊用的行政欄位（非論文原文題目）：實驗主持人，必填
  function experimenter() {
    return '<fieldset class="panel question staff" data-id="collector" data-select-required><div class="staff-tag">研究人員用</div>'+
      '<label for="collector" class="staff-label">'+e('實驗主持人（請選擇帶你進行本研究的組員）')+'</label>'+
      '<div class="select-wrap"><select id="collector" name="collector"><option value="">請選擇…</option>'+
      Object.entries(M.collectors).map(([v,n])=>'<option value="'+v+'" '+(s.collector===v?'selected':'')+'>'+e(n)+'</option>').join('')+'</select></div></fieldset>';
  }
  function questionnaire() {
    const final=s.page==='final', feedback=s.page.startsWith('feedback');
    let n=0;
    const item=q=>question(q,++n);
    let html;
    if(feedback) html=M.feedback.map(([id,en,zh,...a])=>question({id,zh},++n,'scale',a)).join('');
    else if(!final) html=(fixedCollector?'':experimenter())+title('基本資料')+[...M.demo,M.domains.E,M.domains.B].map(item).join('')+
      title('數學問題')+M.crt.map(item).join('')+'<div id="seen-which" '+(s.answers.crtSeen==='Yes'?'':'hidden')+'>'+question(M.which,++n,'text')+'</div>'+item(M.att1);
    else html=title('我是這樣的人……')+'<div class="scale-key">'+M.scale.map((v,i)=>'<span><b>'+(i+1)+'</b> '+e(M.scaleZh[i])+'</span>').join('')+'</div>'+
      M.big5.map(([en,cn],i)=>question({id:'bf'+(i+1),en,zh:cn},++n,'scale',[M.scale[0],M.scale[4],M.scaleZh[0],M.scaleZh[4]])).join('')+item(M.att2)+question(M.note,++n,'text');
    view.innerHTML='<div class="survey">'+headline(feedback?'分類 '+currentSort().order+' 感受 · '+M.domainNames[currentSort().domain]:final?'最終問卷':'初始問卷')+'<form novalidate>'+html+'<p class="error" role="alert"></p>'+button(final?(practice?'完成測試':'送出研究'):'繼續','next')+'</form></div>';
    const form=view.querySelector('form');
    form.oninput=ev=>{
      const el=ev.target;
      if(el.name==='collector'){s.collector=el.value;el.closest('fieldset').classList.remove('invalid');el.removeAttribute('aria-invalid');save();return;}
      answers()[el.name]=el.closest('.scale')?Number(el.value):el.value;
      el.closest('fieldset').classList.remove('invalid');el.removeAttribute('aria-invalid');
      if(el.name==='crtSeen') {
        form.querySelector('#seen-which').hidden=el.value!=='Yes';
        if(el.value!=='Yes'){s.answers.crtSeenWhich='';form.elements.crtSeenWhich.value='';}
      }save();
    };
    form.onsubmit=ev=>{
      ev.preventDefault();let first;
      const staff=form.querySelector('[data-select-required]');
      if(!practice && staff) {
        const sel=staff.querySelector('select'),empty=!Object.hasOwn(M.collectors,sel.value);
        staff.classList.toggle('invalid',empty);
        if(empty){first=staff;sel.setAttribute('aria-invalid','true');}
        else s.collector=sel.value; // 以畫面上的選項為準，避免狀態未同步時送出空白主持人
      }
      for(const field of (practice?[]:form.querySelectorAll('[data-required]'))) {
        const empty=!field.querySelector(':checked');field.classList.toggle('invalid',empty);
        if(empty) {first??=field;field.querySelector('input').setAttribute('aria-invalid','true');}
      }
      if(first) {
        form.querySelector('[role=alert]').innerHTML=e('請回答標示出的必填題目。');
        first.scrollIntoView({block:'center'});first.querySelector('input,select').focus({preventScroll:true});return;
      }
      advance(Logic.pages[Logic.pages.indexOf(s.page)+1] || 'done');
    };
  }
  function instructions() {
    const [first,second]=s.sorts;
    view.innerHTML='<section class="instructions">'+headline('操作說明')+
      '<p>你會依序分類兩組卡片：'+M.domainNames[first.domain]+' '+first.cardsShown.length+' 張，再來是'+M.domainNames[second.domain]+' '+second.cardsShown.length+' 張。每組完成後會詢問你的分類感受。分類沒有對錯，請依你的直覺作答。</p>'+
      '<div class="step-grid">'+M.steps.map(([name,description],i)=>'<article class="panel step"><span class="stepicon" aria-hidden="true">'+(i+1)+'</span><h2>'+e(name)+'</h2><p>'+e(description)+'</p></article>').join('')+'</div>'+
      button('開始分類','start-sort')+'</section>';
    view.querySelector('#start-sort').onclick=()=>advance('sort1');
  }
  async function upload(){
    if(sending||uploaded)return;
    const status=view.querySelector('#status'),retry=view.querySelector('#retry');
    sending=true;retry.hidden=true;
    try {
      api.retain(s.payload);
      if(!api.endpoint){status.innerHTML=e('示範資料已儲存在這台裝置');return;}
      status.innerHTML=e('資料上傳中…');
      const receipt=await api.send(s.payload);
      if(receipt.participantNo) s.payload.participantNo=s.participantNo=receipt.participantNo;
      displayNumber();uploaded=true;
      if(api.storage.get(draftKey)?.respondent===s.respondent)api.storage.remove(draftKey);
      status.innerHTML=e('資料已送出');
    } catch (error) {status.textContent=error.message+'。上傳或儲存失敗，可下載備份。';retry.hidden=false;}
    finally {sending=false;const next=view.querySelector('#restart');if(next)next.disabled=false;}
  }
  function done(){
    if(practice) {
      view.innerHTML='<section class="panel done">'+headline('測試完成，資料未送出')+
        '<div class="actions">'+button('重新測試','again')+'<button id="formal">開始正式研究</button></div></section>';
      view.querySelector('#again').onclick=()=>{s=fresh();begin(api.localAssignment());};
      view.querySelector('#formal').onclick=()=>{api.storage.remove(draftKey);changeMode(false);};
      return;
    }
    view.innerHTML='<section class="panel done"><div class="success-icon" aria-hidden="true">✓</div>'+headline('感謝你的參與！')+
      '<h2 id="receipt"></h2><p id="status" role="status"></p><div class="actions"><button id="retry" hidden>'+e('重新送出')+'</button><button id="backup">'+e('下載備份檔（JSON）')+'</button>'+
      (kiosk?'<button id="restart" class="primary" disabled>'+e('下一位受試者 →')+'</button>':'')+'</div></section>';
    view.querySelector('#backup').onclick=()=>api.backup(s.payload);
    view.querySelector('#retry').onclick=upload;
    if(kiosk)view.querySelector('#restart').onclick=()=>{
      if(!uploaded)api.retain(s.payload);
      // 現場施測：下一位沿用上一位選的實驗主持人作為預設值（仍可修改；專屬連結固定不變）
      const prev=fixedCollector||s.collector;api.storage.remove(draftKey);s=fresh(prev);uploaded=false;save();render();
    };
    displayNumber();upload();
  }
  function render(){
    displayNumber();
    const idx=pages.indexOf(s.page.replace("feedback","sort"));
    document.querySelector('#steps').innerHTML='<div class="track"><i style="width:'+((idx+1)/labelsZh.length*100)+'%"></i></div><ol>'+labelsZh.map((name,i)=>'<li class="'+(idx===i?'current':idx>i?'past':'')+'" '+(idx===i?'aria-current="step"':'')+'><b>'+(idx>i?'✓':i+1)+'</b><span>'+e(name)+'</span></li>').join('')+'</ol>';
    if(s.page==='welcome')welcome();
    else if(s.page==='initial'||s.page==='final'||s.page.startsWith('feedback'))questionnaire();
    else if(s.page==='instructions')instructions();
    else if(s.page.startsWith('sort'))mountSort(view,currentSort(),save,()=>advance('feedback'+currentSort().order));
    else done();
  }
  if(practice && s.page==='welcome') begin(api.localAssignment());
  else {save();render();}
  if(practice) return;
  api.recover(s.respondent);
  window.addEventListener('online',()=>{api.recover(s.respondent);if(s.page==='done'&&!uploaded)upload();});
})();

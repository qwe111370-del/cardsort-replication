(() => {
  const M=Materials, api=StudyAPI, view=document.querySelector('#view');
  // 不使用專屬連結：實驗主持人由受試者資料頁的下拉欄位選擇（網址的 c 參數一律忽略）
  const params=new URLSearchParams(location.search);
  const kiosk=params.get('kiosk')==='1';
  const draftKey=api.prefix+'draft:'+kiosk;
  const now=()=>new Date().toISOString();
  function uuid() {
    const b=crypto.getRandomValues(new Uint8Array(16)); b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
    return Array.from(b,(v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('');
  }
  function fresh(collector='') {
    const start=now();
    return {respondent:uuid(),collector,zh:true,consent:false,page:'welcome',startedAt:start,entered:start,
      pageTimes:Object.fromEntries(Logic.pages.map(p=>[p,0])),answers:{crtSeenWhich:'',note:''},sort:[],interactions:[],lastCategory:0,lastOrder:0};
  }
  let s=api.storage.get(draftKey)||fresh(), uploaded=false, sending=false;
  function save(){if(!uploaded) api.storage.set(draftKey,s);}
  function e(str){return String(str).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  const zh=t=>'<small class="zh" lang="zh-Hant">'+e(t)+'</small>';
  const pair=(en,cn)=>'<p>'+e(en)+zh(cn)+'</p>';
  const headline=(en,cn)=>'<h1 tabindex="-1">'+e(en)+'</h1>'+zh(cn);
  const button=(en,cn,id)=>'<button class="primary" id="'+id+'">'+e(en)+zh(cn)+'</button>';
  window.StudyUI={escape:e,zh,headline,button};
  const labels=['Welcome','Questionnaire','Instructions','Card sort','Final questionnaire','Done'];
  const labelsZh=['歡迎','初始問卷','操作說明','卡片分類','最終問卷','完成'];
  const pages=[...Logic.pages,'done'];
  function language() {
    document.body.classList.toggle('english',!s.zh);
    const b=document.querySelector('#language');
    b.textContent='中文輔助 '+(s.zh?'開':'關');b.setAttribute('aria-pressed',String(s.zh));
  }
  document.querySelector('#language').onclick=()=>{s.zh=!s.zh;language();save();};
  document.querySelector('#banner').hidden=!!api.endpoint;
  function advance(page) {
    const end=now();
    s.pageTimes[s.page]=Logic.seconds(s.entered,end);
    if(page==='sort') s.sortStartedAt=end;
    if(s.page==='sort') s.sortFinishedAt=end;
    if(page==='done') {
      s.finishedAt=end;
      s.payload=Logic.payload(s,{userAgent:navigator.userAgent,screen:screen.width+'x'+screen.height,
        viewport:innerWidth+'x'+innerHeight,touch:navigator.maxTouchPoints>0,tz:Intl.DateTimeFormat().resolvedOptions().timeZone,kiosk});
    }
    s.page=page;s.entered=end;save();render();window.scrollTo(0,0);view.querySelector('h1')?.focus({preventScroll:true});
  }
  function welcome(){
    view.innerHTML='<div class="welcome-grid"><article class="panel intro"><div class="study-art" aria-hidden="true"><div class="art-card a"></div><div class="art-card b"></div><div class="art-card c"><i></i><i></i><i></i></div></div><div class="intro-copy"><div class="eyebrow">Cognitive human factors · Group 09</div>'+
      headline('Card sorting study','卡片分類研究')+'<div class="meta">◷ &nbsp;20 minutes <span>·</span> Anonymous study</div>'+
      M.welcome.map(p=>pair(...p)).join('')+'</div></article>'+
      '<form class="panel consent" id="entry"><h2>Informed consent</h2>'+zh('知情同意')+
      '<p lang="zh-Hant">本研究採匿名方式，不收集姓名與聯絡方式，約需 20 分鐘。你可隨時退出。資料供「認知人因」課程第 9 組復現研究分析；彙總結果與匿名作答資料（不含文字意見）會公開於網站，供研究復現使用。</p>'+
      '<label class="agree"><input type="checkbox" id="agree" required '+(s.consent?'checked':'')+'><span>我已滿 18 歲並同意參加<small>I am 18 or older and agree to participate</small></span></label>'+
      button('Begin study →','開始研究','begin')+'</form></div>';
    const form=view.querySelector('form');
    form.onchange=()=>{s.consent=form.querySelector('#agree').checked;save();};
    form.onsubmit=async ev=>{
      ev.preventDefault(); if(form.dataset.busy)return;form.dataset.busy='1';
      for(const el of form.elements)el.disabled=true;
      form.querySelector('#begin').textContent='Preparing study…';
      // 分派在選擇實驗主持人之前進行（domain 題依卡片集而定），collector 先送空字串
      Object.assign(s,await api.assign('',s.respondent));
      s.cardsShown=Logic.sample(M.cards[s.variant[0]],Number(s.variant.slice(1)));advance('initial');
    };
  }
  const title=(en,cn)=>'<h2 class="section-title">'+e(en)+zh(cn)+'</h2>';
  function question(q,num,kind='radio',anchors) {
    const val=s.answers[q.id];
    const heading='<legend><span class="qnum">'+String(num).padStart(2,'0')+'</span><span>'+e(q.en)+zh(q.zh)+'</span></legend>';
    let body='';
    if(kind==='text')body='<textarea name="'+q.id+'" aria-label="'+e(q.en)+'" placeholder="Optional">'+e(val||'')+'</textarea>';
    else if(kind==='scale') {
      body='<div class="scale">'+[1,2,3,4,5].map(i=>'<label><input type="radio" name="'+q.id+'" value="'+i+'" '+(val===i?'checked':'')+'><span>'+i+'</span></label>').join('')+'</div><div class="anchors"><span>'+e(anchors[0])+zh(anchors[2])+'</span><span>'+e(anchors[1])+zh(anchors[3])+'</span></div>';
    } else body='<div class="options">'+q.options.map((o,i)=>'<label class="option"><input type="radio" name="'+q.id+'" value="'+e(o)+'" '+(val===o?'checked':'')+'><span>'+e(o)+zh(q.translations[i])+'</span></label>').join('')+'</div>';
    return '<fieldset class="panel question" data-id="'+q.id+'" '+(kind!=='text'?'data-required':'')+'>'+heading+body+'</fieldset>';
  }
  // 研究團隊用的行政欄位（非論文原文題目）：實驗主持人，必填
  function experimenter() {
    return '<fieldset class="panel question staff" data-id="collector" data-select-required><div class="staff-tag">For the research team · 研究人員用</div>'+
      '<label for="collector" class="staff-label"><span>Experimenter</span>'+zh('實驗主持人（請選擇帶你進行本研究的組員）')+'</label>'+
      '<div class="select-wrap"><select id="collector" name="collector"><option value="">請選擇 / Select…</option>'+
      Object.entries(M.collectors).map(([v,n])=>'<option value="'+v+'" '+(s.collector===v?'selected':'')+'>'+e(n)+'</option>').join('')+'</select></div></fieldset>';
  }
  function questionnaire(final) {
    let n=0;
    const item=q=>question(q,++n);
    let html;
    if(!final) html=experimenter()+title('Demographics','基本資料')+[...M.demo,M.domains[s.variant[0]]].map(item).join('')+
      title('Mathematical questions','數學問題')+M.crt.map(item).join('')+'<div id="seen-which" '+(s.answers.crtSeen==='Yes'?'':'hidden')+'>'+question(M.which,++n,'text')+'</div>'+item(M.att1);
    else html=title('Feedback','分類體驗')+M.feedback.map(([id,en,cn,...a])=>question({id,en,zh:cn},++n,'scale',a)).join('')+
      title('I am someone who …','我是這樣的人……')+'<div class="scale-key">'+M.scale.map((v,i)=>'<span><b>'+(i+1)+'</b> '+e(v)+zh(M.scaleZh[i])+'</span>').join('')+'</div>'+
      M.big5.map(([en,cn],i)=>question({id:'bf'+(i+1),en,zh:cn},++n,'scale',[M.scale[0],M.scale[4],M.scaleZh[0],M.scaleZh[4]])).join('')+item(M.att2)+question(M.note,++n,'text');
    view.innerHTML='<div class="survey">'+headline(final?'Final questionnaire':'Initial questionnaire',final?'最終問卷':'初始問卷')+'<form novalidate>'+html+'<p class="error" role="alert"></p>'+button(final?'Submit study →':'Continue →',final?'送出研究':'繼續','next')+'</form></div>';
    const form=view.querySelector('form');
    form.oninput=ev=>{
      const el=ev.target;
      if(el.name==='collector'){s.collector=el.value;el.closest('fieldset').classList.remove('invalid');el.removeAttribute('aria-invalid');save();return;}
      s.answers[el.name]=el.closest('.scale')?Number(el.value):el.value;
      el.closest('fieldset').classList.remove('invalid');el.removeAttribute('aria-invalid');
      if(el.name==='crtSeen') {
        form.querySelector('#seen-which').hidden=el.value!=='Yes';
        if(el.value!=='Yes'){s.answers.crtSeenWhich='';form.elements.crtSeenWhich.value='';}
      }save();
    };
    form.onsubmit=ev=>{
      ev.preventDefault();let first;
      const staff=form.querySelector('[data-select-required]');
      if(staff) {
        const sel=staff.querySelector('select'),empty=!Object.hasOwn(M.collectors,sel.value);
        staff.classList.toggle('invalid',empty);
        if(empty){first=staff;sel.setAttribute('aria-invalid','true');}
      }
      for(const field of form.querySelectorAll('[data-required]')) {
        const empty=!field.querySelector(':checked');field.classList.toggle('invalid',empty);
        if(empty) {first??=field;field.querySelector('input').setAttribute('aria-invalid','true');}
      }
      if(first) {
        form.querySelector('[role=alert]').textContent='Please answer the highlighted questions.';
        first.scrollIntoView({block:'center'});first.querySelector('input,select').focus({preventScroll:true});return;
      }
      advance(final?'done':'instructions');
    };
  }
  function instructions() {
    const count=s.cardsShown.length;
    view.innerHTML='<section class="instructions">'+headline('Instructions','操作說明')+
      pair('You will be presented with a list of '+(count===50?'fifty (50)':'thirty (30)')+' cards. Follow the instructions on the next screen to sort all cards into categories in a way that makes sense to you. If you change your mind about anything while sorting, you can adjust it to your liking at any time.','你將看到 '+count+' 張卡片。請依下一頁的指示，用你覺得合理的方式將所有卡片分類。過程中若改變心意，隨時可以調整。')+
      pair('This is not a test of your ability, there are no right or wrong answers.','本活動不測試你的能力，答案沒有對錯。')+
      pair("That's it, let's get started!",'就這麼簡單，讓我們開始吧！')+
      '<div class="step-grid">'+M.steps.map((parts,i)=>'<article class="panel step"><span class="stepicon" aria-hidden="true">'+['▤','↗','✎','⊞'][i]+'</span><h2>'+(i+1)+'. Step</h2>'+parts.map(p=>pair(...p)).join('')+'</article>').join('')+'</div>'+
      button('Start sorting →','開始分類','start-sort')+'</section>';
    view.querySelector('#start-sort').onclick=()=>advance('sort');
  }
  async function upload(){
    if(sending||uploaded)return;
    const status=view.querySelector('#status'),retry=view.querySelector('#retry');
    sending=true;retry.hidden=true;
    try {
      api.retain(s.payload);
      if(!api.endpoint){status.textContent='Saved on this device · 示範資料已存於本機';return;}
      status.textContent='Uploading… · 資料上傳中';
      await api.send(s.payload);uploaded=true;
      if(api.storage.get(draftKey)?.respondent===s.respondent)api.storage.remove(draftKey);
      status.textContent='Submitted · 資料已送出';
    } catch {status.textContent='Upload or local save failed · 請下載備份，或重新送出。';retry.hidden=false;}
    finally {sending=false;const next=view.querySelector('#restart');if(next)next.disabled=false;}
  }
  function done(){
    view.innerHTML='<section class="panel done"><div class="success-icon" aria-hidden="true">✓</div>'+headline('Thank you!','感謝你的參與！')+
      '<p id="status" role="status"></p><div class="actions"><button id="retry" hidden>Retry · 重試</button><button id="backup">Download backup (JSON) · 下載備份檔</button>'+
      (kiosk?'<button id="restart" class="primary" disabled>下一位受試者 →</button>':'')+'</div></section>';
    view.querySelector('#backup').onclick=()=>api.backup(s.payload);
    view.querySelector('#retry').onclick=upload;
    if(kiosk)view.querySelector('#restart').onclick=()=>{
      if(!uploaded)api.retain(s.payload);
      // 現場施測：下一位沿用上一位選的實驗主持人作為預設值（仍可修改）
      const prev=s.collector;api.storage.remove(draftKey);s=fresh(prev);uploaded=false;save();render();
    };
    upload();
  }
  function render(){
    language();
    const idx=pages.indexOf(s.page);
    document.querySelector('#steps').innerHTML='<div class="track"><i style="width:'+((idx+1)/6*100)+'%"></i></div><ol>'+labels.map((name,i)=>'<li class="'+(idx===i?'current':idx>i?'past':'')+'" '+(idx===i?'aria-current="step"':'')+'><b>'+(idx>i?'✓':i+1)+'</b><span>'+name+zh(labelsZh[i])+'</span></li>').join('')+'</ol>';
    if(s.page==='welcome')welcome();
    else if(s.page==='initial'||s.page==='final')questionnaire(s.page==='final');
    else if(s.page==='instructions')instructions();
    else if(s.page==='sort')mountSort(view,s,save,()=>advance('final'));
    else done();
  }
  save();render();api.recover(s.respondent);
  window.addEventListener('online',()=>{api.recover(s.respondent);if(s.page==='done'&&!uploaded)upload();});
})();

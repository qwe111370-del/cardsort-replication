"use strict";
const byId = id => document.getElementById(id);
const query = new URL(location.href).searchParams;
const preview = query.get("file");
const domainNames = {E:"電商", B:"銀行"};

function layout(meta) {
  const variants = meta.variants ?? Object.keys(meta.n);
  const roles = meta.roles ?? Object.fromEntries(Object.keys(domainNames).map(domain => {
    const [full, subset] = variants.filter(v => v.startsWith(domain)).sort((a,b) => +b.slice(1)-a.slice(1));
    return [domain, {full, subset}];
  }));
  const titles = meta.variantTitles ?? Object.fromEntries(variants.map(v => [
    v, domainNames[v[0]]+" · "+(v===roles[v[0]].full?"完整":"子集")+" "+v.slice(1)+" 張"
  ]));
  return {variants, roles, titles};
}
function participants(meta) {
  return meta.participants ?? Object.values(meta.n).reduce((a,b)=>a+b,0);
}
const fields = { time:"分類時間（秒）", categories:"類別數", labelClarity:"標籤清晰度", sortDifficulty:"分類容易度",
  concentration:"維持專注", timeAmount:"時間感受", cardQuantity:"卡片數量感受",
  bfExtra:"外向性", bfAgree:"親和性", bfConsc:"盡責性", bfNegEmo:"負向情緒", bfOpenMind:"開放性", crt:"認知反思",
  r:"矩陣相關 r", ami:"分群 AMI", themes:"主題數", withinR90:"r ≥ .90 所需人數" };
const number = (value, digits=3) => value == null ? "無法估計" : Number(value.toFixed(digits)).toLocaleString("zh-TW", {maximumFractionDigits:digits});
const lack = n => "資料不足（需 ≥ "+n+" 人）";

function add(parent, tag, text, css) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (css) el.className = css;
  parent.append(el);
  return el;
}
function panel(parent, title, css="") {
  const box = add(parent, "article", null, "panel "+css);
  add(box, "h3", title);
  return box;
}
function table(parent, headers, rows) {
  const t = add(add(parent,"div",null,"scroll"),"table");
  const head = add(t.createTHead(),"tr");
  headers.forEach(h => {add(head,"th",h).scope="col";});
  const body = t.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    row.forEach(value => add(tr,"td", value));
  }
}

function comparisons(d) {
  for (const domain of ["E","B"]) {
    const box = panel(byId("comparisons"), domain==="E"?"電商卡片集":"銀行卡片集","domain "+(domain==="B"?"bank":""));
    const result = d.rq1[domain];
    if (result.required) {add(box,"p",lack(result.required)); continue;}
    const values = add(box,"div",null,"numbers");
    for (const metric of ["r","ami"]) {
      const col = add(values,"div");
      add(col,"span",fields[metric]);
      add(col,"strong",number(result[metric]));
      add(col,"small","論文 "+number(d.comparison.find(x=>x.scope===domain && x.metric===metric).paper));
    }
    add(box,"p","Mantel p = "+number(result.p)+"　·　完整組 / 子集組 k = "+result.k.map(x=>x??"—").join(" / "));
  }
  const box = byId("detail");
  add(box,"h3","論文基準與分析結果");
  table(box,["情境","指標","論文基準","分析值"],d.comparison.map(x=>{
    const v = x.currentVariant ?? x.scope;
    let current = number(x.current);
    if (x.current == null) {
      const entry = x.metric==="time"?d.basic[x.scope[0]].time:
        x.metric==="withinR90"?d.rq2[v]:d.rq1[x.scope];
      current = entry?.required ? lack(entry.required) : x.metric==="withinR90"?"未達門檻":current;
      if (x.metric==="themes" && d.themes[v].required) current = lack(d.themes[v].required);
    }
    return [x.paperVariant && x.paperVariant!==v ? x.paperVariant+" → "+v : v,fields[x.metric],number(x.paper),current];
  }));
  for (const domain of ["E","B"]) {
    add(box,"h3",(domain==="E"?"電商":"銀行")+" · 基本差異");
    table(box,["指標","完整組中位數","子集中位數","U","p","效果量 r"], Object.entries(d.basic[domain]).map(([key,x])=>
      [fields[key],...(x.required?[lack(x.required),"—","—","—","—"]:[x.full,x.subset,x.u,x.p,x.r].map(v=>number(v)))]));
  }
}

function heatmaps(d, {variants, titles}) {
  for (const v of variants) {
    const box = panel(byId("heatmaps"), titles[v]);
    const {cards,similarity} = d.matrices[v];
    if(d.matrices[v].required){add(box,"p",lack(d.matrices[v].required));continue;}
    const canvas = add(box,"canvas");
    const size=cards.length;
    canvas.width=canvas.height=size;
    canvas.tabIndex=0;
    canvas.setAttribute("aria-label", titles[v]+"相似度矩陣，可用方向鍵選擇卡對");
    const ctx=canvas.getContext("2d");
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
      const t=similarity[y][x]/100;
      ctx.fillStyle="rgb("+[240-173*t,242-186*t,252-50*t].map(Math.round).join(",")+")";
      ctx.fillRect(x,y,1,1);
    }
    let x=0,y=1;
    const info=add(box,"p",null,"readout");
    info.setAttribute("aria-live","polite");
    const show=()=>{info.textContent=cards[y]+" × "+cards[x]+" · "+number(similarity[y][x],1)+"%";};
    show();
    const bound=k=>Math.min(size-1,Math.max(0,k));
    const point=e=>{
      const rect=canvas.getBoundingClientRect();
      x=bound(Math.floor(size*(e.clientX-rect.left)/rect.width));
      y=bound(Math.floor(size*(e.clientY-rect.top)/rect.height));
      show();
    };
    canvas.onpointermove=canvas.onpointerdown=point;
    canvas.onkeydown=e=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(delta){e.preventDefault();x=bound(x+delta[0]);y=bound(y+delta[1]);show();}
    };
  }
}

function sampleChart(d, {titles, roles}) {
  const select=byId("which"), target=byId("target"), box=byId("curve");
  function draw() {
    box.replaceChildren();
    const v=select.value;
    target.options[1].disabled=v===roles[v[0]].full;
    if(target.selectedOptions[0].disabled) target.value="within";
    const data=d.rq2[v][target.value] || d.rq2[v];
    if(data.required){add(box,"p",lack(data.required));return;}
    const {curve}=data;
    add(box,"p","首次達標　矩陣相關 r ≥ .90："+(data.rN==null?"未達":data.rN+" 人")+"　／　AMI ≥ .70："+(data.amiN==null?"未達":data.amiN+" 人"));
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("viewBox","0 0 640 238");
    svg.setAttribute("class","chart");
    svg.setAttribute("role","img");
    svg.setAttribute("aria-label",titles[v]+" 的樣本數與平均相關、AMI 曲線");
    box.append(svg);
    function element(tag, attrs, text) {
      const el=document.createElementNS(svg.namespaceURI,tag);
      Object.entries(attrs).forEach(([k,val])=>el.setAttribute(k,val));
      if(text!=null) el.textContent=text;
      svg.append(el);
    }
    const low=Math.min(0,...curve.flatMap(p=>[p.r??0,p.ami??0]));
    const ymin=low<0?Math.floor(low*4)/4:0;
    const x=n=>43+(n-2)/(curve.at(-1).n-2)*571;
    const y=t=>194-170*(t-ymin)/(1-ymin);
    for(let t=ymin;t<=1;t+=.25){
      element("line",{x1:43,x2:614,y1:y(t),y2:y(t),stroke:"#e4e6f0"});
      element("text",{x:37,y:y(t)+4,"text-anchor":"end"},number(t,2));
    }
    const maxN=curve.at(-1).n;
    for(const n of [...new Set([2,Math.round((maxN+2)/2),maxN])])element("text",{x:x(n),y:216,"text-anchor":"middle"},n);
    element("text",{x:330,y:234,"text-anchor":"middle"},"抽樣人數 n");
    for(const [key,color] of [["r","#4f46e5"],["ami","#087766"]]){
      let path="",start=true;
      for(const p of curve){
        if(p[key]==null){start=true;continue;}
        path+=(start?"M":"L")+x(p.n)+" "+y(p[key])+" ";start=false;
      }
      element("path",{d:path,fill:"none",stroke:color,"stroke-width":3});
    }
    const caption=add(box,"p");
    add(caption,"span","━ 矩陣相關 r　").style.color="#4f46e5";
    add(caption,"span","━ 分群 AMI").style.color="#087766";
    const details=add(box,"details");
    add(details,"summary","查看各樣本數的平均值");
    table(details,["人數","r","AMI"],curve.map(p=>[p.n,number(p.r),number(p.ami)]));
  }
  select.onchange=target.onchange=draw;
  draw();
}

function render(d, source) {
  const m=d.meta;
  const design=layout(m);
  const {variants, titles, roles}=design;
  byId("which").replaceChildren();
  variants.forEach(v=>{add(byId("which"),"option",titles[v]).value=v;});
  byId("question").textContent="從 "+roles.E.full.slice(1)+" 張減至 "+roles.E.subset.slice(1)+" 張，參與者的分類結構有多相似？";
  byId("live-method").hidden=m.design!=="within-domain-30-18";
  for(const id of ["comparisons","detail","heatmaps","splits","themes","audit"]) byId(id).replaceChildren();
  byId("source").classList.toggle("paper",source==="paper");
  byId("source").textContent=source==="paper"?"論文原始資料 · 驗證用":"本次收集";
  add(byId("source"),"small","更新於 "+new Date(m.generatedAt).toLocaleString("zh-TW"));
  byId("sample").textContent="納入 "+participants(m)+" 人（依論文原作全數納入；注意力檢查未通過 "+(m.attentionFailed??0)+" 人"+(m.excludeAttention?"，已排除 "+m.excluded+" 人":"")+"），重複 "+m.duplicates+" 筆。"+variants.map(v=>v+"（n = "+m.n[v]+"）").join("、");
  comparisons(d);heatmaps(d,design);sampleChart(d,design);
  for(const v of variants){
    const box=panel(byId("splits"),titles[v]);
    table(box,["特質","低／高組人數","高低組 r","隨機平均 r"],Object.entries({...d.rq3[v],crt:d.rq4[v]}).map(([key,val])=>
      [fields[key],...(val.required?[lack(val.required),"—","—"]:[val.lowN+"／"+val.highN,number(val.r),number(val.randomMean)])]));
    const t=d.themes[v], card=panel(byId("themes"),titles[v]);
    if(t.required){add(card,"p",lack(t.required));continue;}
    add(card,"p",t.count+" 個主題 · 前十名（人）");
    const list=add(card,"ol");
    t.top.forEach(row=>add(add(list,"li",row.theme),"span",row.people));
  }
  byId("pending").textContent="待人工編碼的相異標籤共 "+d.uncodedLabels+" 個。每位參與者在同一主題最多計一次。";
  byId("method-counts").textContent="分析人數："+variants.map(v=>v+" "+m.n[v]+" 人").join("、")+"。置換 "+m.permutations+" 次，每個樣本數重抽 "+m.resamples+" 次，各特質隨機分半 "+m.resamples+" 次。"+(m.quick?"快速測試模式。":"");
  if(d.publishedMatrixCheck){
    const audit=byId("audit");
    add(audit,"h3","論文附錄矩陣核對");
    add(audit,"p","原研究各情境保留 40 人（含注意力檢查未過者），以 scikit-bio mantel 預設的 Pearson 相關比較矩陣；本站主分析依此作法。下表為原附錄矩陣的核對值。");
    table(audit,["卡片集","Pearson","Spearman","AMI"],Object.entries(d.publishedMatrixCheck).map(([k,v])=>[k,number(v.pearson),number(v.spearman),number(v.ami)]));
  }
}

async function progress(){
  const url=window.CARDSORT_CONFIG?.apiUrl;
  if(!url)return;
  const box=byId("progress-body");
  try{
    const endpoint=new URL(url,location.href);
    endpoint.searchParams.set("action","stats");
    const res=await fetch(endpoint,{cache:"no-store"});
    const stats=await res.json();
    if(!res.ok||!stats.ok)throw Error();
    box.replaceChildren();
    add(box,"h3","已完成 "+stats.total+" / 25 人　·　有效 "+stats.valid+" 人");
    const grid=add(box,"div",null,"grid four");
    for(const v of Object.keys(stats.byVariant)){
      const label=add(grid,"label",v+"　"+(stats.byVariant[v]??0)+" / 13");
      const bar=add(label,"progress");bar.max=13;bar.value=stats.byVariant[v]??0;
    }
  }catch{box.textContent="暫時無法取得收集進度。";}
}
const sourceButtons=document.querySelectorAll(".segments button");
const files={live:"results/"+(preview && /^[A-Za-z0-9_-]+\.json$/.test(preview)?preview:"results.json"),paper:"results/paper.json"};
let selectionVersion=0;
let liveVersion=0;
let liveGeneratedAt;
let liveReceived;
let progressTimer;
const pollIntervalMs=15_000;
const pollLimitMs=8*60_000;

async function fetchJson(url, options){
  const res=await fetch(url,options);
  if(!res.ok) throw Error("無法取得分析資料");
  return res.json();
}

function load(source){
  return fetchJson(files[source],{cache:"no-cache"});
}

async function loadLive(snapshot){
  const version=++liveVersion;
  const data=snapshot ?? await load("live");
  const counts=layout(data.meta).variants.map(v=>data.meta.n[v]);
  const total=participants(data.meta);
  const ready=counts.length===4 && counts.every(n=>n>=4);
  if(version===liveVersion){
    liveGeneratedAt=data.meta.generatedAt;
    liveReceived=data.meta.received;
    const note=byId("source-note");
    note.hidden=ready;
    note.textContent=ready?"":"本次收集目前 "+total+" 人，人數不足時先顯示以論文原始資料驗證分析程式的結果。";
  }
  return {data,ready};
}

function updateProgress(source, refreshed){
  const section=byId("progress");
  section.hidden=!!preview || source==="paper" || !window.CARDSORT_CONFIG?.apiUrl;
  if(section.hidden){
    clearInterval(progressTimer);
    progressTimer=undefined;
    return;
  }
  if(!progressTimer || refreshed) progress();
  if(!progressTimer) progressTimer=setInterval(progress,30000);
}

async function selectSource(source, updateUrl=false, snapshot){
  const version=++selectionVersion;
  byId("source-error").textContent="";
  try{
    let data;
    if(source!=="paper"){
      const live=await loadLive(snapshot);
      if(version!==selectionVersion) return;
      source=source || (live.ready?"live":"paper");
      data=live.data;
    }
    if(source==="paper") data=await load("paper");
    if(version!==selectionVersion) return;
    render(data,source);
    for(const button of sourceButtons) button.setAttribute("aria-pressed",String(button.dataset.source===source));
    if(updateUrl){
      const url=new URL(location.href);
      url.searchParams.set("source",source);
      history.replaceState(history.state,"",url);
    }
    updateProgress(source,!!snapshot);
    return true;
  }catch{
    if(version!==selectionVersion) return;
    if(!document.querySelector('.segments [aria-pressed="true"]')) byId("source").textContent="分析資料未載入";
    byId("source-error").textContent="無法載入分析結果，請點選資料來源重試。";
  }
}

async function pollForResults(baseline){
  const deadline=Date.now()+pollLimitMs;
  let nextPoll=Date.now()+pollIntervalMs;
  while(Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,Math.min(nextPoll,deadline)-Date.now())));
    const now=Date.now();
    if(now>=deadline) break;
    nextPoll=now+pollIntervalMs;
    try{
      const data=await fetchJson(files.live+"?t="+now,{
        cache:"no-store", signal:AbortSignal.timeout(Math.min(pollIntervalMs,deadline-now))
      });
      const generatedAt=data.meta?.generatedAt;
      // 直接顯示本次輪詢取得的新版，避免再次讀到快取中的舊檔。
      if(Date.now()<deadline && generatedAt && generatedAt!==baseline && await selectSource("live",true,data)){
        return generatedAt;
      }
    }catch{ /* 發布期間檔案可能暫時無法讀取，下一次輪詢再試。 */ }
  }
}

async function requestRefresh(){
  const button=byId("refresh"), status=byId("refresh-status");
  if(button.disabled || byId("progress").hidden) return;
  button.disabled=true;
  const baseline=liveGeneratedAt;
  status.textContent="正在要求重新分析…";
  try{
    // 沒有新資料時，分析不會發布新版本；先比對後台人數，避免白等 8 分鐘。
    if(typeof liveReceived==="number"){
      try{
        const statsUrl=new URL(window.CARDSORT_CONFIG.apiUrl,location.href);
        statsUrl.searchParams.set("action","stats");
        const stats=await fetchJson(statsUrl,{cache:"no-store",signal:AbortSignal.timeout(15_000)});
        if(stats.ok && stats.total===liveReceived){
          status.textContent="目前結果已包含全部 "+stats.total+" 人，沒有新資料需要更新。";
          return;
        }
      }catch{ /* 取不到人數時照常要求更新。 */ }
    }
    const url=new URL(window.CARDSORT_CONFIG.apiUrl,location.href);
    url.searchParams.set("action","refresh");
    const result=await fetchJson(url,{cache:"no-store",signal:AbortSignal.timeout(15_000)});
    if(!result.ok || typeof result.triggered!=="boolean") throw Error(result.error);
    if(result.triggered){
      status.textContent="已開始重新分析，約 2～3 分鐘後會自動換上新結果。";
    }else{
      const time=new Date(result.lastRefreshAt).toLocaleString("zh-TW");
      const minutes=Math.ceil(result.retryAfter/60);
      // 上一次要求的分析已經跑完（目前結果比要求時間新），就不必再等待。
      if(baseline && Date.parse(baseline)>Date.parse(result.lastRefreshAt)){
        status.textContent="目前已是最新結果（分析時間 "+new Date(baseline).toLocaleString("zh-TW")+"）；若要再次更新，請約 "+minutes+" 分鐘後再試。";
        return;
      }
      status.textContent=time+" 已有人要求更新，結果完成後會自動換上；若要再次更新，請約 "+minutes+" 分鐘後再試。";
    }
    const generatedAt=await pollForResults(baseline);
    status.textContent=generatedAt?"已更新：分析時間 "+new Date(generatedAt).toLocaleString("zh-TW"):
      "分析還沒完成，請稍後重新整理頁面。";
  }catch(error){
    status.textContent=error.message==="refresh not configured"?"手動更新尚未設定完成。":"暫時無法要求更新，請稍後再試。";
  }finally{
    button.disabled=false;
  }
}

byId("refresh").onclick=requestRefresh;
for(const button of sourceButtons) button.onclick=()=>selectSource(button.dataset.source,true);
const requested=new URL(location.href).searchParams.get("source");
if(requested==="paper") loadLive().catch(()=>{}); // 更新收集人數說明，獨立於論文資料載入。
selectSource(requested==="live" || requested==="paper"?requested:null);

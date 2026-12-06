(() => {
  // 收集人員中心：一般連結由受試者選主持人；專屬連結（?c=R 等）主持人固定
  const api=StudyAPI, names=Materials.collectors, variants=Logic.variants;
  const TOTAL_TARGET=25, VARIANT_TARGET=13;
  const codes=Object.keys(names);
  document.querySelector('#banner').hidden=!!api.endpoint;
  const view=document.querySelector('#view');
  const link=new URL('index.html',location.href);
  const kioskLink=new URL('index.html',location.href);kioskLink.searchParams.set('kiosk','1');
  const testLink=new URL(link);testLink.searchParams.set('test','1');
  view.innerHTML='<div class="eyebrow">卡片分類研究</div><h1>收集人員中心</h1><p class="lead">一般連結由受試者在資料頁選擇實驗主持人；專屬連結（網址加 ?c=R、?c=L、?c=T 或 ?c=W）會固定主持人、不顯示選單。進度依主持人分別統計。</p>'+
    '<section class="panel share share-single"><div><h2>受試者實驗連結</h2><label for="link">共用連結（傳給受試者或印出 QR code）</label><div class="copyrow"><input id="link" readonly><button id="copy">複製連結</button></div><label for="test-link">測試模式連結</label><div class="copyrow"><input id="test-link" readonly><button id="copy-test">複製測試連結</button></div><p id="copy-status" role="status"></p>'+
    '<p class="lead" style="font-size:14px;margin-top:14px">現場施測（同一台電腦連續施測多位受試者）請用：</p><a id="kiosk" class="toplink" target="_blank" rel="noopener">開啟現場施測模式 ↗</a></div>'+
    '<div class="qr"><canvas aria-label="受試者實驗連結 QR code"></canvas><button id="png">下載 QR PNG ↓</button></div></section>'+
    '<section class="panel stats"><div class="stats-head"><h2>即時收集進度</h2><small>每 30 秒更新</small></div><p role="status" id="stats-status"></p><div class="metrics"><div>總進度<strong><span id="total">—</span> <small>/ '+TOTAL_TARGET+'</small></strong><progress id="overall" max="'+TOTAL_TARGET+'" value="0" aria-label="總進度"></progress></div><div>有效人數<strong id="valid">—</strong></div><div>最後一筆時間<strong class="stamp" id="last">—</strong></div></div><div class="progress-grid"><div><h3>各實驗情境</h3>'+variants.map(v=>row(v,v,VARIANT_TARGET)).join('')+'</div><div><h3>各分派組人數</h3>'+Logic.arms.map(a=>row(a,a)).join('')+'</div><div><h3>各實驗主持人</h3>'+codes.map(c=>row(c,names[c])).join('')+'</div></div></section>';
  function row(id,label,target){
    const progress=target?'<progress max="'+target+'" value="0" aria-label="'+label+'" id="bar-'+id+'"></progress>':'';
    return '<div class="progress-row'+(target?'':' count-only')+'"><span>'+label+'</span>'+progress+'<small id="count-'+id+'">—</small></div>';
  }
  const $=id=>document.getElementById(id);
  $('test-link').value=testLink.href;
  $('link').value=link.href;$('kiosk').href=kioskLink.href;
  // QR 編碼使用 kazuhikoarase/qrcode-generator 1.4.4（MIT），保留四模組靜區。
  const qr=qrcode(0,'M');qr.addData(link.href);qr.make();
  const canvas=view.querySelector('canvas'),n=qr.getModuleCount(),cell=10;
  canvas.width=canvas.height=(n+8)*cell;
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#111827';
  for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(qr.isDark(r,c))ctx.fillRect((c+4)*cell,(r+4)*cell,cell,cell);
  function bindCopy(button,input) {$(button).onclick=async()=>{
    try{await navigator.clipboard.writeText($(input).value);$('copy-status').textContent='已複製連結';}
    catch{$(input).select();$('copy-status').textContent=document.execCommand('copy')?'已複製連結':'請複製已選取的連結';}
  };}
  bindCopy('copy','link');bindCopy('copy-test','test-link');
  $('png').onclick=()=>{const a=document.createElement('a');a.href=canvas.toDataURL('image/png');a.download='cardsort-study-qr.png';a.click();};
  async function refresh() {
    if(!api.endpoint){$('stats-status').textContent='示範模式未連接收集資料庫。';return;}
    try {
      const data=await api.stats();
      $('total').textContent=data.total;$('overall').value=data.total;$('valid').textContent=data.valid;
      $('last').textContent=data.lastSubmissionAt?new Date(data.lastSubmissionAt).toLocaleString('zh-TW'):'尚無資料';
      $('stats-status').textContent='上次更新 '+new Date(data.updatedAt).toLocaleTimeString('zh-TW');
      for(const [counts,ids] of [[data.byVariant,variants],[data.byArm,Logic.arms],[data.byCollector,codes]])for(const id of ids) {
        const count=counts[id]??0,bar=$('bar-'+id);
        if(bar) bar.value=count;
        $('count-'+id).textContent=bar?count+' / '+VARIANT_TARGET:count+' 人';
      }
    } catch {$('stats-status').textContent='目前無法取得最新進度，30 秒後會自動重試。';}
  }
  refresh();setInterval(refresh,30000);
})();

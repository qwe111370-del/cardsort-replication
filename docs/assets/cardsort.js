window.mountSort = function(root,s,save,finish) {
  const {escape:e,bilingual,headline,button}=StudyUI;
  let showIssues=false;
  let moving=null;
  let suppressClickUntil=0;
  const unplaced=()=>{
    const placed=new Set(s.sort.flatMap(g=>g.cards.map(x=>x.card)));
    return s.cardsShown.filter(c=>!placed.has(c));
  };
  const group=id=>s.sort.find(g=>g.categoryId===Number(id));
  const owner=card=>s.sort.find(g=>g.cards.some(x=>x.card===card));
  const unresolved=()=>s.sort.filter(g=>!g.name.trim());
  const log=(type,fields)=>s.interactions.push({t:Math.max(0,Date.now()-Date.parse(s.sortStartedAt)),type,card:null,from:null,to:null,categoryId:null,name:null,...fields});
  root.innerHTML=headline('Card sort','卡片分類')+
    '<p class="mobile-advice">建議使用電腦或平板操作。'+StudyUI.bilingual('On a phone, tap a card to move it.','使用手機時，可點選卡片來移動。')+'</p>'+
    '<div class="boardbar"><div>'+bilingual('Drag a card or select it to move it.','拖曳卡片，或點選卡片後選擇要移到的類別。')+'</div>'+button('Finish sort →','完成分類','finish')+'</div>'+
    '<div role="alert" id="issues"></div><div class="board" id="board"></div><dialog id="move-dialog" aria-labelledby="move-title"></dialog>';
  const board=root.querySelector('#board'), dialog=root.querySelector('dialog');
  const cardLabel=card=>bilingual(card,Materials.cardsZh[card]);
  const cardHTML=card=>'<button type="button" class="sort-card" data-card="'+e(card)+'"><span aria-hidden="true" class="grip">⠿</span><span class="card-label">'+cardLabel(card)+'</span></button>';
  function draw() {
    const left=unplaced(), unnamed=unresolved();
    const scroll=board.querySelector('.bank-list')?.scrollTop || 0;
    board.innerHTML='<section class="bank panel '+(showIssues&&left.length?'invalid':'')+'" data-target="bank"><h2>'+bilingual(left.length+' cards left','待分類（'+left.length+' 張）')+'</h2>'+'<div class="bank-list">'+left.map(cardHTML).join('')+'</div></section>'+
      '<section class="canvas" data-target="new" aria-label="分類區">'+s.sort.map(g=>
      '<section class="category tone'+((g.categoryId-1)%8)+(showIssues&&!g.name.trim()?' invalid':'')+'" data-target="'+g.categoryId+'"><div class="category-head"><input aria-label="類別 '+g.categoryId+' 的名稱" placeholder="為這個類別命名" data-name="'+g.categoryId+'" value="'+e(g.name)+'"><button type="button" data-delete="'+g.categoryId+'" aria-label="刪除類別 '+g.categoryId+'">×</button></div>'+g.cards.map(x=>cardHTML(x.card)).join('')+'</section>').join('')+
      '<div class="dropzone" data-target="new"><span aria-hidden="true">＋</span>'+bilingual('Drop here to create a new category','拖放到此處以建立新類別')+'</div></section>';
    board.querySelector('.bank-list').scrollTop=scroll;
    const issues=root.querySelector('#issues');
    issues.innerHTML=showIssues ? [left.length?bilingual(left.length+' cards still need a category.','還有 '+left.length+' 張卡片待分類。'):'',unnamed.length?bilingual(unnamed.length+' categories need a name.','還有 '+unnamed.length+' 個類別需要命名。'):''].filter(Boolean).join(' ') : '';
  }
  function focusCard(card) {
    Array.from(board.querySelectorAll('[data-card]')).find(b=>b.dataset.card===card)?.focus({preventScroll:true});
  }
  function move(card,target) {
    const from=owner(card);
    const origin=from?.categoryId ?? 'bank';
    if(String(origin)===String(target)) return;
    let to=group(target);
    if(target==='new') {
      to={categoryId:++s.lastCategory,name:'',cards:[]};
      s.sort.push(to); log('create',{categoryId:to.categoryId,name:''});
    }
    if(from) from.cards=from.cards.filter(x=>x.card!==card);
    if(to) to.cards.push({card,order:++s.lastOrder});
    log('move',{card,from:origin,to:to?.categoryId??'bank',categoryId:to?.categoryId??null});
    save(); draw();
    const placed=Array.from(board.querySelectorAll('[data-card]')).find(b=>b.dataset.card===card);
    placed?.classList.add('landed');
    if(target==='new') board.querySelector('[data-name="'+to.categoryId+'"]').focus();
    else focusCard(card);
  }
  function rename(input) {
    const g=group(input.dataset.name);
    if(g.name===input.value) return;
    g.name=input.value;
    const entry=s.interactions[Number(input.dataset.renameIndex)];
    if(entry?.type==='rename' && entry.categoryId===g.categoryId) entry.name=g.name;
    else {
      log('rename',{categoryId:g.categoryId,name:g.name});
      input.dataset.renameIndex=s.interactions.length-1;
    }
    save();
    input.closest('.category').classList.toggle('invalid',showIssues&&!g.name.trim());
  }
  board.addEventListener('focusin',ev=>{if(ev.target.matches('[data-name]')) delete ev.target.dataset.renameIndex;});
  board.addEventListener('input',ev=>{if(ev.target.matches('[data-name]')) rename(ev.target);});
  function menu(card) {
    dialog.innerHTML='<h2 id="move-title">'+bilingual('Move to…','移動到…')+'</h2><p>'+cardLabel(card)+'</p><div class="menu-items">'+
      s.sort.map(g=>'<button data-dest="'+g.categoryId+'">'+(g.name?e(g.name):bilingual('Category '+g.categoryId,'類別 '+g.categoryId))+'</button>').join('')+
      '<button data-dest="new">'+bilingual('＋ New category','新類別')+'</button><button data-dest="bank">'+bilingual('Unsorted cards','放回未分類')+'</button></div><button id="close-menu">'+bilingual('Cancel','取消')+'</button>';
    dialog.onclick=ev=>{
      const dest=ev.target.closest('[data-dest]');
      if(!dest && !ev.target.closest('#close-menu') && ev.target!==dialog) return;
      dialog.close(); if(dest) move(card,dest.dataset.dest);
    };
    dialog.showModal();
  }
  board.onclick=ev=>{
    if(ev.detail && performance.now()<suppressClickUntil)return;
    const del=ev.target.closest('[data-delete]');
    if(del) {
      const g=group(del.dataset.delete);
      for(const x of g.cards) log('move',{card:x.card,from:g.categoryId,to:'bank'});
      log('delete',{categoryId:g.categoryId,name:g.name});
      s.sort=s.sort.filter(x=>x!==g);save();draw();
      if(g.cards.length) focusCard(g.cards[0].card);
      return;
    }
    const b=ev.target.closest('[data-card]');if(b) menu(b.dataset.card);
  };
  function highlight(x,y) {
    const el=document.elementFromPoint(x,y)?.closest('[data-target]');
    if(moving.target!==el) {moving.target?.classList.remove('over');el?.classList.add('over');}
    moving.target=el;
  }
  function scrollDrag() {
    if(!moving?.ghost) return;
    const {x,y}=moving;
    const bank=board.querySelector('.bank-list'), bounds=bank.getBoundingClientRect();
    if(x>=bounds.left && x<=bounds.right && y>=bounds.top && y<=bounds.bottom) {
      if(y<bounds.top+35) bank.scrollTop-=10;
      if(y>bounds.bottom-35) bank.scrollTop+=10;
    }
    if(y<55) window.scrollBy(0,-12);
    if(y>innerHeight-55) window.scrollBy(0,12);
    highlight(x,y);
    moving.frame=requestAnimationFrame(scrollDrag);
  }
  board.onpointerdown=ev=>{
    suppressClickUntil=0;
    const b=ev.target.closest('[data-card]');
    if(!b || moving || ev.button!==0 || !ev.isPrimary) return;
    moving={button:b,id:ev.pointerId,startX:ev.clientX,startY:ev.clientY};
    b.setPointerCapture(ev.pointerId);
  };
  board.onpointermove=ev=>{
    if(!moving || ev.pointerId!==moving.id) return;
    moving.x=ev.clientX;moving.y=ev.clientY;
    if(!moving.ghost) {
      if(Math.hypot(moving.x-moving.startX,moving.y-moving.startY)<6)return;
      moving.ghost=moving.button.cloneNode(true);
      moving.ghost.classList.add('ghost'); moving.ghost.setAttribute('aria-hidden','true');
      document.body.append(moving.ghost); moving.button.classList.add('dragging');
      moving.frame=requestAnimationFrame(scrollDrag);
    }
    moving.ghost.style.transform='translate('+ (moving.x+10)+'px,'+(moving.y+10)+'px) rotate(-2deg) scale(1.03)';
    highlight(moving.x,moving.y);
  };
  function release(ev,drop) {
    if(!moving || ev.pointerId!==moving.id)return;
    const drag=moving;
    if(drag.ghost && drop)highlight(ev.clientX,ev.clientY);
    moving=null;cancelAnimationFrame(drag.frame);
    drag.button.classList.remove('dragging');drag.target?.classList.remove('over');
    drag.ghost?.remove();
    if(drag.ghost) {
      suppressClickUntil=performance.now()+250;
      if(drop && drag.target)move(drag.button.dataset.card,drag.target.dataset.target);
    }
  }
  board.onpointerup=ev=>release(ev,true);
  board.onpointercancel=board.onlostpointercapture=ev=>release(ev,false);
  root.querySelector('#finish').onclick=()=>{
    if(unplaced().length || unresolved().length){
      showIssues=true;draw();
      const issue=board.querySelector('.invalid');
      issue?.scrollIntoView({block:'center'}); issue?.querySelector('input,button')?.focus({preventScroll:true});
    } else finish();
  };
  draw();
};

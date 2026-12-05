const ClosedSort = {
  groups(domain) {
    return Materials.categories[domain].map((item,i)=>({...item,categoryId:i+1,cards:[]}));
  },
  payload(state,client) {
    const sort=state.sort.filter(group=>group.cards.length);
    return {...Logic.payload({...state,sort},client),lang:'zh-TW',locale:'zh-TW',
      materialsVersion:'zh-TW-closed-1',sortType:'closed',participantNo:state.participantNo || ''};
  }
};
if(typeof module!=='undefined') module.exports=ClosedSort;
else window.mountSort = function(root,s,save,finish) {
  const {escape:e,headline,button}=StudyUI;
  if(!s.sort.length) {s.sort=ClosedSort.groups(s.variant[0]);save();}
  const owner=card=>s.sort.find(g=>g.cards.some(x=>x.card===card));
  const left=s.cardsShown.filter(card=>!owner(card));
  let selected=null, moving=null, suppressClickUntil=0, showIssues=false;
  root.innerHTML=headline('卡片分類')+
    '<div class="boardbar"><span>拖曳卡片，或先點卡片再點類別。</span>'+button('完成分類','finish')+'</div>'+
    '<div id="issues" role="alert"></div><div class="board"></div>'+
    '<div class="selection" hidden><span></span><button type="button">取消</button></div><div class="sr-only" role="status" aria-live="polite"></div>';
  const board=root.querySelector('.board'), bar=root.querySelector('.selection'), live=root.querySelector('[role=status]');
  const marker=document.createElement('div');
  marker.className='insert-slot';
  const label=card=>Materials.cardsZh[card];
  const cards=new Map();
  for(const card of s.cardsShown) {
    const b=document.createElement('button');
    b.type='button';b.className='sort-card';b.dataset.card=card;
    b.innerHTML='<span class="grip" aria-hidden="true">⠿</span><span>'+e(label(card))+'</span>';
    b.setAttribute('aria-pressed','false');cards.set(card,b);
  }
  function zone(id,name,cls) {
    return '<section class="'+cls+'" data-target="'+id+'"><h2><button class="destination" type="button">'+e(name)+' <small></small></button></h2><div class="'+(id==='bank'?'bank-list':'group-list')+'"></div></section>';
  }
  board.innerHTML=zone('bank','待分類','bank panel')+'<div class="canvas">'+s.sort.map(g=>
    zone(g.categoryId,g.name,'category tone'+((g.categoryId-1)%8))).join('')+'</div>';
  const zones=new Map(Array.from(board.querySelectorAll('[data-target]'),el=>[el.dataset.target,el]));
  for(const card of left) zones.get('bank').lastElementChild.append(cards.get(card));
  for(const g of s.sort) for(const x of g.cards) zones.get(String(g.categoryId)).lastElementChild.append(cards.get(x.card));
  function counts() {
    for(const el of zones.values()) el.querySelector('small').textContent=el.lastElementChild.children.length+' 張';
    root.querySelector('#issues').textContent=showIssues && left.length?'還有 '+left.length+' 張卡片待分類。':'';
  }
  function select(card,message='') {
    if(selected) cards.get(selected).setAttribute('aria-pressed','false');
    selected=card;
    if(card) cards.get(card).setAttribute('aria-pressed','true');
    bar.hidden=!card;
    bar.firstElementChild.textContent=card?'已選取：'+label(card)+' — 點選要放入的類別':'';
    live.textContent=message+bar.firstElementChild.textContent;
  }
  function move(card,target,before,continuous) {
    const from=owner(card), to=s.sort.find(g=>String(g.categoryId)===target);
    if(from) from.cards=from.cards.filter(x=>x.card!==card);
    else left.splice(left.indexOf(card),1);
    const list=zones.get(target).lastElementChild;
    list.insertBefore(cards.get(card),cards.get(before) || null);
    if(to) to.cards=Array.from(list.children,(el,i)=>({card:el.dataset.card,order:i+1}));
    else left.splice(Array.from(list.children).indexOf(cards.get(card)),0,card);
    if(from && from!==to) from.cards.forEach((x,i)=>x.order=i+1);
    const name=to?.name || '待分類';
    s.interactions.push({t:Math.max(0,Date.now()-Date.parse(s.sortStartedAt)),type:'move',card,
      from:from?.categoryId ?? 'bank',to:to?.categoryId ?? 'bank',categoryId:to?.categoryId ?? null,name});
    select(continuous?(left.find(c=>c!==card) || left[0] || null):null,label(card)+'已放入'+name+'。');
    const b=cards.get(card);
    b.classList.remove('landed');void b.offsetWidth;b.classList.add('landed');
    if(continuous) zones.get(target).querySelector('button').focus({preventScroll:true});
    counts();save();
  }
  bar.querySelector('button').onclick=()=>{cards.get(selected)?.focus();select(null,'已取消選取。');};
  function escape(ev) {
    if(ev.key==='Escape' && selected) select(null,'已取消選取。');
  }
  document.addEventListener('keydown',escape);
  board.onclick=ev=>{
    if(ev.detail && performance.now()<suppressClickUntil)return;
    const b=ev.target.closest('[data-card]');
    if(b) {select(selected===b.dataset.card?null:b.dataset.card,selected===b.dataset.card?'已取消選取。':'');return;}
    const target=ev.target.closest('[data-target]');
    if(selected && target) move(selected,target.dataset.target,null,true);
  };
  function highlight(x,y) {
    const el=document.elementFromPoint(x,y)?.closest('[data-target]');
    if(moving.target!==el) {moving.target?.classList.remove('over');el?.classList.add('over');}
    moving.target=el;
    if(!el) {marker.remove();return;}
    const list=el.lastElementChild;
    const hit=document.elementFromPoint(x,y);
    if(hit===marker) return;
    const next=Array.from(list.querySelectorAll('[data-card]')).find(b=>{
      const r=b.getBoundingClientRect();
      return b!==moving.button && y<r.top+r.height/2;
    }) || null;
    if(marker.parentNode!==list || marker.nextElementSibling!==next) {
      const siblings=Array.from(list.querySelectorAll('[data-card]'));
      const tops=siblings.map(b=>b.offsetTop);
      list.insertBefore(marker,next);
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches) siblings.forEach((b,i)=>{
        const dy=tops[i]-b.offsetTop;
        if(dy) b.animate([{transform:'translateY('+dy+'px)'},{transform:'none'}],{duration:130});
      });
    }
  }
  function scrollDrag() {
    if(!moving?.ghost) return;
    const {x,y}=moving;
    for (const bank of board.querySelectorAll('.canvas,.bank-list')) {
      const bounds=bank.getBoundingClientRect();
      if(x>=bounds.left && x<=bounds.right && y>=bounds.top && y<=bounds.bottom) {
        if(y<bounds.top+35) bank.scrollTop-=10;
        if(y>bounds.bottom-35) bank.scrollTop+=10;
      }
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
      moving.ghost.tabIndex=-1;
      moving.ghost.style.width=moving.button.offsetWidth+"px";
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
    const before=marker.nextElementSibling?.dataset.card;
    marker.remove();
    moving=null;cancelAnimationFrame(drag.frame);
    drag.button.classList.remove('dragging');drag.target?.classList.remove('over');
    drag.ghost?.remove();
    if(drag.ghost) {
      suppressClickUntil=performance.now()+250;
      if(drop && drag.target)move(drag.button.dataset.card,drag.target.dataset.target,before,false);
    }
  }
  board.onpointerup=ev=>release(ev,true);
  board.onpointercancel=board.onlostpointercapture=ev=>release(ev,false);
  root.querySelector('#finish').onclick=()=>{
    if(left.length) {showIssues=true;counts();cards.get(left[0]).focus();return;}
    document.removeEventListener('keydown',escape);finish();
  };
  counts();
};

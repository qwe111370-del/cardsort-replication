(() => {
  const variants = ['E35','E20','B35','B20'];
  const arms = ['E35-B20','B20-E35','E20-B35','B35-E20'];
  const pages = ['welcome','initial','instructions','sort1','feedback1','sort2','feedback2','final'];
  const answerKeys = ['age','gender','education','income','domainE','domainB','crt1','crt2','crt3','crtSeen','crtSeenWhich','att1',...Array.from({length:15},(_,i) => 'bf'+(i+1)),'att2','note'];
  function scores(a) {
    const bf = i => i < 0 ? 6 - a['bf'+(-i)] : a['bf'+i];
    const sum = (...ids) => ids.reduce((n,id) => n+bf(id),0);
    return {crt: Number(a.crt1==='5 pence')+Number(a.crt2==='5 minutes')+Number(a.crt3==='47 days'),
      bfExtra:sum(-1,6,11), bfAgree:sum(2,-7,12), bfConsc:sum(-3,-8,13), bfNegEmo:sum(4,9,-14), bfOpenMind:sum(5,-10,15),
      att1Pass:a.att1==='Salad', att2Pass:a.att2==='30'};
  }
  function sample(deck, count, random=Math.random) {
    const shuffled = [...deck];
    for (let i=shuffled.length-1;i>0;i--) {
      const j=Math.floor(random()*(i+1));
      [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
    }
    return shuffled.slice(0,count);
  }
  const seconds = (start,end) => Math.max(0,Math.round((Date.parse(end)-Date.parse(start))/1000));
  function createSorts(arm,decks) {
    return arm.split('-').map((variant,index)=>({
      variant,domain:variant[0],order:index+1,cardsShown:sample(decks[variant[0]],Number(variant.slice(1))),
      sort:[],interactions:[],feedback:{},time:0
    }));
  }
  function payload(s,client,kiosk) {
    const answers=Object.fromEntries(answerKeys.map(k=>[k,s.answers[k] ?? '']));
    const sorts=s.sorts.map(({order,domain,variant,cardsShown,time,sort,interactions,feedback})=>{
      const used=sort.filter(g=>g.cards.length);
      return {order,domain,variant,cardsShown,time,categories:used.length,sort:used,interactions,feedback};
    });
    return {respondent:s.respondent,participantNo:s.participantNo || '',collector:s.collector,arm:s.arm,
      assignMethod:s.assignMethod,design:'within-domain-v1',sortType:'closed',locale:'zh-TW',
      materialsVersion:'zh-TW-closed-3',startedAt:s.startedAt,totalTime:seconds(s.startedAt,s.finishedAt),
      pageTimes:{...s.pageTimes},answers,sorts,client,kiosk};
  }
  const logic={arms,variants,pages,scores,sample,payload,seconds,createSorts};
  if(typeof module!=='undefined') module.exports=logic;
  else window.Logic=logic;
})();

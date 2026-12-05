(() => {
  const variants = ['E50','E30','B50','B30'];
  const pages = ['welcome','initial','instructions','sort','final'];
  const answerKeys = ['age','gender','education','income','domain','crt1','crt2','crt3','crtSeen','crtSeenWhich','att1','labelClarity','sortDifficulty','concentration','timeAmount','cardQuantity',...Array.from({length:15},(_,i) => 'bf'+(i+1)),'att2','note'];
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
  function payload(s,client) {
    const answers = Object.fromEntries(answerKeys.map(k => [k,s.answers[k] ?? '']));
    return {schema:1,respondent:s.respondent,collector:s.collector,variant:s.variant,domainSet:s.variant[0],
      assignMethod:s.assignMethod,lang:s.zh?'zh-aux-on':'zh-aux-off',startedAt:s.startedAt,sortStartedAt:s.sortStartedAt,
      sortFinishedAt:s.sortFinishedAt,finishedAt:s.finishedAt,time:seconds(s.sortStartedAt,s.sortFinishedAt),
      totalTime:seconds(s.startedAt,s.finishedAt),pageTimes:{...s.pageTimes},categories:s.sort.length,
      answers,scores:scores(answers),cardsShown:[...s.cardsShown],sort:s.sort,interactions:s.interactions,client};
  }
  const logic={variants,pages,scores,sample,payload,seconds};
  if(typeof module!=='undefined') module.exports=logic;
  else window.Logic=logic;
})();

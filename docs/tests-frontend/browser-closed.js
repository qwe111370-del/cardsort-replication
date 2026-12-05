/* 在本機 8772 啟動 mock 後執行，需安裝 Playwright 與 Chrome。 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='http://127.0.0.1:8772';

async function run(browser,width,practice=false) {
  const mobile=width===375;
  const context=await browser.newContext({viewport:{width,height:mobile?812:900},hasTouch:mobile});
  const offlineAssign=mobile && process.argv.includes("--fallback");
  const errors=[], requests=[], rounds=[];
  let posted;
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin) {
      if(url.pathname==='/api') {
        requests.push(url.searchParams.get('action') || 'submit');
        if(route.request().method()==='POST') posted=route.request().postDataJSON().payload;
      }
      if(offlineAssign && url.searchParams.get('action')==='assign') {
        return route.fulfill({json:{ok:false,error:'mock unavailable'}});
      }
      return route.continue();
    }
    errors.push(route.request().url());return route.abort();
  });
  const page=await context.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
  async function layout() {
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  async function survey() {
    if(!practice) for(const field of await page.locator('[data-required]').all()) await field.locator('input').first().check();
    await page.locator('#next').click();
  }
  await page.goto(origin+'/?kiosk=1');await layout();
  if(practice) await page.locator('#practice').click();
  else {await page.locator('#agree').check();await page.locator('#begin').click();}
  if(!practice) await page.locator('#collector').selectOption('ran');await layout();
  const badge=await page.locator('#participant').innerText();
  if(practice) assert.equal(badge,'測試模式');
  else if(offlineAssign) assert.equal(badge,'受試者編號 送出後產生');
  else assert.match(badge,/^受試者編號 P\d{3,6}$/);
  await survey();await layout();await page.locator('#start-sort').click();
  for(let round=1;round<=2;round++) {
    await page.locator('.category').first().waitFor();await layout();
    const bank=page.locator('.bank .sort-card');
    const total=await bank.count();rounds.push(total);
    await page.locator('#finish').click();
    assert.match(await page.locator('#issues').innerText(),new RegExp(String(total)));
    if(!mobile) {
      await bank.first().focus();
      await page.keyboard.press('Space');
      assert.equal(await bank.first().getAttribute('aria-pressed'),'true');
      await page.keyboard.press('Escape');
      assert.equal(await bank.first().getAttribute('aria-pressed'),'false');
    }
    if(mobile) await bank.first().tap();
    const groups=page.locator('.category .destination');
    for(let i=0;i<total;i++) {
      const dest=groups.nth(i%await groups.count());
      if(mobile) await dest.tap();
      else {
        await dest.scrollIntoViewIfNeeded();
        await bank.first().scrollIntoViewIfNeeded();
        const a=await bank.first().boundingBox(), b=await dest.boundingBox();
        await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
        await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8});await page.mouse.up();
      }
      assert.equal(await bank.count(),total-i-1);
    }
    await layout();await page.locator('#finish').click();await layout();await survey();
    if(round===1) {
      const before=await page.locator('.bank .sort-card').allTextContents();
      await page.reload();
      assert.deepEqual(await page.locator('.bank .sort-card').allTextContents(),before);
    }
  }
  assert.deepEqual([...rounds].sort((a,b)=>a-b),[20,35]);
  await survey();
  if(practice) {
    await page.getByRole('heading',{name:'測試完成，資料未送出'}).waitFor();await layout();
    await page.locator('#again').click();
    await page.locator('#collector').waitFor();
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
    console.log({width,practice,rounds,requests});await context.close();return;
  }
  await page.getByText('資料已送出',{exact:true}).waitFor();
  const number=(await page.locator('#receipt').innerText()).match(/^你的受試者編號：(P\d{3,6})$/)[1];
  assert.equal(await page.locator('#participant').innerText(),'受試者編號 '+number);
  if(!offlineAssign) assert.equal(badge,'受試者編號 '+number);
  await layout();await page.locator('#restart').click();
  assert.ok(await page.locator('#participant').isHidden());
  assert.deepEqual(errors,[]);
  const data=await (await context.request.get(origin+'/api?action=export')).json();
  const expected=JSON.parse(JSON.stringify(posted));expected.participantNo=number;
  delete expected.answers.note;delete expected.answers.crtSeenWhich;delete expected.client;
  assert.deepEqual(data.submissions.find(p=>p.respondent===expected.respondent),expected);
  console.log({width,number,rounds,arm:posted.arm,mode:mobile?'點選':'拖曳'});
  await context.close();
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']});
  try {
    await run(browser,1280);await run(browser,375);
    const db=require('node:path').join(__dirname,'../../tools/mock_data/db.json');
    const snapshot=()=>require('node:fs').readFileSync(db,'utf8');
    const before=snapshot();
    await run(browser,375,true);
    assert.equal(snapshot(),before);
    const context=await browser.newContext();
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const page=await context.newPage();
    await page.goto(origin+'/collect.html');
    await page.waitForFunction(()=>document.querySelector('#total')?.textContent!=='—' && document.querySelector('#test-link')?.value.endsWith('?test=1'));
    console.log('收集頁',await page.locator('#total').textContent(),'人');
    await context.close();
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

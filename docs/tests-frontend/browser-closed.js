/* 在本機 8771 啟動 mock 後執行，需安裝 Playwright 與 Chrome。 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='http://127.0.0.1:8771';

async function run(browser,width) {
  const mobile=width===375;
  const context=await browser.newContext({viewport:{width,height:mobile?812:900},hasTouch:mobile});
  const offlineAssign=mobile && process.argv.includes("--fallback");
  const errors=[];
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin) {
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
    for(const field of await page.locator('[data-required]').all()) await field.locator('input').first().check();
    await page.locator('#next').click();
  }
  await page.goto(origin+'/?kiosk=1');await layout();
  await page.locator('#agree').check();await page.locator('#begin').click();
  await page.locator('#collector').selectOption('ran');await layout();
  const badge=await page.locator('#participant').innerText();
  if(offlineAssign) assert.equal(badge,'受試者編號 送出後產生');
  else assert.match(badge,/^受試者編號 P\d{3,6}$/);
  await survey();await layout();await page.locator('#start-sort').click();
  await page.locator('.category').first().waitFor();await layout();
  const bank=page.locator('.bank .sort-card');
  const total=await bank.count();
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
  await page.getByText('資料已送出',{exact:true}).waitFor();
  const number=(await page.locator('#receipt').innerText()).match(/^你的受試者編號：(P\d{3,6})$/)[1];
  assert.equal(await page.locator('#participant').innerText(),'受試者編號 '+number);
  if(!offlineAssign) assert.equal(badge,'受試者編號 '+number);
  await layout();await page.locator('#restart').click();
  assert.ok(await page.locator('#participant').isHidden());
  assert.deepEqual(errors,[]);
  console.log({width,number,total,mode:mobile?'點選':'拖曳'});
  await context.close();
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']});
  try {await run(browser,1280);await run(browser,375);} finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

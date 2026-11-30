const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium,launchOptions}=require('./browser-test-runtime.cjs');
(async()=>{const browser=await chromium.launch(launchOptions);try{const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>new URL(r.request().url()).pathname.endsWith('/analytics-config.js')?r.fulfill({contentType:'application/javascript',body:'window.PLUTONOC_ANALYTICS={enabled:false};'}):new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
const base=process.env.PLUTONOC_TEST_BASE||'http://127.0.0.1:9011';
await page.goto(base+'/#writing');await page.waitForTimeout(1200);
const geometry=[];
for(const width of [320,390,430,1060,1440,1920]){await page.setViewportSize({width,height:width<500?844:1000});await page.locator('#writing').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await page.waitForTimeout(850);const layout=await page.locator('#writing').evaluate(s=>{const img=s.querySelector('.writing-cover').getBoundingClientRect(),title=s.querySelector('h3').getBoundingClientRect();return {width:innerWidth,cover:img.width,titleBelow:title.top>=img.bottom,overflow:document.documentElement.scrollWidth>innerWidth,headerFilter:getComputedStyle(s.querySelector('header')).filter};});assert.ok(layout.titleBelow&&!layout.overflow,JSON.stringify(layout));assert.ok(layout.cover>=230&&layout.cover<=301,JSON.stringify(layout));geometry.push(layout);if(width===390||width===1440){await page.screenshot({path:'work/article-homepage-'+(width===390?'mobile':'desktop')+'.png'});}}
await page.setViewportSize({width:1440,height:1000});await page.locator('#writing').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await page.evaluate(()=>scrollBy({top:36,behavior:"instant"}));await page.waitForTimeout(200);const before=await page.evaluate(()=>scrollY);await page.locator('#writing .writing-cover').click();await page.waitForURL('**/articles/astro-guide/');await page.waitForTimeout(650);assert.equal(await page.locator('.site-header [data-index-open]').count(),1);assert.equal(await page.locator('.page-curtain').evaluate(e=>getComputedStyle(e).visibility),'hidden');await page.goBack();await page.waitForTimeout(800);assert.ok(Math.abs(await page.evaluate(()=>scrollY)-before)<3,'Back must restore exact article position');
// A cold article load can paint before its deferred navigation script arrives.
await page.goto(base+'/#works');
await page.locator('#writing').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
let releaseArrival;
const arrivalGate=new Promise(resolve=>{releaseArrival=resolve;});
const holdArrival=async route=>{
  if(route.request().frame().url().includes('/articles/astro-guide/')) await arrivalGate;
  await route.continue();
};
await page.route('**/site-navigation.js?*',holdArrival);
try {
  await page.locator('#writing .writing-copy h3 a').click();
  await page.waitForURL('**/articles/astro-guide/',{waitUntil:'commit'});
  await page.locator('html.page-arriving').waitFor({state:'attached'});
  assert.equal((await page.locator('[data-page-curtain]').textContent()).trim(),'');
} finally {
  releaseArrival();
  await page.unroute('**/site-navigation.js?*',holdArrival);
}
await page.waitForFunction(()=>document.querySelector('[data-curtain-category]').textContent==='一张天文图像的诞生');
await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-page-curtain]')).visibility==='hidden');

// A newer cross-page click must supersede a pending gallery jump.
await page.goto(base+'/#writing');
await page.evaluate(()=>{
  document.querySelector('[data-home-filter="deepsky"]').click();
  document.querySelector('#writing .writing-cover').click();
});
await page.waitForURL('**/articles/astro-guide/');
await page.goBack();
await page.waitForURL('**/#writing');
await page.goto(base+'/articles/');await page.locator('[data-index-open]').click();await page.locator('.site-index.is-open').waitFor();await page.locator('[data-index-link][href="/#writing"]').hover();await page.waitForTimeout(300);assert.equal(await page.locator('[data-index-name]').textContent(),'文章');assert.ok(await page.locator('.index-preview').evaluate(e=>e.classList.contains('is-publication')));await page.keyboard.press('Escape');assert.equal(await page.locator('[data-index-open]').evaluate(e=>e===document.activeElement),true);
await page.locator('[data-index-open]').click();await page.locator('[data-gallery-target="earth"]').click();await page.waitForURL('**/#works');await page.waitForFunction(()=>document.querySelector('[data-filter="earth"]')?.classList.contains('active'));await page.waitForTimeout(650);assert.equal(await page.locator('.page-curtain').evaluate(e=>getComputedStyle(e).visibility),'hidden');
await page.goto(base+'/articles/');await page.emulateMedia({reducedMotion:'reduce'});await page.locator('.writing-copy h3 a').click();await page.waitForURL('**/articles/astro-guide/');await page.waitForLoadState('load');assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('is-transitioning')),false);
await page.setViewportSize({width:390,height:844});await page.locator('[data-index-open]').click();await page.locator('.site-index.is-open').waitFor();const item=page.locator('[data-index-link][href="/#writing"]');await item.waitFor({state:'visible'});assert.ok(await item.isVisible());await item.click();await page.waitForURL('**/#writing');await page.waitForFunction(()=>!document.body.classList.contains('index-open'));
assert.deepEqual(errors,[]);const report={passed:true,geometry,checks:['large covers with titles below','desktop and mobile grid','native INDEX preview','Escape and focus return','category navigation from article page','curtain completion','exact Back position','reduced motion','mobile INDEX selection'],errors};fs.writeFileSync('work/article-navigation-checks.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});

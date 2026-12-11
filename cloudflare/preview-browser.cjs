const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { chromium, launchOptions } = require('../tools/browser-test-runtime.cjs');

const site = 'http://127.0.0.1:9137';
const service = 'http://127.0.0.1:9140';
const backup = process.argv[2];
(async () => {
  const browser = await chromium.launch(launchOptions);
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => {
      const url = new URL(route.request().url()), path = url.pathname;
      if (url.origin === service) return route.continue();
      if (url.origin !== site) return route.abort();
      if (path.endsWith('/analytics-config.js')) return route.fulfill({ contentType: 'application/javascript', body: 'window.PLUTONOC_ANALYTICS = {enabled: false};' });
      if (path.endsWith('/guestbook-config.js')) return route.fulfill({ contentType: 'application/javascript', body: 'window.PLUTONOC_GUESTBOOK = {enabled: true, endpoint: "' + service + '/guestbook"};' });
      if (path === '/qa-admin') {
        const admin = fs.readFileSync('admin.html', 'utf8');
        const panels = [...admin.matchAll(/<section class="studio-panel analytics-panel"[^>]*>[\s\S]+?(?=<\/section>\s*(?:<section class="studio-panel analytics-panel"|<\/section>\s*<\/main>))/g)]
          .map(match => match[0].replace(' hidden>', '>') + '</section>').join('');
        return route.fulfill({ contentType: 'text/html', body: panels });
      }
      return route.continue();
    });
    await page.goto(site + '/#guestbook', { waitUntil: 'domcontentloaded' });
    const msg = '迁移测试 ' + Date.now();
    const form = page.locator('[data-guestbook] form');
    await form.locator('textarea').fill(msg);
    await form.locator('button[type=submit]').click();
    await page.getByText('留言已收到，审核后会显示').waitFor();

    await page.goto(site + '/qa-admin');
    await page.addScriptTag({path:'admin-guestbook.js'});
    await page.addScriptTag({path:'admin-analytics.js'});
    await page.evaluate(service => {
      const call = route => async (action, input) => {
        const response = await fetch(service + '/admin/' + route, { method: 'POST', headers: {
          Authorization: 'Bearer local-test-admin-token-not-for-deployment',
          'Content-Type': 'text/plain'
        }, body: JSON.stringify({ ...input, action, ...(route === 'analytics' && { testOnly: true }) }) });
        const result = await response.json();
        if (!result.ok) throw Error(result.error.message);
        return result.data;
      };
      window.createGuestbookAdmin(call('guestbook')).show();
      window.createVisitorAnalytics(call('analytics')).show();
    }, service);
    const card = page.locator('.admin-book-entry').filter({hasText: msg});
    await card.getByRole('button', { name: '审核公开' }).click();
    await card.waitFor({state: 'detached'});
    await page.locator('[data-stats-metrics] .stats-metric').first().waitFor();
    await page.goto(site + '/#guestbook', {waitUntil: 'domcontentloaded'});
    await page.getByText(msg, {exact: true}).waitFor();
    console.log('PASS website submission, existing moderation and statistics panels, published message appears');

    const media = await browser.newPage();
    for (const [name, expected] of [['star-dream', 285.9], ['tianjian-promo', 151.6]]) {
      const uri = pathToFileURL(backup + '/' + name + '.mp4').href;
      await media.goto(uri, {waitUntil: 'domcontentloaded'});
      await media.waitForFunction(() => document.querySelector('video')?.readyState >= 1);
      const video = media.locator('video');
      assert(Math.abs(await video.evaluate(el => el.duration) - expected) < 1);
      await video.evaluate(el => { el.currentTime = el.duration * .95; });
      await media.waitForFunction(() => {const v = document.querySelector('video'); return v && !v.seeking && v.readyState >= 2 && v.currentTime > v.duration * .9;});
      console.log('PASS local video metadata and near-end seek', name);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

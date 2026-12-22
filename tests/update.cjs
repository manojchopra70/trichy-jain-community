// An office page saved by the browser before a release must replace itself, as GitHub Pages lets copies live 10 minutes.
const { chromium } = require('playwright'); const assert = require('assert');
(async () => {
  let release = 'old'; const { serve } = await import('./server.js');
  const { url } = await serve(0, (f, b) => f === '/version.js' ? String(b).replace(/VERSION = '\w+'/, `VERSION = '${release}'`) : f === '/dashboard.js' ? String(b).replace("'Dashboard')", `'Dashboard ${release}')`) : b);
  const b = await chromium.launch(); const ctx = await b.newContext(); const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  const head = n => p.waitForSelector(`h1:has-text("Dashboard ${n}")`);
  await p.goto(url + '/admin.html'); await p.fill('#email', 'a@b.c'); await p.fill('#pw', 'demo'); await p.click('.primary'); await head('old');
  release = 'new'; await p.reload(); await head('new'); assert.equal(await p.locator('#update').count(), 0);
  // already open: offers, does not force
  release = 'third'; await p.evaluate(() => { const n = Date.now; Date.now = () => n() + 120000; dispatchEvent(new Event('focus')); });
  await p.waitForSelector('#update'); await head('new'); await p.click('text=Update now'); await head('third');
  console.log('update ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

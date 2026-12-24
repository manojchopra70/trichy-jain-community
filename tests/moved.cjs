// node tests/moved.cjs screenshots-folder : the office moves a family to the separate list and back (made-up families only)
const { chromium, devices } = require('playwright'); const assert = require('assert');
(async () => {
  const out = process.argv[2], { serve, ADMIN } = await import('./server.js'), XLSX = require('xlsx');
  const { db, url } = await serve(), add = (name, surname, mobile, more = []) => db.call(ADMIN, 'admin_save', { p_id: null, p_data: { family: { city: 'Trichy', native_place: 'Phalodi' }, members: [{ name, surname, gender: 'Male', mobile, dob: '1970-01-01' }, ...more] } });
  await add('Demo', 'Staying', '9000000001'); const b1 = await add('Demo', 'Moving', '9000000002', [{ name: 'Second', surname: 'Moving', gender: 'Female', mobile: '9000000012' }]); await add('Demo', 'Other', '9000000003');
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1200, height: 850 } })).newPage(); p.setDefaultTimeout(8000);
  const bad = []; p.on('pageerror', e => bad.push(e.message)); p.on('console', m => m.type() === 'error' && bad.push(m.text())); p.on('dialog', d => d.accept());
  await p.goto(url + '/admin.html'); await p.fill('#email', 'a@b.c'); await p.fill('#pw', 'demo'); await p.click('text=Sign in >> nth=-1');
  const nav = t => p.click(`nav >> text=${t}`), all = () => p.locator('.tabs button').first().locator('b').innerText();
  const move = async (who, city, year, month, note) => { await p.locator('nav').getByText('Families', { exact: true }).click(); await p.getByRole('button', { name: who, exact: true }).click(); await p.getByRole('button', { name: 'This family has moved to another city' }).click(); await p.locator('dialog').getByRole('button', { name: 'Save' }).click(); await p.getByText('Please write the new city or town.').waitFor(); await p.fill('#mv-city', city); if (month) { await p.selectOption('#mv-month', month); await p.locator('dialog').getByRole('button', { name: 'Save' }).click(); await p.getByText('Please choose the year too.').waitFor(); } if (year) await p.selectOption('#mv-year', year); await p.fill('#mv-note', note); if (out) await p.screenshot({ path: out + '/mv-1.png' }); await p.locator('dialog').getByRole('button', { name: 'Save' }).click(); await p.getByText('is now under Moved families.').waitFor(); };
  await p.locator('nav').getByText('Families', { exact: true }).click(); assert.equal(await all(), '3');
  await move('Demo Moving', 'Pune', '2024', '03', 'New job'); await move('Demo Other', 'chennai', '', '', ''); if (out) await p.screenshot({ path: out + '/mv-2.png' });
  const names = async () => (await p.locator('tbody .name').allInnerTexts()).join();
  assert.equal(await names(), 'Demo Moving,Demo Other'); await p.selectOption('#mv-in', 'pune'); assert.equal(await names(), 'Demo Moving'); assert.equal(await p.getByText('Chat', { exact: true }).getAttribute('href'), 'https://wa.me/919000000002');
  await p.selectOption('#mv-in', ''); await p.fill('#mv-text', 'chen'); assert.equal(await names(), 'Demo Other'); await p.fill('#mv-text', '');
  const sheet = async t => { const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: t }).click()]); return XLSX.readFile(await d.path()); };
  let w = await sheet('Download this list'); assert.deepEqual(w.SheetNames, ['Moved families']); let r = XLSX.utils.sheet_to_json(w.Sheets['Moved families']); assert.equal(r.length, 3); assert.equal(r[0]['Moved to'], 'Pune'); assert.equal(r[0]['Moved on'], '03-2024'); assert.equal(r[0].Person, 'Demo');
  await p.locator('nav').getByText('Families', { exact: true }).click(); assert.equal(await all(), '1'); assert.equal(await names(), 'Demo Staying'); await nav('Dashboard'); assert.ok(!(await p.locator('#app').innerText()).includes('Moving'));
  await nav('Excel'); w = await sheet('Download all families'); assert.deepEqual(w.SheetNames, ['Members', 'Moved families']); assert.equal(XLSX.utils.sheet_to_json(w.Sheets.Members).length, 1);
  // read back, only the main list is found
  const { readWorkbook } = await import('../docs/convert.js'); assert.equal(readWorkbook(XLSX, w).families.length, 1);
  // a moved family sends new details: the office is told on the dashboard
  const t = (await db.query('select token from households where id = $1', [b1])).rows[0].token, key = { p_token: t, p_surname: 'Moving', p_last4: '0002' }, o = await db.call(null, 'family_open', key); o.data.family.city = 'Pune'; await db.call(null, 'family_submit', { ...key, p_data: o.data });
  await p.reload(); await p.getByText('1 family who moved to another city sent new details.').waitFor(); await p.getByRole('button', { name: 'Open Moved families' }).click(); await p.getByRole('button', { name: 'Review new details' }).click(); if (out) await p.screenshot({ path: out + '/mv-3.png' }); await p.getByRole('button', { name: 'Approve and save' }).click(); await p.getByRole('heading', { name: 'Moved families' }).waitFor(); assert.equal(await names(), 'Demo Moving,Demo Other');
  await p.setViewportSize({ width: 390, height: 844 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll'); if (out) await p.screenshot({ path: out + '/mv-4.png' });
  await p.getByRole('button', { name: 'Demo Moving', exact: true }).click(); await p.getByRole('button', { name: 'Bring back to the main list' }).click(); await p.getByText('This family is on the main list again.').waitFor();
  await p.locator('nav').getByText('Families', { exact: true }).click(); assert.equal(await all(), '2'); assert.deepEqual(bad, []); console.log('moved ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

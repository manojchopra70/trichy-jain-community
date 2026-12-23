// node tests/journey.cjs screenshots-folder   (uses made-up families only)
const { chromium, devices } = require('playwright'); const assert = require('assert');
(async () => {
  const out = process.argv[2]; const xlsx = out + '/made-up.xlsx'; const X = require('xlsx');
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([
    [null, 'Name', 'Surname', 'S/o.F/o.W/o.', 'Sampradhay', 'Native', 'Address 1', 'Address 2', 'Address 3', 'Pin code', 'DOB', 'Anniversary', 'Bld Grp', 'Cell no.', 'Whatsapp ', 'M. Status', 'Gender', 'email id'],
    [1, 'Sample. A.', 'Exampla', null, null, null, null, null, null, null, '66Years', null, 'B', 9000000001, null, 'Yes', 'M'],
    [2, 'Demo Wife. T.', null, null, null, null, null, null, null, null, '01.02.1980', null, 'O +ve', 9000000003, null, 'Married ', 'F '],
    [2, 'Tester. K.', 'Demowala', 'Old Tester,', 'Sthanakwasi', 'Phalodhi', 'No:1,', 'Test Street,', 'Test Area,', '620 001.', '03.04.1975', null, 'A1+ve', 9000000002, null, 'yes', 'Male '],
  ]), 'Fair Copy'); X.writeFile(wb, xlsx);
  const { serve } = await import('./server.js'); const { url, server } = await serve();
  const b = await chromium.launch(); const problems = [];
  const watch = p => { p.on('console', m => m.type() === 'error' && problems.push(m.text())); p.on('pageerror', e => problems.push(e.message)); };
  const ctx = await b.newContext({ viewport: { width: 1200, height: 850 }, deviceScaleFactor: 2 }); ctx.setDefaultTimeout(8000); const a = await ctx.newPage(); watch(a);
  await a.goto(url + '/admin.html');
  await a.click('text=First time?'); await a.fill('#email', 'office@example.com'); await a.fill('#pw', 'no-access-yet'); await a.fill('#again', 'different-one'); await a.click('.primary');
  await a.waitForSelector('text=not the same'); await a.screenshot({ path: out + '/signup.png' }); await a.fill('#again', 'no-access-yet'); await a.click('.primary');
  await a.waitForSelector('text=Check your email'); await a.click('text=Go to sign in');
  await a.fill('#email', 'office@example.com'); await a.fill('#pw', 'no-access-yet'); await a.click('.primary'); await a.waitForSelector('text=has not been given office access');
  await a.fill('#email', 'office@example.com'); await a.fill('#pw', 'demo'); await a.click('.primary');
  await a.click('nav >> text=Excel'); await a.setInputFiles('#file', xlsx);
  await a.click('text=things need checking'); await a.screenshot({ path: out + '/import.png' });
  await a.click('button:has-text("Import 2 families")'); await a.waitForSelector('text=TJ-0002');
  await ctx.route('https://wa.me/**', r => r.fulfill({ body: 'wa' }));
  const row = a.locator('tr', { hasText: 'TJ-0002' });
  assert.equal(await row.getByText('Send video').count(), 0); await row.locator('.wa').click(); const box = a.locator('dialog'); assert.equal(await box.locator('li').count(), 2);
  assert.match(decodeURIComponent(await box.locator('li', { hasText: 'Demo Wife T' }).locator('.wa').first().getAttribute('href')), /919000000003.*Jinendra Demo Wife T Demowala ji.*Surname: \*Demowala\*/s);
  await a.screenshot({ path: out + '/choose.png' });
  const send = box.locator('li', { hasText: 'Tester K' }).locator('.wa').first(); const href = await send.getAttribute('href'); const msg = decodeURIComponent(href.split('text=')[1]);
  console.log(href.slice(0, 26), '\n' + msg.replace(/[0-9a-f]{32}/, '<token>'));
  await send.click(); await box.locator('text=WhatsApp opened').waitFor(); await row.locator('.status.sent').waitFor(); await box.getByRole('button', { name: 'Close' }).click(); await box.waitFor({ state: 'detached' });
  await row.getByText('Send video').click(); const v = await box.locator('li', { hasText: 'Demo Wife T' }).getByText('Send video').getAttribute('href'); assert.match(v, /^https:\/\/wa\.me\/919000000003\?/); console.log(decodeURIComponent(v.split('text=')[1])); assert.doesNotMatch(v, /[0-9a-f]{32}/);
  await a.screenshot({ path: out + '/video.png' }); await box.getByRole('button', { name: 'Close' }).click(); await box.waitFor({ state: 'detached' }); await a.screenshot({ path: out + '/list-video.png' });
  assert.equal(await a.locator('tr', { hasText: 'TJ-0001' }).locator('a.wa').count(), 1);
  const link = msg.match(/http\S+/)[0];
  const phone = await b.newContext({ ...devices['Pixel 7'] });  phone.setDefaultTimeout(8000); const p = await phone.newPage(); watch(p);
  await p.goto(link); await p.fill('#surname', 'Surana'); await p.fill('#last4', '0000'); await p.click('text=Open my family details');
  await p.waitForSelector('text=do not match'); await p.screenshot({ path: out + '/phone-check.png' });
  await p.fill('#surname', 'demovala'); await p.fill('#last4', '0002'); await p.click('text=Open my family details');
  await p.waitForSelector('text=Your family details'); await p.screenshot({ path: out + '/phone-form.png' });
  assert.doesNotMatch(await p.locator('#app').innerText(), /^(false|null|undefined)$/m);
  await p.click('summary:has-text("Tester K")');
  const one = p.locator('details.person[open]');
  assert.equal(await one.getByLabel('Mobile', { exact: true }).inputValue(), '9000000002');
  await one.getByText('Same as mobile').click(); await one.getByLabel('Email').fill('bad'); 
  await one.locator('.date').nth(1).locator('select').nth(0).selectOption('31');
  await one.locator('.date').nth(1).locator('select').nth(1).selectOption('2'); await one.locator('.date').nth(1).locator('select').nth(2).selectOption('2001');
  await p.check('#consent'); await p.click('button:has-text("Submit details")');
  await p.waitForSelector('text=This date does not exist'); await p.waitForSelector('text=check this email');
  await one.locator('.date').nth(1).locator('select').nth(0).selectOption('12'); await one.getByLabel('Email').fill('tester@example.com');
  await one.locator('input[type=file]').first().setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('no') }); await one.getByText('cannot be opened as a photo').waitFor();
  const shot = await p.screenshot(); // any picture will do
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), one.getByText('Take a selfie').click()]); await fc.setFiles({ name: 'me.png', mimeType: 'image/png', buffer: shot });
  await one.locator('.photo img').waitFor(); assert.ok(await one.locator('.photo img').evaluate(i => i.decode().then(() => i.naturalWidth === 480 && i.naturalHeight === 480 && i.src.length < 100000)));
  const before = await one.locator('.photo img').getAttribute('src'); await one.locator('.move input').fill('100'); assert.notEqual(await one.locator('.photo img').getAttribute('src'), before);
  await one.locator('> summary').scrollIntoViewIfNeeded(); await p.screenshot({ path: out + '/phone-person.png' });
  await p.getByLabel('Gotra').fill('Demo Gotra'); await p.getByLabel('Emergency Contact Name').fill('Uncle'); await p.getByLabel('Emergency Contact Number').fill('9000000088');
  assert.equal(await one.getByLabel('Town of her parental family').isVisible(), false); await one.getByLabel('Willing to Donate Blood').selectOption('Yes');
  await p.click('.person > summary:has-text("Demo Wife T")'); const w = p.locator('details.person[open]').nth(1); await w.getByLabel('Surname of her parental family (peehar)').fill('Surana'); await w.getByLabel('Town of her parental family').scrollIntoViewIfNeeded(); await p.screenshot({ path: out + '/phone-peehar.png' }); await w.locator('> summary').click();
  await one.locator('.extra summary').click(); await one.getByLabel('Occupation').selectOption('Student'); assert.equal(await one.getByLabel('Business or company name').isVisible(), false);
  await one.getByLabel('Occupation').selectOption('Business'); await one.getByLabel('Business or company name').fill('Demo Textiles'); await one.getByLabel('Education').selectOption('Graduate');
  await one.locator('.extra').scrollIntoViewIfNeeded(); await p.screenshot({ path: out + '/phone-extra.png' });
  await p.click('text=Add a family member'); await p.locator('details.person[open]').last().getByLabel('Name (required)').fill('<img src=x onerror=alert(1)>');
  await p.click('text=Add a family member'); const gf = p.locator('details.person[open]').last(); await gf.getByLabel('Name (required)').fill('Grandfather'); await gf.getByLabel('Gender').selectOption('Male'); await gf.getByText('Make head of family').waitFor();
  for (const [i, v] of ['5', '6', '1945'].entries()) await gf.locator('.date').first().locator('select').nth(i).selectOption(v);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sideways scroll on phone');
  await p.click('button:has-text("Submit details")'); await p.waitForSelector('text=Thank you'); await p.screenshot({ path: out + '/phone-thanks.png' });
  await a.reload(); await a.click('nav >> text=Families'); await a.click('.tabs >> text=To review'); await a.click('button.small');
  await a.waitForSelector('text=What the family changed'); await a.waitForTimeout(200); await a.screenshot({ path: out + '/review.png' });
  await a.locator('.diff tr', { hasText: 'New photo' }).waitFor(); await a.locator('.thumb:visible').waitFor(); assert.ok(await a.locator('.thumb:visible').evaluate(i => i.decode().then(() => i.naturalWidth > 0)));
  console.log(await a.locator('.diff tbody tr').allInnerTexts());
  await a.click('text=Approve and save'); await a.locator('.status.verified').waitFor({ state: 'attached' }).catch(() => {});
  await a.click('.tabs >> text=All families'); await a.waitForSelector('.status.verified'); await a.screenshot({ path: out + '/list.png' });
  a.on('dialog', x => x.accept());
  await a.click('button:has-text("Grandfather Demowala")'); assert.match(await a.locator('.person > summary').first().innerText(), /Grandfather.*Head of family/s); await a.click('text=This family has separated'); await a.locator('label', { hasText: 'Demo Wife T' }).click(); await a.screenshot({ path: out + '/split.png', fullPage: true });
  await a.click('text=Move to a new family'); await a.waitForSelector('text=New family made'); await a.waitForSelector('h1:has-text("Demo Wife T Demowala, TJ-0003")'); await a.screenshot({ path: out + '/split-done.png' });
  // a family removes somebody itself; the office keeps them as a new family
  await p.goto('about:blank'); await p.goto(link); await p.fill('#surname', 'demowala'); await p.fill('#last4', '0002'); await p.click('text=Open my family details');
  p.on('dialog', x => x.accept()); await p.locator('.person > summary').last().click(); await p.locator('text=Remove this person').last().click();
  const why = p.locator('dialog'); await why.getByRole('button', { name: 'Save' }).click(); await why.getByText('Please choose a reason').waitFor();
  await why.getByLabel('Reason', { exact: true }).selectOption('Passed away'); assert.equal(await why.getByLabel('Married to').isVisible(), false);
  await why.getByLabel('Reason', { exact: true }).selectOption('Married and settled elsewhere'); await why.locator('.date select').nth(2).selectOption('2019'); await why.getByLabel('Married to (name and family)').fill('Demo Singhvi'); await why.getByLabel('Place of marriage').fill('Jaipur'); await why.getByLabel('Town where they live now').fill('Pune');
  await p.screenshot({ path: out + '/why.png' }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await why.getByRole('button', { name: 'Save' }).click(); await why.waitFor({ state: 'detached' });
  await p.getByText('Bring back').click(); assert.equal(await p.locator('.gone li').count(), 0); await p.locator('.person > summary').last().click(); await p.locator('text=Remove this person').last().click(); await why.getByLabel('Reason', { exact: true }).selectOption('Living separately as another family'); await why.getByRole('button', { name: 'Save' }).click();
  await p.getByText('Change', { exact: true }).click(); await why.getByLabel('New address or area').fill('Demo Nagar'); await why.getByRole('button', { name: 'Save' }).click(); await p.locator('.gone').scrollIntoViewIfNeeded(); await p.screenshot({ path: out + '/gone.png' });
   await p.check('#consent'); await p.click('button:has-text("Submit details")'); await p.waitForSelector('text=Thank you');
  await a.reload(); await a.click('.tile:has-text("To review")'); await a.click('button.small'); await a.click('text=Make a new family with them'); await a.waitForSelector('text=New family made'); await a.screenshot({ path: out + '/removed.png' });
  await a.click('text=Approve and save'); await a.click('.tabs >> text=All families'); await a.waitForSelector('text=TJ-0004');
  await a.click('nav >> text=Past members'); await a.waitForSelector('text=Now in Demo Nagar'); await a.selectOption('#past-why', 'Passed away'); await a.waitForSelector('text=Nobody here'); await a.selectOption('#past-why', ''); await a.screenshot({ path: out + '/past.png' });
  await a.click('nav >> text=Excel'); const [d] = await Promise.all([a.waitForEvent('download'), a.click('text=Download all')]); await d.saveAs(out + '/export.xlsx');
  { const { readWorkbook } = await import('../docs/convert.js'); const rows = X.utils.sheet_to_json(X.readFile(out + '/export.xlsx').Sheets.Members); assert.ok(rows.some(r => r['Gotra'] === 'Demo Gotra' && r['Emergency Contact Number'] == '9000000088' && r['Willing to Donate Blood'] === 'Yes')); assert.ok(rows.some(r => r['Parental Family (Peehar)'] === 'Surana'));
    const back = readWorkbook(X, X.readFile(out + '/export.xlsx')).families.map(x => x.data); assert.ok(back.some(x => x.family.gotra === 'Demo Gotra' && x.family.emergency_name === 'Uncle' && x.family.emergency_phone === '9000000088')); assert.ok(back.some(x => x.members.some(m => m.parental_family === 'Surana'))); }
  await a.click('nav >> text=Settings'); const [vd] = await Promise.all([a.waitForEvent('download'), a.click('text=Download video')]); assert.equal(vd.suggestedFilename(), 'Trichy-Jain-form-guide-Hindi.mp4'); assert.equal(require('fs').statSync(await vd.path()).size, require('fs').statSync(__dirname + '/../docs/guide.mp4').size); const join = (await a.locator('.linkbox').innerText()); 
  const n = await phone.newPage(); watch(n); await n.goto(url + '/help.html'); assert.equal(await n.locator('video').getAttribute('src'), 'guide.mp4'); const [nd] = await Promise.all([n.waitForEvent('download'), n.click('a[download]')]); assert.ok(await nd.path()); await n.screenshot({ path: out + '/help.png' }); await n.goto(join); await n.getByLabel('Name (required)').fill('Test'); await n.getByLabel('Surname', { exact: true }).fill('Nahar'); await n.getByLabel('Mobile', { exact: true }).fill('98765 43210');
  await n.check('#consent'); await n.click('button:has-text("Submit details")'); await n.waitForSelector('text=Keep this private link');
  await a.setViewportSize({ width: 390, height: 800 }); await a.reload(); await a.waitForSelector('h1:has-text("Dashboard")'); await a.screenshot({ path: out + '/dash-phone.png', fullPage: true });
  assert.ok(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'dashboard sideways scroll');
  await a.click('.barrow:has-text("O+")'); await a.waitForSelector('text=1 person'); assert.equal(await a.inputValue('#f-blood_group'), 'O+'); assert.equal(await a.locator('tbody tr').count(), 1);
  const [d2] = await Promise.all([a.waitForEvent('download'), a.click('text=Download this list')]); await d2.saveAs(out + '/selected.xlsx');
  assert.equal(X.utils.sheet_to_json(X.readFile(out + '/selected.xlsx').Sheets.Members).length, 1);
  await a.click('tbody .name'); await a.click('text=Back'); await a.waitForSelector('text=1 person'); await a.click('text=Clear filters'); await a.waitForSelector('text=in 5 families');
  await a.click('nav >> text=Families'); await a.waitForSelector('text=TJ-0005', { state: 'attached' }); await a.screenshot({ path: out + '/list-phone.png' });
  assert.ok(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'admin sideways scroll');
  console.log('page errors:', problems); await b.close(); server.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

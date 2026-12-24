import test from 'node:test';
import assert from 'node:assert/strict';
import { database, ADMIN, OUTSIDER } from './server.js';
const fam = (name, surname, mobile, extra = {}) => ({ family: { sampradaya: 'Murtipujak' }, members: [{ name, surname, mobile, ...extra }] });
const db = await database();
await db.call(ADMIN, 'admin_import', { p_items: [{ data: fam('Ramesh', 'Chordia', '9876543210'), legacy: null }, { data: fam('Mahesh', 'Surana', '9123456789'), legacy: null }] });
const load = async () => (await db.call(ADMIN, 'admin_load')).households;
const [a, b] = await load();
const who = (h, s, l) => ({ p_token: h.token, p_surname: s, p_last4: l });

test('nobody can read or write tables directly, or call office functions', async () => {
  for (const uid of [null, OUTSIDER, ADMIN]) for (const t of ['households', 'settings', 'admins', 'revisions', 'photos']) {
    await assert.rejects(db.as(uid, `select * from ${t}`), /permission denied/);
    await assert.rejects(db.as(uid, `delete from ${t}`), /permission denied/);
  }
  const { rows } = await db.query(`select proname, pronargs from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'admin\\_%' or proname like '\\_%')`);
  assert.ok(rows.length > 12);
  for (const { proname, pronargs } of rows) {
    const sql = `select ${proname}(${Array(pronargs).fill('null')})`;
    await assert.rejects(db.as(null, sql), /permission denied/, proname);
    await assert.rejects(db.as(OUTSIDER, sql), /permission denied|not an admin/, proname);
  }
});
test('a link opens only with matching surname and number, and only its own family', async () => {
  assert.equal((await db.call(null, 'family_open', who(a, 'choradia', '3210'))).data.members[0].name, 'Ramesh');
  assert.equal((await db.call(null, 'family_open', who(a, 'Surana', '6789'))).state, 'wrong');
  assert.equal((await db.call(null, 'family_open', who(a, 'Chordia', ''))).state, 'wrong');
  assert.equal((await db.call(null, 'family_open', who({ token: 'x' }, 'Chordia', '3210'))).state, 'invalid');
});
test('five wrong tries lock the link, even for the right answer', async () => {
  for (let i = 0; i < 4; i++) assert.equal((await db.call(null, 'family_open', who(b, 'Nahar', '0000'))).state, 'wrong');
  assert.equal((await db.call(null, 'family_open', who(b, 'Nahar', '0000'))).state, 'locked');
  assert.equal((await db.call(null, 'family_open', who(b, 'Surana', '6789'))).state, 'locked');
  assert.equal((await db.call(null, 'family_submit', { ...who(b, 'Surana', '6789'), p_data: fam('X', 'Y', '1') })).state, 'locked');
});
test('submit waits for approval; a stale approval or save is refused', async () => {
  const send = n => db.call(null, 'family_submit', { ...who(a, 'Chordia', '3210'), p_data: { ...fam(n, 'Chordia', '9876543210'), status: 'verified' } });
  await send('Ramesh K');
  const first = (await load())[0];
  assert.equal(first.status, 'submitted'); assert.equal(first.data.members[0].name, 'Ramesh');
  await send('Ramesh Kumar');
  await assert.rejects(db.call(ADMIN, 'admin_approve', { p_id: a.id, p_submitted_at: first.submitted_at, p_data: first.pending }), /newer details/);
  await assert.rejects(db.call(ADMIN, 'admin_save', { p_id: a.id, p_data: first.data }), /just sent/);
  const now = (await load())[0];
  await db.call(ADMIN, 'admin_approve', { p_id: a.id, p_submitted_at: now.submitted_at, p_data: now.pending });
  const done = (await load())[0];
  assert.equal(done.status, 'verified'); assert.equal(done.data.members[0].name, 'Ramesh Kumar'); assert.equal(done.pending, null);
});
test('registration needs the code; a cancelled link dies; bad data is refused', async () => {
  assert.equal((await db.call(null, 'family_register', { p_code: 'guess', p_data: fam('N', 'New', '9000000001') })).state, 'invalid');
  const { settings } = await db.call(ADMIN, 'admin_load');
  const r = await db.call(null, 'family_register', { p_code: settings.join_code, p_data: fam('N', 'New', '9000000001') });
  assert.equal((await db.call(null, 'family_open', who(r, 'new', '0001'))).state, 'ok');
  await db.call(ADMIN, 'admin_new_link', { p_id: a.id });
  assert.equal((await db.call(null, 'family_open', who(a, 'Chordia', '3210'))).state, 'invalid');
  await assert.rejects(db.call(ADMIN, 'admin_save', { p_id: null, p_data: { members: [] } }), /between 1 and 40/);
  await assert.rejects(db.call(ADMIN, 'admin_save', { p_id: null, p_data: fam('A', 'B', '', { dob: '1999-13-45' }) }));
});
test('a separated family gets its own link, and neither side can open the other', async () => {
  const both = { family: { sampradaya: 'Murtipujak', address1: 'Old house' }, members: [{ name: 'Elder', surname: 'Bafna', mobile: '9000000011' }, { name: 'Son', surname: 'Bafna', mobile: '9000000022' }] };
  const id = await db.call(ADMIN, 'admin_save', { p_id: null, p_data: both });
  const find = async x => (await load()).find(h => h.id === x);
  const old = await find(id);
  await assert.rejects(db.call(ADMIN, 'admin_split', { p_id: id, p_before: { stale: 1 }, p_moving: [1] }), /has changed/);
  await assert.rejects(db.call(ADMIN, 'admin_split', { p_id: id, p_before: old.data, p_moving: [0, 1] }), /leave at least one/);
  const fresh = await find(await db.call(ADMIN, 'admin_split', { p_id: id, p_before: old.data, p_moving: [1] }));
  assert.deepEqual(fresh.data.members, [old.data.members[1]]);
  assert.equal(fresh.data.family.address1, ''); assert.equal(fresh.data.family.sampradaya, 'Murtipujak'); assert.equal(fresh.status, 'new');
  assert.deepEqual((await find(id)).data, { ...old.data, members: [old.data.members[0]] });
  assert.equal((await db.call(null, 'family_open', who(old, 'Bafna', '0022'))).state, 'wrong');
  assert.equal((await db.call(null, 'family_open', who(fresh, 'Bafna', '0022'))).state, 'ok');
});
test('a Golecha family can also type Gulecha', async () => {
  const id = await db.call(ADMIN, 'admin_save', { p_id: null, p_data: fam('G', 'Golecha', '9000000033') });
  const h = (await load()).find(x => x.id === id);
  assert.equal((await db.call(null, 'family_open', who(h, 'Gulecha', '0033'))).state, 'ok');
  assert.equal((await db.call(null, 'family_open', who(h, 'Gandhi', '0033'))).state, 'wrong');
});
test('photos: optional, own family only, moved with a separated person, deleted when replaced', async () => {
  const pic = x => `data:image/jpeg;base64,${Buffer.from(x).toString('base64')}`;
  const two = p => ({ family: {}, members: [{ name: 'Pa', surname: 'Lodha', mobile: '9000000044' }, { name: 'Son', surname: 'Lodha', mobile: '9000000055', photo: p }] });
  const mk = d => db.call(ADMIN, 'admin_save', { p_id: null, p_data: d });
  const id = await mk(two('')), other = await mk(two(pic('other')));
  const get = async x => (await load()).find(h => h.id === x);
  const count = async () => (await db.query('select count(*)::int n from photos')).rows[0].n;
  const h = await get(id), foreign = (await get(other)).data.members[1].photo;
  assert.equal('photo' in h.data.members[1], false); assert.match(foreign, /^[0-9a-f-]{36}$/);
  const send = p => db.call(null, 'family_submit', { ...who(h, 'Lodha', '0044'), p_data: two(p) });
  await send(foreign); assert.equal((await get(id)).pending.members[1].photo, undefined, 'cannot take the photo of another family');
  for (const bad of ['data:text/html;base64,AAAA', 'data:image/jpeg;base64,"><b>', pic('x'.repeat(90000))]) await assert.rejects(send(bad), /cannot be used/);
  await send(pic('one')); await send(pic('two')); assert.equal(await count(), 2, 'the replaced photo is gone');
  let r = await db.call(null, 'family_open', who(h, 'Lodha', '0044')); assert.deepEqual(Object.values(r.photos), [pic('two')]);
  assert.equal((await db.call(null, 'family_open', who(h, 'Lodha', '9999'))).photos, undefined);
  await assert.rejects(db.call(OUTSIDER, 'admin_photos', { p_id: id }), /not an admin/);
  let x = await get(id); await db.call(ADMIN, 'admin_approve', { p_id: id, p_submitted_at: x.submitted_at, p_data: x.pending });
  x = await get(id); const moved = await db.call(ADMIN, 'admin_split', { p_id: id, p_before: x.data, p_moving: [1] });
  assert.deepEqual(Object.values(await db.call(ADMIN, 'admin_photos', { p_id: moved })), [pic('two')]);
  assert.deepEqual(await db.call(ADMIN, 'admin_photos', { p_id: id }), {});
  await db.call(ADMIN, 'admin_delete', { p_id: moved }); await db.call(ADMIN, 'admin_delete', { p_id: other }); assert.equal(await count(), 0);
  const { settings } = await db.call(ADMIN, 'admin_load');
  const n = await db.call(null, 'family_register', { p_code: settings.join_code, p_data: two(pic('new')) });
  assert.deepEqual(Object.values((await db.call(null, 'family_open', who(n, 'Lodha', '0044'))).photos), [pic('new')]);
});
test('a surname with initials opens when typed exactly as shown', async () => {
  const id = await db.call(ADMIN, 'admin_save', { p_id: null, p_data: fam('T', 'A. B. Jain', '9000000066') });
  const h = (await load()).find(x => x.id === id);
  for (const s of ['A. B. Jain', 'Jain']) assert.equal((await db.call(null, 'family_open', who(h, s, '0066'))).state, 'ok');
});
test('education and business details are kept', async () => {
  const extra = { education: 'Graduate', education_detail: 'B.Com', occupation: 'Business', business_name: 'Demo Textiles', business_type: 'Textiles', business_address: '1 Test St', business_phone: '0431 2000000', blood_donor: 'Yes', parental_family: 'Surana', parental_town: 'Chennai' };
  const id = await db.call(ADMIN, 'admin_save', { p_id: null, p_data: fam('E', 'Edu', '9000000077', extra) });
  const m = (await load()).find(x => x.id === id).data.members[0];
  for (const k in extra) assert.equal(m[k], extra[k]);
  const fine = { gotra: 'Demo Gotra', emergency_name: 'Uncle', emergency_phone: '9000000088' };
  const two = await db.call(ADMIN, 'admin_save', { p_id: null, p_data: { family: fine, members: [{ name: 'P', surname: 'Q' }, { name: 'R', surname: 'Q' }] } });
  const h = (await load()).find(x => x.id === two); for (const k in fine) assert.equal(h.data.family[k], fine[k]);
  const apart = await db.call(ADMIN, 'admin_split', { p_id: two, p_before: h.data, p_moving: [1] });
  const f = (await load()).find(x => x.id === apart).data.family; assert.equal(f.gotra, 'Demo Gotra'); assert.equal(f.emergency_name, '');
});
test('a removed person is kept with the reason, but can no longer open the link', async () => {
  const pic = 'data:image/jpeg;base64,AAAA', two = [{ name: 'Pa', surname: 'Mutha', mobile: '9000000101' }, { name: 'Asha', surname: 'Bora', mobile: '9000000102', photo: pic }];
  const id = await db.call(ADMIN, 'admin_save', { p_id: null, p_data: { family: {}, members: two } });
  const get = async () => (await load()).find(x => x.id === id); let h = await get();
  const [pa, asha] = h.data.members, gone = x => ({ ...asha, left_reason: 'Married and settled elsewhere', left_date: '2019', left_spouse: 'Demo', left_place: 'Jaipur', left_town: 'Pune', ...x });
  const send = d => db.call(null, 'family_submit', { ...who(h, 'Mutha', '0101'), p_data: { family: {}, ...d } });
  for (const bad of ['19', '2019-13', '2019-02-31', '2999', "2019'"]) await assert.rejects(send({ members: [pa], removed: [gone({ left_date: bad })] }));
  for (const ok of ['2019', '2019-02', '2019-02-28', '']) assert.equal((await send({ members: [pa], removed: [gone({ left_date: ok })] })).state, 'ok');
  assert.equal((await send({ members: [pa], removed: [gone()] })).state, 'ok');
  h = await get(); await db.call(ADMIN, 'admin_approve', { p_id: id, p_submitted_at: h.submitted_at, p_data: h.pending });
  h = await get(); assert.equal(h.data.members.length, 1); assert.equal(h.data.removed[0].left_spouse, 'Demo'); assert.equal(h.data.removed[0].left_town, 'Pune');
  assert.deepEqual(Object.values(await db.call(ADMIN, 'admin_photos', { p_id: id })), [pic], 'the photo stays');
  assert.equal((await db.call(null, 'family_open', who(h, 'Bora', '0102'))).state, 'wrong');
  await send({ members: [pa] }); assert.equal((await get()).pending.removed.length, 1, 'an older page does not lose the list');
  await send({ members: [pa], removed: [] }); assert.equal((await get()).pending.removed, undefined);
});

test('a family that moved to another city goes to a separate list, keeps its details and link, and can come back', async () => {
  const id = await db.call(ADMIN, 'admin_save', { p_id: null, p_data: fam('Moved', 'Mehta', '9000000088') });
  const get = async () => (await load()).find(x => x.id === id), was = await get(), move = (p_moved, who = ADMIN, p_id = id) => db.call(who, 'admin_move', { p_id, p_moved });
  await assert.rejects(move({ city: 'Pune' }, OUTSIDER), /not an admin/); await assert.rejects(move({ city: 'Pune' }, null), /permission denied/);
  await assert.rejects(move({ city: ' ' }), /new city/); await assert.rejects(move({ city: 'Pune', date: '2024-13' }), /date/); await assert.rejects(move({ city: 'Pune' }, ADMIN, OUTSIDER), /not found/);
  await move({ city: ' Pune ', date: '2024-03', note: 'Job', other: 'x' });
  let h = await get(); assert.deepEqual(h.moved, { city: 'Pune', date: '2024-03', note: 'Job' }); assert.deepEqual(h.data, was.data);
  const key = { p_token: h.token, p_surname: 'Mehta', p_last4: '0088' }, open = await db.call(null, 'family_open', key);
  assert.equal(open.state, 'ok'); assert.ok(!('moved' in open)); assert.equal((await db.call(null, 'family_submit', { ...key, p_data: open.data })).state, 'ok');
  h = await get(); await db.call(ADMIN, 'admin_approve', { p_id: id, p_submitted_at: h.submitted_at, p_data: h.pending }); assert.equal((await get()).moved.city, 'Pune', 'approving does not lose it');
  await move(null); assert.equal((await get()).moved, null); await db.call(ADMIN, 'admin_delete', { p_id: id });
});

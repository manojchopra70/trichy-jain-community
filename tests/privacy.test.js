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
  for (const uid of [null, OUTSIDER, ADMIN]) for (const t of ['households', 'settings', 'admins', 'revisions']) {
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

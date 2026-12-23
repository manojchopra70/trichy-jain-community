import test from 'node:test';
import assert from 'node:assert/strict';
import { surnameGroup, peopleOf, matching, countBy, ageOf, UNKNOWN } from '../docs/people.js';
import { headFirst } from '../docs/head.js';
const today = new Date(2026, 11, 28);
const fam = (status, address3, members) => ({ status, data: { family: { address3, sampradaya: '' }, members } });
const people = peopleOf([
  fam('verified', 'Thillainagar', [{ name: 'A', dob: '1990-12-30', blood_group: 'O+', mobile: '9000000001' }, { name: 'B', dob: '2009-01-02' }]),
  fam('new', 'Thillai nagar', [{ name: 'C', dob: '1960-01-04', blood_group: 'O+' }, { name: 'D' }]),
], today);
const names = f => matching(people, f, { today }).map(p => p.name).join('');
test('ages change on the birthday', () => {
  assert.equal(ageOf('1990-12-28', today), 36); assert.equal(ageOf('1990-12-29', today), 35); assert.equal(ageOf('', today), null);
});
test('filters combine, and dates run over the new year', () => {
  assert.equal(names({}), 'ABCD'); assert.equal(names({ blood_group: 'O+' }), 'AC'); assert.equal(names({ blood_group: 'O+', checked: 'yes' }), 'A');
  assert.equal(names({ blood_group: UNKNOWN }), 'BD'); assert.equal(names({ area: 'Thillai Nagar' }), 'ABCD'); assert.equal(names({ age_group: 'Under 18' }), 'B');
  assert.equal(names({ special: 'Birthday in the next 7 days' }), 'AB'); assert.equal(names({ special: 'Birthday next month' }), 'BC'); assert.equal(names({ special: 'No mobile number' }), 'BCD');
  assert.equal(names({ text: '90000 a' }), 'A');
});
test('counts put blanks last', () => assert.deepEqual(countBy(people, 'blood_group'), [['O+', 2], [UNKNOWN, 2]]));
test('Kotadia and Kotadiya count as one surname but keep their spelling', () => {
  const k = peopleOf([fam('new', '', [{ name: 'A', surname: 'Kotadia' }, { name: 'B', surname: 'Kotadiya' }, { name: 'C', surname: 'Kothari' }])], today);
  assert.deepEqual(countBy(k, 'surname_group'), [['Kotadiya', 2], ['Kothari', 1]]);
  assert.deepEqual(matching(k, { surname_group: 'Kotadiya' }).map(p => p.surname), ['Kotadia', 'Kotadiya']);
});
test('other spellings go to the correct surname, different surnames stay apart', () => {
  const g = l => l.split(',').map(surnameGroup).join();
  assert.equal(g('Parekh,Gulecha,Chajed,Rakhecha,Sri Srimal,Gidiya,Balgotha,Bhanshali,Sethiya'), 'Parakh,Golecha,Chajjed,Rakecha,Srisrimal,Gidia,Balgota,Bhansali,Sethia');
  assert.equal(g('parakh,Gadiya,Bhandari,Sheth,Kothari,'), 'Parakh,Gadiya,Bhandari,Sheth,Kothari,');
});
test('the senior-most man is the head of the family', () => {
  const order = l => headFirst(l.split(' ').map(x => { const [n, g, dob = ''] = x.split(':'); return { n, gender: { m: 'Male', f: 'Female' }[g] ?? '', dob }; })).map(m => m.n).join('');
  assert.equal(order('a:f:1950-01-01 b:m:1975-01-01 c:m:1970-01-01'), 'cab', 'a man before a woman, the older one first');
  assert.equal(order('a:m:1980-01-01 b:m:1955-01-01'), 'ba');
  assert.equal(order('a:m b:m:1975-01-01'), 'ab', 'a head without a date keeps his place');
  assert.equal(order('a:m:1975-01-01 b:m'), 'ab');
  assert.equal(order('a:f:1980-01-01 b:m:2015-01-01'), 'ab', 'a child is not made head');
  assert.equal(order('a:f b:f:1950-01-01'), 'ab'); assert.equal(order('a:'), 'a');
});
test('every field survives going to Excel and back', async () => {
  const XLSX = (await import('xlsx')).default, C = await import('../docs/convert.js');
  const special = { gender: 'Male', marital_status: 'Married', dob: '1970-01-02', anniversary: '1995-02-03', blood_group: 'O+', blood_donor: 'Yes', mobile: '9000000001', whatsapp: '9000000002', email: 'a@example.com', relation: 'Son of', pincode: '620001' };
  const make = l => Object.fromEntries(l.map(k => [k, special[k] ?? `Test ${k.replaceAll('_', ' ')}`.replace(/\b[a-z]/g, c => c.toUpperCase())]));
  const data = { family: make(C.FAMILY_FIELDS), members: [make(C.MEMBER_FIELDS)] };
  assert.deepEqual(C.readWorkbook(XLSX, C.toWorkbook(XLSX, [{ no: 1, data }])).families[0].data, data);
});
test('past members: filter, order, and a sheet that is never read back as members', async () => {
  const { pastPeople, describe } = await import('../docs/past.js'), XLSX = (await import('xlsx')).default, C = await import('../docs/convert.js');
  const r = (name, left_reason, left_date, x) => ({ name, left_reason, left_date, ...x });
  const hs = [{ ref_no: 1, data: { family: {}, members: [{ name: 'Z', surname: 'Q' }], removed: [r('A', 'Passed away', '2011-03-05'), r('B', 'Married and settled elsewhere', '2019', { left_spouse: 'Demo', left_town: 'Pune' }), r('C', 'Entered by mistake', '')] } }, { ref_no: 2, data: null, pending: { removed: [r('D', 'Passed away', '')] } }];
  const names = f => pastPeople(hs, f).map(x => x.m.name).join('');
  assert.equal(names(), 'BA'); assert.equal(names({ reason: 'Passed away' }), 'A'); assert.equal(names({ text: 'pune' }), 'B');
  assert.equal(describe(hs[0].data.removed[0]), 'Passed away. 05-03-2011');
  const wb = C.toWorkbook(XLSX, [{ no: 1, data: hs[0].data }]); assert.equal(XLSX.utils.sheet_to_json(wb.Sheets['No longer in family']).length, 3);
  assert.deepEqual(C.readWorkbook(XLSX, wb).families[0].data.members.map(m => m.name), ['Z']);
});
test('the preview points out what is empty and what may be a slip', async () => {
  const { emptyOf, doubts } = await import('../docs/preview.js'), now = new Date(2026, 0, 1);
  assert.deepEqual(emptyOf({ name: 'A', gender: 'Male', marital_status: 'Unmarried', dob: '2015-01-01', blood_group: 'O+', photo: 'x' }, now), [], 'a child needs no mobile');
  assert.deepEqual(emptyOf({ name: 'A', gender: 'Male', marital_status: 'Married', dob: '1980-01-01' }, now), ['blood_group', 'mobile', 'photo']);
  const m = { name: 'A', surname: 'B', relation: 'Son of', gender: 'Female' };
  assert.equal(doubts(m, [m]).length, 1); assert.equal(doubts({ ...m, gender: 'Male' }, [m]).length, 1); assert.equal(doubts({ ...m, name: 'C', gender: '' }, [m]).length, 0);
});
test('Hindi: every word of the form is translated, and names typed in Hindi become English letters', async () => {
  const { hindi, englishLetters: e } = await import('../docs/lang.js'), C = await import('../docs/convert.js'), { REASONS, describe } = await import('../docs/past.js');
  const words = [...Object.values(C.OPTIONS).flat().filter(x => !C.OPTIONS.blood_group.includes(x)), ...[...C.FAMILY_FIELDS, ...C.MEMBER_FIELDS].map(k => C.LABELS[k]), ...Object.keys(REASONS), ...Object.values(REASONS).flatMap(r => Object.values(r))];
  for (const w of words) assert.doesNotMatch(hindi(w), /[A-Za-z]/, w);
  assert.equal(hindi('Head of family, Son of Sohan, 46 years'), 'परिवार के मुखिया, Sohan के पुत्र, 46 साल'); assert.equal(hindi('12, Demo Street'), '12, Demo Street');
  assert.doesNotMatch(hindi(describe({ left_reason: 'Married and settled elsewhere', left_date: '2024' })), /[A-Za-z]/);
  const names = { 'सुरेश पारख': 'Suresh Parakh', 'धर्मचंद': 'Dharmchand', 'हेमलता': 'Hemlata', 'मदनलाल': 'Madanlal', 'नवरतन': 'Navratan', 'विमल': 'Vimal', 'कमला बाई': 'Kamla Bai', 'राजेन्द्र': 'Rajendra', 'ज्ञानचंद': 'Gyanchand', 'सुराणा': 'Surana', 'चोपड़ा': 'Chopra', 'संघवी': 'Sanghvi', 'कोठारी': 'Kothari', 'वैद': 'Vaid', 'जैन': 'Jain', 'भंसाली': 'Bhansali', 'बाफना': 'Bafna', 'बागरेचा': 'Bagrecha', 'गोठी': 'Gothi', 'मेहता': 'Mehta', 'शाह': 'Shah', 'पटवारी': 'Patwari', 'झाबक': 'Jhabak', 'मूथा': 'Mutha', 'छाजेड़': 'Chajjed', 'श्री श्रीमाल': 'Srisrimal', '१२, गाँधी मार्केट': '12, Gandhi Market', 'A. B. Jain': 'A. B. Jain' };
  for (const [k, v] of Object.entries(names)) assert.equal(e(k), v);
});

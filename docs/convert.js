// Excel <-> family records. Reads the community's old sheet and also the sheets this software exports.
import { headFirst } from './head.js';
import { LEFT_FIELDS, partDate } from './past.js';
export const OPTIONS = {
  sampradaya: ['Murtipujak', 'Sthanakwasi', 'Terapanthi', 'Digambar'],
  native_state: ['Rajasthan', 'Gujarat'],
  relation: ['Son of', 'Daughter of', 'Wife of', 'Father of', 'Mother of', 'Husband of'],
  gender: ['Male', 'Female'],
  marital_status: ['Married', 'Unmarried', 'Widowed', 'Divorced'],
  blood_group: ['A+', 'A-', 'A1+', 'A1-', 'B+', 'B-', 'AB+', 'AB-', 'A1B+', 'A1B-', 'O+', 'O-'],
  blood_donor: ['Yes', 'No'],
  education: ['Up to 10th', '12th', 'Diploma', 'Graduate', 'Post-graduate', 'Professional (CA, Doctor, Engineer, Lawyer)', 'Doctorate (PhD)', 'Studying in school', 'Studying in college'],
  occupation: ['Business', 'Job', 'Professional practice', 'Student', 'Homemaker', 'Retired', 'Not working'],
};

const COLUMNS = [ // field, heading in our exports, other headings understood (letters only, lower case)
  ['no', 'Family No', ['familyno', 'sno', '']],
  ['name', 'Name', ['name']],
  ['surname', 'Surname', ['surname']],
  ['relation', 'Relation', ['relation']],
  ['relative_name', 'S/o D/o W/o F/o', ['sofowo', 'sowofo', 'sodowofo']],
  ['gender', 'Gender', ['gender']],
  ['marital_status', 'Marital Status', ['maritalstatus', 'martialstatus', 'mstatus']],
  ['dob', 'Date of Birth', ['dob', 'dateofbirth']],
  ['anniversary', 'Anniversary', ['anniversary']],
  ['blood_group', 'Blood Group', ['bloodgroup', 'bldgrp']],
  ['blood_donor', 'Willing to Donate Blood', ['blooddonor']],
  ['parental_family', 'Parental Family (Peehar)', ['peehar', 'parentalfamily']],
  ['parental_town', 'Parental Town', ['peehartown']],
  ['mobile', 'Mobile', ['mobile', 'cellno', 'phonenumber']],
  ['whatsapp', 'WhatsApp', ['whatsapp']],
  ['email', 'Email', ['email', 'emailid']],
  ['education', 'Education', ['education', 'qualification']],
  ['education_detail', 'Course and College', ['courseandcollege']],
  ['occupation', 'Occupation', ['occupation', 'profession']],
  ['business_name', 'Business Name', ['businessname', 'companyname']],
  ['business_type', 'Type of Business', ['typeofbusiness']],
  ['business_address', 'Business Address', ['businessaddress', 'officeaddress']],
  ['business_phone', 'Business Phone', ['businessphone', 'officephone']],
  ['sampradaya', 'Sampradaya', ['sampradaya', 'sampradhay', 'sampraday']],
  ['gotra', 'Gotra', ['gotra', 'gothra']],
  ['native_place', 'Native Place', ['nativeplace', 'native']],
  ['native_state', 'Native State', ['nativestate']],
  ['address1', 'Address 1', ['address1', 'add1']],
  ['address2', 'Address 2', ['address2', 'add2']],
  ['address3', 'Address 3', ['address3', 'add3']],
  ['city', 'City', ['city']],
  ['pincode', 'Pin Code', ['pincode']],
  ['landline', 'Landline', ['landline']],
  ['emergency_name', 'Emergency Contact Name', []],
  ['emergency_phone', 'Emergency Contact Number', []],
];
export const FAMILY_FIELDS = ['sampradaya', 'gotra', 'native_place', 'native_state', 'address1', 'address2', 'address3', 'city', 'pincode', 'landline', 'emergency_name', 'emergency_phone'];
export const MEMBER_FIELDS = ['name', 'surname', 'relation', 'relative_name', 'gender', 'marital_status', 'dob', 'anniversary', 'parental_family', 'parental_town', 'blood_group', 'blood_donor', 'mobile', 'whatsapp', 'email',
  'education', 'education_detail', 'occupation', 'business_name', 'business_type', 'business_address', 'business_phone'];
export const LABELS = Object.fromEntries(COLUMNS.map(([f, h]) => [f, h]));
LABELS.relative_name = 'Name of father / husband / relative';
LABELS.parental_family = 'Surname of her parental family (peehar)';
LABELS.parental_town = 'Town of her parental family';
LABELS.education_detail = 'Course, and school or college';
LABELS.business_name = 'Business or company name';
LABELS.business_type = 'Type of business or work';

const str = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const letters = v => str(v).toLowerCase().replace(/[^a-z]/g, '');
const tidy = v => str(v).replace(/^[\s,.]+|[\s,.]+$/g, '');

export function mobileOf(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : '';
}

// Full number for wa.me. A number typed with + and a country code is accepted for families abroad.
export function whatsappNumber(v) {
  const m = mobileOf(v);
  if (m) return '91' + m;
  const d = String(v ?? '').replace(/\D/g, '');
  return /^\s*\+/.test(String(v ?? '')) && d.length >= 9 && d.length <= 15 ? d : '';
}

// Every different number in the family, main contact first. A number shared by several people is listed once.
export function contactsOf(data) {
  const all = new Map();
  for (const m of data?.members ?? []) for (const v of [m.whatsapp, m.mobile]) {
    const number = whatsappNumber(v);
    if (!number) continue;
    if (!all.has(number)) all.set(number, { number, name: m.name, people: new Set() });
    all.get(number).people.add(m);
  }
  return [...all.values()].map(c => ({ ...c, people: [...c.people] }));
}
export const contactOf = data => contactsOf(data)[0] ?? null;

export function validDate(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && t <= new Date();
}

export function parseDate(v) {
  if (v == null || v === '') return '';
  let y, m, d;
  const t = str(v);
  const dmy = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/), iso = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dmy) [d, m, y] = dmy.slice(1).map(Number);
  else if (iso) [y, m, d] = iso.slice(1).map(Number);
  else if (typeof v === 'number' && Number.isInteger(v) && v > 3000 && v < 80000) { // Excel's own date number
    const x = new Date(Date.UTC(1899, 11, 30) + v * 864e5);
    [y, m, d] = [x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()];
  } else return '';
  return validDate(y, m, d) ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
}
export const showDate = iso => (iso ? iso.split('-').reverse().join('-') : '');

export function parseBlood(v) {
  const s = str(v).toUpperCase().replace(/\s|RH|VE/g, '');
  return OPTIONS.blood_group.includes(s) ? s : '';
}
function parseGender(v) { return { m: 'Male', male: 'Male', f: 'Female', female: 'Female' }[letters(v)] ?? ''; }
function parseMarital(v) {
  const s = letters(v);
  return { yes: 'Married', no: 'Unmarried', umarried: 'Unmarried' }[s] ?? OPTIONS.marital_status.find(o => letters(o) === s) ?? '';
}
function parseSampradaya(v) {
  const s = letters(v);
  if (/^sth/.test(s)) return 'Sthanakwasi';
  if (/^murti/.test(s)) return 'Murtipujak';
  if (/^te+rap/.test(s)) return 'Terapanthi';
  if (/^digamb/.test(s)) return 'Digambar';
  return tidy(v);
}

// Only spellings that are clearly the same village are merged.
const NATIVES = {
  Phalodi: 'phalodhi phalothi', Khichan: 'kichan kichnan khichun khichon khicken', Mengalwa: 'mengalva megalwa',
  Mathania: 'mathaniya matlhaniya', Umedabad: 'ummedabad', Lohawat: 'lohawath lohawatmarwar', Pisangan: 'pisangam',
  Gangashahar: 'gangasahar gangasher', Rajkot: 'rajkut', Limbdi: 'limbdigujarat', Kadi: 'kadigujarat', Jojawar: 'jojawar',
  Sadri: 'sadrirankpur',
};
const NATIVE_FIX = Object.fromEntries(Object.entries(NATIVES).flatMap(([k, v]) => v.split(' ').map(x => [x, k])));
const GUJARAT = ['Limbdi', 'Kadi', 'Rajkot', 'Wankaner'];
const RAJASTHAN = ['Phalodi', 'Khichan', 'Mengalwa', 'Mathania', 'Umedabad', 'Lohawat', 'Pisangan', 'Gangashahar', 'Jojawar',
  'Sadri', 'Jaipur', 'Jodhpur', 'Ladnun', 'Sayala', 'Masuda', 'Bagoda', 'Dundara', 'Mandwala'];
function parseNative(v) {
  const s = letters(v);
  if (s === 'rajasthan') return ['', 'Rajasthan'];
  if (s === 'gujarat') return ['', 'Gujarat'];
  const place = NATIVE_FIX[s] ?? tidy(v);
  return [place, GUJARAT.includes(place) ? 'Gujarat' : RAJASTHAN.includes(place) ? 'Rajasthan' : ''];
}

const cap = s => s.replace(/(^|[\s.])([a-z])/g, (_, a, b) => a + b.toUpperCase());

function header(row) {
  const map = {};
  row.forEach((cell, c) => {
    const k = letters(cell) + (/address|add/i.test(cell ?? '') ? str(cell).replace(/\D/g, '') : '');
    const col = COLUMNS.find(([f, h, alt]) => alt.includes(k) || (k && letters(h) === k && !/^address/.test(f)));
    if (col && !(col[0] in map) && (k || c === 0)) map[col[0]] = c;
  });
  return map;
}

// Picks the fullest sheet that has headings we understand.
function pickSheet(XLSX, wb) {
  let best = null;
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: true });
    const at = rows.slice(0, 10).findIndex(r => { const h = header(r); return 'name' in h && 'surname' in h; });
    if (at < 0) continue;
    const map = header(rows[at]);
    const people = rows.map((cells, i) => ({ cells, row: i + 1 })).slice(at + 1).filter(r => str(r.cells[map.name]));
    if (!best || people.length > best.people.length) best = { name, map, people, headings: rows[at] };
  }
  return best;
}

export function readWorkbook(XLSX, wb) {
  const sheet = pickSheet(XLSX, wb);
  if (!sheet) throw new Error('No sheet with the headings "Name" and "Surname" was found in this file.');
  const groups = new Map();
  for (const p of sheet.people) {
    const no = str(p.cells[sheet.map.no]);
    const key = no || `row ${p.row}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const families = [], issues = [];
  for (const [no, people] of groups) {
    const get = (p, f) => (f in sheet.map ? p.cells[sheet.map[f]] : null);
    const note = (p, f, problem) => issues.push({ family: no, row: p.row, name: tidy(get(p, 'name')), field: LABELS[f], found: str(get(p, f)), problem });
    // The person whose row carries the address is the family's main contact: put them first.
    const main = people.find(p => str(get(p, 'address1'))) ?? people[0];
    const ordered = [main, ...people.filter(p => p !== main)];
    const surnames = [...new Set(people.map(p => cap(tidy(get(p, 'surname')))).filter(Boolean))];
    const first = f => str(ordered.map(p => get(p, f)).find(v => str(v)));
    const [place, state] = parseNative(first('native_place'));
    const family = {
      sampradaya: parseSampradaya(first('sampradaya')), gotra: tidy(first('gotra')), native_place: place, native_state: tidy(first('native_state')) || state,
      address1: tidy(first('address1')), address2: tidy(first('address2')), address3: tidy(first('address3')),
      city: tidy(first('city')) || (first('address1') && !/jaipur/i.test(first('address3')) ? 'Trichy' : ''),
      pincode: first('pincode').replace(/\D/g, ''), landline: tidy(first('landline')),
      emergency_name: tidy(first('emergency_name')), emergency_phone: str(first('emergency_phone')),
    };
    const members = ordered.map(p => {
      const m = Object.fromEntries(MEMBER_FIELDS.map(f => [f, tidy(get(p, f))]));
      m.surname = cap(m.surname) || (surnames.length === 1 ? surnames[0] : '');
      if (!m.surname) note(p, 'surname', 'No surname. Left blank.');
      m.name = str(m.name.replace(/\./g, ' '));
      if (m.surname) {
        const without = str(m.name.replace(new RegExp(`(^|\\s)${m.surname.replace(/[^\w ]/g, '.')}(?=\\s|$)`, 'i'), ' '));
        if (without.length > 2) m.name = without;
      }
      m.name = cap(m.name);
      m.relative_name = cap(str(m.relative_name.replace(/\./g, ' ')));
      const parsers = { gender: parseGender, marital_status: parseMarital, dob: parseDate, anniversary: parseDate, blood_group: parseBlood, mobile: mobileOf };
      for (const [f, parse] of Object.entries(parsers)) {
        const raw = get(p, f);
        m[f] = parse(raw);
        if (!m[f] && str(raw)) {
          if (f === 'mobile' && whatsappNumber(raw)) m[f] = str(raw);
          else note(p, f, 'Could not be understood. Left blank for the family to fill.');
        }
      }
      m.whatsapp = mobileOf(get(p, 'whatsapp')) || (whatsappNumber(get(p, 'whatsapp')) ? str(get(p, 'whatsapp')) : '');
      if (/^0?431\d{7}$/.test(m.email.replace(/\D/g, '')) && !m.email.includes('@')) {
        family.landline ||= '0431-' + m.email.replace(/\D/g, '').slice(-7);
        m.email = '';
      } else if (m.email && !/^\S+@\S+\.\S+$/.test(m.email)) { note(p, 'email', 'Not an email address. Left blank.'); m.email = ''; }
      if (m.relative_name && !m.relation) {
        m.relation = m.gender === 'Male' ? 'Son of' : m.gender === 'Female' ? (m.marital_status === 'Unmarried' ? 'Daughter of' : 'Wife of') : '';
      }
      return m;
    });
    const data = { family, members: headFirst(members) };
    if (!contactOf(data)) note(main, 'mobile', 'Nobody in this family has a mobile number, so WhatsApp cannot be used.');
    families.push({
      no, data,
      legacy: people.map(p => Object.fromEntries(p.cells.map((v, c) => [str(sheet.headings[c]) || (c ? `Column ${c + 1}` : 'Family'), str(v)]).filter(([, v]) => v))),
    });
  }
  const seen = new Map(), phones = new Map();
  for (const f of families) for (const m of f.data.members) {
    const k = letters(m.name) + m.dob;
    if (m.dob) seen.has(k) ? issues.push({ family: f.no, row: '', name: m.name, field: 'Person', found: showDate(m.dob), problem: `Same name and date of birth also in family ${seen.get(k)}. Possible duplicate.` }) : seen.set(k, f.no);
    if (m.mobile) {
      if (phones.has(m.mobile) && phones.get(m.mobile) !== f.no) issues.push({ family: f.no, row: '', name: m.name, field: 'Mobile', found: m.mobile, problem: `Same number also in family ${phones.get(m.mobile)}.` });
      else phones.set(m.mobile, f.no);
    }
  }
  return { sheet: sheet.name, families, issues };
}

// One row per person. The same layout can be read back by readWorkbook.
export function toRows(list) {
  return [COLUMNS.map(c => c[1]), ...list.flatMap(({ no, data }) => data.members.map(m =>
    COLUMNS.map(([f]) => f === 'no' ? no : f === 'dob' || f === 'anniversary' ? showDate(m[f]) : FAMILY_FIELDS.includes(f) ? data.family[f] ?? '' : m[f] ?? '')))];
}

export function toWorkbook(XLSX, list, issues, moved = []) {
  const wb = XLSX.utils.book_new();
  const add = (rows, name) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = rows[0].map((_, c) => ({ wch: Math.min(40, Math.max(...rows.map(r => String(r[c] ?? '').length)) + 2) }));
    ws['!autofilter'] = { ref: ws['!ref'] };
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  if (list.length || !moved.length) add(toRows(list), 'Members');
  // "Person", not "Name": a sheet of moved families is never read back as the main list.
  if (moved.length) {
    const [head, ...rows] = toRows(moved), by = new Map(moved.map(h => [h.no, h.moved]));
    add([['Moved to', 'Moved on', 'Note', ...head.map(t => (t === 'Name' ? 'Person' : t))], ...rows.map(r => { const m = by.get(r[0]); return [m.city, partDate(m.date), m.note, ...r]; })], 'Moved families');
  }
  // The heading is "Person", not "Name", so that this sheet is never read back as the list of members.
  const past = [...list, ...moved].flatMap(({ no, data }) => (data.removed ?? []).map(m => [no, m.name, m.surname, m.relative_name, m.gender, showDate(m.dob), ...LEFT_FIELDS.map(k => (k === 'left_date' ? partDate(m[k]) : m[k] ?? ''))]));
  if (past.length) add([['Family No', 'Person', 'Surname', 'Father / husband / relative', 'Gender', 'Date of Birth', 'Reason', 'Date', 'Married to', 'Place', 'Now living in', 'Note'], ...past], 'No longer in family');
  if (issues) add([['Family No', 'Row in old sheet', 'Name', 'Column', 'Old sheet says', 'Problem'],
    ...issues.map(i => [i.family, i.row, i.name, i.field, i.found, i.problem])], 'Needs checking');
  return wb;
}

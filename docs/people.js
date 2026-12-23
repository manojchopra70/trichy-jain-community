// The dashboard's filtering, kept apart from the page so that it can be tested.
import { mobileOf } from './convert.js';

const letters = v => String(v ?? '').toLowerCase().replace(/[^a-z]/g, '');
// Areas are grouped for counting only; the address itself is never changed.
const AREAS = { thillainagar: 'Thillai Nagar', thillatinagar: 'Thillai Nagar', srirengam: 'Srirangam', srirangam: 'Srirangam',
  varanganeri: 'Varaganeri', varaganeri: 'Varaganeri', edastreet: 'Eda Street', annamalainagar: 'Annamalai Nagar',
  chinnakadaistreet: 'Chinna Kadai Street', beemnagar: 'Bheema Nagar', bheemanagar: 'Bheema Nagar' };
export const areaOf = f => AREAS[letters(f.address3)] ?? (f.address3 || '');

// Spellings of one surname, counted together. Each person keeps their own spelling.
const SPELLINGS = { // correct spelling: other spellings
  Kotadiya: 'kotadia', Parakh: 'parekh', Golecha: 'gulecha', Chajjed: 'chajed', Rakecha: 'rakhecha', Srisrimal: 'srisrimal',
  Gidia: 'gidiya', Balgota: 'balgotha', Bhansali: 'bhanshali', Sethia: 'sethiya',
};
const SURNAMES = Object.fromEntries(Object.entries(SPELLINGS).flatMap(([k, v]) => [[letters(k), k], [v, k]]));
export const surnameGroup = s => SURNAMES[letters(s)] ?? (s || '');

export const AGES = ['Under 18', '18 to 30', '31 to 45', '46 to 60', 'Above 60'];
export function ageOf(dob, today = new Date()) {
  if (!dob) return null;
  const [y, m, d] = dob.split('-').map(Number);
  return today.getFullYear() - y - (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d) ? 1 : 0);
}
const ageGroup = a => (a == null ? '' : a < 18 ? AGES[0] : a <= 30 ? AGES[1] : a <= 45 ? AGES[2] : a <= 60 ? AGES[3] : AGES[4]);

const inMonth = (iso, today, plus) => !!iso && Number(iso.slice(5, 7)) === (today.getMonth() + plus) % 12 + 1;
// 29 February counts as 1 March in other years.
function inDays(iso, today, days) {
  if (!iso) return false;
  const [, m, d] = iso.split('-').map(Number), start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return [0, 1].some(y => { const n = Math.round((new Date(start.getFullYear() + y, m - 1, d) - start) / 864e5); return n >= 0 && n < days; });
}

export const SPECIAL = {
  'Birthday in the next 7 days': (p, t) => inDays(p.dob, t, 7),
  'Birthday this month': (p, t) => inMonth(p.dob, t, 0),
  'Birthday next month': (p, t) => inMonth(p.dob, t, 1),
  'Anniversary in the next 7 days': (p, t) => inDays(p.anniversary, t, 7),
  'Anniversary this month': (p, t) => inMonth(p.anniversary, t, 0),
  'No mobile number': p => !p.phone,
  'No date of birth': p => !p.dob,
  'No blood group': p => !p.blood_group,
};

export const UNKNOWN = '?'; // the filter value for "not filled in"
export const FILTERS = [ // field, label
  ['surname_group', 'Surname'], ['blood_group', 'Blood group'], ['blood_donor', 'Willing to donate blood'], ['age_group', 'Age'], ['gender', 'Gender'], ['marital_status', 'Marital status'],
  ['sampradaya', 'Sampradaya'], ['gotra', 'Gotra'], ['area', 'Area'], ['native_place', 'Native place'], ['native_state', 'Native state'],
  ['occupation', 'Occupation'], ['education', 'Education'],
];

export function peopleOf(households, today = new Date()) {
  return households.flatMap(h => {
    const { family, members } = h.data ?? h.pending;
    return members.map(m => {
      const age = ageOf(m.dob, today);
      return { ...m, h, member: m, age, age_group: ageGroup(age), area: areaOf(family), surname_group: surnameGroup(m.surname), phone: m.whatsapp || m.mobile,
        sampradaya: family.sampradaya, gotra: family.gotra, native_place: family.native_place, native_state: family.native_state,
        text: [m.name, m.surname, m.relative_name, m.mobile, mobileOf(m.whatsapp), m.email, m.parental_family, m.parental_town, m.education_detail, m.business_name, m.business_type, m.business_address, m.business_phone, family.address1, family.address2, family.address3, family.pincode].join(' ').toLowerCase() };
    });
  });
}

export function matching(people, f, { except, today = new Date() } = {}) {
  const words = (f.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return people.filter(p => words.every(w => p.text.includes(w))
    && (!f.special || SPECIAL[f.special](p, today))
    && (!f.checked || (p.h.status === 'verified') === (f.checked === 'yes'))
    && FILTERS.every(([k]) => k === except || !f[k] || (f[k] === UNKNOWN ? !p[k] : p[k] === f[k])));
}

// [value, count] pairs, largest first, "not filled in" last. A fixed order can be given instead.
export function countBy(people, key, order) {
  const n = new Map();
  for (const p of people) n.set(p[key] || UNKNOWN, (n.get(p[key] || UNKNOWN) ?? 0) + 1);
  const rank = v => (v === UNKNOWN ? 1e9 : order ? order.indexOf(v) : 0);
  return [...n].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0]));
}

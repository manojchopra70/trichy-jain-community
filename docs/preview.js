// The page a family sees before anything is sent: everything they entered, in a form that is easy to check.
import { el } from './common.js';
import { LABELS, FAMILY_FIELDS, MEMBER_FIELDS, mobileOf } from './convert.js';
import { ageOf } from './people.js';
import { describe, MISTAKE } from './past.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PHONES = ['mobile', 'whatsapp'], DATES = ['dob', 'anniversary'];
const TITLE = ['name', 'surname', 'relation', 'relative_name']; // shown at the top of a person's card
const nameOf = m => [m.name, m.surname].filter(Boolean).join(' ');
const words = (k, v) => {
  if (DATES.includes(k)) { const [y, m, d] = v.split('-'); return `${+d} ${MONTHS[m - 1]} ${y}`; }
  return PHONES.includes(k) ? v.replace(/^(\d{5})(\d{5})$/, '$1 $2') : v;
};
const same = (k, a, b) => { const t = v => (PHONES.includes(k) ? mobileOf(v) || v || '' : v || ''); return t(a) === t(b); };

// What is worth filling in, but may be left empty.
export function emptyOf(m, today = new Date()) {
  const age = ageOf(m.dob, today);
  return [...['gender', 'marital_status', 'dob', 'blood_group'].filter(k => !m[k]), ...(!m.mobile && !(age < 18) ? ['mobile'] : []), ...(m.photo ? [] : ['photo'])];
}
export const emptyFamily = f => ['sampradaya', 'native_place', 'address1', 'city', 'pincode'].filter(k => !f[k]);

// Things that may be a slip. The family can still send them.
export function doubts(m, members) {
  const out = [], sex = { 'Son of': 'Male', 'Husband of': 'Male', 'Daughter of': 'Female', 'Wife of': 'Female' }[m.relation];
  if (sex && m.gender && m.gender !== sex) out.push(`It says "${m.relation}" and also "${m.gender}". Please check which is correct.`);
  if (members.some(x => x !== m && nameOf(x).toLowerCase() === nameOf(m).toLowerCase())) out.push('This name is entered two times in your family.');
  return out;
}

// before: the details as they were, in the same order as data.members (undefined for a new person). change(i): i is a person, or 'family'.
export function preview({ data, before, photos = {}, change }) {
  let changed = 0, blank = 0;
  const label = k => (k === 'photo' ? 'Photo' : LABELS[k]);
  const card = (fields, now, old, empty, i) => {
    const rows = fields.filter(k => now[k] || (old && old[k])).map(k => {
      const diff = !!old && !same(k, now[k], old[k]);
      if (diff) changed++;
      return el('div', { className: diff ? 'diff' : '' }, el('dt', {}, label(k)), el('dd', {}, now[k] ? words(k, now[k]) : 'Removed', diff && el('span', { className: 'tag' }, 'Changed')));
    });
    blank += empty.length;
    return [rows.length > 0 && el('dl', {}, rows), empty.length > 0 && el('p', { className: 'muted' }, `Still empty: ${empty.map(label).join(', ')}`)];
  };
  const edit = (i, who) => el('button', { type: 'button', className: 'secondary small', 'aria-label': `Change ${who}`, onclick: () => change(i) }, 'Change');
  const family = el('section', { className: 'card' }, el('div', { className: 'head' }, el('h2', {}, 'Family and address'), edit('family', 'family and address')),
    card(FAMILY_FIELDS, data.family, before?.family, emptyFamily(data.family)));
  const people = data.members.map((m, i) => {
    const old = before?.members?.[i], src = m.photo?.startsWith('data:') ? m.photo : photos[m.photo], age = ageOf(m.dob, new Date());
    if (before && !old) changed++;
    const photoNew = old && (m.photo ?? '') !== (old.photo ?? '');
    if (photoNew) changed++;
    const top = before && old ? TITLE.filter(k => !same(k, m[k], old[k])) : [];
    changed += top.length;
    return el('section', { className: 'card' },
      el('div', { className: 'head' }, el('div', { className: 'face' }, src ? el('img', { src, alt: '' }) : el('span', { className: 'none', 'aria-hidden': 'true' }, (m.name[0] ?? '').toUpperCase()),
        el('div', {}, el('h2', {}, nameOf(m)), el('div', { className: 'muted' }, [i === 0 && 'Head of family', m.relation && m.relative_name ? `${m.relation} ${m.relative_name}` : m.relation, age != null && `${age} years`].filter(Boolean).join(', ')),
          before && !old && el('span', { className: 'tag' }, 'New person'), top.length > 0 && el('span', { className: 'tag' }, 'Name or relation changed'), photoNew && el('span', { className: 'tag' }, m.photo ? 'New photo' : 'Photo removed'))), edit(i, nameOf(m))),
      doubts(m, data.members).map(t => el('p', { className: 'note' }, t)),
      card(MEMBER_FIELDS.filter(k => !TITLE.includes(k)), m, old, emptyOf(m)));
  });
  const gone = (data.removed ?? []).filter(m => m.left_reason !== MISTAKE);
  if (before) changed += gone.filter(m => !(before.removed ?? []).some(x => nameOf(x) === nameOf(m) && describe(x) === describe(m))).length;
  const tile = (n, text) => el('div', { className: 'tile' }, el('b', {}, String(n)), text);
  return el('div', { className: 'preview' },
    el('div', { className: 'tiles' }, tile(data.members.length, data.members.length === 1 ? 'Family member' : 'Family members'), tile(`${data.members.filter(m => m.photo).length} of ${data.members.length}`, 'Photos added'),
      before && tile(changed, changed === 1 ? 'Change made' : 'Changes made'), tile(blank, 'Still empty')),
    blank > 0 && el('p', { className: 'hint' }, 'You can send the form even if some details are empty.'),
    family, people,
    gone.length > 0 && el('section', { className: 'card' }, el('h2', {}, 'No longer in this family'), gone.map(m => el('p', {}, el('strong', {}, nameOf(m)), el('br'), describe(m)))));
}

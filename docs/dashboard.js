import { el, refText } from './common.js';
import { showDate, toWorkbook, whatsappNumber } from './convert.js';
import { FILTERS, SPECIAL, AGES, UNKNOWN, peopleOf, matching, countBy } from './people.js';

const PAGE = 50, TOP = 8;
let f = {}, limit = PAGE; // kept while moving between pages
const expanded = new Set();
const say = v => (v === UNKNOWN ? 'Not filled in' : v);
const plural = (n, one, many) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

// openFamilies(status) shows the family list; openFamily(household) shows one family.
export function dashboard(households, { openFamilies, openFamily }) {
  const people = peopleOf(households);
  const results = el('div'), controls = {};
  const count = s => households.filter(h => h.status === s).length;
  const tile = (n, label, status) => el('button', { type: 'button', className: 'tile', onclick: () => openFamilies(status) }, el('b', {}, n.toLocaleString('en-IN')), label);
  const verified = count('verified'), bar = el('i');
  bar.style.width = `${households.length ? (100 * verified) / households.length : 0}%`;

  const set = (k, v) => { f[k] = v; limit = PAGE; if (controls[k]) controls[k].value = v; draw(); };
  const select = (k, label, options) => {
    controls[k] = el('select', { id: `f-${k}`, onchange: e => set(k, e.target.value) }, options.map(([v, t]) => el('option', { value: v }, t)));
    controls[k].value = f[k] ?? '';
    return el('div', { className: 'field' }, el('label', { htmlFor: `f-${k}` }, label), controls[k]);
  };
  const choices = (k, order) => [['', 'All'], ...countBy(people, k, order ?? [...new Set(people.map(p => p[k]).filter(Boolean))].sort()).map(([v]) => [v, say(v)])];
  controls.text = el('input', { type: 'search', id: 'f-text', value: f.text ?? '', placeholder: 'Name, mobile, business, street or pin code', oninput: e => { f.text = e.target.value; limit = PAGE; draw(); } });

  const facet = (k, title, order) => {
    const all = countBy(matching(people, f, { except: k }), k, order);
    const open = expanded.has(k), rows = open ? [...all] : all.filter(([v], i) => i < TOP || v === UNKNOWN);
    if (f[k] && !rows.some(([v]) => v === f[k])) rows.push(all.find(([v]) => v === f[k]) ?? [f[k], 0]);
    const max = Math.max(1, ...all.map(([, n]) => n));
    return el('section', { className: 'facet' }, el('h3', {}, title),
      rows.map(([v, n]) => {
        const fill = el('i'); fill.style.width = `${(100 * n) / max}%`;
        return el('button', { type: 'button', id: `b-${k}-${v}`, className: 'barrow', 'aria-pressed': String(f[k] === v), onclick: () => set(k, f[k] === v ? '' : v) },
          el('span', { className: v === UNKNOWN ? 'muted' : '' }, say(v)), el('span', { className: 'track' }, fill), el('b', {}, n.toLocaleString('en-IN')));
      }),
      !rows.length && el('p', { className: 'muted' }, 'Nobody'),
      (open || rows.length < all.length) && all.length > TOP && el('button', { type: 'button', className: 'link', id: `m-${k}`, onclick: () => { open ? expanded.delete(k) : expanded.add(k); draw(); } }, open ? 'Show fewer' : `Show all ${all.length}`));
  };

  function draw() {
    const hits = matching(people, f), families = new Set(hits.map(p => p.h));
    const active = Object.values(f).filter(Boolean).length;
    const focus = document.activeElement?.id;
    const row = p => {
      const n = whatsappNumber(p.phone);
      return el('tr', {},
        el('td', { className: 'ref' }, refText(p.h.ref_no)),
        el('td', {}, el('button', { type: 'button', className: 'link name', onclick: () => openFamily(p.h) }, [p.name, p.surname].filter(Boolean).join(' ')),
          el('div', { className: 'muted' }, [p.gender, p.age != null && `${p.age} years`, p.marital_status, p.area].filter(Boolean).join(', ')),
          /^Birthday/.test(f.special) && el('div', {}, `Born ${showDate(p.dob)}`), /^Anniversary/.test(f.special) && el('div', {}, `Married ${showDate(p.anniversary)}`)),
        el('td', { className: 'num' }, n ? el('a', { href: `tel:+${n}` }, n.replace(/^91(\d{5})(\d{5})$/, '$1 $2')) : el('span', { className: 'muted' }, 'No mobile')),
        el('td', {}, p.blood_group && el('span', { className: 'status' }, p.blood_group)),
        el('td', {}, n && el('a', { className: 'wa small', target: '_blank', rel: 'noopener', href: `https://wa.me/${n}` }, 'Chat')));
    };
    const save = el('button', { type: 'button', className: 'secondary', disabled: !hits.length, onclick: () => {
      const list = [...families].map(h => ({ no: h.ref_no, data: { family: (h.data ?? h.pending).family, members: hits.filter(p => p.h === h).map(p => p.member) } }));
      XLSX.writeFile(toWorkbook(XLSX, list), `trichy-jain-selected-${new Date().toLocaleDateString('en-CA')}.xlsx`, { compression: true });
    } }, 'Download this list');
    results.replaceChildren(
      el('div', { className: 'head found' }, el('p', { role: 'status' }, el('strong', {}, plural(hits.length, 'person', 'people')), ` in ${plural(families.size, 'family', 'families')}`),
        el('div', { className: 'actions' }, active > 0 && el('button', { type: 'button', className: 'link', onclick: () => { f = {}; limit = PAGE; for (const c of Object.values(controls)) c.value = ''; draw(); } }, 'Clear filters'), save,
        el('button', { type: 'button', className: 'secondary phone-only', onclick: () => document.getElementById('people').scrollIntoView() }, 'See the names'))),
      el('div', { className: 'facets' }, facet('blood_group', 'Blood group'), facet('area', 'Area'), facet('native_place', 'Native place'),
        facet('sampradaya', 'Sampradaya'), facet('age_group', 'Age', AGES), facet('surname_group', 'Surname')),
      el('h2', { id: 'people' }, 'People'),
      hits.length ? el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Ref', 'Name', 'Mobile', 'Blood group', 'WhatsApp'].map(t => el('th', { scope: 'col' }, t)))), el('tbody', {}, hits.slice(0, limit).map(row))))
        : el('p', { className: 'muted' }, 'Nobody matches these filters.'),
      ...(hits.length > limit ? [el('button', { type: 'button', className: 'secondary', id: 'more', onclick: () => { limit += PAGE * 2; draw(); } }, `Show more (${hits.length - limit} left)`)] : []));
    if (focus && document.activeElement?.id !== focus) document.getElementById(focus)?.focus({ preventScroll: true });
  }
  draw();

  return [el('h1', {}, 'Dashboard'),
    el('div', { className: 'tiles' }, tile(households.length, 'Families', 'all'), tile(count('new'), 'Not sent', 'new'), tile(count('sent'), 'Waiting for reply', 'sent'), tile(count('submitted'), 'To review', 'submitted'), tile(verified, 'Verified', 'verified')),
    el('div', { className: 'progress' }, el('span', { className: 'track' }, bar), el('span', {}, `${verified} of ${plural(households.length, 'family', 'families')} verified`)),
    el('section', {}, el('h2', {}, 'Find people'),
      el('div', { className: 'filters' }, el('div', { className: 'field' }, el('label', { htmlFor: 'f-text' }, 'Search'), controls.text),
        select('special', 'Show', [['', 'Everyone'], ...Object.keys(SPECIAL).map(k => [k, k])]),
        ...FILTERS.map(([k, label]) => select(k, label, choices(k, k === 'age_group' ? AGES : undefined))),
        select('checked', 'Details', [['', 'All'], ['yes', 'Verified by family'], ['no', 'Not yet verified']])), results)];
}

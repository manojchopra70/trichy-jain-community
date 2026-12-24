// Families who now live in another city. They leave the main list, but every detail is kept so that the office can stay in touch.
import { el, refText } from './common.js';
import { contactOf } from './convert.js';

export const here = households => households.filter(h => !h.moved);
const best = h => h.data ?? h.pending;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const movedDate = v => { const [y, m] = (v ?? '').split('-'); return m ? `${MONTHS[m - 1]} ${y}` : y; };
export const movedText = m => [`Moved to ${m.city}`, movedDate(m.date), m.note].filter(Boolean).join('. ');
const cityKey = h => h.moved.city.toLowerCase();

// Newest first. Those without a date come last.
export function movedFamilies(households, { city = '', text = '' } = {}) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return households.filter(h => h.moved && (!city || cityKey(h) === city))
    .filter(h => { const d = best(h), all = [refText(h.ref_no), movedText(h.moved), d.family.native_place, ...d.members.flatMap(m => [m.name, m.surname, m.mobile, m.whatsapp])].join(' ').toLowerCase(); return words.every(w => all.includes(w)); })
    .sort((a, b) => (b.moved.date ?? '').localeCompare(a.moved.date ?? '') || a.ref_no - b.ref_no);
}
export function movedCities(households) { // [key, name, how many], in order of name
  const out = new Map();
  for (const h of households) if (h.moved) { const k = cityKey(h); out.set(k, [k, out.get(k)?.[1] ?? h.moved.city, (out.get(k)?.[2] ?? 0) + 1]); }
  return [...out.values()].sort((a, b) => a[0].localeCompare(b[0]));
}

export function askMoved(name, old, save) {
  const city = el('input', { id: 'mv-city', value: old?.city ?? '', maxLength: 150, autocomplete: 'off' });
  const note = el('input', { id: 'mv-note', value: old?.note ?? '', maxLength: 150, autocomplete: 'off' });
  const [y, m] = (old?.date ?? '').split('-'), now = new Date().getFullYear();
  const pick = (id, label, first, list, v) => { const s = el('select', { id, 'aria-label': label }, el('option', { value: '' }, first), list.map(([k, t]) => el('option', { value: k }, t))); s.value = v ?? ''; return s; };
  const month = pick('mv-month', 'Month', 'Month', MONTHS.map((t, i) => [String(i + 1).padStart(2, '0'), t]), m);
  const year = pick('mv-year', 'Year', 'Year', Array.from({ length: 80 }, (_, i) => [String(now - i), String(now - i)]), y);
  const err = el('p', { className: 'err', role: 'alert' });
  const field = (id, label, ...n) => el('div', { className: 'field' }, el('label', { htmlFor: id }, label), ...n);
  const go = el('button', { className: 'primary' }, 'Save');
  const box = el('dialog', { 'aria-label': `${name} has moved`, onclose: () => box.remove() }, el('form', { onsubmit: async e => {
    e.preventDefault();
    if (!city.value.trim()) { err.textContent = 'Please write the new city or town.'; city.focus(); return; }
    if (month.value && !year.value) { err.textContent = 'Please choose the year too.'; year.focus(); return; }
    go.disabled = true; err.textContent = '';
    try { await save({ city: city.value.trim(), date: [year.value, month.value].filter(Boolean).join('-'), note: note.value.trim() }); box.close(); }
    catch (x) { err.textContent = x.message; go.disabled = false; }
  } },
    el('h2', {}, `${name} has moved`),
    el('p', {}, 'The family leaves the main list and the dashboard, and goes to "Moved families". Nothing is erased, and you can bring them back at any time.'),
    field('mv-city', 'New city or town', city), field('mv-month', 'When they moved (optional)', el('div', { className: 'pair when' }, month, year)),
    field('mv-note', 'Reason or note (optional)', note), err,
    el('div', { className: 'actions' }, go, el('button', { type: 'button', className: 'secondary', onclick: () => box.close() }, 'Cancel'))));
  document.body.append(box);
  box.showModal();
}

let f = { city: '', text: '' }; // kept while moving between pages
// How the page looks. "act" holds what the office page does: open, send(h), excel(list).
export function movedPage(households, act, message) {
  const out = el('div'), cities = movedCities(households);
  if (!cities.some(c => c[0] === f.city)) f.city = '';
  const draw = () => {
    const hits = movedFamilies(households, f), people = hits.reduce((n, h) => n + best(h).members.length, 0);
    const down = el('button', { type: 'button', className: 'secondary', disabled: !hits.length, onclick: () => act.excel(hits) }, 'Download this list as Excel');
    out.replaceChildren(el('div', { className: 'head' }, el('p', { role: 'status' }, el('strong', {}, `${hits.length} ${hits.length === 1 ? 'family' : 'families'}, ${people} ${people === 1 ? 'person' : 'people'}`)), down),
      hits.length ? el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Ref', 'Family', 'Phone', 'Moved to', ''].map(t => el('th', { scope: 'col' }, t)))), el('tbody', {}, hits.map(h => {
        const d = best(h), c = contactOf(d), head = d.members[0], n = c?.number;
        return el('tr', {}, el('td', { className: 'ref' }, refText(h.ref_no)),
          el('td', {}, el('button', { type: 'button', className: 'link name', onclick: () => act.open(h) }, [head.name, head.surname].filter(Boolean).join(' ')), el('div', { className: 'muted' }, `${d.members.length} ${d.members.length === 1 ? 'person' : 'people'}`)),
          el('td', { className: 'num' }, n ? el('a', { href: `tel:+${n}` }, n.replace(/^91(\d{5})(\d{5})$/, '$1 $2')) : ''),
          el('td', {}, el('strong', {}, h.moved.city), el('div', { className: 'muted' }, [movedDate(h.moved.date), h.moved.note].filter(Boolean).join('. '))),
          el('td', {}, h.status === 'submitted' ? el('button', { type: 'button', className: 'secondary small', onclick: () => act.open(h) }, 'Review new details')
            : el('div', { className: 'pair' }, n && el('a', { className: 'wa', target: '_blank', rel: 'noopener', href: `https://wa.me/${n}` }, 'Chat'), act.send(h))));
      })))) : el('p', { className: 'muted' }, cities.length ? 'No family matches.' : 'Nobody here yet. Open a family and press "This family has moved to another city".'));
  };
  const city = el('select', { id: 'mv-in', onchange: () => { f.city = city.value; draw(); } }, el('option', { value: '' }, 'All cities'), cities.map(([k, t, n]) => el('option', { value: k }, `${t} (${n})`)));
  city.value = f.city;
  const find = el('input', { type: 'search', id: 'mv-text', value: f.text, placeholder: 'Name, mobile or city', oninput: () => { f.text = find.value; draw(); } });
  draw();
  return [el('h1', {}, 'Moved families'), message && el('p', { className: 'note', role: 'status' }, message),
    el('p', {}, 'Families who now live in another city. They are not counted in the main list or the dashboard. "Chat" opens WhatsApp, and "Send form link" asks them to update their details.'),
    el('div', { className: 'grid' }, el('div', { className: 'field' }, el('label', { htmlFor: 'mv-in' }, 'City'), city), el('div', { className: 'field' }, el('label', { htmlFor: 'mv-text' }, 'Search'), find)), out];
}

// The family form, used by families and by the admin.
import { el } from './common.js';
import { photoField } from './photo.js';
import { headFirst } from './head.js';
import { REASONS, LEFT_FIELDS, describe } from './past.js';
import { OPTIONS, LABELS, FAMILY_FIELDS, MEMBER_FIELDS, mobileOf, whatsappNumber, validDate } from './convert.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EXTRA = ['education', 'education_detail', 'occupation', 'business_name', 'business_type', 'business_address', 'business_phone'];
const NO_BUSINESS = ['Student', 'Homemaker', 'Retired', 'Not working'];
const OTHER = '\u0000other';
let uid = 0;

const option = (value, text = value) => el('option', { value }, text);

function textInput(id, value, attrs) {
  const node = el('input', { id, value, maxLength: 150, ...attrs });
  return { node, focus: node, get: () => node.value.trim() };
}

// A drop-down; "Other" opens a box to type in. Old values that are not in the list are kept.
function choice(id, value, options, { other, onchange } = {}) {
  const known = !value || options.includes(value);
  const sel = el('select', { id }, option('', 'Choose'), options.map(o => option(o)), other && option(OTHER, 'Other'),
    !known && !other && option(value));
  sel.value = known || !other ? value : OTHER;
  const box = other && el('input', { value: known ? '' : value, maxLength: 150, placeholder: 'Please type here', 'aria-label': 'Other, please type', hidden: known });
  sel.addEventListener('change', () => { if (box) { box.hidden = sel.value !== OTHER; if (!box.hidden) box.focus(); } onchange?.(); });
  return { node: el('div', { className: 'stack' }, sel, box), focus: sel, get: () => (sel.value === OTHER ? box.value.trim() : sel.value) };
}

// Day / month / year lists: far easier on a phone than scrolling a calendar back to 1950.
function dateInput(id, value, partial) { // partial: the year alone, or month and year, is enough
  const [y, m, d] = value ? value.split('-').map(Number) : [];
  const year = new Date().getFullYear();
  const day = el('select', { id, 'aria-label': 'Day' }, option('', 'Day'), Array.from({ length: 31 }, (_, i) => option(i + 1)));
  const month = el('select', { 'aria-label': 'Month' }, option('', 'Month'), MONTHS.map((t, i) => option(i + 1, t)));
  const yr = el('select', { 'aria-label': 'Year' }, option('', 'Year'), Array.from({ length: year - 1899 }, (_, i) => option(year - i)));
  day.value = d ?? ''; month.value = m ?? ''; yr.value = y ?? '';
  return {
    node: el('div', { className: 'date' }, day, month, yr), focus: day,
    get: () => partial ? [yr.value, month.value.padStart(2, '0'), day.value.padStart(2, '0')].slice(0, !month.value ? 1 : !day.value ? 2 : 3).join('-') : (yr.value && month.value && day.value ? `${yr.value}-${month.value.padStart(2, '0')}-${day.value.padStart(2, '0')}` : ''),
    problem: () => {
      const n = [day, month, yr].filter(s => s.value).length;
      if (n === 0) return '';
      if (partial && !day.value && yr.value) return validDate(+yr.value, +month.value || 1, 1) ? '' : 'This date is in the future.';
      if (partial && !yr.value) return 'Choose the year.';
      if (n < 3) return 'Choose day, month and year.';
      return validDate(+yr.value, +month.value, +day.value) ? '' : 'This date does not exist or is in the future.';
    },
  };
}

function field(name, control, { hint, wide, required } = {}) {
  const err = el('p', { className: 'err', id: `${control.focus.id}-err`, hidden: true });
  const wrap = el('div', { className: wide ? 'field wide' : 'field' },
    el('label', { htmlFor: control.focus.id }, LABELS[name], required && el('span', { className: 'req' }, ' (required)')),
    control.node, hint && el('p', { className: 'hint' }, hint), err);
  return { ...control, wrap, fail(text) {
    err.textContent = text; err.hidden = !text;
    control.focus.setAttribute('aria-invalid', String(!!text));
    text ? control.focus.setAttribute('aria-describedby', err.id) : control.focus.removeAttribute('aria-describedby');
  } };
}

// Asks why a person is being removed. done(answers) is called only when it is confirmed.
function askWhy(name, old, done) {
  const sel = el('select', { id: 'why' }, option('', 'Choose'), Object.keys(REASONS).map(r => option(r)));
  sel.value = old.left_reason ?? '';
  const err = el('p', { className: 'err', role: 'alert' }), rows = {};
  for (const k of LEFT_FIELDS.slice(1)) {
    const c = k === 'left_date' ? dateInput(`why-${k}`, old[k], true) : textInput(`why-${k}`, old[k] ?? '');
    const label = el('label', { htmlFor: c.focus.id });
    rows[k] = { ...c, label, wrap: el('div', { className: 'field' }, label, c.node) };
  }
  const asked = () => REASONS[sel.value] ?? {};
  const draw = () => { for (const [k, r] of Object.entries(rows)) { r.wrap.hidden = !(k in asked()); r.label.textContent = asked()[k] ?? ''; } err.textContent = ''; };
  sel.addEventListener('change', draw);
  draw();
  const box = el('dialog', { 'aria-label': `Why is ${name} being removed?`, onclose: () => box.remove() },
    el('h2', {}, `Why is ${name} being removed?`),
    el('div', { className: 'field' }, el('label', { htmlFor: 'why' }, 'Reason'), sel), Object.values(rows).map(r => r.wrap),
    el('p', { className: 'hint' }, 'If you do not know a detail, leave it empty. For a date, the year alone is enough.'), err,
    el('div', { className: 'actions' }, el('button', { type: 'button', className: 'primary', onclick: () => {
      if (!sel.value) { err.textContent = 'Please choose a reason.'; return; }
      const wrong = 'left_date' in asked() && rows.left_date.problem();
      if (wrong) { err.textContent = wrong; return; }
      done({ left_reason: sel.value, ...Object.fromEntries(Object.keys(asked()).map(k => [k, rows[k].get()])) });
      box.close();
    } }, 'Save'), el('button', { type: 'button', className: 'secondary', onclick: () => box.close() }, 'Cancel')));
  document.body.append(box);
  box.showModal();
}

export function familyForm(data, { onchange } = {}) {
  const f = data?.family ?? { city: 'Trichy' };
  const id = n => `f${++uid}-${n}`;
  const text = (n, v, a, o) => field(n, textInput(id(n), v ?? '', a), o);
  const fam = {
    sampradaya: field('sampradaya', choice(id('s'), f.sampradaya ?? '', OPTIONS.sampradaya, { other: true })),
    gotra: text('gotra', f.gotra, {}, { hint: 'Optional' }),
    native_place: text('native_place', f.native_place, {}, { hint: 'Your village or town' }),
    native_state: field('native_state', choice(id('n'), f.native_state ?? '', OPTIONS.native_state, { other: true })),
    address1: text('address1', f.address1, { autocomplete: 'address-line1' }, { wide: true }),
    address2: text('address2', f.address2, { autocomplete: 'address-line2' }, { wide: true }),
    address3: text('address3', f.address3, { autocomplete: 'address-line3' }, { wide: true }),
    city: text('city', f.city),
    pincode: text('pincode', f.pincode, { inputMode: 'numeric', autocomplete: 'postal-code' }),
    landline: text('landline', f.landline, { type: 'tel' }),
    emergency_name: text('emergency_name', f.emergency_name, {}, { hint: 'Optional. A relative or friend to call if needed.' }),
    emergency_phone: text('emergency_phone', f.emergency_phone, { type: 'tel', inputMode: 'tel' }, { hint: 'Optional' }),
  };
  const people = [];
  const one = p => ({ ...(p.photo.get() && { photo: p.photo.get() }), ...Object.fromEntries(MEMBER_FIELDS.map(n => [n, p.fields[n].wrap.hidden ? '' : p.fields[n].get()])) });
  const brief = p => ({ p, gender: p.fields.gender.get(), dob: p.fields.dob.get() });
  const toFront = p => { people.splice(people.indexOf(p), 1); people.unshift(p); list.prepend(p.node); people.forEach(x => x.retitle()); };
  const list = el('div', { className: 'people' });
  const removed = [...(data?.removed ?? [])], gone = el('div', { className: 'gone' });
  const link = (text, onclick) => el('button', { type: 'button', className: 'link', onclick }, text);
  const drawRemoved = () => gone.replaceChildren(...(removed.length ? [el('h3', {}, 'No longer in this family'), el('ul', {}, removed.map((m, i) => {
    const name = [m.name, m.surname].filter(Boolean).join(' ');
    return el('li', {}, el('strong', {}, name), el('div', { className: 'muted' }, describe(m)), el('div', { className: 'actions' },
      link('Change', () => askWhy(name, m, why => { removed[i] = { ...Object.fromEntries(Object.entries(m).filter(([k]) => !LEFT_FIELDS.includes(k))), ...why }; drawRemoved(); onchange?.(); })),
      link('Bring back', () => { removed.splice(i, 1); person(m).photo.load(photoMap); drawRemoved(); onchange?.(); })));
  }))] : []));
  let photoMap = {};

  function person(m = {}, open = false) {
    const p = { from: open === 'new' ? undefined : m, fields: {}, photo: photoField(id('p'), m.photo, () => onchange?.()) };
    const title = el('span', { className: 'who' }), sub = el('span', { className: 'sub' });
    const retitle = () => {
      const v = n => p.fields[n].get();
      title.textContent = [v('name'), v('surname')].filter(Boolean).join(' ') || 'New family member';
      sub.textContent = [people[0] === p && 'Head of family', v('gender'), v('marital_status')].filter(Boolean).join(', ');
      p.fields.anniversary.wrap.hidden = v('marital_status') === 'Unmarried' || v('marital_status') === '';
      const wife = v('gender') === 'Female' && !['', 'Unmarried'].includes(v('marital_status'));
      p.fields.parental_family.wrap.hidden = p.fields.parental_town.wrap.hidden = !wife;
      for (const n of EXTRA.slice(3)) p.fields[n].wrap.hidden = NO_BUSINESS.includes(v('occupation'));
      p.makeHead.hidden = people[0] === p || !v('name') || headFirst([p, ...people.filter(x => x !== p)].map(brief))[0].p !== p;
    };
    // Offered only where the dates of birth do not already decide, for example when they are missing.
    p.makeHead = el('button', { type: 'button', className: 'link', hidden: true, onclick: () => { toFront(p); onchange?.(); } }, 'Make head of family');
    const F = p.fields;
    F.name = text('name', m.name, {}, { required: true });
    F.surname = text('surname', m.surname);
    F.relation = field('relation', choice(id('r'), m.relation ?? '', OPTIONS.relation));
    F.relative_name = text('relative_name', m.relative_name);
    F.gender = field('gender', choice(id('g'), m.gender ?? '', OPTIONS.gender, { onchange: retitle }));
    F.marital_status = field('marital_status', choice(id('m'), m.marital_status ?? '', OPTIONS.marital_status, { onchange: retitle }));
    F.dob = field('dob', dateInput(id('d'), m.dob));
    F.anniversary = field('anniversary', dateInput(id('a'), m.anniversary));
    F.blood_group = field('blood_group', choice(id('b'), m.blood_group ?? '', OPTIONS.blood_group));
    F.blood_donor = field('blood_donor', choice(id('bd'), m.blood_donor ?? '', OPTIONS.blood_donor ?? []), { hint: 'Optional' });
    F.parental_family = text('parental_family', m.parental_family, {}, { hint: 'Optional' });
    F.parental_town = text('parental_town', m.parental_town, {}, { hint: 'Optional' });
    F.mobile = text('mobile', m.mobile, { type: 'tel', inputMode: 'tel' });
    F.whatsapp = text('whatsapp', m.whatsapp, { type: 'tel', inputMode: 'tel' });
    F.email = text('email', m.email, { type: 'email' });
    F.education = field('education', choice(id('e'), m.education ?? '', OPTIONS.education ?? [], { other: true }));
    F.education_detail = text('education_detail', m.education_detail, { placeholder: 'For example B.Com, National College' });
    F.occupation = field('occupation', choice(id('o'), m.occupation ?? '', OPTIONS.occupation ?? [], { other: true, onchange: retitle }));
    F.business_name = text('business_name', m.business_name);
    F.business_type = text('business_type', m.business_type, { placeholder: 'For example textiles, jewellery, finance' });
    F.business_address = text('business_address', m.business_address);
    F.business_phone = text('business_phone', m.business_phone, { type: 'tel', inputMode: 'tel' });
    const same = el('button', { type: 'button', className: 'link', onclick: () => { F.whatsapp.focus.value = F.mobile.get(); onchange?.(); } }, 'Same as mobile');
    F.whatsapp.wrap.insertBefore(same, F.whatsapp.wrap.querySelector('.err'));
    const drop = () => { people.splice(people.indexOf(p), 1); p.node.remove(); people.forEach(x => x.retitle()); onchange?.(); };
    p.node = el('details', { className: 'person', open: !!open },
      el('summary', {}, p.photo.thumb, title, sub),
      el('div', { className: 'grid' }, p.photo.node, MEMBER_FIELDS.filter(n => !EXTRA.includes(n)).map(n => F[n].wrap)),
      el('details', { className: 'extra' }, el('summary', {}, 'Education and business', el('span', { className: 'req' }, ' (optional)')), el('div', { className: 'grid' }, EXTRA.map(n => F[n].wrap))),
      p.makeHead,
      el('button', { type: 'button', className: 'link danger', onclick: () => {
        if (people.length === 1) return alert('A family needs at least one person.');
        if (!F.name.get()) return drop(); // an empty new entry
        askWhy(title.textContent, {}, why => { removed.push({ ...one(p), ...why }); drop(); drawRemoved(); });
      } }, 'Remove this person'));
    p.node.addEventListener('input', retitle);
    p.retitle = retitle;
    people.push(p);
    list.append(p.node);
    retitle();
    return p;
  }
  (data?.members?.length ? data.members : [{}]).forEach((m, i, all) => person(m, all.length === 1));
  drawRemoved();

  const node = el('div', { className: 'family-form' },
    el('section', {}, el('h2', {}, 'Family and address'), el('div', { className: 'grid' }, FAMILY_FIELDS.map(n => fam[n].wrap))),
    el('section', {}, el('h2', {}, 'Family members'),
      el('p', { className: 'hint' }, 'Tap a name to see and change the details. The senior-most man is the head of the family.'), list,
      el('button', { type: 'button', className: 'secondary', onclick: () => {
        const p = person({ surname: people[0].fields.surname.get() }, 'new');
        p.fields.name.focus.focus(); onchange?.();
      } }, 'Add a family member'), gone));
  node.addEventListener('input', () => onchange?.());
  node.addEventListener('change', () => onchange?.());

  const read = () => ({
    removed: removed.map(m => ({ ...m })),
    family: Object.fromEntries(FAMILY_FIELDS.map(n => [n, fam[n].get()])),
    members: people.map(one),
  });

  // Shows problems beside the fields and moves to the first one.
  function check() {
    let firstBad;
    const test = (fl, problem, p) => { fl.fail(problem || ''); if (problem && !firstBad) { if (p) p.node.open = true; firstBad = fl; } else if (problem && p) p.node.open = true; };
    const pin = fam.pincode.get().replace(/\s/g, '');
    test(fam.pincode, pin && !/^[1-9]\d{5}$/.test(pin) && 'A pin code has 6 digits.');
    const sos = fam.emergency_phone.get();
    test(fam.emergency_phone, sos && sos.replace(/\D/g, '').length < 6 && 'Please check this number.');
    for (const p of people) {
      const F = p.fields, phone = v => v && !whatsappNumber(v) && 'Enter 10 digits. For a number outside India start with + and the country code.';
      test(F.name, !F.name.get() && 'Please enter the name.', p);
      test(F.dob, F.dob.problem(), p);
      test(F.anniversary, !F.anniversary.wrap.hidden && F.anniversary.problem(), p);
      test(F.mobile, phone(F.mobile.get()), p);
      test(F.whatsapp, phone(F.whatsapp.get()), p);
      test(F.email, F.email.get() && !/^\S+@\S+\.\S+$/.test(F.email.get()) && 'Please check this email address.', p);
    }
    if (firstBad) { firstBad.focus.focus({ preventScroll: true }); firstBad.wrap.scrollIntoView({ block: 'center' }); return null; }
    const head = headFirst(people.map(brief))[0].p;
    if (head !== people[0]) toFront(head);
    const d = read();
    d.family.pincode = pin;
    for (const m of d.members) for (const k of ['mobile', 'whatsapp']) m[k] = mobileOf(m[k]) || m[k];
    return d;
  }
  // For the preview: the details as they were, and a way back to one person or to the address.
  const originals = () => (data ? { family: data.family ?? {}, removed: data.removed ?? [], members: people.map(p => p.from) } : null);
  const goTo = i => { const n = i === 'family' ? node : people[i].node; if (i !== 'family') n.open = true; n.scrollIntoView(); };
  return { node, read, check, originals, goTo, photos: map => { photoMap = map; people.forEach(p => p.photo.load(map)); } };
}

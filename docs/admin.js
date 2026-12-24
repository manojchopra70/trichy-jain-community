import { $, el, auth, linkFor, refText, copy } from './common.js';
import { familyForm } from './form.js';
import { dashboard } from './dashboard.js';
import { updateAtStart, watchForUpdates } from './update.js';
import { headFirst } from './head.js';
import { REASONS, MISTAKE, SEPARATE, describe, details, partDate, pastPeople } from './past.js';
import { here, askMoved, movedText, movedPage } from './moved.js';
import { contactOf, contactsOf, readWorkbook, toWorkbook, showDate, LABELS, FAMILY_FIELDS, MEMBER_FIELDS } from './convert.js';

const app = $('#app'), nav = $('#nav');
const STATUS = { new: 'Not sent', sent: 'Waiting for reply', submitted: 'To review', verified: 'Verified' };
let home = overview; // where Back and Save return to
let state, filter = 'all', query = '', dirty = false;
const show = (...n) => { dirty = false; app.replaceChildren(...n.filter(Boolean)); scrollTo(0, 0); };
const button = (text, onclick, className = 'secondary') => el('button', { type: 'button', className, onclick }, text);
const best = h => h.data ?? h.pending;
const fullName = m => [m.name, m.surname].filter(Boolean).join(' ');
const when = t => (t ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const leave = fn => () => { if (!dirty || confirm('Leave without saving your changes?')) fn(); };
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

async function run(b, fn) { // runs an action once, showing any problem next to the button
  b.disabled = true;
  b.parentNode.querySelector('.err')?.remove();
  try { await fn(); } catch (e) { b.after(el('p', { className: 'err', role: 'alert' }, e.message)); }
  b.disabled = false;
}

function login(message) {
  nav.replaceChildren();
  const email = el('input', { id: 'email', type: 'email', autocomplete: 'username', required: true });
  const pw = el('input', { id: 'pw', type: 'password', autocomplete: 'current-password', required: true });
  const go = el('button', { className: 'primary' }, 'Sign in');
  show(el('form', { className: 'login', onsubmit: e => { e.preventDefault(); run(go, async () => { await auth.login(email.value, pw.value); await start(); }); } },
    el('h1', {}, 'Office sign in'), message && el('p', { className: 'err' }, message),
    el('div', { className: 'field' }, el('label', { htmlFor: 'email' }, 'Email'), email),
    el('div', { className: 'field' }, el('label', { htmlFor: 'pw' }, 'Password'), pw), go, el('div', {}, button('First time? Create your login', signup, 'link'))));
}

// Only makes a login. It sees nothing until it is added to the admins table.
function signup() {
  const input = (id, type, autocomplete, extra) => el('input', { id, type, autocomplete, required: true, ...extra });
  const email = input('email', 'email', 'username');
  const pw = input('pw', 'password', 'new-password', { minLength: 12 }), again = input('again', 'password', 'new-password');
  const go = el('button', { className: 'primary' }, 'Create login');
  const field = (text, node, hint) => el('div', { className: 'field' }, el('label', { htmlFor: node.id }, text), node, hint && el('p', { className: 'hint' }, hint));
  show(el('form', { className: 'login', onsubmit: e => { e.preventDefault(); run(go, async () => {
    if (pw.value !== again.value) throw new Error('The two passwords are not the same.');
    await auth.signup(email.value.trim(), pw.value);
    show(el('div', { className: 'login' }, el('h1', {}, 'Check your email'),
      el('p', {}, `We sent a message to ${email.value.trim()}. Open it and press the confirmation link. Look in Spam if you do not see it.`),
      el('p', { className: 'note' }, 'After you press the link, the browser may say that the page cannot be reached. That is all right: your email is still confirmed. Come back here and sign in.'),
      button('Go to sign in', () => login())));
  }); } },
    el('h1', {}, 'Create your office login'), field('Email', email), field('New password', pw, 'At least 12 characters. Do not reuse your email password.'),
    field('Same password again', again), go, el('div', {}, button('Back to sign in', () => login(), 'link'))));
}

async function load() { state = await auth.rpc('admin_load'); }

async function start() {
  if (!auth.session) return login();
  try { await load(); } catch (e) { auth.logout(); return login(e.status === 403 ? 'Your login works, but it has not been given office access yet.' : e.message); }
  nav.replaceChildren(button('Dashboard', leave(overview), 'link'), button('Families', leave(list), 'link'), button('Moved families', leave(() => moved()), 'link'), button('Past members', leave(past), 'link'), button('Excel', leave(excel), 'link'), button('Settings', leave(settings), 'link'),
    button('Sign out', leave(() => { auth.logout(); location.reload(); }), 'link'));
  overview();
}

// Moved families are not in the main list, so their replies are announced here.
function movedReplies() {
  const n = state.households.filter(h => h.moved && h.status === 'submitted').length;
  return n > 0 && el('div', { className: 'note' }, el('p', {}, `${n} ${n === 1 ? 'family' : 'families'} who moved to another city sent new details.`), button('Open Moved families', () => moved()));
}

function moved(message) {
  home = moved;
  show(...movedPage(state.households, { open: h => detail(h), send: h => waButton(h, 'Send form link'),
    excel: hits => XLSX.writeFile(toWorkbook(XLSX, [], undefined, hits.map(asRow)), `trichy-jain-moved-families-${new Date().toLocaleDateString('en-CA')}.xlsx`, { compression: true }) }, message));
}
const asRow = h => ({ no: h.ref_no, data: best(h), moved: h.moved });

function overview() {
  home = overview;
  show(movedReplies(), ...dashboard(here(state.households), { openFamilies: s => { filter = s; query = ''; list(); }, openFamily: h => detail(h) }));
}

const showNumber = n => n.replace(/^91(\d{5})(\d{5})$/, '$1 $2');

async function markSent(h) {
  try {
    await auth.rpc('admin_mark_sent', { p_id: h.id });
    h.sent_at = new Date().toISOString();
    if (h.status !== 'new') return;
    h.status = 'sent';
    document.querySelectorAll(`[data-status="${h.id}"]`).forEach(n => { n.textContent = STATUS.sent; n.className = 'status sent'; });
    document.querySelector(`[data-pair="${h.id}"]`)?.append(videoButton(h) ?? '');
    counts();
  } catch (x) { alert(`WhatsApp opened, but the status could not be saved: ${x.message}`); }
}

// The surname a family must type to open its link, exactly as we have it.
const surnameOf = (h, c) => [c.people[0], ...best(h).members].map(m => m.surname || m.name).find(s => s.replace(/\P{L}/gu, '').length > 1) ?? '';

function waLink(h, c, label, after) {
  const text = state.settings.message.replaceAll('{name}', `${fullName(c.people[0])} ji`).replaceAll('{surname}', surnameOf(h, c)).replaceAll('{community}', state.settings.community)
    .replaceAll('{ref}', refText(h.ref_no)).replaceAll('{link}', linkFor(h.token));
  return el('a', { className: 'wa', target: '_blank', rel: 'noopener', href: `https://wa.me/${c.number}?text=${encodeURIComponent(text)}`,
    onclick: () => { markSent(h); after?.(); } }, label);
}

// WhatsApp cannot be given a video file from a web page, so this sends the page where the video plays. It does not change the status.
const videoPage = new URL('help.html', location.href.split('#')[0]).href;
function videoLink(c, label = 'Send video') {
  const text = `Jai Jinendra ${fullName(c.people[0])} ji\n\nThis short Hindi video shows how to fill in your family's details:\n${videoPage}\n\nPlease watch it, and then open the private link that we sent to you.`;
  return el('a', { className: 'wa plain', target: '_blank', rel: 'noopener', href: `https://wa.me/${c.number}?text=${encodeURIComponent(text)}` }, label);
}
function videoButton(h) {
  const all = contactsOf(best(h));
  if (!all.length) return null;
  return all.length === 1 ? videoLink(all[0]) : el('button', { type: 'button', className: 'wa plain', onclick: () => chooseContact(h, all) }, `Send video (${all.length})`);
}

// One number: opens WhatsApp at once. Several: asks whom to send it to.
function waButton(h, text) {
  const all = contactsOf(best(h));
  if (!all.length) return el('span', { className: 'muted' }, 'No mobile number');
  const label = text ?? (h.status === 'new' ? 'Send on WhatsApp' : h.status === 'sent' ? 'Send reminder' : 'WhatsApp');
  return all.length === 1 ? waLink(h, all[0], label) : el('button', { type: 'button', className: 'wa', onclick: () => chooseContact(h, all) }, `${label} (${all.length})`);
}

function chooseContact(h, all) {
  const close = button('Close', () => box.close());
  const box = el('dialog', { 'aria-label': 'Send on WhatsApp', onclose: () => box.remove() },
    el('h2', {}, `Send to whom? ${refText(h.ref_no)}`),
    el('p', { className: 'hint' }, 'Everyone gets the same family link, so one person can fill it in for all. You can send it to more than one.'),
    el('ul', { className: 'contacts' }, all.map(c => {
      const done = el('span', { className: 'muted', role: 'status' });
      return el('li', {}, el('div', {}, el('strong', {}, c.people.map(fullName).join(', ')), el('div', { className: 'muted' }, showNumber(c.number), ' ', done)),
        el('div', { className: 'pair' }, waLink(h, c, 'Send link', () => { done.textContent = 'WhatsApp opened'; }), videoLink(c)));
    })),
    el('p', { className: 'hint' }, 'Number changed? Close this, open the family, correct the number under the person\'s name and press Save.'), close);
  document.body.append(box);
  box.showModal();
}

const tabs = el('div', { className: 'tabs', role: 'group', 'aria-label': 'Show' });
function counts() {
  const n = s => here(state.households).filter(h => s === 'all' || h.status === s).length;
  tabs.replaceChildren(...['all', ...Object.keys(STATUS)].map(s => el('button', { type: 'button', 'aria-pressed': String(filter === s),
    onclick: () => { filter = s; counts(); rows(); } }, s === 'all' ? 'All families' : STATUS[s], el('b', {}, String(n(s))))));
}

const body = el('tbody');
const empty = el('p', { className: 'muted', hidden: true });
function rows() {
  const q = query.toLowerCase();
  const hits = here(state.households).filter(h => (filter === 'all' || h.status === filter) && (!q || h.search.includes(q)));
  body.replaceChildren(...hits.map(h => {
    const d = best(h), c = contactOf(d);
    return el('tr', {},
      el('td', { className: 'ref' }, refText(h.ref_no)),
      el('td', {}, button(fullName(d.members[0]), () => detail(h), 'link name'), el('div', { className: 'muted' }, `${d.members.length} ${d.members.length === 1 ? 'person' : 'people'}${d.family.native_place ? `, ${d.family.native_place}` : ''}`)),
      el('td', { className: 'num' }, c ? showNumber(c.number) : ''),
      el('td', {}, el('span', { className: `status ${h.status}`, 'data-status': h.id }, STATUS[h.status]), el('div', { className: 'muted' }, h.status === 'submitted' ? when(h.submitted_at) : h.status === 'sent' ? when(h.sent_at) : '')),
      el('td', {}, h.status === 'submitted' ? button('Review', () => detail(h), 'secondary small') : el('div', { className: 'pair', 'data-pair': h.id }, waButton(h), h.status === 'sent' && videoButton(h))));
  }));
  empty.hidden = hits.length > 0;
  empty.textContent = here(state.households).length ? 'No family matches.' : 'No families yet. Open Excel above to bring in your old sheet, or add a family.';
}

function list() {
  home = list;
  for (const h of state.households) {
    const d = best(h);
    h.search = [refText(h.ref_no), ...FAMILY_FIELDS.map(f => d.family[f]), ...d.members.flatMap(m => [fullName(m), m.mobile, m.whatsapp, m.email, m.blood_group])].join(' ').toLowerCase();
  }
  counts(); rows();
  show(el('div', { className: 'head' }, el('h1', {}, 'Families'), button('Add a family', () => detail(null))),
    movedReplies(), tabs,
    el('input', { type: 'search', className: 'search', value: query, placeholder: 'Search name, mobile, area, native place or blood group', 'aria-label': 'Search families', oninput: e => { query = e.target.value; rows(); } }),
    el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Ref', 'Family', 'WhatsApp / mobile', 'Status', ''].map(t => el('th', { scope: 'col' }, t)))), body)), empty);
}
const reload = async () => { await load(); home(); };

// What the family changed compared with the approved details.
function changes(a, b) {
  const out = [], val = (f, v) => (f === 'dob' || f === 'anniversary' ? showDate(v) : v) || 'blank';
  const cmp = (who, fields, x, y) => fields.forEach(f => { if ((x[f] ?? '') !== (y[f] ?? '')) out.push([who, LABELS[f], val(f, x[f]), val(f, y[f])]); });
  cmp('Family', FAMILY_FIELDS, a.family, b.family);
  const left = [...a.members], pairs = new Map();
  // Match people by name first, then by date of birth, then by mobile, so a corrected spelling is not shown as a new person.
  for (const same of [(x, y) => x.name.toLowerCase() === y.name.toLowerCase(), (x, y) => x.dob && x.dob === y.dob, (x, y) => x.mobile && x.mobile === y.mobile])
    for (const m of b.members) if (!pairs.has(m)) { const i = left.findIndex(x => same(x, m)); if (i >= 0) pairs.set(m, left.splice(i, 1)[0]); }
  for (const m of b.members) {
    const old = pairs.get(m);
    if (!old) { out.push([fullName(m), 'Person', '', 'Added']); continue; }
    cmp(fullName(m), MEMBER_FIELDS, old, m);
    if ((old.photo ?? '') !== (m.photo ?? '')) out.push([fullName(m), 'Photo', old.photo ? 'Earlier photo' : 'blank', m.photo ? 'New photo (see below)' : 'Removed']);
  }
  const same = m => x => x.name === m.name && x.dob === m.dob, gone = b.removed ?? [];
  for (const m of left) if (!gone.some(same(m))) out.push([fullName(m), 'Person', '', 'Removed']);
  for (const m of gone) {
    const old = (a.removed ?? []).find(same(m)), text = describe(m);
    if (!old || describe(old) !== text) out.push([fullName(m), 'No longer in family', old ? describe(old) : '', text]);
  }
  // Only those who may need a family of their own.
  return { list: out, removed: left.filter(m => [undefined, SEPARATE].includes(gone.find(same(m))?.left_reason)) };
}

function duplicates(h) {
  const mine = new Set(h.pending.members.map(m => m.mobile).filter(Boolean));
  return state.households.filter(x => x !== h && best(x).members.some(m => mine.has(m.mobile))).map(x => `${refText(x.ref_no)} ${fullName(best(x).members[0])}`);
}

const familyOnly = f => ({ sampradaya: f.sampradaya, gotra: f.gotra, native_place: f.native_place, native_state: f.native_state });

// The family itself removed people, perhaps because they now live separately: keep their details as a new family.
function separated(h, removed) {
  const names = removed.map(fullName).join(', ');
  const b = button('Make a new family with them', () => run(b, async () => {
    await auth.rpc('admin_save', { p_id: null, p_data: { family: familyOnly(h.data.family), members: headFirst(removed) } });
    b.replaceWith(el('p', {}, 'New family made. After you approve this one, find it under "Not sent" to add the address and send its link.'));
  }));
  return el('div', { className: 'note' }, el('p', {}, `Removed: ${names}. If they now live separately, keep their details as a new family before you approve.`), b);
}

function splitter(h) {
  const boxes = h.data.members.map((m, i) => el('input', { type: 'checkbox', id: `move${i}` }));
  const go = button('Move to a new family', () => run(go, async () => {
    if (dirty) throw new Error('Save your other changes first.');
    const moving = boxes.flatMap((b, i) => (b.checked ? [i] : []));
    if (!moving.length || moving.length === boxes.length) throw new Error('Choose at least one person to move and leave at least one.');
    if (!confirm(`Move ${moving.map(i => fullName(h.data.members[i])).join(', ')} to a new family?`)) return;
    const id = await auth.rpc('admin_split', { p_id: h.id, p_before: h.data, p_moving: moving });
    await load();
    detail(state.households.find(x => x.id === id), 'New family made. Please add the new address, check the details and press Save.');
  }));
  return el('details', { className: 'legacy' }, el('summary', {}, 'This family has separated'),
    el('p', {}, 'Tick everyone who now lives separately. They get their own family, reference number and private link. The senior-most man among them becomes the head.'),
    h.data.members.map((m, i) => el('label', { className: 'consent', htmlFor: `move${i}` }, boxes[i], el('span', {}, fullName(m)))), el('div', {}, go));
}

// Puts the family on the separate list of moved families, or back on the main list.
function whereabouts(h) {
  const name = fullName(best(h).members[0]);
  const ask = () => (dirty ? alert('Save your other changes first.') : askMoved(name, h.moved, async m => {
    await auth.rpc('admin_move', { p_id: h.id, p_moved: m }); await load();
    moved(`${name} (${refText(h.ref_no)}) is now under Moved families.`);
  }));
  if (!h.moved) return el('div', {}, button('This family has moved to another city', ask, 'link'));
  const back = button('Bring back to the main list', () => run(back, async () => {
    if (dirty) throw new Error('Save your other changes first.');
    if (!confirm(`Bring ${name} back to the main list?`)) return;
    await auth.rpc('admin_move', { p_id: h.id, p_moved: null }); await load();
    detail(state.households.find(x => x.id === h.id), 'This family is on the main list again.');
  }));
  return el('div', { className: 'note' }, el('p', {}, el('strong', {}, movedText(h.moved))), el('div', { className: 'pair' }, button('Change', ask), el('div', {}, back)));
}

function detail(h, message) {
  const f = familyForm(h ? h.pending ?? h.data : null, { onchange: () => { dirty = true; } });
  if (h && [h.data, h.pending].some(d => d?.members.some(m => m.photo))) auth.rpc('admin_photos', { p_id: h.id }).then(f.photos, () => f.photos({}));
  const parts = [button('Back', leave(home), 'link')];
  parts.push(el('h1', {}, h ? `${fullName(best(h).members[0])}, ${refText(h.ref_no)}` : 'Add a family'), message && el('p', { className: 'note', role: 'status' }, message));
  if (h) {
    const link = linkFor(h.token);
    const cp = button('Copy link', () => copy(link, cp));
    parts.push(el('div', { className: 'actions' }, el('span', { className: `status ${h.status}`, 'data-status': h.id }, STATUS[h.status]), waButton(h), videoButton(h), cp));
    parts.push(whereabouts(h));
  }
  if (h?.pending) {
    const dup = duplicates(h);
    if (dup.length) parts.push(el('p', { className: 'note' }, `Same mobile number is also in ${dup.join('; ')}. This may be a duplicate family.`));
    if (h.data) {
      const { list: c, removed } = changes(h.data, h.pending);
      parts.push(el('section', {}, el('h2', {}, c.length ? `What the family changed (${c.length})` : 'The family confirmed everything without changes'),
        c.length > 0 && el('div', { className: 'scroll' }, el('table', { className: 'diff' }, el('thead', {}, el('tr', {}, ['Who', 'Detail', 'Before', 'Now'].map(t => el('th', { scope: 'col' }, t)))),
          el('tbody', {}, c.map(([a, b, x, y]) => el('tr', {}, el('td', {}, a), el('td', {}, b), el('td', { className: 'muted' }, x), el('td', {}, el('strong', {}, y)))))))),
        removed.length > 0 && separated(h, removed));
    } else parts.push(el('p', { className: 'note' }, 'This family registered by itself. Please check that they belong to the community before approving.'));
  }
  parts.push(f.node);
  const save = button(h?.pending ? 'Approve and save' : 'Save', () => run(save, async () => {
    const d = f.check();
    if (!d) throw new Error('Please correct the fields marked in red.');
    if (h?.pending) await auth.rpc('admin_approve', { p_id: h.id, p_submitted_at: h.submitted_at, p_data: d });
    else await auth.rpc('admin_save', { p_id: h?.id ?? null, p_data: d });
    await reload();
  }), 'primary');
  const foot = el('div', { className: 'actions foot' }, el('div', {}, save));
  if (h?.pending && h.data) {
    const no = button('Discard what they sent', () => confirm('Discard the new details and keep the earlier ones?') && run(no, async () => { await auth.rpc('admin_discard', { p_id: h.id, p_submitted_at: h.submitted_at }); await reload(); }));
    foot.append(el('div', {}, no));
  }
  parts.push(foot);
  if (h?.data && !h.pending && h.data.members.length > 1) parts.push(splitter(h));
  if (h) {
    if (h.legacy) parts.push(el('details', { className: 'legacy' }, el('summary', {}, 'See the original rows from the old Excel'),
      h.legacy.map(r => el('p', {}, Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(' | ')))));
    const fresh = button('Cancel this link and make a new one', () => confirm('The old link will stop working. Continue?') && run(fresh, async () => { await auth.rpc('admin_new_link', { p_id: h.id }); await load(); detail(state.households.find(x => x.id === h.id)); }), 'link');
    const del = button('Delete this family', () => prompt(`This permanently deletes the family and all its history. Type ${refText(h.ref_no)} to confirm.`) === refText(h.ref_no) && run(del, async () => { await auth.rpc('admin_delete', { p_id: h.id }); await reload(); }), 'link danger');
    parts.push(el('div', { className: 'actions' }, el('div', {}, fresh), el('div', {}, del)));
  }
  show(...parts.filter(Boolean));
}

// Everyone whose family said that they married, moved, passed away and so on.
let pastReason = '', pastText = '';
function past() {
  home = past;
  const out = el('div');
  const draw = () => {
    const hits = pastPeople(state.households, { reason: pastReason, text: pastText });
    out.replaceChildren(el('p', { role: 'status' }, el('strong', {}, `${hits.length} ${hits.length === 1 ? 'person' : 'people'}`)),
      hits.length ? el('div', { className: 'scroll' }, el('table', { className: 'diff past' }, el('thead', {}, el('tr', {}, ['Name', 'Reason', 'Date', 'Details', 'Family'].map(t => el('th', { scope: 'col' }, t)))),
        el('tbody', {}, hits.map(({ m, h }) => el('tr', {}, el('td', {}, el('strong', {}, fullName(m)), el('div', { className: 'muted' }, [m.relation && m.relative_name && `${m.relation} ${m.relative_name}`, m.dob && `Born ${showDate(m.dob)}`].filter(Boolean).join(', '))),
          el('td', {}, m.left_reason), el('td', { className: 'num' }, partDate(m.left_date)), el('td', {}, details(m)), el('td', {}, button(refText(h.ref_no), () => detail(h), 'link name')))))))
        : el('p', { className: 'muted' }, 'Nobody here. A person appears after somebody is removed from a family with a reason, and you approve it.'));
  };
  const why = el('select', { id: 'past-why', onchange: () => { pastReason = why.value; draw(); } }, el('option', { value: '' }, 'All reasons'), Object.keys(REASONS).filter(r => r !== MISTAKE).map(r => el('option', { value: r }, r)));
  why.value = pastReason;
  const find = el('input', { type: 'search', id: 'past-text', value: pastText, placeholder: 'Name, town or married to', oninput: () => { pastText = find.value; draw(); } });
  draw();
  show(el('h1', {}, 'Past members'), el('p', {}, 'People who are no longer in a family: married, moved, passed away or for another reason.'),
    el('div', { className: 'grid' }, el('div', { className: 'field' }, el('label', { htmlFor: 'past-why' }, 'Reason'), why), el('div', { className: 'field' }, el('label', { htmlFor: 'past-text' }, 'Search'), find)), out);
}

function excel() {
  const out = el('div');
  const down = button('Download all families as Excel', () => run(down, async () => {
    await load();
    const today = new Date().toLocaleDateString('en-CA');
    XLSX.writeFile(toWorkbook(XLSX, here(state.households).filter(h => h.data).map(asRow), undefined, state.households.filter(h => h.moved && h.data).map(asRow)), `trichy-jain-families-${today}.xlsx`, { compression: true });
  }));
  const file = el('input', { type: 'file', id: 'file', accept: '.xlsx,.xls,.csv', onchange: async () => {
    if (!file.files[0]) return;
    try { preview(readWorkbook(XLSX, XLSX.read(await file.files[0].arrayBuffer())), out); }
    catch (e) { out.replaceChildren(el('p', { className: 'err', role: 'alert' }, e.message)); }
  } });
  show(el('h1', {}, 'Excel'),
    el('section', {}, el('h2', {}, 'Download'), el('p', {}, 'One row for each person. Only approved details are included. Moved families and past members are on their own sheets. Photos are not part of the Excel file.'), down),
    el('section', {}, el('h2', {}, 'Bring in a sheet'),
      el('p', {}, 'Needs one row for each person, with a family number in the first column. Your old sheet already has this.'),
      state.households.length > 0 && el('p', { className: 'note' }, `${state.households.length} families are already here. Importing adds new families; it does not update existing ones.`),
      el('div', { className: 'field' }, el('label', { htmlFor: 'file' }, 'Choose the Excel file'), file), out));
}

function preview(r, out) {
  const n = r.families.reduce((s, f) => s + f.data.members.length, 0);
  const go = button(`Import ${r.families.length} families`, () => run(go, async () => {
    if (state.households.length && !confirm(`Add ${r.families.length} more families to the ${state.households.length} already here?`)) return;
    await auth.rpc('admin_import', { p_items: r.families.map(({ data, legacy }) => ({ data, legacy })) });
    await load();
    list();
  }), 'primary');
  out.replaceChildren(el('p', {}, `Found ${r.families.length} families with ${n} people in "${r.sheet}".`),
    r.issues.length > 0 && el('details', { className: 'legacy' }, el('summary', {}, `${r.issues.length} things need checking`),
      el('div', { className: 'scroll' }, el('table', { className: 'diff' }, el('thead', {}, el('tr', {}, ['Family', 'Name', 'Column', 'Sheet says', 'Problem'].map(t => el('th', { scope: 'col' }, t)))),
        el('tbody', {}, r.issues.map(i => el('tr', {}, [i.family, i.name, i.field, i.found, i.problem].map(t => el('td', {}, t)))))))), el('div', {}, go));
}

function settings() {
  const s = state.settings;
  const name = el('input', { id: 'cname', value: s.community, maxLength: 100 });
  const msg = el('textarea', { id: 'msg', rows: 10, maxLength: 1500, value: s.message });
  const save = button('Save', () => run(save, async () => { await auth.rpc('admin_settings', { p_community: name.value, p_message: msg.value, p_reset_code: false }); await reload(); }), 'primary');
  const link = linkFor(`join-${s.join_code}`);
  const cp = button('Copy registration link', () => copy(link, cp));
  const reset = button('Cancel this link and make a new one', () => confirm('The old registration link will stop working. Continue?') && run(reset, async () => { await auth.rpc('admin_settings', { p_community: s.community, p_message: s.message, p_reset_code: true }); await load(); settings(); }), 'link');
  show(el('h1', {}, 'Settings'),
    el('section', {}, el('h2', {}, 'WhatsApp message'),
      el('div', { className: 'field' }, el('label', { htmlFor: 'cname' }, 'Community name'), name),
      el('div', { className: 'field' }, el('label', { htmlFor: 'msg' }, 'Message'), msg, el('p', { className: 'hint' }, '{name}, {surname}, {community}, {ref} and {link} are filled in for each family. Do not add the 4 digits: they keep the details private if a message is forwarded.')), el('div', {}, save)),
    el('section', {}, el('h2', {}, 'Demo video in Hindi'), el('p', {}, 'Shows families how to fill in the form. To send the video itself, download it and attach it in WhatsApp. "Send video" beside a person sends the link where it plays.'),
      el('div', { className: 'actions' }, el('a', { className: 'wa plain', href: 'guide.mp4', download: 'Trichy-Jain-form-guide-Hindi.mp4' }, 'Download video'), el('a', { href: 'help.html', target: '_blank', rel: 'noopener' }, 'Watch it'))),
    el('section', {}, el('h2', {}, 'Guide for the office team, in English'), el('p', {}, 'Shows your staff how to send links, approve replies, find people, remove a person and take a backup. The families in it are made up.'),
      el('div', { className: 'actions' }, el('a', { className: 'wa plain', href: 'office.mp4', download: 'Trichy-Jain-office-guide-English.mp4' }, 'Download office guide'), el('a', { href: 'office.mp4', target: '_blank', rel: 'noopener' }, 'Watch the office guide'))),
    el('section', {}, el('h2', {}, 'Families not in the list'), el('p', {}, 'Send this link to families who are new or missing. They fill in an empty form and you approve it. It shows nobody\'s details.'),
      el('p', { className: 'linkbox' }, link), el('div', { className: 'actions' }, cp, el('div', {}, reset))));
}

if (!(await updateAtStart())) { watchForUpdates(); start(); }

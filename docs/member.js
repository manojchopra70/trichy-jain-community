import { $, el, rpc, linkFor, refText, copy } from './common.js';
import { familyForm } from './form.js';
import { contactOf } from './convert.js';
import { preview } from './preview.js';
import { startLanguage } from './lang.js';

const app = $('#app');
const show = (...n) => { app.replaceChildren(...n.filter(Boolean)); scrollTo(0, 0); };
const hash = location.hash.slice(1);
const joinCode = hash.startsWith('join-') ? hash.slice(5) : null;

const MESSAGES = {
  invalid: 'This link is not valid any more. Please ask the community office for a new link.',
  locked: 'Too many wrong tries. For your family\'s safety this link is locked for 30 minutes. Please try again later or contact the community office.',
  busy: 'Many families are registering just now. Please try again after an hour.',
  wrong: 'These do not match our records. Type the surname as shown in the WhatsApp message, and the last 4 digits of the mobile number the message came to. If it still does not work, please contact the community office.',
};

const watch = () => el('a', { className: 'watch', href: 'help.html', target: '_blank', rel: 'noopener' }, 'Watch how to fill this form (video in Hindi)');
const plain = (title, text) => show(el('h1', {}, title), el('p', {}, text));

function askWho() {
  const surname = el('input', { id: 'surname', required: true, autocomplete: 'family-name' });
  const last4 = el('input', { id: 'last4', inputMode: 'numeric', maxLength: 4, pattern: '[0-9]{4}', autocomplete: 'off', required: true });
  const err = el('p', { className: 'err', role: 'alert' });
  const go = el('button', { className: 'primary' }, 'Open my family details');
  const form = el('form', { onsubmit: async e => {
    e.preventDefault(); err.textContent = ''; go.disabled = true;
    const who = { p_token: hash, p_surname: surname.value, p_last4: last4.value };
    try {
      const r = await rpc('family_open', who);
      if (r.state === 'ok') edit(r, who);
      else if (r.state === 'wrong') err.textContent = MESSAGES.wrong;
      else plain('Family details', MESSAGES[r.state]);
    } catch (x) { err.textContent = x.message; }
    go.disabled = false;
  } },
  el('div', { className: 'field' }, el('label', { htmlFor: 'surname' }, 'Family surname'), surname, el('p', { className: 'hint' }, 'Type it as shown in the WhatsApp message.')),
  el('div', { className: 'field' }, el('label', { htmlFor: 'last4' }, 'Last 4 digits of your mobile number'), last4, el('p', { className: 'hint' }, 'The number on which you received the message.')),
  err, go);
  show(el('h1', {}, 'Jai Jinendra'), el('p', {}, 'Please confirm two things so that only your family can see your details.'), form, watch());
}

function edit(r, who) {
  let dirty = false;
  const warn = e => { if (dirty) e.preventDefault(); };
  addEventListener('beforeunload', warn);
  const f = familyForm(r?.data, { onchange: () => { dirty = true; } });
  f.photos?.(r?.photos ?? {});
  const err = el('p', { className: 'err', role: 'alert' });
  const form = el('form', { noValidate: true, onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const data = f.check();
    if (!data) { err.textContent = 'Some details need correction. Please see the fields marked in red.'; return; }
    if (!contactOf(data)) { err.textContent = 'Please enter a mobile number for at least one family member.'; return; }
    review(data);
  } }, f.node, err, el('button', { className: 'primary' }, 'Check my details'), el('p', { className: 'hint center' }, 'Next you will see a preview. Nothing is sent yet.'));

  // The preview. The form stays as it is behind it, and the phone's Back button returns to it.
  let back = null;
  history.scrollRestoration = 'manual';
  const toForm = () => { const at = back; back = null; show(...page); if (at.to == null) scrollTo(0, at.y); else f.goTo?.(at.to); };
  addEventListener('popstate', () => { if (back) toForm(); });
  function review(data) {
  back = { y: scrollY };
  history.pushState({}, '');
  const consent = el('input', { type: 'checkbox', id: 'consent', required: true });
  const err = el('p', { className: 'err', role: 'alert' });
  const send = el('button', { className: 'primary' }, 'Save and submit');
  const change = i => { back.to = i; history.back(); };
  const ok = el('form', { noValidate: true, onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    if (!consent.checked) { err.textContent = 'Please tick the box above to agree.'; consent.focus(); return; }
    send.disabled = true; send.textContent = 'Sending';
    try {
      const x = who ? await rpc('family_submit', { ...who, p_data: data }) : await rpc('family_register', { p_code: joinCode, p_data: data });
      if (x.state !== 'ok') throw new Error(MESSAGES[x.state]);
      dirty = false; removeEventListener('beforeunload', warn);
      back = null;
      thanks(x);
    } catch (x) { err.textContent = x.message; }
    send.disabled = false; send.textContent = 'Save and submit';
  } },
  el('label', { className: 'consent' }, consent, el('span', {}, 'These details are correct, and my family agrees that the community office may keep them for community work. They will not be shown to other families.')),
  err, send, el('button', { type: 'button', className: 'secondary wide', onclick: () => change() }, 'Go back and change'));
  const title = el('h1', { tabIndex: -1 }, 'Check your details');
  show(title, el('p', {}, 'Please read everything once. To correct something, press Change. When all is right, press Save and submit at the end.'),
    preview({ data, before: f.originals?.(), photos: r?.photos ?? {}, change }), ok);
  title.focus({ preventScroll: true });
  }

  const page = [el('h1', {}, who ? 'Your family details' : 'Register your family'),
    el('p', {}, who ? `Reference ${refText(r.ref)}. Please check everything and correct what has changed. At the end you will see a preview before you save.`
      : 'Please fill in the details of everyone in your family. At the end you will see a preview before you save.'), watch(),
    r?.status === 'submitted' && el('p', { className: 'note' }, 'You have already sent these details. You can still correct them and submit again.'), form];
  show(...page);
}

function thanks(x) {
  const nodes = [el('h1', {}, 'Thank you'), el('p', {}, `Your details have reached the community office. Your reference number is ${refText(x.ref)}.`)];
  if (x.token) {
    const link = linkFor(x.token);
    const b = el('button', { type: 'button', className: 'secondary', onclick: () => copy(link, b) }, 'Copy my link');
    nodes.push(el('p', {}, 'Keep this private link to see or change your details later. Please do not forward it.'), el('p', { className: 'linkbox' }, link), b);
  } else nodes.push(el('p', {}, 'To change something later, open the same link again.'));
  show(...nodes);
}

addEventListener('hashchange', () => location.reload());
startLanguage();
if (joinCode) edit(null, null);
else if (/^[0-9a-f]{32}$/.test(hash)) askWho();
else plain('Trichy Jain Community', 'Please open the private link that the community office sent to you on WhatsApp.');

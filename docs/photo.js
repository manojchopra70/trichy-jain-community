// Optional photo of a person. It is made small on the phone before sending, which also removes the location stored in it.
import { el } from './common.js';

const SIDE = 480, LIMIT = 95000; // the database accepts up to 100000 letters

async function open(file) {
  try { return await createImageBitmap(file); } catch { /* some older phones need the other way */ }
  const img = new Image(), url = URL.createObjectURL(file);
  try { img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
}

// Cuts a square. at: 0 = top or left end of the photo, 100 = the other end.
function square(pic, at) {
  const cut = Math.min(pic.width, pic.height), side = Math.max(1, Math.min(SIDE, cut));
  const c = el('canvas', { width: side, height: side }), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, side, side);
  g.drawImage(pic, (pic.width - cut) * at / 100, (pic.height - cut) * at / 100, cut, cut, 0, 0, side, side);
  for (const q of [0.82, 0.65, 0.45, 0.25]) { const s = c.toDataURL('image/jpeg', q); if (s.startsWith('data:image/jpeg') && s.length <= LIMIT) return s; }
  throw new Error('This photo cannot be used. Please choose another one.');
}

// value: '' or the id of a saved photo. After choosing one, get() gives the new picture itself.
export function photoField(id, value, onchange) {
  let now = value ?? '', src = '', pic = null; // pic: the full photo just chosen, kept only while the form is open
  const img = el('img', { alt: 'Photo', hidden: true }), thumb = el('img', { className: 'thumb', alt: '', hidden: true });
  const none = el('span', { className: 'none' }), err = el('p', { className: 'err', role: 'alert' });
  const pick = extra => {
    const input = el('input', { type: 'file', accept: 'image/*', hidden: true, ...extra, onchange: async () => {
      const file = input.files[0];
      if (!file) return;
      err.textContent = ''; none.textContent = 'Opening';
      try {
        const p = await open(file).catch(() => { throw new Error('This file cannot be opened as a photo. Please choose a JPG or PNG photo.'); });
        const at = p.height > p.width ? 25 : 50; // faces are usually in the upper part of a tall photo
        now = src = square(p, at); pic = p; move.value = at; onchange();
      } catch (e) { err.textContent = e.message; }
      input.value = ''; draw();
    } });
    return input;
  };
  const move = el('input', { type: 'range', id: `${id}-move`, min: 0, max: 100, oninput: () => { now = src = square(pic, +move.value); onchange(); draw(); } });
  const mover = el('div', { className: 'move', hidden: true }, el('label', { htmlFor: move.id }, 'Move the photo so that the face is in the square'), move);
  const file = pick({ id }), selfie = pick({ id: `${id}-selfie` });
  selfie.setAttribute('capture', 'user'); // opens the front camera on a phone
  const button = (text, onclick, className = 'secondary small') => el('button', { type: 'button', className, onclick }, text);
  const remove = button('Remove photo', () => { now = src = ''; pic = null; err.textContent = ''; onchange(); draw(); }, 'link danger');
  const draw = () => {
    for (const i of [img, thumb]) { i.hidden = !src; if (src) i.src = src; }
    none.hidden = !!src; none.textContent = now ? 'Loading' : 'No photo';
    remove.hidden = !now; mover.hidden = !pic || pic.width === pic.height;
  };
  draw();
  return {
    thumb, get: () => now,
    load(map) { if (now && !src) { src = map[now] ?? ''; draw(); if (!src) none.textContent = 'Photo not loaded'; } },
    node: el('div', { className: 'field wide', role: 'group', 'aria-label': 'Photo' }, el('label', {}, 'Photo', el('span', { className: 'req' }, ' (optional)')),
      el('div', { className: 'photo' }, img, none, el('div', { className: 'actions' },
        matchMedia('(pointer: coarse)').matches && button('Take a selfie', () => selfie.click()), button('Choose a photo', () => file.click()), remove)),
      mover, file, selfie, err, el('p', { className: 'hint' }, 'You can leave this empty. Only your family and the community office can see it.')),
  };
}

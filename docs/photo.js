// Optional photo of a person. It is made small on the phone before sending, which also removes the location stored in it.
import { el } from './common.js';

const SIDE = 480, LIMIT = 95000; // the database accepts up to 100000 letters

async function open(file) {
  try { return await createImageBitmap(file); } catch { /* some older phones need the other way */ }
  const img = new Image(), url = URL.createObjectURL(file);
  try { img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
}

export async function shrink(file) {
  let pic;
  try { pic = await open(file); } catch { throw new Error('This file cannot be opened as a photo. Please choose a JPG or PNG photo.'); }
  const scale = Math.min(1, SIDE / Math.max(pic.width, pic.height));
  const c = el('canvas', { width: Math.max(1, Math.round(pic.width * scale)), height: Math.max(1, Math.round(pic.height * scale)) });
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(pic, 0, 0, c.width, c.height);
  for (const q of [0.82, 0.65, 0.45, 0.25]) { const s = c.toDataURL('image/jpeg', q); if (s.startsWith('data:image/jpeg') && s.length <= LIMIT) return s; }
  throw new Error('This photo cannot be used. Please choose another one.');
}

// value: '' or the id of a saved photo. After choosing one, get() gives the new picture itself.
export function photoField(id, value, onchange) {
  let now = value ?? '', src = '';
  const img = el('img', { alt: 'Photo', hidden: true }), thumb = el('img', { className: 'thumb', alt: '', hidden: true });
  const none = el('span', { className: 'none' }), err = el('p', { className: 'err', role: 'alert' });
  const pick = extra => {
    const input = el('input', { type: 'file', accept: 'image/*', hidden: true, ...extra, onchange: async () => {
      const file = input.files[0];
      if (!file) return;
      err.textContent = ''; none.textContent = 'Opening';
      try { now = src = await shrink(file); onchange(); } catch (e) { err.textContent = e.message; }
      input.value = ''; draw();
    } });
    return input;
  };
  const file = pick({ id }), selfie = pick({ id: `${id}-selfie` });
  selfie.setAttribute('capture', 'user'); // opens the front camera on a phone
  const button = (text, onclick, className = 'secondary small') => el('button', { type: 'button', className, onclick }, text);
  const remove = button('Remove photo', () => { now = src = ''; err.textContent = ''; onchange(); draw(); }, 'link danger');
  const draw = () => {
    for (const i of [img, thumb]) { i.hidden = !src; if (src) i.src = src; }
    none.hidden = !!src; none.textContent = now ? 'Loading' : 'No photo';
    remove.hidden = !now;
  };
  draw();
  return {
    thumb, get: () => now,
    load(map) { if (now && !src) { src = map[now] ?? ''; draw(); if (!src) none.textContent = 'Photo not loaded'; } },
    node: el('div', { className: 'field wide', role: 'group', 'aria-label': 'Photo' }, el('label', {}, 'Photo', el('span', { className: 'req' }, ' (optional)')),
      el('div', { className: 'photo' }, img, none, el('div', { className: 'actions' },
        matchMedia('(pointer: coarse)').matches && button('Take a selfie', () => selfie.click()), button('Choose a photo', () => file.click()), remove)),
      file, selfie, err, el('p', { className: 'hint' }, 'You can leave this empty. Only your family and the community office can see it.')),
  };
}

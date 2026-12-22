// Browsers keep old copies of a page for some minutes. This notices a newer version and loads it properly.
import { el } from './common.js';
import { VERSION, FILES } from './version.js';

const TRIED = 'tjd-updated-to';
let last = 0;

async function newest() {
  try {
    const r = await fetch('version.js', { cache: 'no-store' });
    return r.ok ? (await r.text()).match(/VERSION = '(\w+)'/)?.[1] : null;
  } catch { return null; } // offline: carry on with this copy
}

async function update(version) {
  sessionStorage.setItem(TRIED, version);
  await Promise.allSettled(FILES.map(f => fetch(f, { cache: 'reload' }))); // replaces the saved copies
  location.reload();
}

// At the start nothing can be lost, so it updates at once, but only one time for each version.
export async function updateAtStart() {
  last = Date.now();
  const v = await newest();
  if (!v || v === VERSION || sessionStorage.getItem(TRIED) === v) return false;
  await update(v);
  return true;
}

// Later there may be unsaved typing, so it only offers.
export function watchForUpdates() {
  const check = async () => {
    if (document.hidden || Date.now() - last < 60000 || document.getElementById('update')) return;
    last = Date.now();
    const v = await newest();
    if (v && v !== VERSION && !document.getElementById('update')) document.querySelector('header').after(el('div', { id: 'update', className: 'note update', role: 'status' },
      'A newer version of this page is ready. Save your work first.', el('button', { type: 'button', className: 'secondary', onclick: () => update(v) }, 'Update now')));
  };
  document.addEventListener('visibilitychange', check);
  addEventListener('focus', check);
  setInterval(check, 5 * 60000);
}

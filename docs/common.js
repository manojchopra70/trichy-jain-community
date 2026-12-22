import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const $ = s => document.querySelector(s);

// Builds elements with text only, never HTML, so nothing a visitor types can run as code.
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && !['list', 'type'].includes(k)) n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter(x => x != null && x !== false));
  return n;
}

async function post(path, body, token) {
  let r;
  try {
    r = await fetch(SUPABASE_URL + path, {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, ...(token && { Authorization: `Bearer ${token}` }) },
    });
  } catch { throw new Error('No connection. Please check your internet and try again.'); }
  const text = await r.text();
  const out = text ? JSON.parse(text) : null;
  if (!r.ok) throw Object.assign(new Error(out?.message || out?.msg || out?.error_description || 'Something went wrong. Please try again.'), { status: r.status });
  return out;
}

export const rpc = (name, args = {}, token) => post(`/rest/v1/rpc/${name}`, args, token);

const KEY = 'tjd-login';
export const auth = {
  get session() { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); },
  save(s) { sessionStorage.setItem(KEY, JSON.stringify({ access: s.access_token, refresh: s.refresh_token })); },
  async login(email, password) { this.save(await post('/auth/v1/token?grant_type=password', { email, password })); },
  signup: (email, password) => post('/auth/v1/signup', { email, password }),
  logout() { sessionStorage.removeItem(KEY); },
  async rpc(name, args) {
    try { return await rpc(name, args, this.session?.access); } catch (e) {
      if (e.status !== 401 || !this.session?.refresh) throw e;
      try { this.save(await post('/auth/v1/token?grant_type=refresh_token', { refresh_token: this.session.refresh })); }
      catch { this.logout(); location.reload(); throw e; }
      return rpc(name, args, this.session.access);
    }
  },
};

export const linkFor = token => new URL(`./#${token}`, location.href.split('#')[0]).href;
export const refText = n => `TJ-${String(n).padStart(4, '0')}`;

export async function copy(text, button) {
  await navigator.clipboard.writeText(text);
  const old = button.textContent;
  button.textContent = 'Copied';
  setTimeout(() => { button.textContent = old; }, 1500);
}

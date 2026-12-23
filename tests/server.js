// Local stand-in for Supabase: the real schema.sql in an in-memory Postgres, plus the web pages.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const root = new URL('../', import.meta.url);
export const ADMIN = '00000000-0000-0000-0000-000000000001', OUTSIDER = '00000000-0000-0000-0000-000000000002';

export async function database() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated; insert into auth.users values ('${ADMIN}'), ('${OUTSIDER}');
    -- Supabase grants these by default, so the schema must take them away again
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  await db.exec(await readFile(new URL('supabase/schema.sql', root), 'utf8'));
  await db.exec(`insert into admins values ('${ADMIN}')`);
  // Runs SQL exactly as an API visitor would: uid null = not signed in.
  db.as = (uid, sql, params) => db.transaction(async tx => {
    await tx.query(`select set_config('test.uid', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return tx.query(sql, params);
  });
  db.call = async (uid, fn, args = {}) => {
    if (!/^\w+$/.test(fn)) throw new Error('bad name');
    const k = Object.keys(args).filter(x => /^\w+$/.test(x));
    const r = await db.as(uid, `select ${fn}(${k.map((x, i) => `${x} => $${i + 1}`)}) as r`, k.map(x => (args[x] && typeof args[x] === 'object' && !Array.isArray(args[x]) || x === 'p_items' ? JSON.stringify(args[x]) : args[x])));
    return r.rows[0].r;
  };
  return db;
}

export async function serve(port = 0, change = (f, b) => b) {
  const db = await database();
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', jpg: 'image/jpeg', mp4: 'video/mp4' };
  const server = http.createServer(async (q, s) => {
    const { pathname: p } = new URL(q.url, 'http://x');
    const json = (code, v) => { s.writeHead(code, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(v ?? null)); };
    let body = ''; for await (const c of q) body += c;
    if (p === '/auth/v1/signup') return json(200, { id: OUTSIDER });
    if (p.startsWith('/auth/') && JSON.parse(body).password === 'no-access-yet') return json(200, { access_token: OUTSIDER, refresh_token: 'x' });
    if (p.startsWith('/auth/')) return JSON.parse(body).password === 'demo' ? json(200, { access_token: ADMIN, refresh_token: 'x' }) : json(400, { msg: 'Invalid login credentials' });
    if (p.startsWith('/rest/')) {
      try { return json(200, await db.call(q.headers.authorization?.slice(7), p.split('/').pop(), JSON.parse(body))); }
      catch (e) { return json(e.code === '42501' ? 403 : 400, { message: e.message }); }
    }
    if (p === '/config.js') { s.writeHead(200, { 'Content-Type': 'text/javascript' }); return s.end(`export const SUPABASE_URL = location.origin, SUPABASE_KEY = 'demo';`); }
    const f = p === '/' ? '/index.html' : p;
    try { const b = await readFile(new URL('docs' + f, root)); s.writeHead(200, { 'Content-Type': types[f.split('.').pop()], 'Cache-Control': 'max-age=600' }); s.end(change(f, b)); } catch { s.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  return { db, server, url: `http://127.0.0.1:${server.address().port}` };
}
if (process.argv[1] === new URL(import.meta.url).pathname) console.log((await serve(8080)).url + '/admin.html  (any email, password: demo)');

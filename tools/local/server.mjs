// خادم محلي يحاكي واجهات Supabase التي يستخدمها التطبيق: الدخول، والاستعلامات، والدوال، والتحديث المباشر
// دوال supabase/functions تعمل هنا بكودها الفعلي، والقاعدة ببياناتها الوهمية فقط.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { WebSocketServer } from 'ws';
import { as, createDb, rpc } from './db.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..');
const SECRET = 'local-only-secret', b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
export const jwt = (claims) => { const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(claims); return h + '.' + crypto.createHmac('sha256', SECRET).update(h).digest('base64url'); };
const verify = (t) => { try { const [h, p, s] = t.split('.'); if (crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url') !== s) return null; const c = JSON.parse(Buffer.from(p, 'base64url')); return c.exp && c.exp * 1000 < Date.now() ? 'expired' : c; } catch { return null; } };
export const ANON = 'anon-local-key', SERVICE = jwt({ role: 'service_role' });
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', json: 'application/json' };

export async function startServer({ port = 0, dir = 'docs', db: given, sent = [], env = {}, fetchStub } = {}) {
  const db = given || await createDb();
  const srv = http.createServer((q, s) => handle(q, s).catch((e) => { console.error(e); s.writeHead(500).end('{}'); }));
  await new Promise((f) => srv.listen(port, '127.0.0.1', f));
  const url = 'http://localhost:' + srv.address().port, state = { delay: 0, offline: false, log: [] };
  await db.query(`update public.server_secrets set value = $1 where key = 'functions_url'`, [url + '/functions/v1']);
  const fns = await loadFunctions(url, sent, env, fetchStub);
  const wss = new WebSocketServer({ server: srv, path: '/realtime/v1/websocket' }), subs = new Set();
  wss.on('connection', (ws, req) => {
    const v2 = /vsn=2/.test(req.url);
    ws.on('message', (raw) => {
      if (state.offline) return;
      let m; try { m = JSON.parse(raw); } catch { return; }
      const [jr, ref, topic, event, payload] = Array.isArray(m) ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload];
      const send = (e, p, r = null) => ws.readyState === 1 && ws.send(JSON.stringify(v2 ? [jr, r, topic, e, p] : { join_ref: jr, ref: r, topic, event: e, payload: p }));
      if (event === 'phx_join') { const pc = (payload.config?.postgres_changes || []).map((x, i) => ({ ...x, id: i + 1 })); subs.add({ ws, send, pc }); send('phx_reply', { status: 'ok', response: { postgres_changes: pc } }, ref); send('system', { status: 'ok', extension: 'postgres_changes', message: 'Subscribed to PostgreSQL', channel: 'zbm-live' }); }
      else if (event === 'phx_leave' || event === 'heartbeat') send('phx_reply', { status: 'ok', response: {} }, ref);
    });
    ws.on('close', () => { for (const s of subs) if (s.ws === ws) subs.delete(s); });
  });
  let draining = Promise.resolve();
  const drain = () => (draining = draining.then(async () => {
    const ch = (await db.query('delete from net.changes returning tbl')).rows.map((r) => r.tbl);
    for (const t of new Set(ch)) for (const s of subs) { const ids = s.pc.filter((x) => x.table === t).map((x) => x.id); if (ids.length) s.send('postgres_changes', { ids, data: { schema: 'public', table: t, type: 'UPDATE', commit_timestamp: new Date().toISOString(), columns: [], record: {}, old_record: {}, errors: null } }); }
    for (const j of (await db.query('delete from net.queue returning *')).rows) { const r = await fetch(j.url, { method: 'POST', headers: j.headers, body: JSON.stringify(j.body) }).catch((e) => ({ status: String(e) })); state.log.push(['net', j.url.split('/').pop(), r.status]); }
  }).catch((e) => console.error('drain', e)));

  async function handle(req, res) {
    const u = new URL(req.url, url), p = u.pathname;
    const api = /^\/(auth|rest|functions|storage)\/v1\//.test(p);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' };
    if (!api) return file(p, res);
    if (state.offline) return req.socket.destroy();
    if (state.delay) await new Promise((f) => setTimeout(f, state.delay));
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks), body = (() => { try { return JSON.parse(raw); } catch { return undefined; } })();
    const send = (status, data, h = {}) => { state.log.push([req.method, p, status]); res.writeHead(status, { 'Content-Type': 'application/json', ...cors, ...h }).end(data === undefined ? '' : JSON.stringify(data)); };
    const bearer = (req.headers.authorization || '').replace(/^Bearer /, ''), who = bearer && bearer !== ANON ? verify(bearer) : null;
    if (p.startsWith('/auth/')) return auth(p, u, req, body, who, send);
    if (p.startsWith('/storage/')) return storage(p, req, raw, who, send);
    if (p.startsWith('/functions/')) {
      const f = fns[p.split('/')[3]]; if (!f) return send(404, { error: 'not found' });
      const r = await f(new Request(url + req.url, { method: req.method, headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => k !== 'content-length')), body: ['GET', 'HEAD'].includes(req.method) ? undefined : raw }));
      state.log.push([req.method, p, r.status]);
      res.writeHead(r.status, { ...Object.fromEntries(r.headers), ...cors }).end(Buffer.from(await r.arrayBuffer()));
      return drain();
    }
    if (bearer && bearer !== ANON && (!who || who === 'expired')) return send(401, { code: 'PGRST301', message: 'JWT expired' });
    try {
      const role = who?.role || 'anon', uid = who?.sub || null;
      const out = await rest(p.slice(9), u, req, body, role, uid);
      send(out.status, out.data, out.headers);
    } catch (e) { send(e.code === '42501' ? (who ? 403 : 401) : e.code === 'PGRST202' ? 404 : 400, { code: e.code || 'XX000', message: e.message, details: null, hint: null }); }
    drain();
  }

  const ident = (s) => { const n = s.replace(/^"|"$/g, ''); if (!/^\w+$/.test(n)) throw Object.assign(new Error('bad column ' + s), { code: 'PGRST100' }); return `"${n}"`; };
  function where(params, vals) {
    const w = [];
    for (const [k, v] of params) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
      let m = /^(not\.)?(eq|neq|gt|gte|lt|lte|is|in|like|ilike)\.([\s\S]*)$/.exec(v); if (!m) throw Object.assign(new Error('bad filter ' + k + '=' + v), { code: 'PGRST100' });
      const [, not, op, x] = m; let s;
      if (op === 'is') s = `${ident(k)} is ${{ null: 'null', true: 'true', false: 'false' }[x]}`;
      else if (op === 'in') { const l = [...x.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)].map((a) => a[1] ?? a[2]); s = l.length ? `${ident(k)}::text in (${l.map((a) => { vals.push(a); return '$' + vals.length; })})` : 'false'; }
      else { vals.push(x); s = `${ident(k)} ${{ eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' }[op]} $${vals.length}`; }
      w.push(not ? `not (${s})` : s);
    }
    return w.length ? ' where ' + w.join(' and ') : '';
  }
  async function rest(target, u, req, body, role, uid) {
    const prefer = req.headers.prefer || '', one = /vnd\.pgrst\.object/.test(req.headers.accept || '');
    if (target.startsWith('rpc/')) { const n = target.slice(4); return { status: 200, data: await rpc(db, uid, n, body || {}, role) ?? null }; }
    const t = ident(target), vals = [], cols = (u.searchParams.get('select') || '*').split(',').map((c) => (c.trim() === '*' ? '*' : ident(c.trim()))).join(', ');
    const headers = {};
    const rows = await as(db, uid, async (tx) => {
      if (req.method === 'GET' || req.method === 'HEAD') {
        const w = where(u.searchParams, vals); let sql = `select ${cols} from public.${t}${w}`;
        if (/count=exact/.test(prefer)) { const c = (await tx.query(`select count(*)::int c from public.${t}${w}`, vals)).rows[0].c; headers['Content-Range'] = `0-${Math.max(0, c - 1)}/${c}`; }
        const o = u.searchParams.get('order'); if (o) sql += ' order by ' + o.split(',').map((x) => { const [c, ...d] = x.split('.'); return ident(c) + (d.includes('desc') ? ' desc' : ''); }).join(', ');
        const r = /^(\d+)-(\d+)$/.exec(req.headers.range || ''), lim = Math.min(1000, +(u.searchParams.get('limit') ?? (r ? r[2] - r[1] + 1 : 1000))), off = +(u.searchParams.get('offset') ?? (r ? r[1] : 0));
        return (await tx.query(sql + ` limit ${lim} offset ${off}`, vals)).rows;
      }
      const ret = /return=representation/.test(prefer) ? ' returning ' + cols : '';
      if (req.method === 'POST') {
        const list = Array.isArray(body) ? body : [body], keys = [...new Set(list.flatMap((x) => Object.keys(x)))].map(ident);
        const pk = u.searchParams.get('on_conflict')?.split(',').map(ident) || (await tx.query(`select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = 'public.${t}'::regclass and i.indisprimary`)).rows.map((r) => ident(r.attname));
        const up = /merge-duplicates/.test(prefer) ? ` on conflict (${pk}) do update set ${keys.filter((k) => !pk.includes(k)).map((k) => `${k} = excluded.${k}`)}` : '';
        return (await tx.query(`insert into public.${t} (${keys}) select ${keys} from json_populate_recordset(null::public.${t}, $1::json)${up}${ret}`, [JSON.stringify(list)])).rows;
      }
      if (req.method === 'PATCH') { const keys = Object.keys(body).map(ident); vals.push(JSON.stringify(body)); const w = where(u.searchParams, vals); return (await tx.query(`update public.${t} set ${keys.map((k) => `${k} = (select ${k} from json_populate_record(null::public.${t}, $1::json))`)}${w}${ret}`, vals)).rows; }
      if (req.method === 'DELETE') return (await tx.query(`delete from public.${t}${where(u.searchParams, vals)}${ret}`, vals)).rows;
    }, role);
    if (one) { if (rows.length !== 1) throw Object.assign(new Error('JSON object requested, multiple (or no) rows returned'), { code: 'PGRST116' }); return { status: 200, data: rows[0], headers }; }
    return req.method === 'GET' || /return=representation/.test(prefer) ? { status: req.method === 'POST' ? 201 : 200, data: rows, headers } : { status: req.method === 'HEAD' ? 200 : 204, headers };
  }

  const userOf = (r) => ({ id: r.id, aud: 'authenticated', role: 'authenticated', email: r.email, user_metadata: r.raw_user_meta_data, last_sign_in_at: r.last_sign_in_at });
  async function auth(p, u, req, body, who, send) {
    const one = async (sql, v) => (await db.query(sql, v)).rows[0];
    const grant = async (r) => { const rt = crypto.randomBytes(12).toString('hex'); await db.query('insert into auth.sessions(user_id, refresh_token) values ($1, $2)', [r.id, rt]); const ttl = state.ttl || 3600; return { access_token: jwt({ sub: r.id, email: r.email, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + ttl }), token_type: 'bearer', expires_in: ttl, refresh_token: rt, user: userOf(r) }; };
    if (p === '/auth/v1/token') {
      if (u.searchParams.get('grant_type') === 'password') {
        const r = await one('select * from auth.users where email = $1 and encrypted_password = extensions.crypt($2, encrypted_password)', [body.email, body.password]);
        if (!r) return send(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        if (r.banned_until && new Date(r.banned_until) > new Date()) return send(400, { error_code: 'user_banned', msg: 'User is banned' });
        await db.query('update auth.users set last_sign_in_at = now() where id = $1', [r.id]);
        return send(200, await grant(r));
      }
      const s = await one('update auth.sessions set used = true where refresh_token = $1 and not used returning *', [body.refresh_token]);
      const r = s && await one('select * from auth.users where id = $1 and (banned_until is null or banned_until < now())', [s.user_id]);
      return r ? send(200, await grant(r)) : send(400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
    }
    if (p === '/auth/v1/logout') return send(204);
    if (p === '/auth/v1/user') {
      if (!who || who === 'expired' || !who.sub) return send(401, { error_code: 'bad_jwt', msg: 'invalid JWT' });
      const r = await one('select * from auth.users where id = $1', [who.sub]); if (!r) return send(403, { error_code: 'user_not_found' });
      if (req.method === 'PUT') { const same = await one('select 1 x from auth.users where id = $1 and encrypted_password = extensions.crypt($2, encrypted_password)', [r.id, body.password]); if (same) return send(422, { error_code: 'same_password' }); await db.query(`update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 4)) where id = $1`, [r.id, body.password]); }
      return send(200, userOf(r));
    }
    if (p.startsWith('/auth/v1/admin/users')) {
      if (who?.role !== 'service_role') return send(403, { error_code: 'not_admin' });
      const id = p.split('/')[5];
      if (req.method === 'GET') { const r = await one('select * from auth.users where id = $1', [id]); return r ? send(200, userOf(r)) : send(404, { error_code: 'user_not_found', msg: 'User not found' }); }
      if (req.method === 'DELETE') { await db.query('delete from auth.users where id = $1', [id]); return send(200, {}); }
      try {
        const r = req.method === 'POST' ? await one(`insert into auth.users(email, encrypted_password, raw_user_meta_data) values ($1, extensions.crypt($2, extensions.gen_salt('bf', 4)), $3) returning *`, [body.email, body.password, JSON.stringify(body.user_metadata || {})])
          : await one(`update auth.users set email = coalesce($2, email), encrypted_password = case when $3::text is null then encrypted_password else extensions.crypt($3, extensions.gen_salt('bf', 4)) end, banned_until = case when $4::text is null then banned_until when $4 = 'none' then null else now() + interval '100 years' end where id = $1 returning *`, [id, body.email ?? null, body.password ?? null, body.ban_duration ?? null]);
        return send(200, userOf(r));
      } catch { return send(422, { error_code: 'email_exists', msg: 'A user with this email address has already been registered' }); }
    }
    send(404, {});
  }
  const files = new Map();
  function storage(p, req, raw, who, send) {
    if (who?.role !== 'service_role') return send(403, {});
    if (p.endsWith('/bucket')) return send(200, { name: 'backups' });
    if (p.includes('/object/list/')) return send(200, [...files.keys()].map((name) => ({ name })));
    if (req.method === 'DELETE') { for (const n of JSON.parse(raw).prefixes) files.delete(n); return send(200, []); }
    files.set(decodeURIComponent(p.split('/').pop()), raw); return send(200, { Key: p, path: p, id: '1', fullPath: p });
  }
  function file(p, res) {
    let f = path.join(root, dir, path.normalize(decodeURIComponent(p)).replace(/^([\\/])+/, '')); if (p.endsWith('/')) f = path.join(f, 'index.html');
    if (!f.startsWith(path.join(root, dir)) || !fs.existsSync(f)) return res.writeHead(404).end('not found');
    res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(fs.readFileSync(f));
  }
  return { url, db, state, files, drain, sent, wss, close: async () => { for (const c of wss.clients) c.terminate(); srv.closeAllConnections?.(); await new Promise((f) => srv.close(f)); await draining; } };
}

// يجمّع كل دالة ويشغّلها ببيئة Deno مصغّرة. الإشعارات تُسجَّل في sent ولا تُرسل إلى أحد.
async function loadFunctions(url, sent, env, fetchStub) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zbm-fn-')), out = {};
  const vars = { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: SERVICE, ...env };
  for (const name of fs.readdirSync(path.join(root, 'supabase/functions'))) {
    const f = path.join(tmp, name + '.mjs');
    await esbuild.build({ entryPoints: [path.join(root, 'supabase/functions', name, 'index.ts')], outfile: f, bundle: true, platform: 'node', format: 'esm', logLevel: 'error', nodePaths: [path.join(root, 'node_modules')], banner: { js: `import { createRequire } from 'node:module'; const require = createRequire(${JSON.stringify(import.meta.url)}); const Deno = globalThis.__deno[${JSON.stringify(name)}]; const fetch = (...a) => (Deno.fetch || globalThis.fetch)(...a);` },
      plugins: [{ name: 'npm', setup(b) {
        b.onResolve({ filter: /^npm:web-push/ }, () => ({ path: 'web-push', namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: `export default { generateVAPIDKeys: () => ({ publicKey: 'BPub', privateKey: 'priv' }), setVapidDetails() {}, sendNotification: async (s, p) => { globalThis.__push.push({ endpoint: s.endpoint, ...JSON.parse(p) }); if (/gone/.test(s.endpoint)) throw Object.assign(new Error('gone'), { statusCode: 410 }); } };` }));
        b.onResolve({ filter: /^npm:/ }, (a) => b.resolve(a.path.slice(4).replace(/(.)@[\d.]+$/, '$1'), { kind: 'import-statement', resolveDir: root }));
      } }] });
    globalThis.__push = sent; (globalThis.__deno ||= {})[name] = { env: { get: (k) => vars[k] }, serve: (h) => { out[name] = h; }, fetch: fetchStub };
    await import(pathToFileURL(f).href);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startServer({ port: +(process.env.PORT || 4720), dir: process.env.DIR || '.dev' });
  console.log('http://localhost:' + (process.env.PORT || 4720));
}

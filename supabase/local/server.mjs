// Local test backend: real PostgreSQL plus a small stand-in for the parts of Supabase the app uses
// (Auth, REST, Edge Functions) and a pretend Stripe. FOR TESTS ON THIS COMPUTER ONLY. It has no
// rate limits, no email and keeps nothing after it stops.
//
//   node server.mjs                     -> http://127.0.0.1:54321
//   VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=local-anon npm run dev
import http from 'node:http';
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { connect, migrate, startPg } from './pg.mjs';
import { handleBilling, handleWebhook } from '../functions/_shared/handlers.ts';

const MAX_ROWS = 1000; // same as the hosted default, so a missing "next page" shows up here too
const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');

export async function startBackend({ port = 54321, pgPort = 54392, payments = false } = {}) {
  const db = await startPg(pgPort);
  const admin = await connect(db.url);
  await migrate(admin);
  await admin.query('create table auth.logins (id uuid primary key references auth.users(id) on delete cascade, salt bytea, hash bytea)');
  const pool = new pg.Pool({ connectionString: db.url, max: 12 });
  const base = `http://127.0.0.1:${port}`;
  const secret = randomBytes(32).toString('hex');
  const serviceKey = randomBytes(24).toString('hex');
  const env = { SUPABASE_URL: base, SUPABASE_ANON_KEY: 'local-anon', SUPABASE_SERVICE_ROLE_KEY: serviceKey };
  if (payments) Object.assign(env, { STRIPE_SECRET_KEY: 'sk_test_pretend', STRIPE_API_BASE: `${base}/pretend-stripe` });

  /* ---------------------------------------------------------------- auth */
  const refresh = new Map(), outbox = [], mailBroken = { on: false };
  const jwt = (user) => {
    const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}`;
    return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
  };
  const claims = (token) => {
    const [h, p, s] = String(token).split('.');
    if (!s) return null;
    const want = createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
    if (want.length !== s.length || !timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
    const c = JSON.parse(Buffer.from(p, 'base64url'));
    return c.exp * 1000 > Date.now() ? c : null;
  };
  const publicUser = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: new Date().toISOString(), app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() });
  const session = (u) => {
    const r = randomBytes(16).toString('hex');
    refresh.set(r, u);
    return { access_token: jwt(u), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: r, user: publicUser(u) };
  };
  async function auth(req, path, params, body, token, apikey) {
    const bad = (code, msg, status = 400) => [status, { code: status, error_code: code, msg }];
    if (path === 'signup') {
      const email = String(body.email).trim().toLowerCase();
      if (String(body.password ?? '').length < 8) return bad('weak_password', 'Password should be at least 8 characters.', 422);
      if ((await admin.query('select 1 from auth.users where email=$1', [email])).rowCount) return bad('user_already_exists', 'User already registered', 422);
      const u = { id: randomUUID(), email };
      const salt = randomBytes(16);
      await admin.query('insert into auth.users values ($1,$2)', [u.id, email]);
      await admin.query('insert into auth.logins values ($1,$2,$3)', [u.id, salt, scryptSync(body.password, salt, 32)]);
      return [200, session(u)];
    }
    if (path === 'token' && params.get('grant_type') === 'password') {
      const r = (await admin.query('select u.id, u.email, l.salt, l.hash from auth.users u join auth.logins l using (id) where u.email=$1', [String(body.email).trim().toLowerCase()])).rows[0];
      if (!r || !timingSafeEqual(scryptSync(String(body.password), r.salt, 32), r.hash)) return bad('invalid_credentials', 'Invalid login credentials');
      return [200, session({ id: r.id, email: r.email })];
    }
    if (path === 'token') {
      const u = refresh.get(body.refresh_token);
      if (!u) return bad('refresh_token_not_found', 'Invalid Refresh Token');
      refresh.delete(body.refresh_token);
      return [200, session(u)];
    }
    if (path === 'recover') return [200, {}];
    // Emails are not sent here: they go in a list that the tests read (GET /pretend-mail).
    const mail = (kind, u) => outbox.push({ kind, to: u.email, link: `${params.get('redirect_to')}#${new URLSearchParams({ ...Object.fromEntries(Object.entries(session(u)).filter(([k]) => k !== 'user')), type: kind })}` });
    if (path === 'invite' || path === 'otp') {
      if (mailBroken.on) return bad('unexpected_failure', 'Error sending email', 500);
      const email = String(body.email).toLowerCase();
      let u = (await admin.query('select id, email from auth.users where email=$1', [email])).rows[0];
      if (path === 'invite') {
        if (apikey !== serviceKey) return bad('not_admin', 'User not allowed', 403);
        if (u) return bad('email_exists', 'A user with this email address has already been registered', 422);
        u = { id: randomUUID(), email };
        await admin.query('insert into auth.users values ($1,$2)', [u.id, email]);
      } else if (!u) return bad('otp_disabled', 'Signups not allowed for otp', 422);
      mail(path === 'invite' ? 'invite' : 'magiclink', u);
      return [200, {}];
    }
    const c = claims(token);
    if (!c) return bad('bad_jwt', 'invalid JWT', 401);
    if (path === 'user' && req.method === 'PUT' && body.password) {
      const salt = randomBytes(16);
      await admin.query('insert into auth.logins values ($1,$2,$3) on conflict (id) do update set salt=$2, hash=$3', [c.sub, salt, scryptSync(body.password, salt, 32)]);
    }
    if (path === 'user') return [200, publicUser({ id: c.sub, email: c.email })];
    if (path === 'logout') return [204, null];
    return bad('not_found', 'Not in the local backend', 404);
  }

  /* ---------------------------------------------------------------- rest */
  async function rest(req, path, params, body, token, apikey) {
    let role = 'anon', c = null;
    if (token === serviceKey || apikey === serviceKey) role = 'service_role';
    else if (token && token !== 'local-anon') {
      c = claims(token);
      if (!c) return [401, { code: 'PGRST301', message: 'JWT expired or invalid' }];
      role = 'authenticated';
    }
    const cl = await pool.connect();
    try {
      await cl.query('begin');
      await cl.query(`set local role ${role}`);
      await cl.query("select set_config('request.jwt.claims', $1, true)", [c ? JSON.stringify(c) : '{}']);
      const out = await run(cl, req, path, params, body);
      await cl.query('commit');
      return out;
    } catch (e) {
      await cl.query('rollback').catch(() => {});
      const status = e.http ?? (e.code === '42501' ? (role === 'anon' ? 401 : 403) : e.code === '23505' || e.code === '23503' ? 409 : e.code === '42883' ? 404 : 400);
      return [status, { code: e.code ?? 'XX000', message: e.message, details: e.detail ?? null, hint: e.hint ?? null }];
    } finally {
      cl.release();
    }
  }
  async function run(cl, req, path, params, body) {
    if (path.startsWith('rpc/')) {
      const args = Object.entries(body ?? {});
      const r = await cl.query(`select to_json(public.${q(path.slice(4))}(${args.map(([k], i) => `${q(k)} => $${i + 1}`).join(', ')})) as v`, args.map(([, v]) => (v && typeof v === 'object' ? JSON.stringify(v) : v)));
      return [200, r.rows[0].v];
    }
    const table = `public.${q(path)}`;
    const vals = [];
    const where = [];
    for (const [k, v] of params) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
      const m = /^(eq|gte|lte|gt|lt|is|neq)\.(.*)$/s.exec(v);
      if (!m) throw Object.assign(new Error(`filter not in the local backend: ${k}=${v}`), { http: 501 });
      if (m[1] === 'is') where.push(`${q(k)} is ${m[2] === 'null' ? 'null' : 'not null'}`);
      else { vals.push(m[2]); where.push(`${q(k)} ${{ eq: '=', gte: '>=', lte: '<=', gt: '>', lt: '<', neq: '<>' }[m[1]]} $${vals.length}`); }
    }
    const w = where.length ? ` where ${where.join(' and ')}` : '';
    const cols = (params.get('select') ?? '*').split(',').map((s) => (s.trim() === '*' ? '*' : q(s.trim()))).join(', ');
    const prefer = String(req.headers.prefer ?? '');
    const one = String(req.headers.accept ?? '').includes('vnd.pgrst.object');
    const shape = (rows, status) => {
      if (!one) return [status, rows];
      if (rows.length !== 1) throw Object.assign(new Error('Cannot coerce the result to a single JSON object'), { code: 'PGRST116', http: 406 });
      return [status, rows[0]];
    };
    const json = async (sql, v) => (await cl.query(`with x as (${sql}) select coalesce(json_agg(x), '[]') as v from x`, v)).rows[0].v;
    if (req.method === 'GET') {
      const order = params.get('order');
      const by = order ? ' order by ' + order.split(',').map((o) => { const [c, d] = o.split('.'); return q(c) + (d === 'desc' ? ' desc' : ''); }).join(', ') : '';
      const limit = Math.min(Number(params.get('limit') ?? MAX_ROWS), MAX_ROWS);
      return shape(await json(`select ${cols} from ${table}${w}${by} limit ${limit} offset ${Number(params.get('offset') ?? 0)}`, vals), 200);
    }
    const back = prefer.includes('return=representation');
    const write = async (sql, v, status) => {
      if (back) return shape(await json(`${sql} returning ${cols}`, v), status);
      await cl.query(sql, v);
      return [status === 200 ? 204 : status, null];
    };
    if (req.method === 'POST') {
      const rows = Array.isArray(body) ? body : [body];
      const keys = [...new Set(rows.flatMap(Object.keys))];
      const list = keys.map(q).join(', ');
      let sql = `insert into ${table} (${list}) select ${list} from json_populate_recordset(null::${table}, $1::json)`;
      if (prefer.includes('merge-duplicates')) {
        const pk = (await cl.query(`select a.attname from pg_index i join pg_attribute a on a.attrelid=i.indrelid and a.attnum=any(i.indkey) where i.indrelid='${table}'::regclass and i.indisprimary`)).rows.map((r) => q(r.attname));
        sql += ` on conflict (${pk}) do update set ${keys.map((k) => `${q(k)}=excluded.${q(k)}`).join(', ')}`;
      }
      return write(sql, [JSON.stringify(rows)], 201);
    }
    if (req.method === 'PATCH') {
      const keys = Object.keys(body);
      vals.push(JSON.stringify(body));
      return write(`update ${table} set ${keys.map((k) => `${q(k)} = (select ${q(k)} from json_populate_record(null::${table}, $${vals.length}::json))`).join(', ')}${w}`, vals, 200);
    }
    if (req.method === 'DELETE') {
      if (!where.length) throw Object.assign(new Error('DELETE requires a WHERE clause'), { code: '21000' });
      return write(`delete from ${table}${w}`, vals, 200);
    }
    throw Object.assign(new Error('Method not in the local backend'), { http: 405 });
  }

  /* ---------------------------------------------------------------- pretend Stripe */
  const sessions = new Map(), subs = new Map(), byKey = new Map(), events = new Map(), webhooks = new Map(), products = new Map(), portals = [];
  async function send(type, object, created = Math.floor(Date.now() / 1000), id = 'evt_' + randomBytes(9).toString('hex')) {
    const event = { id, type, created, data: { object } };
    events.set(id, event);
    let first;
    for (const w of webhooks.values()) {
      if (w.status !== 'enabled') continue;
      const r = await fetch(w.url, { method: 'POST', body: JSON.stringify(event) });
      first ??= { status: r.status, ...(await r.json()) };
    }
    return first ?? { status: 0, result: 'no webhook' };
  }
  const nest = (form) => {
    const out = {};
    for (const [k, v] of new URLSearchParams(form)) {
      const p = k.replace(/\]/g, '').split('[');
      let o = out;
      while (p.length > 1) o = o[p.shift()] ??= {};
      o[p[0]] = v;
    }
    return out;
  };
  const subObject = (s) => ({ id: s.id, object: 'subscription', status: s.status, customer: s.customer, metadata: s.metadata, cancel_at_period_end: s.cancel, items: { data: [{ id: 'si_' + s.id, current_period_end: s.end }] } });
  const invoice = (s, status) => ({ id: 'in_' + randomUUID().slice(0, 12), object: 'invoice', customer: s.customer, currency: s.currency, amount_due: s.amount, amount_paid: status === 'paid' ? s.amount : 0, parent: { subscription_details: { subscription: s.id, metadata: s.metadata } }, lines: { data: [{ period: { start: s.start, end: s.end } }] } });
  async function pay(sid, ok) {
    const s = sessions.get(sid);
    const f = s.form;
    if (!ok && f.mode === 'subscription') {
      const sub = { id: 'sub_x', customer: 'cus_x', metadata: f.subscription_data.metadata, currency: f.line_items[0].price_data.currency, amount: Number(f.line_items[0].price_data.unit_amount), start: 0, end: 0 };
      await send('invoice.payment_failed', invoice(sub, 'open'));
    }
    if (!ok) return f.cancel_url;
    s.url = null;
    const price = f.line_items[0].price_data;
    if (f.mode === 'payment') await send('checkout.session.completed', { id: sid, mode: 'payment', payment_status: 'paid', amount_total: Number(price.unit_amount), currency: price.currency, metadata: f.metadata });
    else {
      const start = Math.floor(Date.now() / 1000);
      const end = (await admin.query(`select extract(epoch from now() + interval '1 month')::float8 e`)).rows[0].e;
      const sub = { id: 'sub_' + randomUUID().slice(0, 8), customer: f.customer ?? 'cus_' + randomUUID().slice(0, 8), metadata: f.subscription_data.metadata, status: 'active', cancel: false, currency: price.currency, amount: Number(price.unit_amount), start, end: Math.floor(end) };
      subs.set(sub.id, sub);
      await send('checkout.session.completed', { id: sid, mode: 'subscription', payment_status: 'paid', metadata: f.metadata });
      await send('customer.subscription.created', subObject(sub));
      await send('invoice.paid', invoice(sub, 'paid'));
    }
    return f.success_url;
  }
  async function pretendStripe(req, path, raw) {
    if (path.startsWith('v1/checkout/sessions')) {
      const key = req.headers['idempotency-key'];
      const known = byKey.get(key);
      if (known) return [200, { id: known, url: sessions.get(known).url }];
      const id = 'cs_test_' + randomUUID().slice(0, 12);
      sessions.set(id, { form: nest(raw), url: `${base}/pretend-stripe/pay/${id}` });
      byKey.set(key, id);
      return [200, { id, url: sessions.get(id).url }];
    }
    if (path.startsWith('v1/subscriptions/')) {
      const s = subs.get(path.split('/')[2]);
      if (!s) return [404, { error: { message: 'No such subscription' } }];
      if (req.method === 'POST') {
        const f = nest(raw), p = f.items?.['0']?.price_data;
        if (f.cancel_at_period_end) s.cancel = f.cancel_at_period_end === 'true';
        if (p) {
          if (s.cardRefused) return [402, { error: { message: 'Your card was declined.' } }];
          s.metadata = { ...s.metadata, ...f.metadata };
          s.amount = Number(p.unit_amount);
        }
        await send('customer.subscription.updated', subObject(s));
      }
      return [200, subObject(s)];
    }
    if (path.startsWith('v1/products')) {
      const id = path.split('/')[2] ?? nest(raw).id;
      if (req.method === 'POST') products.set(id, nest(raw).name);
      return products.has(id) ? [200, { id, name: products.get(id) }] : [404, { error: { message: 'No such product' } }];
    }
    if (path === 'v1/billing_portal/configurations') {
      if (req.method === 'POST') portals.push({ id: 'bpc_1', metadata: nest(raw).metadata });
      return [200, req.method === 'POST' ? portals.at(-1) : { data: portals }];
    }
    if (path === 'v1/billing_portal/sessions') return [200, { url: nest(raw).return_url + '&portal=pretend' }];
    if (path.startsWith('v1/events/')) {
      const e = events.get(path.split('/')[2]);
      return e ? [200, e] : [404, { error: { message: 'No such event' } }];
    }
    if (path.startsWith('v1/webhook_endpoints')) {
      if (req.method === 'GET') return [200, { data: [...webhooks.values()] }];
      const f = nest(raw), id = path.split('/')[2] ?? 'we_' + randomUUID().slice(0, 12);
      const w = { status: 'enabled', ...webhooks.get(id), id, url: f.url, enabled_events: Object.values(f.enabled_events) };
      if (f.disabled === 'false') w.status = 'enabled';
      webhooks.set(id, w);
      return [200, w];
    }
    const m = /^pay\/([^/]+)(?:\/(ok|no))?$/.exec(path);
    if (m && sessions.has(m[1])) {
      if (m[2]) return ['redirect', await pay(m[1], m[2] === 'ok')];
      const p = sessions.get(m[1]).form.line_items[0].price_data;
      return ['html', `<!doctype html><meta name=viewport content="width=device-width"><title>Pretend payment page</title><body style="font:16px system-ui;max-width:420px;margin:60px auto;padding:0 16px"><h1>Pretend payment page</h1><p>For tests only. This is not Stripe and no money moves.</p><p><b>${(p.product_data?.name ?? products.get(p.product)).replace(/</g, '&lt;')}</b><br>${(Number(p.unit_amount) / 100).toFixed(2)} ${p.currency.toUpperCase()}</p><form method=post action="${base}/pretend-stripe/pay/${m[1]}/ok"><button id=ok>Pay</button></form><form method=post action="${base}/pretend-stripe/pay/${m[1]}/no"><button id=no>Card is declined</button></form>`];
    }
    return [404, { error: { message: 'Not in the local backend' } }];
  }

  /* ---------------------------------------------------------------- http */
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, base);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization, apikey, content-type, prefer, x-client-info, accept-profile, content-profile, x-supabase-api-version, range', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    if (req.method === 'OPTIONS') return res.writeHead(200, cors).end();
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString();
    const token = String(req.headers.authorization ?? '').replace(/^Bearer /i, '');
    const [, area, v, ...restPath] = url.pathname.split('/');
    let out;
    try {
      if (area === 'functions') {
        const handler = { 'stripe-billing': handleBilling, 'stripe-webhook': handleWebhook }[restPath[0]];
        const r = await handler(new Request(url, { method: req.method, headers: req.headers, body: raw || undefined }), (n) => env[n]);
        return res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json' }).end(await r.text());
      }
      if (area === 'pretend-mail') out = [200, outbox];
      else if (area === 'pretend-stripe') out = await pretendStripe(req, [v, ...restPath].join('/'), raw);
      else {
        const body = raw ? JSON.parse(raw) : {};
        if (area === 'auth') out = await auth(req, restPath.join('/'), url.searchParams, body, token, req.headers.apikey);
        else if (area === 'rest') out = await rest(req, restPath.join('/'), url.searchParams, body, token, req.headers.apikey);
        else out = [404, { message: 'Not found' }];
      }
    } catch (e) {
      console.error(e);
      out = [500, { message: e.message }];
    }
    if (out[0] === 'redirect') return res.writeHead(303, { Location: out[1] }).end();
    if (out[0] === 'html') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(out[1]);
    res.writeHead(out[0], { ...cors, 'Content-Type': 'application/json' }).end(out[0] === 204 ? undefined : JSON.stringify(out[1]));
  });
  await new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', ok));
  return {
    base, admin, env, send, subs, sessions, pay, subObject, invoice, events, webhooks, outbox, mailBroken,
    async stop() {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
      await pool.end();
      await admin.end();
      await db.stop();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startBackend({ port: Number(process.env.PORT ?? 54321), payments: process.env.PAYMENTS === '1' });
  console.log(`Local backend ready: ${s.base}`);
}

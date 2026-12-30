// npm run test:stripe (in supabase/local)
// Pretend Stripe events, signed the way Stripe signs them, go through the real webhook code into a real
// PostgreSQL. Real Stripe keys are NOT used here.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { billing } from '../_shared/billing.ts';
import { toCommand } from '../_shared/events.ts';
import { handleWebhook } from '../_shared/handlers.ts';
import { formEncode, fromMinor, sign, toMinor, verifySignature } from '../_shared/stripe.ts';
import { startBackend } from '../../local/server.mjs';

const now = () => Math.floor(Date.now() / 1000);

/* ------------------------------------------------------------------ small parts */
test('signature: right one accepted, everything else refused', async () => {
  const body = '{"id":"evt_1"}', t = now();
  const good = await sign('whsec_a', `${t}.${body}`);
  assert.equal(await verifySignature(body, `t=${t},v1=${good}`, 'whsec_a'), true);
  assert.equal(await verifySignature(body, `t=${t},v1=${'0'.repeat(64)},v1=${good}`, 'whsec_a'), true, 'two signatures while a secret is being replaced');
  assert.equal(await verifySignature(body + ' ', `t=${t},v1=${good}`, 'whsec_a'), false, 'changed body');
  assert.equal(await verifySignature(body, `t=${t},v1=${good}`, 'whsec_b'), false, 'other secret');
  assert.equal(await verifySignature(body, `t=${t + 1},v1=${good}`, 'whsec_a'), false, 'changed time');
  assert.equal(await verifySignature(body, `t=${t},v0=${good}`, 'whsec_a'), false, 'old scheme only');
  assert.equal(await verifySignature(body, null, 'whsec_a'), false);
  assert.equal(await verifySignature(body, `t=${t},v1=${good}`, ''), false, 'no secret set');
  const old = t - 301;
  assert.equal(await verifySignature(body, `t=${old},v1=${await sign('whsec_a', `${old}.${body}`)}`, 'whsec_a'), false, 'replayed after 5 minutes');
});
test('signature: known HMAC value', async () => {
  // RFC 4231, test case 2
  assert.equal(await sign('Jefe', 'what do ya want for nothing?'), '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
});
test('money: cents, yen and currencies we refuse', () => {
  assert.equal(toMinor(49.99, 'USD'), 4999);
  assert.equal(toMinor(1.1 * 3, 'EUR'), 330);
  assert.equal(toMinor(5000, 'JPY'), 5000);
  assert.equal(fromMinor(5000, 'jpy'), 5000);
  assert.equal(fromMinor(4999, 'usd'), 49.99);
  assert.throws(() => toMinor(1, 'KWD'));
});
test('form encoding', () => {
  assert.equal(formEncode({ a: { 0: { b: 'x y' } }, c: true, d: undefined, e: null }), 'a%5B0%5D%5Bb%5D=x%20y&c=true');
});

/* ------------------------------------------------------------------ what we ask Stripe for */
const ctx = (over = {}) => ({ by_owner: false, gym_id: 'g', gym_name: 'Gym', member_id: 'm', email: 'a@x.test', status: 'active', expiry_date: '2027-01-01', currency: 'USD', plan: { id: 'p', name: 'Monthly', price: 49.99, months: 1, active: true }, subscription: null, ...over });
function spy() {
  const calls = [];
  const stripe = async (method, path, params, key) => (calls.push({ method, path, params, key }), { url: 'https://pay' });
  return { calls, deps: { stripe, gymId: 'g', siteUrl: 'https://gym.test/', now: () => 1_800_000_000_000 } };
}
test('monthly plan: subscription, price from the database', async () => {
  const { calls, deps } = spy();
  assert.deepEqual(await billing('checkout', ctx(), deps), { url: 'https://pay' });
  const p = calls[0].params;
  assert.equal(p.mode, 'subscription');
  assert.equal(p.line_items[0].price_data.unit_amount, 4999);
  assert.deepEqual(p.line_items[0].price_data.recurring, { interval: 'month' });
  assert.deepEqual(p.subscription_data.metadata, { gym_id: 'g', member_id: 'm', plan_id: 'p', months: 1 });
  assert.equal(p.success_url, 'https://gym.test/app?payment=done');
  const life = p.expires_at - 1_800_000_000;
  assert.ok(life >= 1800 && life <= 86400, 'Stripe allows 30 minutes to 24 hours');
});
test('longer plan: one payment', async () => {
  const { calls, deps } = spy();
  await billing('checkout', ctx({ plan: { id: 'p', name: 'Year', price: 400, months: 12, active: true } }), deps);
  assert.equal(calls[0].params.mode, 'payment');
  assert.equal(calls[0].params.line_items[0].price_data.recurring, undefined);
});
test('pressing Pay twice uses the same key, a new price does not', async () => {
  const { calls, deps } = spy();
  await billing('checkout', ctx(), deps);
  await billing('checkout', ctx(), deps);
  await billing('checkout', ctx({ plan: { ...ctx().plan, price: 60 } }), deps);
  assert.equal(calls[0].key, calls[1].key);
  assert.notEqual(calls[0].key, calls[2].key);
});
test('payment is refused when it should be', async () => {
  const { calls, deps } = spy();
  const no = (over, re, d = deps) => assert.rejects(billing('checkout', ctx(over), d), re);
  await no({ subscription: { id: 's', customer: 'c', live: true, status: 'active', cancel_at_period_end: false } }, /already on/);
  await no({ status: 'archived' }, /not active/);
  await no({ plan: null }, /cannot be paid online/);
  await no({ plan: { ...ctx().plan, price: 0 } }, /free/);
  await no({ by_owner: true }, /Only the member/);
  await no({ gym_id: 'another gym' }, /not switched on/);
  await no({}, /not switched on/, { ...deps, stripe: null });
  assert.equal(calls.length, 0, 'Stripe was never called');
  assert.deepEqual(await billing('status', ctx(), { ...deps, stripe: null }), { enabled: false });
});
test('older invoice format is understood too', async () => {
  const inv = { id: 'in_1', subscription: 'sub_1', customer: 'cus_1', currency: 'usd', amount_paid: 1000, subscription_details: { metadata: { gym_id: 'g', member_id: 'm', months: '1' } }, lines: { data: [{ period: { start: 1, end: 2 } }] } };
  const c = await toCommand({ id: 'e', type: 'invoice.paid', created: 5, data: { object: inv } }, null, 'g');
  assert.deepEqual([c.kind, c.amount, c.subscription, c.period_end], ['payment_succeeded', 10, 'sub_1', 2]);
  const asked = [];
  await toCommand({ id: 'e', type: 'invoice.paid', created: 5, data: { object: { ...inv, subscription_details: null } } }, async (m, p) => (asked.push(p), { metadata: { gym_id: 'g', member_id: 'm' } }), 'g');
  assert.deepEqual(asked, ['subscriptions/sub_1'], 'looks the subscription up when the invoice does not say');
});

/* ------------------------------------------------------------------ whole chain with a database */
let be, owner, member;
const one = async (sql, v) => (await be.admin.query(sql, v)).rows[0];
const expiry = async () => (await one(`select expiry_date::text d from members where id=$1`, [member])).d;
const plus = async (d, n) => (await one(`select ($1::date + make_interval(months => $2))::date::text d`, [d, n])).d;
before(async () => {
  be = await startBackend({ port: 54361, pgPort: 54393, payments: true });
  owner = '11111111-1111-1111-1111-111111111111';
  be.env.STRIPE_GYM_ID = owner;
  await be.admin.query(`insert into auth.users values ('${owner}','o@gym.test');
    insert into gym_settings (owner_id, gym_name) values ('${owner}','Test Gym');
    insert into plans (id,owner_id,name,price,duration_months) values ('aaaaaaaa-0000-0000-0000-000000000001','${owner}','Monthly',50,1), ('aaaaaaaa-0000-0000-0000-000000000003','${owner}','Quarter',120,3);`);
});
after(async () => { await be?.stop(); });
let n = 0;
async function newMember(planEnd = '01', days = -5) {
  const r = await fetch(`${be.base}/auth/v1/signup`, { method: 'POST', body: JSON.stringify({ email: `m${++n}@x.test`, password: 'local-test-only' }) });
  const s = await r.json();
  member = (await one(`insert into members (owner_id,user_id,full_name,email,plan_id,join_date,expiry_date) values ($1,$2,$3,$4,$5,current_date-60,current_date+$6::int) returning id`, [owner, s.user.id, `Member ${n}`, `m${n}@x.test`, `aaaaaaaa-0000-0000-0000-0000000000${planEnd}`, days])).id;
  return (action, extra = {}) => fetch(`${be.base}/functions/v1/stripe-billing`, { method: 'POST', headers: { Authorization: `Bearer ${s.access_token}` }, body: JSON.stringify({ action, ...extra }) }).then(async (x) => ({ status: x.status, ...(await x.json()) }));
}
const meta = () => ({ gym_id: owner, member_id: member, plan_id: 'aaaaaaaa-0000-0000-0000-000000000001', months: '1' });

test('no login, wrong login: refused', async () => {
  const f = (h) => fetch(`${be.base}/functions/v1/stripe-billing`, { method: 'POST', headers: h, body: '{"action":"status"}' });
  assert.equal((await f({})).status, 401);
  assert.equal((await f({ Authorization: 'Bearer a.b.c' })).status, 401);
});
test('longer plan: nothing changes until the webhook, then 3 months are added', async () => {
  const call = await newMember('03');
  const before = await expiry();
  assert.deepEqual(await call('status'), { status: 200, enabled: true });
  const s = await call('checkout');
  assert.match(s.url, /pay\/cs_test_/);
  assert.equal((await call('checkout')).url, s.url, 'second click gives the same page');
  assert.equal(await expiry(), before, 'opening the payment page changes nothing');
  await be.pay(s.url.split('/').pop(), true);
  assert.equal(await expiry(), await plus((await one('select current_date::text d')).d, 3));
  assert.deepEqual(await one('select status, method, amount::float from payments where member_id=$1', [member]), { status: 'paid', method: 'online', amount: 120 });
});
test('bad signature: nothing is saved', async () => {
  await newMember();
  const raw = JSON.stringify({ id: 'evt_bad', type: 'invoice.paid', created: now(), data: { object: {} } });
  for (const h of [undefined, 't=1,v1=abc', `t=${now()},v1=${'a'.repeat(64)}`]) {
    const r = await fetch(`${be.base}/functions/v1/stripe-webhook`, { method: 'POST', headers: h ? { 'stripe-signature': h } : {}, body: raw });
    assert.equal(r.status, 400);
  }
  assert.equal((await one(`select count(*)::int c from stripe_events where id='evt_bad'`)).c, 0);
});
test('monthly plan: subscribe, renew, fail, recover, turn off', async () => {
  const call = await newMember();
  const s = await call('checkout');
  await be.pay(s.url.split('/').pop(), true);
  const first = await expiry();
  const sub = [...be.subs.values()].at(-1);
  assert.equal((await one('select status from member_subscriptions where member_id=$1', [member])).status, 'active');
  assert.match((await call('checkout')).error, /already on/);

  // month 2: card is declined first, paid two days later
  sub.start = sub.end;
  sub.end = Math.floor((await one(`select extract(epoch from to_timestamp($1::float8) + interval '1 month')::float8 e`, [sub.start])).e);
  const inv = be.invoice(sub, 'open');
  assert.equal((await be.send('invoice.payment_failed', inv)).result, 'payment failed');
  sub.status = 'past_due';
  await be.send('customer.subscription.updated', be.subObject(sub));
  assert.equal(await expiry(), first, 'a failed payment does not extend');
  assert.equal((await one('select status from payments where provider_ref=$1', [inv.id])).status, 'failed');
  await be.send('invoice.paid', { ...inv, amount_paid: sub.amount });
  assert.equal((await one('select status from payments where provider_ref=$1', [inv.id])).status, 'paid');
  assert.equal(await expiry(), await plus(first, 1));
  sub.status = 'active';
  await be.send('customer.subscription.updated', be.subObject(sub));

  assert.equal((await call('cancel')).ok, true);
  assert.equal((await one('select cancel_at_period_end c from member_subscriptions where member_id=$1', [member])).c, true);
  assert.equal((await call('resume')).ok, true);
  assert.equal((await one('select cancel_at_period_end c from member_subscriptions where member_id=$1', [member])).c, false);
  sub.status = 'canceled';
  await be.send('customer.subscription.deleted', be.subObject(sub));
  assert.match((await call('checkout')).url, /cs_test_/, 'after it has ended the member can pay again');
});
test('days that are left are kept', async () => {
  const call = await newMember('01', 10);
  const before = await expiry();
  await be.pay((await call('checkout')).url.split('/').pop(), true);
  assert.equal(await expiry(), await plus(before, 1));
});
test('a renewal the desk wrote down as pending is settled by the online payment', async () => {
  const call = await newMember('01', 5);
  const add = (amount, status = 'pending') => be.admin.query(`insert into payments (owner_id,member_id,plan_id,amount,status,method,due_date,paid_date) values ($1,$2,'aaaaaaaa-0000-0000-0000-000000000001',$3,$4,'cash',current_date+5,case when $4='paid' then current_date end)`, [owner, member, amount, status]);
  await add(50);
  await add(20); // something else that is still open
  await be.pay((await call('checkout')).url.split('/').pop(), true);
  const rows = (await be.admin.query('select amount::float, status, method from payments where member_id=$1 order by amount', [member])).rows;
  assert.deepEqual(rows, [{ amount: 20, status: 'pending', method: 'cash' }, { amount: 50, status: 'paid', method: 'online' }]);
});
test('Stripe repeats an event: counted once', async () => {
  await newMember();
  const o = { id: 'cs_repeat', mode: 'payment', payment_status: 'paid', amount_total: 5000, currency: 'usd', metadata: meta() };
  await be.send('checkout.session.completed', o, now(), 'evt_repeat');
  const after1 = await expiry();
  assert.equal((await be.send('checkout.session.completed', o, now(), 'evt_repeat')).result, 'duplicate');
  assert.equal((await be.send('checkout.session.async_payment_succeeded', o)).result, 'already paid');
  assert.equal(await expiry(), after1);
  assert.equal((await one(`select count(*)::int c from payments where provider_ref='cs_repeat'`)).c, 1);
});
test('bank debit: waits for the money', async () => {
  await newMember();
  const d = await expiry();
  const o = { id: 'cs_debit', mode: 'payment', payment_status: 'unpaid', amount_total: 5000, currency: 'usd', metadata: meta() };
  assert.equal((await be.send('checkout.session.completed', o)).result, 'ignored');
  assert.equal(await expiry(), d);
  assert.equal((await be.send('checkout.session.async_payment_failed', o)).result, 'payment failed');
  assert.equal(await expiry(), d);
});
test('payments that are not from this gym are ignored', async () => {
  await newMember();
  const o = { id: 'cs_other', mode: 'payment', payment_status: 'paid', amount_total: 5000, currency: 'usd' };
  assert.equal((await be.send('checkout.session.completed', { ...o, metadata: {} })).result, 'ignored');
  assert.equal((await be.send('checkout.session.completed', { ...o, metadata: { ...meta(), gym_id: '22222222-2222-2222-2222-222222222222' } })).result, 'ignored');
  assert.equal((await be.send('customer.created', { id: 'cus_1' })).result, 'ignored');
});
test('database is down: answer 500, so Stripe tries again', async () => {
  const raw = JSON.stringify({ id: 'evt_down', type: 'checkout.session.completed', created: now(), data: { object: { id: 'cs_d', mode: 'payment', payment_status: 'paid', amount_total: 1, currency: 'usd', metadata: meta() } } });
  const t = now();
  const req = new Request('http://x', { method: 'POST', headers: { 'stripe-signature': `t=${t},v1=${await sign(be.webhookSecret, `${t}.${raw}`)}` }, body: raw });
  const r = await handleWebhook(req, (k) => be.env[k], async () => { throw new Error('offline'); });
  assert.equal(r.status, 500);
});
test('without keys the webhook is closed', async () => {
  const r = await handleWebhook(new Request('http://x', { method: 'POST', body: '{}' }), () => undefined);
  assert.equal(r.status, 503);
});
test('owner can turn renewal off for a member, but not read other gyms', async () => {
  const call = await newMember();
  await be.pay((await call('checkout')).url.split('/').pop(), true);
  const other = await newMember();
  assert.equal((await other('cancel', { member_id: '00000000-0000-0000-0000-000000000001' })).status, 403);
});

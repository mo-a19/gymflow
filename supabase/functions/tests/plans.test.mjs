// Buying a GymFlow plan: website -> pretend Stripe -> webhook -> database -> "account ready" email -> login.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startBackend } from '../../local/server.mjs';
import { SITE_PLANS } from '../_shared/site-plans.ts';

let be;
before(async () => { be = await startBackend({ port: 54371, pgPort: 54397, payments: true }); await be.admin.query(`insert into auth.users values ('11111111-1111-1111-1111-111111111111','site@gym.test'); insert into gym_settings (owner_id) values ('11111111-1111-1111-1111-111111111111')`); });
after(() => be.stop());
const call = async (body, token) => { const r = await fetch(`${be.base}/functions/v1/stripe-billing`, { method: 'POST', headers: { Origin: 'http://localhost:5199', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const buy = (over = {}) => call({ action: 'plan_checkout', plan: 'starter', email: 'Bo@Gym.test', gym_name: 'Bay Gym', owner_name: 'Bo', ...over });
const id = (url) => url.split('/').pop();
const row = async (mail) => (await be.admin.query('select * from gym_subscriptions where email=$1 order by created_at desc', [mail])).rows[0];
const token = (mail) => new URLSearchParams(mail.link.split('#')[1]).get('access_token');

test('wrong orders are refused before Stripe', async () => {
  assert.match((await buy({ plan: 'free' })).error, /Choose a plan/);
  assert.match((await buy({ email: 'x' })).error, /valid email/);
  assert.match((await buy({ gym_name: ' ' })).error, /gym name/);
  assert.match((await buy({ email: 'site@gym.test' })).error, /already has a GymFlow plan/);
  assert.equal(be.sessions.size, 0);
  for (const action of ['plan_change', 'plan_portal', 'checkout']) assert.equal((await call({ action })).status, 401);
});
test('price comes from our list, pressing twice gives one payment page', async () => {
  const [a, b] = [await buy({ price: 1, unit_amount: 1 }), await buy()];
  assert.equal(a.url, b.url);
  const f = be.sessions.get(id(a.url)).form;
  assert.equal(Number(f.line_items[0].price_data.unit_amount), 1900);
  assert.equal(f.line_items[0].price_data.product, 'gymflow_starter');
  assert.equal(f.customer_email, 'bo@gym.test');
  assert.deepEqual(await call({ action: 'plan_status' }), { status: 200, enabled: true, test: true });
});
test('a refused card gives no account and no email', async () => {
  const { url } = await buy({ email: 'no@x.test' });
  await be.pay(id(url), false);
  assert.equal(await row('no@x.test'), undefined);
  assert.equal(be.outbox.length, 0);
});
test('paid, but the email fails: the payment is kept and the email goes out on the next try', async () => {
  be.mailBroken.on = true;
  await be.pay(id((await buy()).url), true);
  assert.equal(be.outbox.length, 0);
  assert.ok((await row('bo@gym.test')).paid_at);
  assert.equal((await row('bo@gym.test')).ready_email_at, null);
  be.mailBroken.on = false;
  const ev = [...be.events.values()].find((e) => e.type === 'invoice.paid');
  const again = await be.send(ev.type, ev.data.object, ev.created, ev.id);
  assert.equal(again.status, 200);
  assert.deepEqual(be.outbox.map((m) => [m.kind, m.to]), [['invite', 'bo@gym.test']]);
  assert.match(be.outbox[0].link, /^http:\/\/localhost:5199\/welcome#/);
  await be.send(ev.type, ev.data.object, ev.created, ev.id);
  assert.equal(be.outbox.length, 1, 'only one email');
});
test('changing the plan, a refused card, and the card page', async () => {
  const t = token(be.outbox[0]);
  const sub = be.subs.get((await row('bo@gym.test')).subscription_id);
  assert.match((await call({ action: 'plan_change', plan: 'starter' }, t)).error, /already have this plan/);
  sub.cardRefused = true;
  assert.match((await call({ action: 'plan_change', plan: 'studio' }, t)).error, /card was refused/);
  assert.equal((await row('bo@gym.test')).plan, 'starter');
  sub.cardRefused = false;
  assert.equal((await call({ action: 'plan_change', plan: 'studio' }, t)).ok, true);
  const r = await row('bo@gym.test');
  assert.deepEqual([r.plan, r.member_limit, r.has_classes, sub.amount], ['studio', 500, true, 4900]);
  assert.match((await call({ action: 'plan_portal' }, t)).url, /portal=pretend/);
  assert.equal((await call({ action: 'plan_portal' }, 'wrong')).status, 401);
  assert.match((await buy()).error, /already has a GymFlow plan/);
});
test('somebody who already has a login gets a link that logs them in', async () => {
  await be.admin.query(`insert into auth.users values ('22222222-2222-2222-2222-222222222222','old@x.test')`);
  await be.pay(id((await buy({ email: 'old@x.test', plan: 'club' })).url), true);
  const m = be.outbox.at(-1);
  assert.deepEqual([m.kind, m.to], ['magiclink', 'old@x.test']);
  assert.match(m.link, /\/app#/);
  assert.equal((await row('old@x.test')).member_limit, null);
});
test('gym memberships are not mixed up with GymFlow plans', async () => {
  const before = (await be.admin.query('select count(*)::int n from gym_subscriptions')).rows[0].n;
  const r = await be.send('customer.subscription.updated', { id: 'sub_other', status: 'active', customer: 'c', metadata: {}, items: { data: [] } });
  assert.equal(r.result, 'ignored');
  assert.equal((await be.admin.query('select count(*)::int n from gym_subscriptions')).rows[0].n, before);
});
test('the plan list is sane', () => {
  assert.deepEqual(SITE_PLANS.map((p) => p.price), [19, 49, 99]);
});

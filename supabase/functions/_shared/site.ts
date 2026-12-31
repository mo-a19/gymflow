// Buying GymFlow itself: a gym owner chooses a plan on the website, pays on Stripe, and then gets the
// "your account is ready" email. Card numbers never touch our code.
import { UserError } from './billing.ts';
import { sitePlan, type SitePlan } from './site-plans.ts';
import { sign, toMinor, type Json, type StripeCall } from './stripe.ts';

const CURRENCY = 'USD';
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const text = (x: unknown, max: number) => String(x ?? '').trim().slice(0, max);

export interface SiteDeps {
  stripe: StripeCall | null;
  siteUrl: string | undefined;
  prepare: () => Promise<void>;
  /** ok | has_plan | other_gym */
  check: (email: string) => Promise<string>;
  /** The plan of the person who is logged in. Throws when there is none. */
  context: () => Promise<{ subscription: string; customer: string | null; plan: string; active: boolean; members: number; has_classes: boolean }>;
  testMode?: boolean;
  now?: () => number;
}

/** The three plans are three products in Stripe, with fixed names. Made the first time they are needed. */
async function product(stripe: StripeCall, plan: SitePlan): Promise<string> {
  const id = `gymflow_${plan.id}`;
  try {
    await stripe('GET', `products/${id}`);
  } catch (e) {
    if ((e as { stripeStatus?: number }).stripeStatus !== 404) throw e;
    await stripe('POST', 'products', { id, name: `GymFlow ${plan.name}` }, `gymflow-product-${id}-${Math.floor(Date.now() / 60_000)}`);
  }
  return id;
}
const priceData = (plan: SitePlan, productId: string) => ({ currency: CURRENCY.toLowerCase(), unit_amount: toMinor(plan.price, CURRENCY), product: productId, recurring: { interval: 'month' } });

export async function siteBilling(input: Json, deps: SiteDeps): Promise<Json> {
  const on = Boolean(deps.stripe && deps.siteUrl);
  if (input.action === 'plan_status') return { enabled: on, test: Boolean(on && deps.testMode) };
  if (!on) throw new UserError('Online payment is not switched on yet. Please try again later.');
  const stripe = deps.stripe!;
  const site = deps.siteUrl!.replace(/\/+$/, '');

  if (input.action === 'plan_checkout') {
    const plan = sitePlan(input.plan);
    if (!plan) throw new UserError('Choose a plan first.');
    const email = text(input.email, 200).toLowerCase();
    const gym = text(input.gym_name, 80);
    const name = text(input.owner_name, 80);
    if (!EMAIL.test(email)) throw new UserError('Enter a valid email address.');
    if (!gym || !name) throw new UserError('Fill in the gym name and your name.');
    const answer = await deps.check(email);
    if (answer === 'has_plan') throw new UserError('This email address already has a GymFlow plan. Log in instead.');
    if (answer === 'other_gym') throw new UserError('This email address is already used for a login in another gym. Use another one.');

    await deps.prepare();
    const metadata = { gymflow_plan: plan.id, email, gym_name: gym, owner_name: name, site };
    const params = {
      mode: 'subscription',
      customer_email: email,
      line_items: { 0: { quantity: 1, price_data: priceData(plan, await product(stripe, plan)) } },
      metadata,
      subscription_data: { metadata },
      // This page only says "check your email". Nothing is switched on by opening it.
      success_url: `${site}/start?paid=1`,
      cancel_url: `${site}/start?plan=${plan.id}`,
    };
    const now = Math.floor((deps.now?.() ?? Date.now()) / 1000);
    const hour = Math.floor(now / 3600);
    // Pressing the button twice gives the same payment page and not two charges.
    const key = (await sign('gymflow-plan', JSON.stringify([params, hour]))).slice(0, 40);
    const session = await stripe('POST', 'checkout/sessions', { ...params, expires_at: (hour + 1) * 3600 + 1860 }, `gymflow-plan-${key}`);
    if (!session.url) throw new UserError('This payment is already finished. Check your email for the link to your account.');
    return { url: session.url };
  }

  const mine = await deps.context();
  if (input.action === 'plan_portal') {
    if (!mine.customer) throw new UserError('There is nothing to manage yet.');
    await deps.prepare();
    const session = await stripe('POST', 'billing_portal/sessions', { customer: mine.customer, configuration: await portal(stripe), return_url: `${site}/app/settings?tab=plan` });
    return { url: session.url };
  }
  if (input.action === 'plan_change') {
    const plan = sitePlan(input.plan);
    if (!plan) throw new UserError('Choose a plan first.');
    if (!mine.active) throw new UserError('Your plan has ended. Buy a new one to go on.');
    if (plan.id === mine.plan) throw new UserError('You already have this plan.');
    if (plan.memberLimit !== null && mine.members > plan.memberLimit) throw new UserError(`${plan.name} includes up to ${plan.memberLimit} members and you have ${mine.members}. Archive some members first.`);
    await deps.prepare();
    const path = `subscriptions/${encodeURIComponent(mine.subscription)}`;
    const now = await stripe('GET', path);
    const item = now.items?.data?.[0]?.id;
    try {
      await stripe('POST', path, {
        items: { 0: { id: item, price_data: priceData(plan, await product(stripe, plan)) } },
        metadata: { gymflow_plan: plan.id },
        // The difference is paid at once. When the card is refused, nothing changes.
        proration_behavior: 'always_invoice',
        payment_behavior: 'error_if_incomplete',
      });
    } catch (e) {
      if ((e as { stripeStatus?: number }).stripeStatus === 402) throw new UserError('Your card was refused, so your plan did not change. Update your card and try again.');
      throw e;
    }
    return { ok: true };
  }
  throw new UserError('Unknown action.');
}

/** Stripe's own page for cards, invoices and cancelling. We make its settings once. */
async function portal(stripe: StripeCall): Promise<string> {
  const all = (await stripe('GET', 'billing_portal/configurations', { active: true, limit: 100 })).data as { id: string; metadata?: Json }[];
  const ours = all.find((c) => c.metadata?.gymflow === 'plans');
  if (ours) return ours.id;
  return (await stripe('POST', 'billing_portal/configurations', {
    metadata: { gymflow: 'plans' },
    business_profile: { headline: 'Your GymFlow plan' },
    features: { payment_method_update: { enabled: true }, invoice_history: { enabled: true }, subscription_cancel: { enabled: true, mode: 'at_period_end' } },
  }, `gymflow-portal-${Math.floor(Date.now() / 60_000)}`)).id;
}

/** Turns a checked Stripe event into the message for apply_gymflow_plan_event(). null = not about a GymFlow plan. */
export async function toPlanCommand(event: Json, stripe: StripeCall): Promise<Json | null> {
  const o = event.data?.object ?? {};
  const id = (x: unknown): string | null => (typeof x === 'string' ? x : ((x as Json | null)?.id ?? null));
  let meta: Json | undefined, more: Json;
  if (event.type === 'invoice.paid') {
    const parent = o.parent?.subscription_details;
    const subscription = id(parent?.subscription ?? o.subscription);
    if (!subscription) return null;
    meta = parent?.metadata ?? o.subscription_details?.metadata;
    if (!meta) meta = (await stripe('GET', `subscriptions/${encodeURIComponent(subscription)}`)).metadata;
    const ends = ((o.lines?.data ?? []) as Json[]).map((l) => Number(l.period?.end) || 0);
    more = { kind: 'paid', subscription, period_end: Math.max(0, ...ends) || null };
  } else if (/^customer\.subscription\.(created|updated|deleted)$/.test(event.type)) {
    meta = o.metadata;
    more = {
      kind: 'subscription', subscription: o.id, status: String(o.status),
      period_end: o.items?.data?.[0]?.current_period_end ?? o.current_period_end ?? null,
      cancel_at_period_end: Boolean(o.cancel_at_period_end || o.cancel_at),
    };
  } else return null;
  const plan = sitePlan(meta?.gymflow_plan);
  if (!plan || !meta?.email) return null;
  return {
    id: String(event.id), created: Number(event.created), ...more, customer: id(o.customer),
    email: meta.email, gym_name: meta.gym_name ?? '', owner_name: meta.owner_name ?? '', site: meta.site ?? '',
    plan: plan.id, plan_name: plan.name, price: plan.price, member_limit: plan.memberLimit, has_classes: plan.classes,
  };
}

/** "Your account is ready". Supabase sends it with the website's own email settings.
 *  New person: a link to choose a password. Somebody who already has a login: a link that logs them in. */
export async function sendReadyEmail(auth: (path: string, body: Json) => Promise<{ status: number; body: Json | null }>, email: string, site: string): Promise<void> {
  const to = (page: string) => `?redirect_to=${encodeURIComponent(site + page)}`;
  const invited = await auth(`invite${to('/welcome')}`, { email });
  if (invited.status < 300) return;
  const code = invited.body?.error_code ?? invited.body?.code;
  if (code !== 'email_exists' && code !== 'user_already_exists') throw new Error(`Email not sent: ${invited.status} ${code ?? ''}`);
  const link = await auth(`otp${to('/app')}`, { email, create_user: false });
  if (link.status >= 300) throw new Error(`Email not sent: ${link.status} ${link.body?.error_code ?? ''}`);
}

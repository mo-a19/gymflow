// What a member (or the owner, for turning renewal off) may do with Stripe.
// Prices, currency and member always come from the database, never from the browser.
import { toMinor, type Json, type StripeCall } from './stripe.ts';

export interface BillingContext {
  by_owner: boolean;
  gym_id: string;
  /** The database says this gym is the one that uses the Stripe account. */
  takes_payments?: boolean;
  gym_name: string | null;
  member_id: string;
  email: string;
  status: string;
  expiry_date: string;
  currency: string;
  plan: { id: string; name: string; price: number; months: number; active: boolean } | null;
  subscription: { id: string; customer: string | null; live: boolean; status: string; cancel_at_period_end: boolean } | null;
}
/** A problem we can show to the person as it is. */
export class UserError extends Error {}

export interface Deps {
  stripe: StripeCall | null;
  /** Only this gym takes money on this Stripe account. Not set: the first gym of this website. */
  gymId?: string;
  siteUrl: string | undefined;
  /** Makes sure Stripe can tell us about payments. Runs before anything that changes money. */
  prepare?: () => Promise<void>;
  now?: () => number;
}

/** Automatic renewal is for monthly plans. Longer plans are one payment for the whole term. */
export const renews = (months: number) => months === 1;

export async function billing(action: string, ctx: BillingContext, deps: Deps): Promise<Json> {
  const on = Boolean(deps.stripe && deps.siteUrl && (deps.gymId ? deps.gymId === ctx.gym_id : ctx.takes_payments));
  if (action === 'status') return { enabled: on };
  if (!on) throw new UserError('Online payment is not switched on for this gym. Please pay at the front desk.');
  const stripe = deps.stripe!;

  if (action === 'checkout') {
    if (ctx.by_owner) throw new UserError('Only the member can pay online.');
    if (ctx.status !== 'active') throw new UserError('This membership is not active. Please talk to the front desk.');
    const plan = ctx.plan;
    if (!plan || !plan.active) throw new UserError('Your plan cannot be paid online. Please talk to the front desk.');
    if (ctx.subscription?.live) throw new UserError('Automatic renewal is already on. You do not need to pay again.');
    const minor = toMinor(Number(plan.price), ctx.currency);
    if (minor <= 0) throw new UserError('This plan is free. There is nothing to pay.');

    await deps.prepare?.();
    const monthly = renews(plan.months);
    const metadata = { gym_id: ctx.gym_id, member_id: ctx.member_id, plan_id: plan.id, months: plan.months };
    const now = Math.floor((deps.now?.() ?? Date.now()) / 1000);
    const hour = Math.floor(now / 3600);
    const site = deps.siteUrl!.replace(/\/+$/, '');
    const customer = ctx.subscription?.customer;
    const open = (known: boolean) => stripe(
      'POST',
      'checkout/sessions',
      {
        mode: monthly ? 'subscription' : 'payment',
        ...(known ? { customer } : { customer_email: ctx.email }),
        client_reference_id: ctx.member_id,
        line_items: {
          0: {
            quantity: 1,
            price_data: {
              currency: ctx.currency.toLowerCase(),
              unit_amount: minor,
              product_data: { name: `${ctx.gym_name ?? 'Gym'}: ${plan.name}` },
              ...(monthly ? { recurring: { interval: 'month' } } : {}),
            },
          },
        },
        metadata,
        ...(monthly ? { subscription_data: { metadata } } : { payment_intent_data: { metadata } }),
        // The return page only says "we are waiting for Stripe". It never activates anything.
        success_url: `${site}/app?payment=done`,
        cancel_url: `${site}/app?payment=cancelled`,
        expires_at: (hour + 1) * 3600 + 1860,
      },
      // Pressing the button twice, or in two tabs, gives the same payment page and not two charges.
      `gymflow-${ctx.member_id}-${plan.id}-${minor}-${ctx.currency}-${ctx.expiry_date}-${ctx.subscription?.id ?? 'new'}-${site}-${known ? 'known' : 'email'}-${hour}`,
    );
    // Test mode and live mode have separate customers. After a change of key the old one is unknown: start fresh.
    const session = await open(Boolean(customer)).catch((e) => {
      if (customer && (e as { param?: string }).param === 'customer') return open(false);
      throw e;
    });
    if (!session.url) throw new UserError('This payment is already finished or closed. Refresh the page in a minute.');
    return { url: session.url };
  }

  if (action === 'cancel' || action === 'resume') {
    if (!ctx.subscription?.live) throw new UserError('Automatic renewal is not on.');
    if (action === 'resume' && ctx.by_owner) throw new UserError('Only the member can turn automatic renewal on.');
    await deps.prepare?.();
    const stop = action === 'cancel';
    await stripe('POST', `subscriptions/${encodeURIComponent(ctx.subscription.id)}`, { cancel_at_period_end: stop });
    // The database changes when Stripe sends the event, a moment later.
    return { ok: true };
  }
  throw new UserError('Unknown action.');
}

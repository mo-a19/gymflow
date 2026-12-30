// Turns a verified Stripe event into the small message that apply_stripe_event() in the database understands.
import { fromMinor, type Json, type StripeCall } from './stripe.ts';

const id = (x: unknown): string | null => (typeof x === 'string' ? x : ((x as Json | null)?.id ?? null));

function target(meta: Json | null | undefined) {
  if (!meta?.gym_id || !meta?.member_id) return null;
  return { gym: String(meta.gym_id), member: String(meta.member_id), plan: meta.plan_id ? String(meta.plan_id) : null, months: Math.max(1, Number(meta.months) || 1) };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** gymId is optional: without it the database looks the member up together with the gym, and unknown pairs change nothing. */
export async function toCommand(event: Json, stripe: StripeCall, gymId?: string): Promise<Json> {
  const base = { id: String(event.id), created: Number(event.created) };
  const ignored = { ...base, kind: 'ignored' };
  const o = event.data?.object ?? {};
  // A payment that is not from GymFlow, or is for another gym, is none of our business.
  const ours = (t: ReturnType<typeof target>) => (t && (gymId ? t.gym === gymId : UUID.test(t.gym) && UUID.test(t.member)) ? t : null);

  switch (event.type) {
    // ---- one payment for a longer plan
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
    case 'checkout.session.async_payment_failed': {
      const t = ours(target(o.metadata));
      if (!t || o.mode !== 'payment') return ignored; // subscriptions are handled by their invoices
      const failed = event.type.endsWith('failed');
      if (!failed && o.payment_status !== 'paid') return ignored; // bank debit still on its way
      return { ...base, ...t, kind: failed ? 'payment_failed' : 'payment_succeeded', ref: o.id, amount: fromMinor(o.amount_total ?? 0, o.currency) };
    }
    // ---- automatic monthly renewal
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const parent = o.parent?.subscription_details; // since 2025-03-31
      const subscription = id(parent?.subscription ?? o.subscription);
      if (!subscription) return ignored;
      let t = target(parent?.metadata ?? o.subscription_details?.metadata);
      if (!t) t = target((await stripe('GET', `subscriptions/${encodeURIComponent(subscription)}`)).metadata);
      t = ours(t);
      if (!t) return ignored;
      const failed = event.type === 'invoice.payment_failed';
      // The line with the latest end is the period this invoice pays for.
      const period = ((o.lines?.data ?? []) as Json[]).map((l) => l.period).filter(Boolean).sort((a, b) => b.end - a.end)[0];
      return {
        ...base, ...t, kind: failed ? 'payment_failed' : 'payment_succeeded', ref: o.id, subscription, customer: id(o.customer),
        amount: fromMinor((failed ? o.amount_due : o.amount_paid) ?? 0, o.currency),
        period_start: period?.start ?? null, period_end: period?.end ?? null,
      };
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const t = ours(target(o.metadata));
      if (!t) return ignored;
      return {
        ...base, ...t, kind: 'subscription', subscription: o.id, customer: id(o.customer), status: String(o.status),
        period_end: o.items?.data?.[0]?.current_period_end ?? o.current_period_end ?? null,
        // Stripe can also stop a subscription on a fixed date. For the member that means the same.
        cancel_at_period_end: Boolean(o.cancel_at_period_end || o.cancel_at),
      };
    }
    default:
      return ignored;
  }
}

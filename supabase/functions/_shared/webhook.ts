// Stripe tells us about payments through a "webhook". We make it ourselves with the Stripe key, so the
// owner has nothing to set up in Stripe and no second secret to copy.
import { same, sign, type StripeCall } from './stripe.ts';

export const EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'invoice.paid',
  'invoice.payment_failed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
];

/** A password in the address, made from a key only our server has. It keeps strangers from making us ask Stripe all day.
 *  It is not made from the Stripe key, so replacing that key does not lock Stripe out. */
const password = (serverKey: string) => sign(serverKey, 'gymflow-webhook');

export async function isOurCall(url: string, serverKey: string): Promise<boolean> {
  return same(new URL(url).searchParams.get('k') ?? '', await password(serverKey));
}

/** Makes the webhook, or repairs it: another address, switched off, or an event missing. Throws when Stripe says no. */
export async function ensureWebhook(stripe: StripeCall, serverKey: string, supabaseUrl: string): Promise<void> {
  const address = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/stripe-webhook`;
  const url = `${address}?k=${await password(serverKey)}`;
  const all = (await stripe('GET', 'webhook_endpoints', { limit: 100 })).data as { id: string; url: string; status: string; enabled_events: string[] }[];
  const ours = all.filter((w) => w.url.split('?')[0] === address);
  const good = (w: (typeof all)[number]) => w.url === url && w.status === 'enabled' && (w.enabled_events.includes('*') || EVENTS.every((e) => w.enabled_events.includes(e)));
  if (ours.some(good)) return;
  if (ours[0]) await stripe('POST', `webhook_endpoints/${encodeURIComponent(ours[0].id)}`, { url, enabled_events: EVENTS, disabled: false });
  // Two members who pay first at the same moment still make only one webhook.
  else await stripe('POST', 'webhook_endpoints', { url, enabled_events: EVENTS, description: 'GymFlow memberships (made by the website)' }, `gymflow-webhook-${(await sign(serverKey, url)).slice(0, 24)}-${Math.floor(Date.now() / 60_000)}`);
}

// The two web endpoints. They only use web standards, so the tests can call them directly.
import { billing, UserError, type BillingContext } from './billing.ts';
import { toCommand } from './events.ts';
import { stripeClient, verifySignature, type Json, type StripeCall } from './stripe.ts';

export type Env = (name: string) => string | undefined;

/** Hosted Supabase has the new keys as a JSON list and, on older projects, the old names. */
function apiKey(env: Env, list: string, old: string): string {
  try {
    const all = JSON.parse(env(list) ?? '') as Record<string, string>;
    const key = all.default ?? Object.values(all)[0];
    if (key) return key;
  } catch {
    /* not set: use the old name */
  }
  return env(old) ?? '';
}

async function rpc(env: Env, fn: string, args: Json, key: string, bearer: string, fetcher: typeof fetch) {
  const res = await fetcher(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(body?.message ?? `Database answered ${res.status}`), { status: res.status, code: body?.code });
  return body;
}

function client(env: Env, fetcher: typeof fetch): StripeCall | null {
  const key = env('STRIPE_SECRET_KEY');
  return key ? stripeClient(key, env('STRIPE_API_BASE') || undefined, fetcher) : null;
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (status: number, body: Json) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** POST { action: 'status' | 'checkout' | 'cancel' | 'resume', member_id? } with the caller's login. */
export async function handleBilling(req: Request, env: Env, fetcher: typeof fetch = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'Log in first.' });
  const input = (await req.json().catch(() => ({}))) as Json;
  try {
    // Asked with the caller's own login, so the database decides whose membership this is.
    const ctx = (await rpc(env, 'billing_context', { p_member_id: input.member_id ?? null }, apiKey(env, 'SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), token, fetcher)) as BillingContext;
    return reply(200, await billing(String(input.action), ctx, { stripe: client(env, fetcher), gymId: env('STRIPE_GYM_ID'), siteUrl: env('SITE_URL') }));
  } catch (e) {
    if (e instanceof UserError) return reply(400, { error: e.message });
    const status = (e as { status?: number }).status;
    if (status === 401 || status === 403) return reply(status, { error: 'You do not have permission to do this.' });
    console.error('stripe-billing:', (e as Error).message);
    return reply(502, { error: 'The payment service did not answer. Please try again.' });
  }
}

/** Called by Stripe. 2xx = done, anything else = Stripe tries again later (for up to 3 days). */
export async function handleWebhook(req: Request, env: Env, fetcher: typeof fetch = fetch): Promise<Response> {
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' });
  const secret = env('STRIPE_WEBHOOK_SECRET');
  const stripe = client(env, fetcher);
  const gym = env('STRIPE_GYM_ID');
  if (!secret || !stripe || !gym) return reply(503, { error: 'Online payment is not set up.' });
  const raw = await req.text(); // the signature is made over the exact bytes
  if (!(await verifySignature(raw, req.headers.get('stripe-signature'), secret))) return reply(400, { error: 'Bad signature' });
  try {
    const command = await toCommand(JSON.parse(raw), stripe, gym);
    const key = apiKey(env, 'SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
    // New secret keys (sb_secret_...) are not login tokens and go only in the apikey header.
    const result = await rpc(env, 'apply_stripe_event', { e: command }, key, key.startsWith('sb_') ? '' : key, fetcher);
    return reply(200, { received: true, result });
  } catch (e) {
    console.error('stripe-webhook:', (e as Error).message);
    return reply(500, { error: 'Could not save this event. Please send it again.' });
  }
}

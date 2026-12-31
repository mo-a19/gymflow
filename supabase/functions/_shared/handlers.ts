// The two web endpoints. They only use web standards, so the tests can call them directly.
import { billing, UserError, type BillingContext } from './billing.ts';
import { toCommand } from './events.ts';
import { sendReadyEmail, siteBilling, toPlanCommand } from './site.ts';
import { stripeClient, verifySignature, type Json, type StripeCall } from './stripe.ts';
import { ensureWebhook, isOurCall } from './webhook.ts';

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

const serverKey = (env: Env) => apiKey(env, 'SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');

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

/** The one setting that is needed. A publishable key (pk_...) in the wrong place counts as "not set". */
function secretKey(env: Env): string {
  const key = (env('STRIPE_SECRET_KEY') ?? '').trim();
  if (key && !/^(sk|rk)_/.test(key)) console.error('STRIPE_SECRET_KEY must start with sk_ (or rk_). Online payment stays off.');
  return /^(sk|rk)_/.test(key) ? key : '';
}

/** Where Stripe sends people back to: the website they came from. */
function siteOf(req: Request, env: Env): string | undefined {
  const origin = req.headers.get('Origin') ?? '';
  return env('SITE_URL') || (/^(https:\/\/[^/]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(origin) ? origin : undefined);
}

function client(env: Env, fetcher: typeof fetch): StripeCall | null {
  const key = secretKey(env);
  return key ? stripeClient(key, env('STRIPE_API_BASE') || undefined, fetcher) : null;
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (status: number, body: Json) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** New secret keys (sb_secret_...) are not login tokens and go only in the apikey header. */
const asServer = (env: Env, fn: string, args: Json, fetcher: typeof fetch) => {
  const key = serverKey(env);
  return rpc(env, fn, args, key, key.startsWith('sb_') ? '' : key, fetcher);
};

/** POST { action: 'status' | 'checkout' | 'cancel' | 'resume', member_id? } with the caller's login: a member and their gym.
 *  POST { action: 'plan_status' | 'plan_checkout' | 'plan_change' | 'plan_portal' }: a gym owner and GymFlow. The first two need no login. */
export async function handleBilling(req: Request, env: Env, fetcher: typeof fetch = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const input = (await req.json().catch(() => ({}))) as Json;
  if (!token && input.action !== 'plan_status' && input.action !== 'plan_checkout') return reply(401, { error: 'Log in first.' });
  try {
    // Asked with the caller's own login, so the database decides whose membership this is.
    const ask = (fn: string, args: Json) => rpc(env, fn, args, apiKey(env, 'SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), token, fetcher);
    const action = String(input.action);
    const stripe = client(env, fetcher);
    // With an own signing secret the webhook was made by hand in Stripe, so we leave it alone.
    const prepare = async () => { if (stripe && !env('STRIPE_WEBHOOK_SECRET')) await ensureWebhook(stripe, serverKey(env), env('SUPABASE_URL') ?? ''); };
    if (action.startsWith('plan_')) return reply(200, await siteBilling(input, {
      stripe, prepare, siteUrl: siteOf(req, env),
      testMode: /^(sk|rk)_test_/.test(secretKey(env)),
      check: (email) => asServer(env, 'gymflow_plan_check', { p_email: email }, fetcher),
      context: () => ask('gymflow_plan_context', {}),
    }));
    const gym = await ask('billing_status', {});
    const ctx = (action === 'status' ? gym : { ...(await ask('billing_context', { p_member_id: input.member_id ?? null })), takes_payments: gym.takes_payments }) as BillingContext;
    return reply(200, await billing(action, ctx, {
      stripe,
      gymId: env('STRIPE_GYM_ID') || undefined,
      siteUrl: siteOf(req, env),
      prepare,
    }));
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
  if (!stripe) return reply(503, { error: 'Online payment is not set up.' });
  const raw = await req.text(); // the signature is made over the exact bytes
  let event: Json;
  if (secret) {
    if (!(await verifySignature(raw, req.headers.get('stripe-signature'), secret))) return reply(400, { error: 'Bad signature' });
    event = JSON.parse(raw);
  } else {
    // No signing secret: we believe nothing in this message except its number, and read the event from Stripe itself.
    if (!(await isOurCall(req.url, serverKey(env)))) return reply(400, { error: 'Unknown sender' });
    let id = '';
    try { id = String(JSON.parse(raw)?.id ?? ''); } catch { /* not JSON */ }
    if (!/^evt_\w{1,250}$/.test(id)) return reply(400, { error: 'Not an event' });
    try {
      event = await stripe('GET', `events/${id}`);
    } catch (e) {
      if ((e as { stripeStatus?: number }).stripeStatus === 404) return reply(400, { error: 'Stripe does not know this event' });
      console.error('stripe-webhook:', (e as Error).message);
      return reply(500, { error: 'Could not check this event. Please send it again.' });
    }
  }
  try {
    const plan = await toPlanCommand(event, stripe);
    if (plan) {
      const { result, send_ready_email, email } = await asServer(env, 'apply_gymflow_plan_event', { e: plan }, fetcher);
      if (send_ready_email) {
        // The payment is already saved. If the email fails, Stripe sends the event again and only the email is repeated.
        await sendReadyEmail(async (path, body) => {
          const key = serverKey(env);
          const res = await fetcher(`${env('SUPABASE_URL')}/auth/v1/${path}`, {
            method: 'POST',
            headers: { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }), 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          return { status: res.status, body: await res.json().catch(() => null) };
        }, email, plan.site);
        await asServer(env, 'gymflow_ready_email_sent', { p_subscription: plan.subscription }, fetcher);
      }
      return reply(200, { received: true, result });
    }
    const command = await toCommand(event, stripe, env('STRIPE_GYM_ID') || undefined);
    const result = await asServer(env, 'apply_stripe_event', { e: command }, fetcher);
    return reply(200, { received: true, result });
  } catch (e) {
    console.error('stripe-webhook:', (e as Error).message);
    return reply(500, { error: 'Could not save this event. Please send it again.' });
  }
}

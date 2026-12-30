// Small Stripe helpers without the Stripe SDK, so the same code runs in Supabase (Deno) and in the tests (Node).

export type Json = Record<string, any>;

/** The version our code was written for. Sent with every request, so account settings do not change the answers. */
export const STRIPE_VERSION = '2025-03-31.basil';

const encoder = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sign(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)));
}

/** Compare without stopping at the first difference, so timing gives nothing away. */
export function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Checks the Stripe-Signature header against the raw body. Older than 5 minutes = refused. */
export async function verifySignature(body: string, header: string | null, secret: string, nowSeconds = Date.now() / 1000, tolerance = 300): Promise<boolean> {
  if (!header || !secret) return false;
  let t = '';
  const v1: string[] = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === 't') t = v;
    if (k === 'v1') v1.push(v);
  }
  if (!/^\d+$/.test(t) || v1.length === 0) return false;
  if (Math.abs(nowSeconds - Number(t)) > tolerance) return false;
  const expected = await sign(secret, `${t}.${body}`);
  return v1.some((v) => same(v, expected));
}

/** Stripe wants { a: { b: 1 } } as a[b]=1 */
export function formEncode(value: Json, prefix = ''): string {
  const out: string[] = [];
  for (const [k, v] of Object.entries(value)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') out.push(formEncode(v, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out.filter(Boolean).join('&');
}

export type StripeCall = (method: 'GET' | 'POST', path: string, params?: Json, idempotencyKey?: string) => Promise<Json>;

export function stripeClient(secretKey: string, base = 'https://api.stripe.com', fetcher: typeof fetch = fetch): StripeCall {
  return async (method, path, params, idempotencyKey) => {
    const query = params ? formEncode(params) : '';
    const res = await fetcher(`${base}/v1/${path}${method === 'GET' && query ? `?${query}` : ''}`, {
      method,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Stripe-Version': STRIPE_VERSION,
        ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: method === 'POST' ? query : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(`Stripe answered ${res.status}: ${json?.error?.message ?? 'unknown error'}`), { stripeStatus: res.status, param: json?.error?.param });
    return json;
  };
}

// Stripe counts in the smallest unit of a currency. These have no cents...
const ZERO_DECIMAL = new Set(['bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf']);
// ...and these have three decimals. The database keeps two, so we refuse them instead of rounding money.
const THREE_DECIMAL = new Set(['bhd', 'jod', 'kwd', 'omr', 'tnd']);
export function toMinor(amount: number, currency: string): number {
  const c = currency.toLowerCase();
  if (THREE_DECIMAL.has(c)) throw new Error(`${currency} is not supported for online payments`);
  return Math.round(amount * (ZERO_DECIMAL.has(c) ? 1 : 100));
}
export function fromMinor(minor: number, currency: string): number {
  return ZERO_DECIMAL.has(currency.toLowerCase()) ? minor : minor / 100;
}
